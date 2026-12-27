// What is drawn over the picture: the selection box with its handles, recorded motion paths, and the parts that apps cover.
// None of it is ever part of an export. `scale` is screen pixels per project pixel.
import { useEffect, useState, type PointerEvent as Press } from 'react';
import { boxCenter, effectiveTransform, objectBox } from '../../engine/compositor';
import { onMediaUpdate } from '../../engine/mediaCache';
import { previewSources } from '../../engine/playback';
import { liveTrail } from '../../engine/recorder';
import { isVisual } from '../../format/schema';
import { isVertical, zonesFor } from '../../format/shortForm';
import { findObject } from '../../format/timeline';
import { isActiveAt } from '../../format/values';
import { saveSetting } from '../../state/storage';
import { editor, useEditor } from '../../state/store';
import { startEdit, startPerform, type Handle } from './transformDrag';

/** Draw again when an image or video has loaded: the size of its box is only known then. */
function useMediaUpdates() {
  const [, redraw] = useState(0);
  useEffect(() => onMediaUpdate(() => redraw((n) => n + 1)), []);
}

// corners scale, sides stretch, the knob on top rotates
const HANDLES: [className: string, handle: Handle, title: string][] = [
  ...['nw', 'ne', 'sw', 'se'].map((c): [string, Handle, string] => [`h ${c}`, 'scale', 'Scale freely (Shift = keep proportions)']),
  ...['n', 's'].map((c): [string, Handle, string] => [`h ${c}`, 'stretchY', 'Stretch']),
  ...['e', 'w'].map((c): [string, Handle, string] => [`h ${c}`, 'stretchX', 'Stretch']),
  ['rot', 'rotate', 'Rotate (Shift = 15° steps)'],
];

export function SelectionBox({ scale }: { scale: number }) {
  const selection = useEditor((s) => s.selection);
  const project = useEditor((s) => s.project);
  const playhead = useEditor((s) => s.playhead);
  const recording = useEditor((s) => s.recording);
  useMediaUpdates();
  const found = selection.length === 1 ? findObject(project, selection[0]) : null;
  if (!found || !isVisual(found.obj) || !isActiveAt(found.obj, playhead) || found.track.hidden) return null;
  const { obj } = found;
  const box = objectBox(obj, project, previewSources, playhead - obj.start);
  if (!box) return null;

  const tr = effectiveTransform(obj, playhead - obj.start);
  const width = box.w * Math.abs(tr.scale * tr.scaleX) * scale;
  const height = box.h * Math.abs(tr.scale * tr.scaleY) * scale;
  const center = boxCenter(tr, box);
  const left = (project.project.width / 2 + center.x) * scale - width / 2;
  const top = (project.project.height / 2 + center.y) * scale - height / 2;
  const press = (handle: Handle) => (e: Press) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (recording) startPerform(e, handle);
    else startEdit(e, obj.id, handle);
  };
  return (
    <div
      className={`sel-box ${recording ? 'rec' : ''}`}
      // while recording, a drag anywhere in the viewer moves the object: only the handles take clicks then
      style={{ left, top, width, height, transform: `rotate(${tr.rotation}deg)`, pointerEvents: recording ? 'none' : undefined }}
      onPointerDown={recording ? undefined : press('move')}
    >
      {HANDLES.map(([className, handle, title]) => (
        <div key={className} className={className} title={title} onPointerDown={press(handle)} />
      ))}
    </div>
  );
}

/** The recorded motion of the selected object, as the line it follows, and the trail of the take being recorded. */
export function MotionPathOverlay({ scale, w, h }: { scale: number; w: number; h: number }) {
  const project = useEditor((s) => s.project);
  const recording = useEditor((s) => s.recording);
  const id = useEditor((s) => (s.recording ? s.recordTarget : s.selection.length === 1 ? s.selection[0] : null));
  useMediaUpdates();
  const obj = id ? findObject(project, id)?.obj : undefined;
  if (!obj || !isVisual(obj)) return null;

  const { width, height } = project.project;
  const onScreen = (p: { x: number; y: number }) => ({ x: (width / 2 + p.x) * scale, y: (height / 2 + p.y) * scale });
  const points = (line: { x: number; y: number }[]) => line.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const paths = (obj.motion ?? [])
    .filter((m) => m.x || m.y)
    .map((m) => {
      const samples = Math.max(m.x?.length ?? 0, m.y?.length ?? 0);
      return Array.from({ length: samples }, (_, i) => {
        const tr = effectiveTransform(obj, m.start + i / m.rate);
        return onScreen({ x: m.x?.[i] ?? tr.x, y: m.y?.[i] ?? tr.y });
      });
    });
  const trail = recording ? liveTrail().map(onScreen) : [];
  if (!paths.length && trail.length < 2) return null;
  return (
    <svg className="motion-overlay" width={w} height={h}>
      {paths.map((path, i) => (
        <g key={i}>
          <polyline points={points(path)} className="mp-line" />
          <circle cx={path[0].x} cy={path[0].y} r={3.5} className="mp-start" />
        </g>
      ))}
      {trail.length > 1 && <polyline points={points(trail)} className="mp-line live" />}
    </svg>
  );
}

/** Shades the parts of the frame that a short form app covers. Vertical projects only (src/format/shortForm.ts). */
export function SafeZones({ scale }: { scale: number }) {
  const project = useEditor((s) => s.project);
  const on = useEditor((s) => s.safeZones);
  if (!on || !isVertical(project)) return null;
  return (
    <>
      {zonesFor(project).map((z) => (
        <div key={z.name} className="safe-zone" style={{ left: z.x * scale, top: z.y * scale, width: z.w * scale, height: z.h * scale }}>
          {z.w * scale > 150 && <span>{z.name}</span>}
        </div>
      ))}
    </>
  );
}

export function SafeZoneToggle() {
  const vertical = useEditor((s) => isVertical(s.project));
  const on = useEditor((s) => s.safeZones);
  if (!vertical) return null;
  const toggle = () => {
    editor.set({ safeZones: !on });
    saveSetting('safeZones', !on);
  };
  return (
    <button className={`zone-btn ${on ? 'on' : ''}`} onClick={toggle} title="Shade the parts of the frame that a short form app's buttons, title and top bar cover">
      Short form UI
    </button>
  );
}
