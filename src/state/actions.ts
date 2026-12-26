// What the menus, shortcuts and buttons do to the timeline. Each function works on the current selection and playhead,
// and leaves the actual edit to src/format/timeline.ts. (Adding things to the timeline is in library.ts.)
import {
  addTrack,
  allObjects,
  closeGap,
  deleteObjects,
  end,
  findObject,
  freeTrack,
  groupObjects,
  insertObject,
  projectDuration,
  splitAt,
  splitObject,
  ungroupObject,
  ungroupProblem,
} from '../format/timeline';
import { MARKER_COLORS, isGroup, isVisual, type TimelineObject, type Track } from '../format/schema';
import { shiftValue } from '../format/values';
import { commit, editor, select, setPlayhead, toast } from './store';
import { save } from './sync';

export async function saveNow() {
  if (await save()) toast('Saved', 'success');
}

/** Every selected object with its track. */
function selected() {
  const { project, selection } = editor.get();
  return selection.flatMap((id) => findObject(project, id) ?? []);
}

// ----------------------------------------------------------------------------- edit
/** Cut the selected objects at the playhead, or everything under it when nothing is selected. */
export function splitAtPlayhead() {
  const { playhead, selection } = editor.get();
  let made: string[] = [];
  commit((d) => {
    made = splitAt(d, playhead, selection.length ? selection : undefined);
  });
  if (!made.length) toast('Nothing under the playhead to cut');
}

export const splitObjectAt = (id: string, t: number) => commit((d) => void splitObject(d, id, t));

/** Delete the selection. `ripple` also closes the gap it leaves. */
export function deleteSelected(ripple = false) {
  const ids = selected().filter((f) => !f.track.locked).map((f) => f.obj.id);
  if (!ids.length) return;
  commit((d) => deleteObjects(d, ids, ripple));
  select([]);
}

let clipboard: { obj: TimelineObject; trackId: string }[] = [];

export function copySelected() {
  const items = selected();
  if (items.length) clipboard = items.map((f) => ({ obj: f.obj, trackId: f.track.id }));
}

export function cutSelected() {
  copySelected();
  deleteSelected();
}

/** Copies of `items` with the first one starting at `at`, each on its own track, or a free one when that's locked. */
function placeCopies(items: typeof clipboard, at: number, overwrite: boolean) {
  if (!items.length) return;
  const first = Math.min(...items.map((i) => i.obj.start));
  const ids: string[] = [];
  commit((d) => {
    for (const { obj, trackId } of items) {
      const copy = { ...structuredClone(obj), start: at + (obj.start - first) };
      const kind = obj.type === 'audio' ? 'audio' : 'video';
      const own = d.tracks.find((t) => t.id === trackId && t.kind === kind && !t.locked);
      const taken = own?.objects.some((o) => o.start < end(copy) - 1e-6 && end(o) > copy.start + 1e-6);
      const track = own && (overwrite || !taken) ? own : freeTrack(d, kind, copy.start, end(copy));
      ids.push(insertObject(d, track.id, copy, overwrite).id);
    }
  });
  select(ids);
}

/** Paste at the playhead (or at `at`), over whatever is there. */
export const paste = (at = editor.get().playhead) => placeCopies(clipboard, at, true);

/** Put copies right after the selection, without covering anything. */
export function duplicateSelected() {
  const items = selected();
  placeCopies(items.map((f) => ({ obj: f.obj, trackId: f.track.id })), Math.max(...items.map((f) => end(f.obj))), false);
}

/** Pack the selected objects into one group. */
export function groupSelected() {
  const { selection } = editor.get();
  if (selection.length < 2) return toast('Select two or more objects to group');
  let id: string | undefined;
  commit((d) => {
    id = groupObjects(d, selection)?.id;
  });
  if (id) select([id]);
}

/** Put the objects of the selected groups back on the timeline. */
export function ungroupSelected() {
  const groups = selected().map((f) => f.obj).filter(isGroup);
  if (!groups.length) return toast('Select a group to ungroup');
  for (const g of groups) {
    const why = ungroupProblem(g);
    if (why) return toast(`Can't ungroup ${g.id}: ${why}`, 'error');
  }
  const ids: string[] = [];
  commit((d) => {
    for (const g of groups) ids.push(...ungroupObject(d, g.id));
  });
  select(ids);
}

