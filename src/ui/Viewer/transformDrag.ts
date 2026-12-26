// Changing an object's transform by dragging it, or one of the handles of its selection box, in the viewer.
// The same handles work in two ways:
//   startEdit    changes the project. One undo step per drag.
//   startPerform records the movement while the video plays (● Rec), every frame of it.
import type { PointerEvent as Press } from 'react';
import { effectiveTransform } from '../../engine/compositor';
import { liveValue, recordInput } from '../../engine/recorder';
import { isVisual } from '../../format/schema';
import { setValueAt, shiftValue } from '../../format/values';
import { findObject } from '../../format/timeline';
import { editor, endLive, setLive } from '../../state/store';
import { trackPointer } from '../drag';

export type Handle = 'move' | 'scale' | 'rotate' | 'stretchX' | 'stretchY';

const CHANNELS = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation'] as const;
type Channel = (typeof CHANNELS)[number];
type Values = Record<Channel, number>;

/** Decimals kept for each value. Recordings keep one more, so slow movements stay smooth. */
const DECIMALS: Values = { x: 1, y: 1, scale: 3, scaleX: 3, scaleY: 3, rotation: 1 };
const round = (v: number, decimals: number) => Number(v.toFixed(decimals));

/**
 * What a drag of `handle` means, as a function from the mouse to the values it changes. `from` is the transform at the
 * start. Corners scale width and height on their own (Shift: together); Shift also keeps a move on one axis and rotates
 * in steps of 15°.
 */
export function dragToValues(handle: Handle, press: Press, from: Values, snapToCenter = false): (ev: PointerEvent) => Partial<Values> {
  const { width, height } = editor.get().project.project;
  const canvas = document.querySelector('.viewer-stage canvas')!.getBoundingClientRect();
  const k = width / canvas.width; // project pixels per screen pixel
  const cx = canvas.left + (width / 2 + from.x) / k;
  const cy = canvas.top + (height / 2 + from.y) / k;
  const turn = (-from.rotation * Math.PI) / 180;
  /** Mouse position from the object's centre: its distance, its angle, and along the object's own (rotated) axes. */
  const polar = (e: { clientX: number; clientY: number }) => {
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    return {
      distance: Math.hypot(dx, dy) || 1,
      angle: (Math.atan2(dy, dx) * 180) / Math.PI,
      alongX: Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)) || 1,
      alongY: Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn)) || 1,
    };
  };
  const start = polar(press);
  const atLeast = (v: number) => Math.max(0.01, v);

  return (ev) => {
    const now = polar(ev);
    const scaleX = atLeast(from.scaleX * (now.alongX / start.alongX));
    const scaleY = atLeast(from.scaleY * (now.alongY / start.alongY));
    switch (handle) {
      case 'move': {
        const dx = (ev.clientX - press.clientX) * k;
        const dy = (ev.clientY - press.clientY) * k;
        const sideways = Math.abs(dx) > Math.abs(dy);
        const x = ev.shiftKey && !sideways ? from.x : from.x + dx;
        const y = ev.shiftKey && sideways ? from.y : from.y + dy;
        const snap = (v: number) => (snapToCenter && Math.abs(v) < 8 * k ? 0 : v);
        return { x: snap(x), y: snap(y) };
      }
      case 'scale':
        return ev.shiftKey ? { scale: atLeast(from.scale * (now.distance / start.distance)) } : { scaleX, scaleY };
      case 'stretchX':
        return { scaleX };
      case 'stretchY':
        return { scaleY };
      case 'rotate': {
        const rotation = from.rotation + now.angle - start.angle;
        return { rotation: ev.shiftKey ? Math.round(rotation / 15) * 15 : rotation };
      }
    }
  };
}

const entries = (values: Partial<Values>) => Object.entries(values) as [Channel, number][];

/**
 * Drag to edit. An animated object changes as a whole: every keyframe shifts, so the motion keeps its shape. With Alt,
 * only this moment changes (a keyframe at the playhead). Moving takes every selected object along.
 */
export function startEdit(e: Press, id: string, handle: Handle) {
  const { project: before, selection, playhead } = editor.get();
  const found = findObject(before, id);
  if (!found || !isVisual(found.obj) || found.track.locked) return;
  const localT = playhead - found.obj.start;
  const from = effectiveTransform(found.obj, localT);
  const valuesAt = dragToValues(handle, e, from, selection.length <= 1);
  const others = handle === 'move' ? selection.filter((x) => x !== id && !findObject(before, x)?.track.locked) : [];
  let moved = false;

  trackPointer(
    (ev) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 2) return;
      moved = true;
      const values = entries(valuesAt(ev)).map(([channel, v]) => [channel, round(v, DECIMALS[channel])] as const);
      setLive(before, (d) => {
        if (ev.altKey) {
          const { obj } = findObject(d, id)!;
          for (const [channel, v] of values) setValueAt(obj, `transform.${channel}`, v, localT);
          return;
        }
        for (const target of [id, ...others]) {
          const obj = findObject(d, target)?.obj;
          if (!obj || !isVisual(obj)) continue;
          for (const [channel, v] of values) {
            const scales = channel.startsWith('scale');
            shiftValue(obj, `transform.${channel}`, scales ? { mul: from[channel] ? v / from[channel] : 1 } : { add: v - from[channel] });
          }
        }
      });
    },
    () => endLive(before),
  );
}

const record = (values: Partial<Values>) => recordInput(Object.fromEntries(entries(values).map(([c, v]) => [`transform.${c}`, round(v, DECIMALS[c] + 1)])));

/** Drag a handle while recording. Touching it already starts recording what it changes. */
export function startPerform(e: Press, handle: Handle) {
  e.preventDefault();
  const from = Object.fromEntries(CHANNELS.map((c) => [c, liveValue(`transform.${c}`)])) as Values;
  const valuesAt = dragToValues(handle, e, from);
  record(valuesAt(e.nativeEvent));
  trackPointer((ev) => record(valuesAt(ev)));
}

/** Drag anywhere in the viewer while recording: the left button moves, the right button scales, both together do both. */
export function startFreePerform(e: Press) {
  e.preventDefault();
  const { width } = editor.get().project.project;
  const k = width / document.querySelector('.viewer-stage canvas')!.clientWidth;
  let last: { clientX: number; clientY: number } = e;
  const perform = (ev: PointerEvent) => {
    const dx = ev.clientX - last.clientX;
    const dy = ev.clientY - last.clientY;
    last = ev;
    if (ev.buttons & 1) record({ x: liveValue('transform.x') + dx * k, y: liveValue('transform.y') + dy * k });
    if (ev.buttons & 2) record({ scale: Math.max(0.01, liveValue('transform.scale') * Math.exp((dx - dy) / 220)) }); // up or right = bigger
  };
  perform(e.nativeEvent);
  const release = (ev: PointerEvent) => {
    if (ev.buttons) return; // the other button is still held
    window.removeEventListener('pointermove', perform);
    window.removeEventListener('pointerup', release);
  };
  window.addEventListener('pointermove', perform);
  window.addEventListener('pointerup', release);
}
