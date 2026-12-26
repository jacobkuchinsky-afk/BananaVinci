// Which file an export reads each video clip from. Seeking a normal video is slow (it has to decode everything since the
// last keyframe), so the server makes copies in which every frame is a keyframe, and the export reads those.
import { end } from '../../format/timeline';
import { playedMedia } from '../../format/groups';
import type { LibraryItem, Project } from '../../format/schema';
import { sourceTimeAt } from '../../format/values';
import type { ExportProxies, TimeRange } from '../../shared/protocol';
import { api } from '../../state/api';

const LONG_SOURCE = 600; // seconds. Longer files get copies of only the stretches that are used.
const PADDING = 0.25;
const MERGE_GAP = 1;

/** A stretch of a source file that one clip plays. */
interface Use {
  clip: string;
  file: string;
  range: TimeRange;
}

/** What an export of [from, to) needs: files to copy whole, and the stretches of long files that clips play. */
export function neededVideo(p: Project, from: number, to: number): { files: string[]; uses: Use[] } {
  const files = new Set<string>();
  const uses: Use[] = [];
  for (const { obj: o, track } of playedMedia(p)) {
    if (o.type !== 'video' || track.kind !== 'video' || track.hidden || o.start >= to || end(o) <= from) continue;
    const item = p.library.find((l) => l.id === o.source);
    if (!item) continue;
    if ((item.duration ?? 0) <= LONG_SOURCE) files.add(item.file);
    else uses.push({ clip: o.id, file: item.file, range: [sourceTimeAt(o, Math.max(o.start, from)), sourceTimeAt(o, Math.min(end(o), to))] });
  }
  return { files: [...files], uses };
}

/** Pad each file's stretches a little, and join the ones that (nearly) touch. */
export function mergeRanges(uses: Use[]): Record<string, TimeRange[]> {
  const merged: Record<string, TimeRange[]> = {};
  for (const { file, range } of [...uses].sort((a, b) => a.range[0] - b.range[0])) {
    const from = Math.max(0, range[0] - PADDING);
    const to = range[1] + PADDING;
    const ranges = (merged[file] ??= []);
    const last = ranges.at(-1);
    if (last && from <= last[1] + MERGE_GAP) last[1] = Math.max(last[1], to);
    else ranges.push([from, to]);
  }
  return merged;
}

/** The file to read a clip from, and the source time of that file's first frame. */
export type SourceOf = (clip: { id: string }, item: LibraryItem) => { item: LibraryItem; offset: number };

export async function clipSources(p: Project, projectName: string, from: number, to: number): Promise<SourceOf> {
  const { files, uses } = neededVideo(p, from, to);
  if (!files.length && !uses.length) return (_, item) => ({ item, offset: 0 });
  const copies = await api.exportProxies(projectName, files, mergeRanges(uses)).catch((e): ExportProxies => {
    console.warn('[export] reading the original videos, which is slower:', e);
    return { files: {}, ranges: {} };
  });
  return (clip, item) => {
    const use = uses.find((u) => u.clip === clip.id);
    const part = use && copies.ranges[use.file]?.find((r) => r.start <= use.range[0] && use.range[1] <= r.end);
    if (part) return { item: { ...item, file: part.file }, offset: part.start };
    return { item: { ...item, file: copies.files[item.file] ?? item.file }, offset: 0 };
  };
}
