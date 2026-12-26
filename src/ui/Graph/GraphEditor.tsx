// The Animation tab: the properties of the selected object, the curve of one of them, and the ease of the keyframes
// selected on it. The curve shown is `graphPath` in the store, the selected keyframes are `graphKeys` (their times).
import type { Animatable, Project, TimelineObject } from '../../format/schema';
import { findObject } from '../../format/timeline';
import { animatableProps, animatedPaths, getPath, isAnimated, keyIndexAt, toggleKeyframe, valueAt, type AnimProp } from '../../format/values';
import { editObjects, editor, useEditor } from '../../state/store';
import { useSlowPlayhead } from '../hooks';
import { KeyButton } from '../Inspector/fields';
import { CurveView, formatValue } from './CurveView';
import { EasePanel } from './EasePanel';

export function GraphEditor() {
  const selection = useEditor((s) => s.selection);
  const project = useEditor((s) => s.project);
  const graphPath = useEditor((s) => s.graphPath);
  const obj = selection.length === 1 ? findObject(project, selection[0])?.obj : undefined;
  if (!obj) return <AnimationHome project={project} />;

  const props = animatableProps(obj);
  const prop = props.find((p) => p.path === graphPath) ?? props.find((p) => p.path === animatedPaths(obj)[0]) ?? props[0];
  return (
    <div className="graph">
      <PropList obj={obj} props={props} shown={prop.path} />
      <CurveView obj={obj} prop={prop} fps={project.project.fps} />
      <EasePanel obj={obj} path={prop.path} />
    </div>
  );
}

function PropList({ obj, props, shown }: { obj: TimelineObject; props: AnimProp[]; shown: string }) {
  const localT = useSlowPlayhead() - obj.start;
  return (
    <div className="graph-props">
      <div className="graph-props-head">{obj.id}</div>
      {props.map((p) => {
        const value = getPath(obj, p.path) as Animatable;
        const animated = isAnimated(value);
        const state = !animated ? 'none' : keyIndexAt(value, localT) >= 0 ? 'onKey' : 'animated';
        const show = () => editor.set({ graphPath: p.path, graphKeys: [] });
        return (
          <div key={p.path} className={`graph-prop ${p.path === shown ? 'active' : ''} ${animated ? 'animated' : ''}`} onClick={show}>
            <KeyButton state={state} recorded={animated && value.recorded} onClick={() => editObjects([obj.id], (o) => toggleKeyframe(o, p.path, localT))} />
            <span className="name">{p.label}</span>
            <span className="val">
              {formatValue(valueAt(value, localT), p)}
              {animated && <span className="count">{value.keyframes.length}◆</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Shown when no object is selected: how animating works, and everything that is animated. */
function AnimationHome({ project }: { project: Project }) {
  const animated = project.tracks.flatMap((t) => t.objects.map((o) => ({ id: o.id, paths: animatedPaths(o) }))).filter((x) => x.paths.length);
  return (
    <div className="anim-home">
      <div className="anim-how">
        <div className="big">
          <span className="kf-glyph">◆</span> Animation
        </div>
        <ol>
          <li>
            <b>Select an object</b> on the timeline or in the viewer.
          </li>
          <li>
            <b>Keyframes:</b> move the playhead, click the <span className="kf-glyph">◆</span> next to a property in the Inspector, then change the value at another time.
          </li>
          <li>
            <b>Easing:</b> come back here, click a keyframe on the curve, and pick Overshoot, Spring, Bounce… (tweak damping and overshoot with the sliders).
          </li>
          <li>
            <b>Record:</b> press <span className="rec-inline">● Rec</span> above the viewer (or <kbd className="k">R</kbd>) and drag the object while it plays.
          </li>
        </ol>
      </div>
      <div className="anim-objects">
        <div className="lib-section">Animated objects · {animated.length}</div>
        {!animated.length && (
          <div className="hint" style={{ padding: '4px 10px' }}>
            Nothing is animated yet.
          </div>
        )}
        {animated.map(({ id, paths }) => (
          <button key={id} className="anim-row" onClick={() => editor.set({ selection: [id], graphPath: paths[0], graphKeys: [] })}>
            <span className="kf-glyph">◆</span>
            <span className="name">{id}</span>
            <span className="meta">{paths.map((p) => p.replace('transform.', '')).join(', ')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
