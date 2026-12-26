// The numbers behind the curve view: which part of the curve is visible, and where it lands on the screen.
import type { Animatable } from '../../format/schema';
import { isAnimated, valueAt, type AnimProp } from '../../format/values';

/** Room around the curve in pixels, for the labels. */
export const PAD = { left: 58, right: 18, top: 24, bottom: 22 };

/** The visible part of the curve: times (inside the object) and values. */
export interface CurveRange {
  t0: number;
  t1: number;
  v0: number;
  v1: number;
}

/** A range that shows the whole object and the whole curve, with some room around it. */
export function curveRange(value: Animatable, duration: number, prop: AnimProp): CurveRange {
  const keys = isAnimated(value) ? value.keyframes : [];
  const first = Math.min(0, keys[0]?.t ?? 0);
  const last = Math.max(duration, keys.at(-1)?.t ?? 0);
  const margin = (last - first || 1) * 0.03;
  const t0 = first - margin;
  const t1 = last + margin;

  // eases overshoot, so sample the curve too: the keyframes alone don't give its highest point
  const samples = Array.from({ length: 241 }, (_, i) => valueAt(value, t0 + ((t1 - t0) * i) / 240));
  const values = [...samples, ...keys.map((k) => k.v)];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const flat = high - low < 1e-9;
  const room = flat ? Math.max(Math.abs(high) * 0.25, prop.step * 20, prop.max === undefined ? 1 : prop.max * 0.25) : (high - low) * 0.14;
  return { t0, t1, v0: low - room, v1: high + room };
}

/** Converts between the curve's times and values and pixels of a `w` × `h` view. */
export function curveScale({ t0, t1, v0, v1 }: CurveRange, w: number, h: number) {
  const pxPerSecond = (w - PAD.left - PAD.right) / (t1 - t0);
  const pxPerUnit = (h - PAD.top - PAD.bottom) / (v1 - v0);
  return {
    pxPerSecond,
    pxPerUnit,
    x: (t: number) => PAD.left + (t - t0) * pxPerSecond,
    y: (v: number) => h - PAD.bottom - (v - v0) * pxPerUnit,
    time: (x: number) => t0 + (x - PAD.left) / pxPerSecond,
    value: (y: number) => v0 + (h - PAD.bottom - y) / pxPerUnit,
  };
}

/** Round grid positions (steps of 1, 2 or 5) between `from` and `to`, about `count` of them. */
export function gridLines(from: number, to: number, count: number): { step: number; at: number[] } {
  const rough = (to - from) / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(rough));
  const lead = rough / power;
  const step = (lead < 1.5 ? 1 : lead < 3 ? 2 : lead < 7 ? 5 : 10) * power;
  const at: number[] = [];
  for (let i = Math.ceil(from / step); i * step <= to; i++) at.push(i * step);
  return { step, at };
}
