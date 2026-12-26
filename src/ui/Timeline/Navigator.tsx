import { useEffect, useRef, type PointerEvent as Press } from 'react';
import { editor, setPlayhead, useEditor } from '../../state/store';
import { projectDuration } from '../../format/timeline';
import { ZOOM_MAX, ZOOM_MIN, zoomToFit } from '../../state/actions';
import { trackPointer } from '../drag';
import { useSize } from '../hooks';
import { MARKER_CSS, type Row } from './layout';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Overview strip under the timeline: the whole video at once, with a box for the part that is in view.
 * Click/drag outside the box = move the playhead there (the view follows), drag the box = scroll,
 * drag its edges = zoom, double-click = zoom to fit, wheel = scroll.
 */
export function Navigator({
  scrollRef,
  scroll,
  contentW,
  rows,
  zoomTo,
}: {
  scrollRef: React.RefObject<HTMLDivElement>;
  scroll: { left: number; width: number };
  contentW: number;
  rows: Row[];
  /** set the zoom so that time `t` ends up `px` pixels from the left of the view */
  zoomTo: (zoom: number, t: number, px: number) => void;
}) {
  const project = useEditor((s) => s.project);
  const zoom = useEditor((s) => s.zoom);
  const playhead = useEditor((s) => s.playhead);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useSize(wrapRef, { w: 800, h: 24 });

  const duration = projectDuration(project);
  // the strip spans exactly what the timeline can scroll over, so the box lines up with the scrollbar
  const total = Math.max(contentW / zoom, 1);
  const sx = (t: number) => (t / total) * size.w;
  const viewT0 = scroll.left / zoom;
  const viewT1 = (scroll.left + scroll.width) / zoom;

  // ---------------------------------------------------------------- draw the clips and markers
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const { w, h } = size;
    const dpr = devicePixelRatio || 1;
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    const totalH = rows.reduce((n, r) => n + r.h, 0) || 1;
    const ky = h / totalH;
    const kx = w / total;
    for (const r of rows) {
      if (r.track.kind === 'video' && r.track.hidden) continue;
      const y = r.y * ky;
      const rh = Math.max(1, r.h * ky - (r.h * ky > 3 ? 1 : 0));
      for (const o of r.track.objects) {
        ctx.fillStyle = !o.enabled ? '#3a3a40' : r.track.kind === 'audio' ? '#3f9a62' : '#4a78c2';
        ctx.fillRect(o.start * kx, y, Math.max(1, o.duration * kx), rh);
      }
    }
    for (const m of project.markers) {
      ctx.fillStyle = MARKER_CSS[m.color] ?? '#facc15';
      ctx.fillRect(Math.round(m.time * kx), 0, 1, h);
    }
  }, [rows, project.markers, size, total]);

  // ---------------------------------------------------------------- interactions
  const onPointerDown = (e: Press) => {
    if (e.button !== 0) return;
    const el = scrollRef.current;
    const wrap = wrapRef.current;
    if (!el || !wrap) return;
    e.preventDefault();
    const rect = wrap.getBoundingClientRect();
    const secPerPx = total / size.w;
    const timeAt = (clientX: number) => (clientX - rect.left) * secPerPx;
    const mode = (e.target as HTMLElement).dataset.nav as 'box' | 'l' | 'r' | undefined;
    const t0 = viewT0;
    const t1 = viewT1;
    const viewW = el.clientWidth;
    const left0 = el.scrollLeft;

    let move: (ev: PointerEvent) => void;
    if (mode === 'box') {
      move = (ev) => (el.scrollLeft = left0 + (ev.clientX - e.clientX) * secPerPx * editor.get().zoom);
    } else if (mode === 'l') {
      move = (ev) => {
        const nt0 = clamp(timeAt(ev.clientX), Math.max(0, t1 - viewW / ZOOM_MIN), t1 - viewW / ZOOM_MAX);
        zoomTo(viewW / (t1 - nt0), t1, viewW);
      };
    } else if (mode === 'r') {
      move = (ev) => {
        const nt1 = clamp(timeAt(ev.clientX), t0 + viewW / ZOOM_MAX, t0 + viewW / ZOOM_MIN);
        zoomTo(viewW / (nt1 - t0), t0, 0);
      };
    } else {
      // jump: put the playhead here and centre the view on it
      move = (ev) => {
        const t = clamp(timeAt(ev.clientX), 0, Math.max(duration, total));
        setPlayhead(t);
        el.scrollLeft = Math.max(0, editor.get().playhead * editor.get().zoom - el.clientWidth / 2);
      };
      move(e.nativeEvent);
    }
    document.body.classList.add('nav-dragging');
    trackPointer(move, () => document.body.classList.remove('nav-dragging'));
  };

  const onWheel = (e: React.WheelEvent) => {
    const el = scrollRef.current;
    if (!el) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1;
    // 100 wheel units = 15 px of the overview
    el.scrollLeft += d * unit * 0.15 * (total / size.w) * zoom;
  };

  const boxL = sx(viewT0);
  const boxW = Math.max(10, sx(viewT1) - boxL);
  return (
    <div className="tl-nav">
      <div className="tl-nav-label" title="The whole video. Click to jump, drag the box to scroll, drag its edges to zoom, double-click to fit">
        Overview
      </div>
      <div
        ref={wrapRef}
        className="nav-strip"
        onPointerDown={onPointerDown}
        onDoubleClick={zoomToFit}
        onWheel={onWheel}
        title="Click to jump · drag the box to scroll · drag its edges to zoom · double-click to fit"
      >
        <canvas ref={canvasRef} />
        <div className="nav-box" data-nav="box" style={{ left: boxL, width: boxW }}>
          <div className="nav-edge l" data-nav="l" />
          <div className="nav-edge r" data-nav="r" />
        </div>
        <div className="nav-playhead" style={{ left: sx(playhead) }} />
      </div>
    </div>
  );
}
