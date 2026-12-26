import { useEffect, useRef, type RefObject } from 'react';
import { renderFrame } from '../../engine/compositor';
import { onMediaUpdate } from '../../engine/mediaCache';
import { previewSources } from '../../engine/playback';
import { editor, useEditor } from '../../state/store';

/** Draws the project at the playhead on a canvas: on every frame while playing, otherwise when something changed. */
export function useProjectCanvas(): RefObject<HTMLCanvasElement> {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let stale = true;
    const redraw = () => (stale = true);
    const stopWatching = [
      useEditor.subscribe((s, prev) => (s.project !== prev.project || s.playhead !== prev.playhead) && redraw()),
      onMediaUpdate(redraw),
    ];
    const size = new ResizeObserver(redraw);
    size.observe(canvas);

    let frame = requestAnimationFrame(function draw() {
      const { project, playhead, playing } = editor.get();
      if (stale || playing) {
        stale = false;
        // for speed, draw no more pixels than the screen shows, and never more than the project has
        const pixelRatio = Math.min(devicePixelRatio || 1, 2);
        const scale = Math.min(1, (canvas.clientWidth * pixelRatio) / project.project.width);
        const w = Math.max(2, Math.round(project.project.width * scale));
        const h = Math.max(2, Math.round(project.project.height * scale));
        if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
        renderFrame(ctx, project, playhead, previewSources);
      }
      frame = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const stop of stopWatching) stop();
      size.disconnect();
    };
  }, []);
  return ref;
}
