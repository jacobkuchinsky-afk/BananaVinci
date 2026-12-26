import type { Animatable, TimelineObject } from '../../format/schema';
import { defaultsFor } from '../../format/schema';
import { clearAnimation, getPath, isAnimated, keyIndexAt, setPath, setValueAt, toggleKeyframe, valueAt } from '../../format/values';
import { editObjects, editor, setPlayhead } from '../../state/store';
import { openContextMenu } from '../Menu';
import { KeyButton } from './fields';

export type FieldBinding = ReturnType<typeof bindFields>;

/**
 * Connects Inspector fields to properties of the selected objects. Spread the result into a field:
 *
 *   <ColorField label="Color" {...plain('color')} />
 *   <NumField label="Size" min={1} {...animated('size', 1)} />
 *
 * `o` is the object whose values are shown; an edit changes every object in `ids`. A property is named by its path in
 * the .banana file, such as 'outline.width'.
 */
export function bindFields(o: TimelineObject, ids: string[], playhead: number) {
  const defaults = defaultsFor(o.type);
  const localT = playhead - o.start;
  const now = (path: string) => valueAt(getPath(o, path) as Animatable, localT);

  /** Edit `path` in every object that has it (the second effect of one object may not exist in another). */
  const edit = (paths: string[], fn: (obj: TimelineObject, path: string, localT: number) => void, key?: string) =>
    editObjects(
      ids,
      (obj) => {
        for (const path of paths) {
          const parent = path.slice(0, Math.max(0, path.lastIndexOf('.')));
          if (!parent || getPath(obj, parent) !== undefined) fn(obj, path, playhead - obj.start);
        }
      },
      key,
    );
  /** Sets the value, or a keyframe at the playhead when the property is animated. */
  const setNow = (path: string, min = -Infinity) => (v: number) => edit([path], (obj, p, t) => setValueAt(obj, p, Math.max(min, v), t), path);

  /** The keyframe diamond for one or two properties. */
  const diamond = (...paths: string[]) => {
    const shown = getPath(o, paths[0]) as Animatable;
    const animatedNow = isAnimated(shown);
    const onKey = animatedNow && keyIndexAt(shown, localT) >= 0;
    const toggle = () => edit(paths, toggleKeyframe);
    const times = paths.map((p) => getPath(o, p) as Animatable).flatMap((a) => (isAnimated(a) ? a.keyframes.map((k) => k.t) : []));
    const previous = Math.max(...times.filter((t) => t < localT - 1e-4));
    const next = Math.min(...times.filter((t) => t > localT + 1e-4));
    return (
      <KeyButton
        state={onKey ? 'onKey' : animatedNow ? 'animated' : 'none'}
        recorded={animatedNow && shown.recorded}
        onClick={toggle}
        onContextMenu={(e) =>
          openContextMenu(e, [
            { label: onKey ? 'Remove keyframe here' : 'Add keyframe here', onClick: toggle },
            { label: 'Previous keyframe', disabled: !Number.isFinite(previous), onClick: () => setPlayhead(o.start + previous) },
            { label: 'Next keyframe', disabled: !Number.isFinite(next), onClick: () => setPlayhead(o.start + next) },
            '-',
            { label: 'Open in the Animation tab', disabled: !animatedNow, onClick: () => editor.set({ bottomTab: 'graph', graphPath: paths[0], graphKeys: [] }) },
            { label: 'Remove animation (keep current value)', disabled: !animatedNow, onClick: () => edit(paths, clearAnimation) },
          ])
        }
      />
    );
  };

  return {
    /** A property that can't be animated. */
    plain: (path: string) => ({
      value: getPath(o, path),
      def: getPath(defaults, path),
      onChange: (v: unknown) => edit([path], (obj, p) => setPath(obj, p, v), path),
    }),
    /** A number that can be animated. `min` is the lowest value it can be set to. */
    animated: (path: string, min?: number) => ({ value: now(path), def: getPath(defaults, path) as number | undefined, onChange: setNow(path, min), kf: diamond(path) }),
    /** Two such numbers side by side, for a PairField. */
    pair: (a: string, b: string, min?: number) => ({
      a: now(a),
      b: now(b),
      onA: setNow(a, min),
      onB: setNow(b, min),
      def: [getPath(defaults, a), getPath(defaults, b)] as [number, number],
      kf: diamond(a, b),
    }),
  };
}
