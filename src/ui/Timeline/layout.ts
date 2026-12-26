// Where the tracks are drawn on the timeline. Shared by the tracks, their headers, the ruler and the overview.
import type { Track } from '../../format/schema';

export const RULER_H = 30;
export const ROW_H = { video: 64, audio: 54 } as const;
/** The empty strip under the last track: drop something there to make a new track. */
export const NEW_TRACK_H = 44;

export const MARKER_CSS: Record<string, string> = {
  yellow: '#facc15',
  blue: '#3b82f6',
  red: '#ef4444',
  green: '#22c55e',
  purple: '#a855f7',
  white: '#e5e7eb',
};

export interface Row {
  track: Track;
  y: number;
  h: number;
  index: number;
}

/** The rows from top to bottom: video tracks with the highest layer first, then audio tracks. */
export function layoutRows(tracks: Track[]): Row[] {
  const ordered = [...tracks.filter((t) => t.kind === 'video').reverse(), ...tracks.filter((t) => t.kind === 'audio')];
  let y = 0;
  return ordered.map((track, index) => {
    const row = { track, y, h: ROW_H[track.kind], index };
    y += row.h;
    return row;
  });
}

export const rowAt = (rows: Row[], y: number) => rows.find((r) => y >= r.y && y < r.y + r.h);
