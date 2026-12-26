// What happens while you drag on the timeline: moving, trimming and slipping clips, and drawing a selection box.
// Each function starts at the press (`e`) and follows the mouse until it is released.
import { produce } from 'immer';
import type { PointerEvent as Press } from 'react';
import { hasSourceTime, type Project, type TimelineObject } from '../../format/schema';
import { end, findObject, freshChildIds, moveObjects, newObjectId, slip, trimEnd, trimStart, type Found } from '../../format/timeline';
import { snapBlock, snapTime } from '../../state/snap';
import { editor, endLive, select, setLive, setPlayhead } from '../../state/store';
import { trackPointer } from '../drag';
import { rowAt, type Row } from './layout';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What the drags need from the timeline. */
export interface TimelineView {
  rows: Row[];
  /** Mouse position inside the tracks, in pixels. */
  local(e: { clientX: number; clientY: number }): { x: number; y: number };
  /** Show the line at the time something snapped to (null: hide it). */
  showSnap(time: number | null): void;
  showBox(box: Box | null): void;
}

const hasModifier = (e: Press) => e.shiftKey || e.ctrlKey || e.metaKey;
const far = (ev: PointerEvent, e: Press) => Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) >= 4;
const seconds = (ev: PointerEvent, e: Press) => (ev.clientX - e.clientX) / editor.get().zoom;

/** Move the selection, starting from the clip that was grabbed. With Alt, leave it there and move copies. */
export function startMove(e: Press, grabbed: TimelineObject, view: TimelineView) {
  const { rows } = view;
  const before = editor.get().project;
  let ids = editor.get().selection.filter((id) => !findObject(before, id)!.track.locked);
  if (!ids.includes(grabbed.id)) return;

  let base = before;
  let grabbedId = grabbed.id;
  const rowIndex = (id: string) => rows.findIndex((r) => r.track.id === findObject(base, id)!.track.id);
  let started = false;
  let dt = 0;
  let trackOf: Record<string, string> = {};

  const start = (copy: boolean) => {
    started = true;
    if (!copy) return;
    const copies = duplicateInPlace(before, ids);
    base = copies.project;
    ids = ids.map((id) => copies.ids[id]);
    grabbedId = copies.ids[grabbedId];
    select(ids);
  };

  trackPointer(
    (ev) => {
      if (!started) {
        if (!far(ev, e)) return;
        start(ev.altKey || e.altKey);
      }
      const first = Math.min(...ids.map((id) => findObject(base, id)!.obj.start));
      dt = Math.max(-first, seconds(ev, e));
      const snap = snapBlock(grabbed.start + dt, grabbed.start + dt + grabbed.duration, new Set(ids));
      dt += snap.adjust;
      view.showSnap(snap.snapped);

      // up and down: only when every clip ends up on an unlocked track of its own kind
      const over = rowAt(rows, view.local(ev).y);
      const shift = over ? over.index - rowIndex(grabbedId) : 0;
      const fits = ids.every((id) => {
        const target = rows[rowIndex(id) + shift]?.track;
        return target && !target.locked && target.kind === findObject(base, id)!.track.kind;
      });
      trackOf = Object.fromEntries(ids.map((id) => [id, rows[rowIndex(id) + (fits ? shift : 0)].track.id]));
      setLive(base, (d) => moveObjects(d, ids, dt, trackOf, false));
    },
    () => {
      view.showSnap(null);
      if (!started) {
        if (!hasModifier(e) && ids.length > 1) select([grabbedId]); // a click on one of several: select just that one
        return;
      }
      setLive(base, (d) => moveObjects(d, ids, dt, trackOf, true));
      endLive(before);
    },
  );
}

function duplicateInPlace(p: Project, ids: string[]): { project: Project; ids: Record<string, string> } {
  const copyOf: Record<string, string> = {};
  const project = produce(p, (draft) => {
    const d = draft as Project;
    for (const id of ids) {
      const { obj, track } = findObject(d, id)!;
      const copy: TimelineObject = JSON.parse(JSON.stringify(obj));
      copy.id = copyOf[id] = newObjectId(d, copy);
      freshChildIds(d, copy);
      track.objects.push(copy);
    }
  });
  return { project, ids: copyOf };
}

/** Drag the left or right edge of a clip. It stops at its neighbours. */
export function startTrim(e: Press, { obj, track }: Found, side: 'l' | 'r', view: TimelineView) {
  const before = editor.get().project;
  const others = track.objects.filter((o) => o.id !== obj.id);
  const earliest = Math.max(0, ...others.map(end).filter((t) => t <= obj.start + 1e-6));
  const latest = Math.min(Infinity, ...others.map((o) => o.start).filter((t) => t >= end(obj) - 1e-6));
  trackPointer(
    (ev) => {
      const snap = snapTime((side === 'l' ? obj.start : end(obj)) + seconds(ev, e), new Set([obj.id]));
      view.showSnap(snap.snapped);
      setLive(before, (d) => {
        const o = findObject(d, obj.id)!.obj;
        if (side === 'l') trimStart(d, o, Math.max(snap.t, earliest));
        else trimEnd(d, o, Math.min(snap.t, latest));
      });
    },
    () => {
      view.showSnap(null);
      endLive(before);
    },
  );
}

/** Change which part of the source file a clip shows, without moving the clip. */
export function startSlip(e: Press, obj: TimelineObject) {
  if (!hasSourceTime(obj)) return;
  const before = editor.get().project;
  trackPointer(
    (ev) => setLive(before, (d) => slip(d, findObject(d, obj.id)!.obj, obj.in - seconds(ev, e) * obj.speed)),
    () => endLive(before),
  );
}

/** Draw a box around clips to select them. A plain click moves the playhead there. */
export function startBoxSelect(e: Press, view: TimelineView) {
  const from = view.local(e);
  const kept = hasModifier(e) ? editor.get().selection : [];
  let moved = false;
  select(kept);
  editor.set({ selectedLibrary: null });
  trackPointer(
    (ev) => {
      if (!moved && !far(ev, e)) return;
      moved = true;
      const to = view.local(ev);
      const box = { x0: Math.min(from.x, to.x), y0: Math.min(from.y, to.y), x1: Math.max(from.x, to.x), y1: Math.max(from.y, to.y) };
      view.showBox(box);
      const { zoom } = editor.get();
      const inside = view.rows
        .filter((r) => r.y + r.h >= box.y0 && r.y <= box.y1)
        .flatMap((r) => r.track.objects)
        .filter((o) => o.start * zoom < box.x1 && end(o) * zoom > box.x0);
      select([...new Set([...kept, ...inside.map((o) => o.id)])]);
    },
    (ev) => {
      view.showBox(null);
      if (moved) return;
      const row = rowAt(view.rows, from.y);
      if (row) editor.set({ selectedTrack: row.track.id });
      setPlayhead(snapTime(view.local(ev).x / editor.get().zoom).t);
    },
  );
}
