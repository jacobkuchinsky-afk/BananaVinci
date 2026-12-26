import { useLayoutEffect, useState, type RefObject } from 'react';
import { useEditor } from '../state/store';

/** The playhead, updated only 8 times a second while playing, for panels that are slow to draw. */
export const useSlowPlayhead = () => useEditor((s) => (s.playing ? Math.round(s.playhead * 8) / 8 : s.playhead));

/** The size of an element, kept up to date. */
export function useSize(ref: RefObject<HTMLElement>, first = { w: 600, h: 260 }) {
  const [size, setSize] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [ref]);
  return size;
}
