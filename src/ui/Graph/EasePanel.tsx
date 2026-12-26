// How the value travels into the selected keyframes: the ease, its settings, and a preview of the motion.
import { useEffect, useRef, type PointerEvent as Press } from 'react';
import type { Ease, EaseType, TimelineObject } from '../../format/schema';
import { easeProgress, getPath, isAnimated } from '../../format/values';
import { editObjects, useEditor } from '../../state/store';
import { trackPointer } from '../drag';
import { NumField } from '../Inspector/fields';
import { EASE_CHOICES, easeOfType, hasKey } from './keys';

export function EasePanel({ obj, path }: { obj: TimelineObject; path: string }) {
  const graphKeys = useEditor((s) => s.graphKeys);
  const value = getPath(obj, path);
  const keys = isAnimated(value) ? value.keyframes : [];
  const selected = keys.filter((k) => hasKey(graphKeys, k.t));
  const editable = selected.filter((k) => k !== keys[0]); // nothing moves into the first keyframe
  const key = editable[0];

  if (!key) {
    return (
      <div className="ease-panel">
        <div className="ease-head">Easing</div>
        <div className="hint" style={{ padding: '6px 12px' }}>
          {!keys.length
            ? 'Add at least two keyframes, then select one to choose how the motion arrives at it.'
            : selected.length
              ? 'This is the first keyframe, so nothing moves into it. Select a later keyframe to shape its curve.'
              : 'Click a ◆ in the graph to shape how the value travels into it, for example with overshoot or a spring.'}
        </div>
        <EaseGrid />
      </div>
    );
  }

  /** Set the ease of the selected keyframes, or of all of them. Edits with the same `setting` merge into one undo step. */
  const setEase = (ease: Ease, setting?: string, all = false) => {
    const times = editable.map((k) => k.t);
    editObjects(
      [obj.id],
      (o) => {
        const curve = getPath(o, path);
        if (isAnimated(curve)) for (const k of curve.keyframes.slice(1)) if (all || hasKey(times, k.t)) k.ease = { ...ease };
      },
      setting && `ease:${path}:${setting}`,
    );
  };
  const index = keys.indexOf(key);
  const seconds = key.t - keys[index - 1].t;
  const { ease } = key;
  return (
    <div className="ease-panel">
      <div className="ease-head">
        Ease into keyframe {index + 1}
        <span className="hint">
          {editable.length > 1 && `${editable.length} keyframes selected · `}
          {seconds.toFixed(2)}s move
        </span>
      </div>
      <BigCurve ease={ease} seconds={seconds} onChange={(e) => setEase(e, 'handles')} />
      <MotionPreview ease={ease} seconds={seconds} />
      <EaseGrid current={ease.type} onPick={(type) => setEase(easeOfType(type, ease))} />
      <div className="ease-params">
        <EaseSettings ease={ease} onChange={setEase} />
      </div>
      <div className="ease-foot">
        <button className="btn" onClick={() => setEase(ease, undefined, true)} title="Use this ease for every keyframe of this property">
          Apply to all keyframes
        </button>
      </div>
    </div>
  );
}

