// The curve of one property over the time of its object, with a ◆ for every keyframe.
import { useMemo, useRef, useState, type MouseEvent, type PointerEvent as Press } from 'react';
import type { Animatable, Keyframe, TimelineObject } from '../../format/schema';
import { getPath, isAnimated, KEY_EPS, setPath, upsertKeyframe, valueAt, type AnimProp } from '../../format/values';
import { findObject } from '../../format/timeline';
import { editObjects, editor, endLive, setLive, setPlayhead, useEditor } from '../../state/store';
import { trackPointer } from '../drag';
import { useSize, useSlowPlayhead } from '../hooks';
import { openContextMenu } from '../Menu';
import { curveRange, curveScale, gridLines, PAD, type CurveRange } from './curveMath';
import { deleteGraphKeys, EASE_CHOICES, hasKey, setKeysEase } from './keys';

const decimals = (step: number) => (step < 0.1 ? 2 : step < 1 ? 1 : 0);

export function formatValue(v: number, { step, unit }: AnimProp) {
  return `${v.toFixed(decimals(step))}${unit && unit !== 'px' ? unit : ''}`;
}

export function CurveView({ obj, prop, fps }: { obj: TimelineObject; prop: AnimProp; fps: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useSize(ref);
  const localT = useSlowPlayhead() - obj.start;
  const selectedKeys = useEditor((s) => s.graphKeys);
  /** While keyframes are dragged the view keeps the range it had, so that it doesn't move under the mouse. */
  const [drag, setDrag] = useState<{ range: CurveRange; tip?: { x: number; y: number; text: string } } | null>(null);

  const value = getPath(obj, prop.path) as Animatable;
  const animated = isAnimated(value);
  const keys = animated ? value.keyframes : [];
  const fullRange = useMemo(() => curveRange(value, obj.duration, prop), [value, obj.duration, prop]);
  const range = drag?.range ?? fullRange;
  const w = Math.max(50, size.w);
  const h = Math.max(50, size.h);
  const scale = curveScale(range, w, h);
  const bottom = h - PAD.bottom;

  /** The curve between two x positions, as an SVG path. */
  const path = (from: number, to: number) => {
    const points: string[] = [];
    for (let x = from; x <= to; x += 2) points.push(`${x.toFixed(1)},${scale.y(valueAt(value, scale.time(x))).toFixed(1)}`);
    return points.length ? `M${points.join('L')}` : '';
  };
  const local = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toFrame = (t: number) => Math.round(t * fps) / fps;
  const inLimits = (v: number) => Math.min(prop.max ?? Infinity, Math.max(prop.min ?? -Infinity, v));

  // ----------------------------------------------------------------------------- mouse
  const pressKey = (e: Press, key: Keyframe) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const { project: before, graphKeys } = editor.get();
    const wasSelected = hasKey(graphKeys, key.t);
    const toggle = e.shiftKey || e.ctrlKey || e.metaKey;
    const dragged = !toggle ? (wasSelected ? graphKeys : [key.t]) : wasSelected ? graphKeys.filter((t) => Math.abs(t - key.t) >= KEY_EPS) : [...graphKeys, key.t];
    editor.set({ graphKeys: dragged });
    if (toggle && wasSelected) return;

    let moved = false;
    trackPointer(
      (ev) => {
        let dx = ev.clientX - e.clientX;
        let dy = ev.clientY - e.clientY;
        if (!moved && Math.hypot(dx, dy) < 3) return;
        moved = true;
        if (ev.shiftKey && Math.abs(dx) > Math.abs(dy)) dy = 0;
        else if (ev.shiftKey) dx = 0;
        const t = key.t + dx / scale.pxPerSecond;
        const dt = (ev.ctrlKey ? t : toFrame(t)) - key.t;
        const dv = -dy / scale.pxPerUnit;
        const landing = dragged.map((x) => x + dt);
        setLive(before, (d) => {
          const curve = getPath(findObject(d, obj.id)!.obj, prop.path);
          if (!isAnimated(curve)) return;
          const moving = curve.keyframes.filter((k) => hasKey(dragged, k.t));
          for (const k of moving) {
            k.t += dt;
            k.v = inLimits(k.v + dv);
          }
          // a dragged keyframe replaces one that it lands on
          curve.keyframes = curve.keyframes.filter((k) => moving.includes(k) || !hasKey(landing, k.t)).sort((a, b) => a.t - b.t);
        });
        editor.set({ graphKeys: landing });
        setDrag({ range, tip: { ...local(ev), text: `${(obj.start + key.t + dt).toFixed(2)}s  ·  ${formatValue(inLimits(key.v + dv), prop)}` } });
      },
      () => {
        setDrag(null);
        if (moved) endLive(before);
        else setPlayhead(obj.start + key.t);
      },
    );
  };

  const pressBackground = (e: Press) => {
    if (e.button !== 0) return;
    editor.set({ graphKeys: [] });
    const scrub = (ev: { clientX: number; clientY: number }) => setPlayhead(obj.start + Math.max(0, Math.min(obj.duration, scale.time(local(ev).x))));
    scrub(e);
    trackPointer(scrub);
  };

  const addKey = (e: MouseEvent) => {
    const { x, y } = local(e);
    const t = toFrame(scale.time(x));
    const v = inLimits(scale.value(y));
    editObjects([obj.id], (o) => {
      const curve = getPath(o, prop.path);
      if (isAnimated(curve)) upsertKeyframe(curve, t, v);
      else setPath(o, prop.path, { keyframes: [{ t, v, ease: { type: 'easeInOut' } }] });
    });
    editor.set({ graphKeys: [t] });
  };

  const keyMenu = (e: MouseEvent, key: Keyframe) => {
    const { graphKeys } = editor.get();
    const times = hasKey(graphKeys, key.t) ? graphKeys : [key.t];
    editor.set({ graphKeys: times });
    openContextMenu(e, [
      ...EASE_CHOICES.map((c) => ({ label: `Ease in: ${c.label}`, onClick: () => setKeysEase(times, c.type) })),
      '-',
      { label: 'Go to keyframe', onClick: () => setPlayhead(obj.start + key.t) },
      { label: 'Delete keyframe', onClick: deleteGraphKeys },
    ]);
  };

  // ----------------------------------------------------------------------------- drawing
  const valueGrid = gridLines(range.v0, range.v1, h / 50);
  const timeGrid = gridLines(range.t0, range.t1, w / 90);
  const outside = (from: number, to: number) => <rect x={scale.x(from)} y={PAD.top} width={Math.max(0, scale.x(to) - scale.x(from))} height={bottom - PAD.top} className="g-out" />;
  return (
    <div className="graph-main" ref={ref} onDoubleClick={addKey}>
      <svg width={w} height={h} onPointerDown={pressBackground}>
        {outside(range.t0, 0)}
        {outside(obj.duration, range.t1)}
        {valueGrid.at.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={w - PAD.right} y1={scale.y(v)} y2={scale.y(v)} className="g-grid" />
            <text x={PAD.left - 8} y={scale.y(v) + 4} className="g-label" textAnchor="end">
              {v.toFixed(decimals(valueGrid.step))}
            </text>
          </g>
        ))}
        {timeGrid.at.map((t) => (
          <g key={t}>
            <line x1={scale.x(t)} x2={scale.x(t)} y1={PAD.top} y2={bottom} className="g-grid" />
            <text x={scale.x(t) + 3} y={PAD.top - 8} className="g-label">
              {(obj.start + t).toFixed(timeGrid.step < 0.1 ? 2 : 1)}s
            </text>
          </g>
        ))}
        <path d={path(PAD.left, w - PAD.right)} className={`g-curve ${animated ? '' : 'static'} ${animated && value.recorded ? 'recorded' : ''}`} />
        {keys.map((k, i) => i > 0 && hasKey(selectedKeys, k.t) && <path key={i} d={path(scale.x(keys[i - 1].t), scale.x(k.t))} className="g-curve hl" />)}
        <line x1={scale.x(localT)} x2={scale.x(localT)} y1={PAD.top - 4} y2={bottom} className="g-playhead" />
        {keys.map((k, i) => (
          <g key={i} transform={`translate(${scale.x(k.t)},${scale.y(k.v)})`} className={`g-key ${hasKey(selectedKeys, k.t) ? 'sel' : ''}`} onPointerDown={(e) => pressKey(e, k)} onContextMenu={(e) => keyMenu(e, k)}>
            <circle r="11" className="g-key-hit" />
            <path d="M0 -6.5 6.5 0 0 6.5 -6.5 0Z" />
          </g>
        ))}
      </svg>
      <div className="g-title">
        <b>{prop.label}</b>
        <span>
          {animated
            ? `${keys.length} keyframe${keys.length === 1 ? '' : 's'}${value.recorded ? ' · recorded' : ''}: drag ◆ to move (Shift = one axis, Ctrl = no snap), double-click to add, Del to remove`
            : 'not animated: double-click the graph or click ◆ to add a keyframe'}
        </span>
      </div>
      {drag?.tip && (
        <div className="g-tip" style={{ left: drag.tip.x + 12, top: drag.tip.y - 26 }}>
          {drag.tip.text}
        </div>
      )}
    </div>
  );
}
