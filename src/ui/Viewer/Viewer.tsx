// The picture. Click an object to select it, drag it or its handles to change it (transformDrag.ts).
import { useEffect, useRef, type PointerEvent as Press } from 'react';
import { hitTest } from '../../engine/compositor';
import { previewSources } from '../../engine/playback';
import { liveValue, recordInput } from '../../engine/recorder';
import { editor, select, useEditor } from '../../state/store';
import { useSize } from '../hooks';
import { Icon } from '../icons';
import { Teleprompter } from '../Speech/ScriptPanel';
import { VoiceOverlay } from '../Speech/VoicePanel';
import { RecordControls, Transport } from './controls';
import { MotionPathOverlay, SafeZones, SafeZoneToggle, SelectionBox } from './overlays';
import { startEdit, startFreePerform } from './transformDrag';
import { useProjectCanvas } from './useProjectCanvas';

const MARGIN = 12;

export function Viewer() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useProjectCanvas();
  const width = useEditor((s) => s.project.project.width);
  const height = useEditor((s) => s.project.project.height);
  const recording = useEditor((s) => s.recording);

  // the largest size that fits
  const stage = useSize(stageRef, { w: 640, h: 360 });
  const scale = Math.min((stage.w - 2 * MARGIN) / width, (stage.h - 2 * MARGIN) / height);
  const w = Math.max(10, Math.floor(width * scale));
  const h = Math.max(10, Math.floor(height * scale));

  // while recording, the wheel rotates
  useEffect(() => {
    const el = stageRef.current!;
    const onWheel = (e: WheelEvent) => {
      if (!editor.get().recording) return;
      e.preventDefault();
      const px = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY;
      const degreesPerPx = e.shiftKey ? 0.03 : 0.12;
      recordInput({ 'transform.rotation': Number((liveValue('transform.rotation') + px * degreesPerPx).toFixed(2)) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (e: Press) => {
    if (recording) {
      // a second button pressed while the first is held must not start a second drag
      const others = e.buttons & ~(e.button === 0 ? 1 : 2);
      if (!others) startFreePerform(e);
      return;
    }
    if (e.button !== 0) return;
    const { project, playhead } = editor.get();
    const canvas = canvasRef.current!.getBoundingClientRect();
    const x = ((e.clientX - canvas.left) / canvas.width) * width;
    const y = ((e.clientY - canvas.top) / canvas.height) * height;
    const id = hitTest(project, playhead, x, y, previewSources);
    if (!id) return select([]);
    select([id], e.shiftKey ? 'toggle' : 'replace');
    if (!e.shiftKey) startEdit(e, id, 'move');
  };

  return (
    <div className="panel viewer">
      <div className="panel-head">
        <Icon name="video" size={13} /> Viewer
        <span style={{ color: 'var(--muted)', fontWeight: 400, fontFamily: 'var(--mono)', fontSize: 11 }}>
          {width}×{height} · {Math.round((w / width) * 100)}%
        </span>
        <span className="spacer" />
        <SafeZoneToggle />
        <RecordControls />
      </div>
      <div className={`viewer-stage ${recording ? 'recording' : ''}`} ref={stageRef} onPointerDown={onPointerDown} onContextMenu={(e) => recording && e.preventDefault()}>
        {recording && (
          <div className="rec-badge">
            ● REC &nbsp; left-drag <b>move</b> · handles <b>scale / stretch / rotate</b> · scroll <b>rotate</b> · right-drag <b>scale</b> · Space <b>stop</b>
          </div>
        )}
        <VoiceOverlay />
        <canvas ref={canvasRef} style={{ width: w, height: h }} />
        <div className="viewer-overlay" style={{ left: (stage.w - w) / 2, top: (stage.h - h) / 2, width: w, height: h }}>
          <SafeZones scale={w / width} />
          <MotionPathOverlay scale={w / width} w={w} h={h} />
          <SelectionBox scale={w / width} />
        </div>
        <Teleprompter />
      </div>
      <Transport />
    </div>
  );
}
