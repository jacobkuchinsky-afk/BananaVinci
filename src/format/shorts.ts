// Vertical short-form video (YouTube Shorts): the format's limits, where YouTube's player UI covers the picture,
// and checks the CLI, the viewer and the export dialog share. See docs/SHORTS.md for the reasoning and sources.
import type { Project } from './schema';

export const SHORTS = {
  width: 1080,
  height: 1920,
  fps: 30,
  /** YouTube accepts Shorts up to 3 minutes (since 15 Oct 2024). */
  maxDuration: 180,
} as const;

export interface Zone {
  name: string;
  /** Pixels on a 1080×1920 frame, from its top-left corner. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Parts of a 1080×1920 Short that YouTube's own player UI covers on phones. Keep faces, captions and anything that
 * must be read out of them. YouTube publishes no official numbers: these take the largest of three measured overlays
 * (faceless.so, aiCarousels, Nerdzap; docs/SHORTS.md), which differ by a few dozen pixels between phones.
 */
export const SHORTS_UI_ZONES: Zone[] = [
  { name: 'top bar (search, menu)', x: 0, y: 0, w: 1080, h: 200 },
  { name: 'buttons (like, comment, share, remix)', x: 900, y: 600, w: 180, h: 850 },
  { name: 'title, channel, subscribe, sound', x: 0, y: 1450, w: 1080, h: 470 },
];

/** The area that stays clear of all UI zones (1080×1920 pixels, top-left origin), with a 60 px left margin. */
export const SHORTS_SAFE_AREA = { x: 60, y: 200, w: 840, h: 1250 } as const;

export const isVertical = (p: Project) => p.project.height > p.project.width;

/** True when the canvas is 9:16 (any resolution). */
export const isNineBySixteen = (p: Project) => Math.abs(p.project.width / p.project.height - 9 / 16) < 0.01;

/** The UI zones scaled to this project's canvas, in canvas pixels from the top-left corner. */
export function zonesFor(p: Project): Zone[] {
  const kx = p.project.width / SHORTS.width;
  const ky = p.project.height / SHORTS.height;
  return SHORTS_UI_ZONES.map((z) => ({ ...z, x: z.x * kx, y: z.y * ky, w: z.w * kx, h: z.h * ky }));
}

function duration(p: Project): number {
  return Math.max(0, ...p.tracks.flatMap((t) => t.objects.map((o) => o.start + o.duration)));
}

/**
 * Problems that would stop a vertical project from working as a Short. Only vertical projects are checked:
 * a landscape project is a long-form video and none of this applies.
 */
export function shortsWarnings(p: Project): string[] {
  if (!isVertical(p)) return [];
  const out: string[] = [];
  const d = duration(p);
  if (d > SHORTS.maxDuration)
    out.push(`the video is ${d.toFixed(1)} s long; YouTube only treats videos up to ${SHORTS.maxDuration} s as Shorts`);
  if (!isNineBySixteen(p))
    out.push(`the canvas is ${p.project.width}×${p.project.height}, not 9:16; YouTube shows other shapes with bars or as a long video`);
  else if (p.project.width < SHORTS.width) out.push(`the canvas is ${p.project.width}×${p.project.height}; 1080×1920 looks sharper on phones`);
  const nVisible = p.tracks.filter((t) => t.kind === 'video' && !t.hidden).flatMap((t) => t.objects).filter((o) => o.type !== 'adjustment' && o.start < 0.05).length;
  if (d > 0 && nVisible === 0) out.push('nothing is on screen at 0 s; the first frame is the hook, so start on a picture');
  return out;
}
