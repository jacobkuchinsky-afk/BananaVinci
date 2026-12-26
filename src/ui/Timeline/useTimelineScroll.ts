import { useLayoutEffect, useRef, useState } from 'react';
import { projectDuration } from '../../format/timeline';
import { clampZoom, setTimelineWidth } from '../../state/actions';
import { editor, useEditor } from '../../state/store';
import { trackPointer } from '../drag';

/**
 * Scrolling and zooming the timeline: the wheel (with Ctrl: zoom around the mouse, with Shift: sideways), dragging with
 * the middle mouse button, and keeping the view in place when the zoom changes.
 */
export function useTimelineScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ left: 0, top: 0, width: 1000 });
  const zoom = useEditor((s) => s.zoom);

  // Where a zoom keeps its place: time `t` stays `px` pixels from the left edge of the view. The wheel and the overview
  // set it; any other zoom (+/−, the slider, fit) keeps the playhead in place, or the centre when it is out of view.
  const anchor = useRef<{ t: number; px: number } | null>(null);
  const lastZoom = useRef(zoom);
  const zoomTo = (z: number, t: number, px: number) => {
    z = clampZoom(z);
    if (z === editor.get().zoom) return;
    anchor.current = { t, px };
    editor.set({ zoom: z });
  };
  useLayoutEffect(() => {
    const el = ref.current!;
    const before = lastZoom.current;
    const from = anchor.current;
    lastZoom.current = zoom;
    anchor.current = null;
    if (before === zoom) return;
    const { project, playhead } = editor.get();
    if (projectDuration(project) * zoom <= el.clientWidth) {
      el.scrollLeft = 0; // the whole video fits: show it from the start
      return;
    }
    const middle = el.clientWidth / 2;
    const playheadPx = playhead * before - el.scrollLeft;
    const playheadShown = playheadPx >= 0 && playheadPx <= el.clientWidth;
    const { t, px } = from ?? (playheadShown ? { t: playhead, px: playheadPx } : { t: (el.scrollLeft + middle) / before, px: middle });
    el.scrollLeft = Math.max(0, t * zoom - px);
  }, [zoom]);

  useLayoutEffect(() => {
    const el = ref.current!;
    const update = () => {
      setScroll({ left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth });
      setTimelineWidth(el.clientWidth);
    };
    update();
    const size = new ResizeObserver(update);
    size.observe(el);

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        const px = e.clientX - el.getBoundingClientRect().left;
        const { zoom } = editor.get();
        zoomTo(zoom * Math.exp(-e.deltaY * 0.0015), (px + el.scrollLeft) / zoom, px);
      } else if (e.shiftKey || (e.target as HTMLElement).closest('.ruler')) {
        e.preventDefault();
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? el.clientWidth : 1;
        el.scrollLeft += delta * unit * 1.5;
      }
    };
    const onMiddleDown = (e: PointerEvent) => {
      if (e.button !== 1) return;
      e.preventDefault();
      const { scrollLeft, scrollTop } = el;
      el.classList.add('panning');
      trackPointer(
        (ev) => {
          el.scrollLeft = scrollLeft - (ev.clientX - e.clientX);
          el.scrollTop = scrollTop - (ev.clientY - e.clientY);
        },
        () => el.classList.remove('panning'),
      );
    };
    const noAutoscroll = (e: MouseEvent) => e.button === 1 && e.preventDefault();

    el.addEventListener('scroll', update);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onMiddleDown);
    el.addEventListener('mousedown', noAutoscroll);
    return () => {
      size.disconnect();
      el.removeEventListener('scroll', update);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onMiddleDown);
      el.removeEventListener('mousedown', noAutoscroll);
    };
  }, []);

  return { ref, scroll, zoomTo };
}
