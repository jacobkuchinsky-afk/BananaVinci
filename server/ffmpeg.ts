// Every one-off call to ffmpeg and ffprobe. (The export keeps its own long-running ffmpeg: see export/job.ts.)
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Run ffmpeg and overwrite the output. Throws with ffmpeg's last error line. */
export async function ffmpeg(args: string[]): Promise<void> {
  await call(['-y', '-v', 'error', ...args]);
}

async function call(args: string[]): Promise<{ stdout: string; stderr: string }> {
  try {
    return await run('ffmpeg', args, { maxBuffer: 16 * 1024 * 1024 });
  } catch (e) {
    const { code, stderr } = e as { code?: string; stderr?: string };
    if (code === 'ENOENT') throw new Error('ffmpeg was not found. Install it and make sure it is on your PATH (npm run doctor checks this).');
    throw new Error(String(stderr || e).trim().split('\n').pop());
  }
}

/** ffmpeg's major version, or null for development builds that carry no version number. Throws when it is missing. */
export async function ffmpegVersion(): Promise<number | null> {
  const { stdout } = await call(['-version']);
  const major = /^ffmpeg version n?(\d+)\./.exec(stdout)?.[1];
  return major ? Number(major) : null;
}

export interface Loudness {
  input_i: string; // LUFS
  input_tp: string; // dBTP
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

/** Measure a file's loudness (EBU R128). */
export async function measureLoudness(file: string): Promise<Loudness> {
  const { stderr } = await call(['-hide_banner', '-i', file, '-map', '0:a:0', '-af', 'loudnorm=print_format=json', '-f', 'null', '-']);
  return JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1));
}

export interface Probe {
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
  hasAudio?: boolean;
  hasVideo?: boolean;
  videoCodec?: string;
  audioCodec?: string;
  pixFmt?: string;
  /** The picture has see-through parts. */
  hasAlpha?: boolean;
}

/** Size, length and codecs of a media file. Empty when ffprobe can't read it. */
export async function probe(file: string): Promise<Probe> {
  try {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]);
    const j = JSON.parse(stdout);
    // cover art in mp3/m4a files shows up as a video stream, but it isn't picture content
    const v = j.streams?.find((s: any) => s.codec_type === 'video' && !s.disposition?.attached_pic);
    const a = j.streams?.find((s: any) => s.codec_type === 'audio');
    const seconds = parseFloat(j.format?.duration ?? v?.duration ?? a?.duration);
    let width = v?.width;
    let height = v?.height;
    const rotation = Number(v?.tags?.rotate ?? v?.side_data_list?.find((d: any) => d.rotation !== undefined)?.rotation ?? 0);
    if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
    const [num, den] = String(v?.r_frame_rate ?? '').split('/').map(Number);
    return {
      width,
      height,
      duration: Number.isFinite(seconds) ? Math.round(seconds * 1000) / 1000 : undefined,
      fps: num > 0 && den > 0 ? num / den : undefined,
      hasAudio: !!a,
      hasVideo: !!v,
      videoCodec: v?.codec_name,
      audioCodec: a?.codec_name,
      pixFmt: v?.pix_fmt,
      // VP8 and VP9 keep it beside the picture, where only this tag tells
      hasAlpha: /^(yuva|gbrap|rgba|bgra|argb|abgr|ya\d)/.test(v?.pix_fmt ?? '') || (v?.tags?.alpha_mode ?? v?.tags?.ALPHA_MODE) === '1',
    };
  } catch {
    return {};
  }
}

const beingMade = new Map<string, Promise<void>>();

/**
 * A small still from near the start of `video`, kept in `cache` and made again when the video is newer. Returns `cache`,
 * or null when no picture could be made.
 */
export async function videoThumbnail(video: string, cache: string): Promise<string | null> {
  const modified = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  if (!modified(video)) return null;
  if (modified(cache) < modified(video)) {
    if (!beingMade.has(cache)) beingMade.set(cache, makeThumbnail(video, cache).finally(() => beingMade.delete(cache)));
    await beingMade.get(cache);
  }
  return fs.existsSync(cache) ? cache : null;
}

async function makeThumbnail(video: string, out: string) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  for (const second of ['1', '0']) {
    // the first frame is often black, but a very short video has nothing at 1 second
    await ffmpeg(['-ss', second, '-i', video, '-frames:v', '1', '-vf', 'scale=320:-2', out]).catch(() => {});
    if (fs.existsSync(out)) return;
  }
}
