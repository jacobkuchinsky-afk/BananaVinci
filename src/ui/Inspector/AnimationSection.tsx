import { isVisual, MOTION_CHANNELS, type AnimValue, type TimelineObject } from '../../format/schema';
import { pathEnd } from '../../format/recording';
import { animatableProps, getPath, isAnimated } from '../../format/values';
import { editObjects, editor } from '../../state/store';
import { useSlowPlayhead } from '../hooks';
import { Icon } from '../icons';
import { RecordButton } from '../Viewer/controls';
import { Section } from './fields';

/** What is animated on this object: its keyframed properties and its recorded motion paths. */
export function AnimationSection({ o }: { o: TimelineObject }) {
  const localT = useSlowPlayhead() - o.start;
  const visual = isVisual(o);
  const paths = (visual && o.motion) || [];
  const animated = animatableProps(o).filter((p) => isAnimated(getPath(o, p.path)));
  const removePath = (i: number) =>
    editObjects([o.id], (x) => {
      if (!isVisual(x) || !x.motion) return;
      x.motion.splice(i, 1);
      if (!x.motion.length) delete x.motion;
    });
  return (
    <Section title="Animation">
      <div className="anim-list">
        {paths.map((m, i) => (
          <div key={i} className="anim-row recorded" title="Recorded motion: the object follows this path exactly. Drag the object in the viewer to move the whole path.">
            <span className="rec-dot" style={{ width: 7, height: 7 }} />
            <span className="name">Recorded path</span>
            <span className="meta">
              {(o.start + m.start).toFixed(2)}–{(o.start + pathEnd(m)).toFixed(2)}s · {MOTION_CHANNELS.filter((c) => m[c]).join(' ')}
            </span>
            <button className="icon-btn sm" title="Delete this recorded path" onClick={() => removePath(i)}>
              <Icon name="trash" size={11} />
            </button>
          </div>
        ))}
        {animated.map((p) => {
          const { keyframes, recorded } = getPath(o, p.path) as AnimValue;
          return (
            <button key={p.path} className={`anim-row ${recorded ? 'recorded' : ''}`} onClick={() => editor.set({ bottomTab: 'graph', graphPath: p.path, graphKeys: [] })} title="Open in the Animation tab">
              <span className="kf-glyph">◆</span>
              <span className="name">{p.label}</span>
              <span className="meta">
                {keyframes.length} {keyframes.length === 1 ? 'key' : 'keys'}
                {recorded && ' · recorded'}
              </span>
            </button>
          );
        })}
      </div>
      {!animated.length && !paths.length && (
        <div className="hint">
          Not animated yet. Click a <span className="kf-glyph">◆</span> next to any property below to add a keyframe at the playhead ({localT.toFixed(2)}s into this clip)
          {visual ? ', or record motion live.' : '.'}
        </div>
      )}
      <div className="row" style={{ gap: 6, marginTop: 4 }}>
        <button className="btn" onClick={() => editor.set({ bottomTab: 'graph' })}>
          <span className="kf-glyph">◆</span> Curves &amp; easing
        </button>
        {visual && <RecordButton label="Record motion" />}
      </div>
    </Section>
  );
}
