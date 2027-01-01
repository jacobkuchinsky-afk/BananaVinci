// 3D shots: clips whose picture comes from a scene that BananaVinci3D renders. The scene is a folder in the project
// (3d/<shot>/). Every render of it is a library item with `scene3d: { folder, version, … }`, and the clip remembers its
// scene and the filmed video it started from.
import type { ImageObject, LibraryItem, TimelineObject, VideoObject } from './schema';

export type ShotObject = VideoObject | ImageObject;
export const isShot = (o: TimelineObject): o is ShotObject => o.type === 'video' || o.type === 'image';

const SLACK = 0.05; // seconds. A render can be a frame shorter than the clip it is for.

/** Every render of a scene, the oldest first. */
export const shotVersions = (library: LibraryItem[], folder: string): LibraryItem[] =>
  library.filter((l) => l.scene3d?.folder === folder).sort((a, b) => a.scene3d!.version - b.scene3d!.version);

/** `version 3`, or `version 3 (rough)`. */
export const versionName = ({ scene3d }: LibraryItem) => `version ${scene3d?.version}${scene3d?.quality === 'proof' ? ' (rough)' : ''}`;

/** Which second of the filmed video a file begins at. */
const beginsAt = (item: LibraryItem | undefined) => item?.scene3d?.offset ?? 0;

/**
 * What to change on a clip so that it shows `to` in place of the file it shows now. The same moment stays at the same
 * place on the timeline. Returns null when `to` doesn't reach over the whole clip.
 */
export function showInstead(o: ShotObject, now: LibraryItem | undefined, to: LibraryItem): { source: string; in?: number; duration?: number } | null {
  if (o.type !== 'video') return { source: to.id };
  const start = o.in + beginsAt(now) - beginsAt(to);
  const length = to.duration ?? Infinity;
  // A shot that was made in 3D from nothing, and is shown whole, stays whole when its length changes.
  const whole = !o.scene3d?.original && o.in === 0 && now?.duration !== undefined && Math.abs(o.duration * o.speed - now.duration) < SLACK;
  if (whole && Number.isFinite(length)) return { source: to.id, duration: length / o.speed };
  if (start < -SLACK || start + o.duration * o.speed > length + SLACK) return null;
  return { source: to.id, in: Number(Math.max(0, start).toFixed(4)) };
}
