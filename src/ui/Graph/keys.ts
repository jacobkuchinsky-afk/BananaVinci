// Edits to the keyframes that are selected in the graph. A keyframe is known by its time inside the object.
import type { Ease, EaseType } from '../../format/schema';
import { getPath, isAnimated, setPath, valueAt, KEY_EPS } from '../../format/values';
import { editObjects, editor } from '../../state/store';

export const hasKey = (times: number[], t: number) => times.some((x) => Math.abs(x - t) < KEY_EPS);

/** Delete the selected keyframes of the shown curve. Returns false if there was nothing to delete. */
export function deleteGraphKeys(): boolean {
  const { selection, graphKeys, graphPath, playhead } = editor.get();
  if (selection.length !== 1 || !graphKeys.length) return false;
  editObjects(selection, (o) => {
    const curve = getPath(o, graphPath);
    if (!isAnimated(curve)) return;
    const keep = curve.keyframes.filter((k) => !hasKey(graphKeys, k.t));
    if (keep.length) curve.keyframes = keep;
    else setPath(o, graphPath, valueAt(curve, playhead - o.start)); // the last one is gone: keep the value it shows now
  });
  editor.set({ graphKeys: [] });
  return true;
}

export const EASE_CHOICES: { type: EaseType; label: string; hint: string }[] = [
  { type: 'linear', label: 'Linear', hint: 'Constant speed' },
  { type: 'easeInOut', label: 'Ease In-Out', hint: 'Slow start and end' },
  { type: 'easeOut', label: 'Ease Out', hint: 'Fast start, gentle landing' },
  { type: 'easeIn', label: 'Ease In', hint: 'Gentle start, fast finish' },
  { type: 'back', label: 'Overshoot', hint: 'Goes past the target, then settles back' },
  { type: 'spring', label: 'Spring', hint: 'Bouncy damped spring' },
  { type: 'bounce', label: 'Bounce', hint: 'Drops and bounces like a ball' },
  { type: 'smooth', label: 'Smooth', hint: 'Flows through neighbouring keyframes (used by recordings)' },
  { type: 'hold', label: 'Hold', hint: 'Jumps at the keyframe (no motion)' },
  { type: 'bezier', label: 'Custom', hint: 'Your own curve: drag the handles' },
];

/** A fresh ease of `type`, keeping the settings of `prev` when it is the same type. */
export function easeOfType(type: EaseType, prev?: Ease): Ease {
  if (prev?.type === type) return prev;
  switch (type) {
    case 'back':
      return { type, overshoot: 1.7 };
    case 'spring':
      return { type, damping: 0.35, frequency: 3 };
    case 'bezier':
      return { type, x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 };
    default:
      return { type };
  }
}

/** Give the keyframes at `times` of the shown curve another ease. */
export function setKeysEase(times: number[], type: EaseType) {
  const { selection, graphPath } = editor.get();
  editObjects(selection, (o) => {
    const curve = getPath(o, graphPath);
    if (isAnimated(curve)) for (const k of curve.keyframes) if (hasKey(times, k.t)) k.ease = easeOfType(type, k.ease);
  });
}