export const selectAll = () => select(allObjects(editor.get().project).map(({ obj }) => obj.id));

/** Change every selected object that isn't on a locked track. Repeated edits with the same `coalesce` merge. */
function changeSelected(fn: (o: TimelineObject) => void, coalesce?: string) {
  const { selection } = editor.get();
  if (!selection.length) return;
  commit(
    (d) => {
      for (const id of selection) {
        const f = findObject(d, id);
        if (f && !f.track.locked) fn(f.obj);
      }
    },
    { coalesce },
  );
}

/** Move the selection in time. */
export function nudge(frames: number) {
  const dt = frames / editor.get().project.project.fps;
  changeSelected((o) => (o.start = Math.max(0, o.start + dt)), 'nudge');
}

/** Move the selection on screen. Animated objects move with their whole animation. */
export function nudgeOnScreen(dx: number, dy: number) {
  changeSelected((o) => {
    if (!isVisual(o)) return;
    if (dx) shiftValue(o, 'transform.x', { add: dx });
    if (dy) shiftValue(o, 'transform.y', { add: dy });
  }, 'nudge-screen');
}

export const toggleEnabled = () => changeSelected((o) => (o.enabled = !o.enabled));

export function closeGapAt(trackId: string, t: number) {
  let closed = false;
  commit((d) => {
    closed = closeGap(d, trackId, t);
  });
  if (!closed) toast('No gap there');
}

// ----------------------------------------------------------------------------- tracks, markers, in and out points
export const newTrack = (kind: Track['kind']) => commit((d) => void addTrack(d, kind));

export function removeTrack(id: string) {
  const t = editor.get().project.tracks.find((x) => x.id === id);
  if (!t) return;
  if (t.objects.length && !confirm(`Delete track ${t.id} and its ${t.objects.length} object(s)?`)) return;
  commit((d) => {
    d.tracks = d.tracks.filter((x) => x.id !== id);
  });
}

export function addMarker(at = editor.get().playhead) {
  if (editor.get().project.markers.some((m) => Math.abs(m.time - at) < 1e-3)) return;
  commit((d) => {
    d.markers.push({ time: at, name: `Marker ${d.markers.length + 1}`, color: MARKER_COLORS[0] });
    d.markers.sort((a, b) => a.time - b.time);
  });
}

/** Move the playhead to the next (1) or previous (-1) marker, or start or end of an object. */
export function jumpToEdit(dir: 1 | -1) {
  const { project, playhead } = editor.get();
  const points = [0, ...project.markers.map((m) => m.time), ...allObjects(project).flatMap(({ obj }) => [obj.start, end(obj)])];
  const halfFrame = 0.5 / project.project.fps;
  const past = points.filter((p) => (p - playhead) * dir > halfFrame);
  if (past.length) setPlayhead(dir > 0 ? Math.min(...past) : Math.max(...past));
}

export function setIn() {
  const { playhead, outPoint } = editor.get();
  editor.set({ inPoint: playhead, outPoint: outPoint !== null && outPoint <= playhead ? null : outPoint });
}
export function setOut() {
  const { playhead, inPoint } = editor.get();
  editor.set({ outPoint: playhead, inPoint: inPoint !== null && inPoint >= playhead ? null : inPoint });
}
export const clearInOut = () => editor.set({ inPoint: null, outPoint: null });

// ----------------------------------------------------------------------------- timeline zoom (pixels per second)
export const ZOOM_MIN = 2;
export const ZOOM_MAX = 600;
export const clampZoom = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

/** The timeline tells this module how wide it is, so "zoom to fit" can work from a menu. */
let timelineWidth = 1000;
export const setTimelineWidth = (w: number) => (timelineWidth = w);

export function zoomToFit() {
  const seconds = Math.max(projectDuration(editor.get().project), 10);
  editor.set({ zoom: clampZoom((timelineWidth - 40) / seconds) });
}
export const zoomBy = (factor: number) => editor.set((s) => ({ zoom: clampZoom(s.zoom * factor) }));
