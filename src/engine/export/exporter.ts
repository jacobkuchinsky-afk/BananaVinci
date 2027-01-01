// The browser's half of an export: draw every frame with the same compositor as the preview, and send it to the server,
// where ffmpeg turns the frames into an MP4 and adds the sound (server/export/job.ts).
import { playedMedia } from '../../format/groups';
import type { LibraryItem, Project } from '../../format/schema';
import { isActiveAt, sourceTimeAt } from '../../format/values';
import { isConnected, onDisconnect, onMessage, send, sendFrame } from '../../state/live';
import { editor, toast, type ExportProgress } from '../../state/store';
import { renderFrame } from '../compositor';
import { ensureFonts } from '../fonts';
import { getImage, getVideo, imageReady, onMediaUpdate, releasePurpose } from '../mediaCache';
import { clipSources } from './clipSources';
import { createFrameEncoder } from './frameEncoder';

export interface ExportOptions {
  start: number;
  end: number;
  scale: number; // 1 = project resolution
  crf: number; // quality, as in x264: lower is better and bigger
  fileName: string;
}

/** Frames the server may still have to take before the browser stops drawing more. */
const MAX_WAITING = { h264: 8, rgba: 3 };
const IMAGE_WAIT = 15_000; // ms

let running: AbortController | null = null;
const CANCELLED = new Error('cancelled');
export const cancelExport = () => running?.abort(CANCELLED);

/** Export the project. The progress and the result are in the store, as `exportProgress`. */
export async function runExport(project: Project, opts: ExportOptions) {
  const { projectName } = editor.get();
  if (!isConnected() || !projectName) return toast('Not connected to the BananaVinci server', 'error');

  const { fps } = project.project;
  const even = (n: number) => Math.round((n * opts.scale) / 2) * 2; // H.264 needs even sizes
  const width = even(project.project.width);
  const height = even(project.project.height);
  const total = Math.max(1, Math.round((opts.end - opts.start) * fps));
  const show = (p: Partial<ExportProgress>) => editor.set({ exportProgress: { frame: 0, total, status: 'rendering', ...p } });

  // Everything the loop below waits for changes one of these, then calls `changed`. An abort (cancelled, or something
  // failed) makes the wait throw.
  const stop = (running = new AbortController());
  let accepted = 0;
  let ready = false;
  let file = '';
  let changed = () => {};
  const until = async (ok: () => boolean) => {
    for (;;) {
      stop.signal.throwIfAborted();
      if (ok()) return;
      await new Promise<void>((resolve) => (changed = resolve));
    }
  };
  const fail = (message: string) => stop.abort(new Error(message));
  const visibility = () => changed();
  stop.signal.addEventListener('abort', () => changed());
  document.addEventListener('visibilitychange', visibility);
  const unsubscribe = [
    onMessage('export-ready', () => ((ready = true), changed())),
    onMessage('export-ack', (m) => ((accepted = m.frame), changed())),
    onMessage('export-done', (m) => ((file = m.file), changed())),
    onMessage('export-error', (m) => fail(m.message)),
    onDisconnect(() => fail('Lost the connection to the BananaVinci server')),
  ];

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // Don't ask for `willReadFrequently`: it moves the canvas to the CPU, where blurs and filters take ten times longer.
  const ctx = canvas.getContext('2d')!;
  let encoder: Awaited<ReturnType<typeof createFrameEncoder>> | undefined;

  try {
    show({ status: 'preparing' });
    const sourceOf = await clipSources(project, projectName, opts.start, opts.end);
    await Promise.all([waitForImages(project.library), ensureFonts(project)]);
    encoder = await createFrameEncoder(canvas, { fps, crf: opts.crf }, { send: sendFrame, changed: () => changed(), failed: fail });
    stop.signal.throwIfAborted();
    send({
      type: 'export-start',
      projectName,
      project,
      settings: { start: opts.start, end: opts.end, fps, width, height, crf: opts.crf, fileName: opts.fileName, video: encoder.format },
    });
    await until(() => ready);

    const clips = playedMedia(project).filter((c) => c.track.kind === 'video' && !c.track.hidden);
    const videoOf = (o: { id: string }, item: LibraryItem) => getVideo(o.id, sourceOf(o, item).item, 'export');
    const began = performance.now();
    for (let f = 0; f < total; f++) {
      if (document.hidden) {
        // browsers stop decoding video in a hidden tab
        show({ frame: f, message: 'Paused: keep this tab visible while exporting' });
        await until(() => !document.hidden);
      }
      const t = opts.start + f / fps;
      await Promise.all(
        clips.map(({ obj: o }) => {
          const item = o.type === 'video' && isActiveAt(o, t) && project.library.find((l) => l.id === o.source);
          // half a millisecond into the frame, so rounding can't land on the one before it
          if (item) return seek(videoOf(o, item), sourceTimeAt(o, t) + 0.0005 - sourceOf(o, item).offset);
        }),
      );
      renderFrame(ctx, project, t, { image: getImage, video: videoOf });
      await until(() => encoder!.unsent() + (encoder!.sent() - accepted) <= MAX_WAITING[encoder!.format]);
      encoder.encode(f);
      if (f % 3 === 0 || f === total - 1) show({ frame: f + 1, speed: (f + 1) / ((performance.now() - began) / 1000) });
    }
    await encoder.flush();
    stop.signal.throwIfAborted();
    show({ frame: total, status: 'encoding' });
    send({ type: 'export-end' });
    await until(() => !!file);
    show({ frame: total, status: 'done', file });
    toast(`Exported ${file}`, 'success');
  } catch (e) {
    if (isConnected()) send({ type: 'export-cancel' });
    show(e === CANCELLED ? { status: 'cancelled' } : { status: 'error', message: (e as Error).message });
  } finally {
    encoder?.close();
    unsubscribe.forEach((off) => off());
    document.removeEventListener('visibilitychange', visibility);
    releasePurpose('export');
    if (running === stop) running = null;
  }
}

/** Move a video to a time, and wait until that frame can be drawn (or give up after a while and draw what's there). */
export function seek(v: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(v.currentTime - time) < 1e-3 && v.readyState >= 2) return resolve();
    const go = () => (v.currentTime = time);
    const done = () => {
      clearTimeout(giveUp);
      v.removeEventListener('seeked', done);
      v.removeEventListener('loadeddata', go);
      resolve();
    };
    const giveUp = setTimeout(done, 2500);
    v.addEventListener('seeked', done);
    if (v.readyState >= 1) go();
    else v.addEventListener('loadeddata', go, { once: true });
  });
}

/** Load the images among these library items (`getImage` starts loading the ones that weren't used yet). */
export function waitForImages(library: LibraryItem[]): Promise<void> {
  const images = library.filter((l) => l.kind === 'image');
  const missing = () => images.filter((l) => (getImage(l), !imageReady(l))).length > 0;
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(giveUp);
      off();
      resolve();
    };
    const giveUp = setTimeout(done, IMAGE_WAIT);
    const off = onMediaUpdate(() => !missing() && done());
    if (!missing()) done();
  });
}
