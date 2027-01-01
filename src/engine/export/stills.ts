// Finished pictures of single moments, drawn exactly like the frames of an export. The MCP server shows them to an AI.
import { playedMedia, walkObjects } from '../../format/groups';
import type { LibraryItem, Project } from '../../format/schema';
import { isActiveAt, sourceTimeAt } from '../../format/values';
import { editor } from '../../state/store';
import { renderFrame } from '../compositor';
import { ensureFonts } from '../fonts';
import { getImage, getVideo, releasePurpose } from '../mediaCache';
import { clipSources, type SourceOf } from './clipSources';
import { seek, waitForImages } from './exporter';

export interface StillOptions {
  /** Seconds on the timeline. Several become one sheet, with its time above each picture. */
  times: number[];
  /** Show only a part: its center, in project pixels from the middle of the picture, and how many times larger. */
  zoom?: { x: number; y: number; times: number };
  /** The longest side of the result, in pixels. */
  maxSide: number;
  maxBytes: number;
  /** Library ids whose file is missing. Nothing waits for those. */
  missing: string[];
}

export interface Still {
  /** The JPEG, as base64. */
  jpeg: string;
  width: number;
  height: number;
  /** Clips whose video could not be read, so that they are missing in the picture. */
  unreadable: string[];
}

const PURPOSE = 'stills';
const GAP = 8;
const LABEL = 30;

export async function drawStills(project: Project, opts: StillOptions): Promise<Still> {
  const { width: W, height: H } = project.project;
  const { times } = opts;
  const there = (item: LibraryItem | undefined): item is LibraryItem => !!item && !opts.missing.includes(item.id);
  const itemOf = (id: string) => project.library.find((l) => l.id === id);

  const images = new Set<string>();
  const shown = project.tracks.filter((t) => t.kind === 'video' && !t.hidden).flatMap((t) => t.objects.filter((o) => times.some((s) => isActiveAt(o, s))));
  walkObjects(shown, (o) => void (o.type === 'image' && images.add(o.source)));
  await Promise.all([waitForImages([...images].map(itemOf).filter(there)), ensureFonts({ ...project, library: project.library.filter(there) })]);

  const frame = document.createElement('canvas');
  frame.width = W;
  frame.height = H;
  const ctx = frame.getContext('2d')!;

  const many = times.length > 1;
  const grid = bestGrid(times.length, W, H, opts.maxSide, many ? GAP : 0, many ? LABEL : 0);
  const sheet = document.createElement('canvas');
  sheet.width = grid.width;
  sheet.height = grid.height;
  const out = sheet.getContext('2d')!;
  out.fillStyle = '#16181d';
  out.fillRect(0, 0, sheet.width, sheet.height);
  out.imageSmoothingQuality = 'high';
  out.font = '600 18px Inter, Segoe UI, Arial, sans-serif';
  out.textBaseline = 'middle';

  // the part of the frame that is shown, kept inside it
  const larger = Math.max(1, opts.zoom?.times ?? 1);
  const [sw, sh] = [W / larger, H / larger];
  const sx = Math.min(W - sw, Math.max(0, W / 2 + (opts.zoom?.x ?? 0) - sw / 2));
  const sy = Math.min(H - sh, Math.max(0, H / 2 + (opts.zoom?.y ?? 0) - sh / 2));

  const clips = playedMedia(project).filter((c) => c.track.kind === 'video' && !c.track.hidden);
  const unreadable = new Set<string>();
  try {
    for (const [i, t] of times.entries()) {
      // The originals: an export reads copies made for jumping around, which takes too long to make for one picture.
      let sourceOf: SourceOf = (_, item) => ({ item, offset: 0 });
      const videoOf = (o: { id: string }, item: LibraryItem) => (there(item) ? getVideo(o.id, sourceOf(o, item).item, PURPOSE) : null);
      const load = () =>
        Promise.all(
          clips.map(async ({ obj: o }) => {
            const item = o.type === 'video' && isActiveAt(o, t) ? itemOf(o.source) : undefined;
            if (!there(item)) return [];
            const video = videoOf(o, item)!;
            await seek(video, sourceTimeAt(o, t) + 0.0005 - sourceOf(o, item).offset);
            return video.readyState >= 2 ? [] : [o.id];
          }),
        ).then((ids) => ids.flat());
      let failed = await load();
      if (failed.length) {
        // this browser can't play the original. Its copy is a format that every browser plays
        sourceOf = await clipSources(project, editor.get().projectName!, t, t + 1 / project.project.fps);
        failed = await load();
      }
      failed.forEach((id) => unreadable.add(id));

      renderFrame(ctx, project, t, { image: (item, at) => (there(item) ? getImage(item, at) : null), video: videoOf });
      const x = (i % grid.columns) * (grid.cellWidth + grid.gap);
      const y = Math.floor(i / grid.columns) * (grid.label + grid.cellHeight + grid.gap);
      if (many) {
        out.fillStyle = '#ffffff';
        out.fillText(`${Number(t.toFixed(3))} s`, x + 6, y + grid.label / 2);
      }
      out.drawImage(frame, sx, sy, sw, sh, x, y + grid.label, grid.cellWidth, grid.cellHeight);
    }
  } finally {
    releasePurpose(PURPOSE);
  }
  return { ...(await asJpeg(sheet, opts.maxBytes)), unreadable: [...unreadable] };
}

/** The number of columns that makes the pictures largest. */
function bestGrid(count: number, width: number, height: number, side: number, gap: number, label: number) {
  const options = Array.from({ length: count }, (_, i) => {
    const columns = i + 1;
    const rows = Math.ceil(count / columns);
    const k = Math.min(1, (side - gap * (columns - 1)) / (columns * width), (side - (gap + label) * rows + gap) / (rows * height));
    const [cellWidth, cellHeight] = [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
    return { columns, gap, label, cellWidth, cellHeight, width: columns * (cellWidth + gap) - gap, height: rows * (label + cellHeight + gap) - gap };
  });
  return options.reduce((best, o) => (o.cellWidth > best.cellWidth ? o : best));
}

/** As good as fits into `maxBytes`: first with more compression, then smaller. */
async function asJpeg(picture: HTMLCanvasElement, maxBytes: number): Promise<{ jpeg: string; width: number; height: number }> {
  let canvas = picture;
  for (;;) {
    for (const quality of [0.92, 0.84, 0.74]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (!blob) throw new Error("the browser couldn't make a picture");
      if (blob.size > maxBytes) continue;
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      return { jpeg: url.slice(url.indexOf(',') + 1), width: canvas.width, height: canvas.height };
    }
    const smaller = document.createElement('canvas');
    smaller.width = Math.round(canvas.width * 0.8);
    smaller.height = Math.round(canvas.height * 0.8);
    const ctx = smaller.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, smaller.width, smaller.height);
    canvas = smaller;
  }
}