function EaseGrid({ current, onPick }: { current?: EaseType; onPick?: (type: EaseType) => void }) {
  return (
    <div className={`ease-grid ${onPick ? '' : 'disabled'}`}>
      {EASE_CHOICES.map(({ type, label, hint }) => (
        <button key={type} className={`ease-choice ${current === type ? 'on' : ''}`} title={hint} disabled={!onPick} onClick={() => onPick?.(type)}>
          <svg width="34" height="22" viewBox="-2 -4 38 30">
            <path d={curvePath(easeOfType(type), 1, 34, 22, -0.35, 1.35)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

function EaseSettings({ ease, onChange }: { ease: Ease; onChange: (ease: Ease, setting: string) => void }) {
  switch (ease.type) {
    case 'back':
      return <NumField label="Overshoot" value={ease.overshoot} def={1.7} min={0} max={10} step={0.05} slider={[0, 6]} precision={2} onChange={(overshoot) => onChange({ ...ease, overshoot }, 'overshoot')} />;
    case 'spring':
      return (
        <>
          <NumField label="Damping" value={ease.damping} def={0.35} min={0.01} max={1} step={0.01} slider={[0.03, 1]} precision={2} onChange={(damping) => onChange({ ...ease, damping }, 'damping')} />
          <NumField label="Frequency" value={ease.frequency} def={3} min={0.1} max={20} step={0.1} slider={[0.5, 10]} precision={1} unit="Hz" onChange={(frequency) => onChange({ ...ease, frequency }, 'frequency')} />
          <div className="hint">Low damping = more wobble. Frequency = wobbles per second.</div>
        </>
      );
    case 'bezier':
      return (
        <>
          <NumField label="Handle 1 x" value={ease.x1} min={0} max={1} step={0.01} precision={2} onChange={(x1) => onChange({ ...ease, x1 }, 'x1')} />
          <NumField label="Handle 1 y" value={ease.y1} min={-5} max={5} step={0.01} precision={2} onChange={(y1) => onChange({ ...ease, y1 }, 'y1')} />
          <NumField label="Handle 2 x" value={ease.x2} min={0} max={1} step={0.01} precision={2} onChange={(x2) => onChange({ ...ease, x2 }, 'x2')} />
          <NumField label="Handle 2 y" value={ease.y2} min={-5} max={5} step={0.01} precision={2} onChange={(y2) => onChange({ ...ease, y2 }, 'y2')} />
        </>
      );
    default:
      return null;
  }
}

// ----------------------------------------------------------------------------- previews
/** How far the motion is (0 to 1) at `u` (0 to 1) of its time. 'smooth' depends on the keyframes around it, so its preview is only an example. */
const progress = (ease: Ease, u: number, seconds: number) => (ease.type === 'smooth' ? u * u * (3 - 2 * u) : easeProgress(ease, u, seconds));

/** The curve of an ease as an SVG path in a `w` × `h` box that shows progress `low` to `high`. */
function curvePath(ease: Ease, seconds: number, w: number, h: number, low: number, high: number, steps = 80) {
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    return `${(u * w).toFixed(1)},${(h - ((progress(ease, u, seconds) - low) / (high - low)) * h).toFixed(1)}`;
  });
  return `M${points.join('L')}`;
}

const W = 240;
const H = 150;
const MARGIN = 10;

function BigCurve({ ease, seconds, onChange }: { ease: Ease; seconds: number; onChange: (e: Ease) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const samples = Array.from({ length: 121 }, (_, i) => progress(ease, i / 120, seconds));
  if (ease.type === 'bezier') samples.push(ease.y1, ease.y2);
  const lowest = Math.min(0, ...samples);
  const highest = Math.max(1, ...samples);
  const room = (highest - lowest) * 0.1 + 0.05;
  const low = lowest - room;
  const high = highest + room;
  const x = (u: number) => u * W;
  const y = (v: number) => H - ((v - low) / (high - low)) * H;

  const dragHandle = (which: 1 | 2) => (e: Press) => {
    if (ease.type !== 'bezier') return;
    e.stopPropagation();
    const r = ref.current!.getBoundingClientRect();
    const hundredths = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)) * 100) / 100;
    trackPointer((ev) => {
      const u = hundredths((ev.clientX - r.left - MARGIN) / W, 0, 1);
      const v = hundredths(low + (1 - (ev.clientY - r.top - MARGIN) / H) * (high - low), -5, 5);
      onChange(which === 1 ? { ...ease, x1: u, y1: v } : { ...ease, x2: u, y2: v });
    });
  };

  return (
    <svg ref={ref} className="ease-big" width={W + 2 * MARGIN} height={H + 2 * MARGIN} viewBox={`${-MARGIN} ${-MARGIN} ${W + 2 * MARGIN} ${H + 2 * MARGIN}`}>
      <rect x={0} y={0} width={W} height={H} className="eb-frame" />
      {[
        { v: 0, label: 'start' },
        { v: 1, label: 'target' },
      ].map(({ v, label }) => (
        <g key={label}>
          <line x1={0} x2={W} y1={y(v)} y2={y(v)} className="eb-ref" />
          <text x={4} y={y(v) - 4} className="eb-label">
            {label}
          </text>
        </g>
      ))}
      {ease.type === 'bezier' && (
        <>
          <line x1={x(0)} y1={y(0)} x2={x(ease.x1)} y2={y(ease.y1)} className="eb-handle-line" />
          <line x1={x(1)} y1={y(1)} x2={x(ease.x2)} y2={y(ease.y2)} className="eb-handle-line" />
        </>
      )}
      <path d={curvePath(ease, seconds, W, H, low, high, 160)} className="eb-curve" />
      {ease.type === 'bezier' && (
        <>
          <circle cx={x(ease.x1)} cy={y(ease.y1)} r={6} className="eb-handle" onPointerDown={dragHandle(1)} />
          <circle cx={x(ease.x2)} cy={y(ease.y2)} r={6} className="eb-handle" onPointerDown={dragHandle(2)} />
        </>
      )}
    </svg>
  );
}

/** A ball that moves with the ease, over and over, to show how the motion feels. */
function MotionPreview({ ease, seconds }: { ease: Ease; seconds: number }) {
  const ball = useRef<HTMLDivElement>(null);
  const latest = useRef(ease);
  latest.current = ease;
  useEffect(() => {
    const move = Math.min(3, Math.max(0.35, seconds));
    const pause = 0.7;
    const start = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const t = ((now - start) / 1000) % (move + pause);
      const p = progress(latest.current, Math.min(1, t / move), seconds);
      if (ball.current) ball.current.style.left = `calc(${12 + p * 76}% - 7px)`;
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [seconds]);
  return (
    <div className="feel" title="Live preview of the motion">
      <span className="mark" style={{ left: '12%' }} />
      <span className="mark target" style={{ left: '88%' }} />
      <div className="ball" ref={ball} />
    </div>
  );
}
