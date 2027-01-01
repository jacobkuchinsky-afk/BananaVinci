// The timeline: tracks with their clips, the ruler, and the overview strip.
// layout.ts says where the tracks are, useTimelineScroll.ts scrolls and zooms, clipDrags.ts handles dragging clips.
import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent as Press, type RefObject } from 'react';
import { end, findObject, projectDuration, splitObject } from '../../format/timeline';
import { closeGapAt, addMarker, paste, splitObjectAt } from '../../state/actions';
import { placeAsset } from '../../state/assets';
import { addGenerator, addLibraryItem, importFiles, type GeneratorKind } from '../../state/library';
import { frameRound, snapTime } from '../../state/snap';
import { commit, editor, select, setPlayhead, useEditor } from '../../state/store';
import { draggedFits, droppedItem } from '../drag';
import { openContextMenu } from '../Menu';
import { menu3d } from './menu3d';
import { Clip } from './Clip';
import { startBoxSelect, startMove, startSlip, startTrim, type Box, type TimelineView } from './clipDrags';
import { layoutRows, MARKER_CSS, NEW_TRACK_H, rowAt } from './layout';
import { Navigator } from './Navigator';
import { Ruler } from './Ruler';
import { TrackHeaders } from './TrackHeaders';
import { useTimelineScroll } from './useTimelineScroll';

/** The id of the clip under the mouse. */
const clipIdAt = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>('[data-clip]')?.dataset.clip;

export function Timeline() {
  const project = useEditor((s) => s.project);
  const zoom = useEditor((s) => s.zoom);
  const selection = useEditor((s) => s.selection);
  const tool = useEditor((s) => s.tool);
  const { ref: scrollRef, scroll, zoomTo } = useTimelineScroll();
  const tracksRef = useRef<HTMLDivElement>(null);

  const [snapLine, setSnapLine] = useState<number | null>(null);
  const [cutLine, setCutLine] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  /** The track a dragged file would land on ('new': a new one). */
  const [dropTrack, setDropTrack] = useState<string | null>(null);

  const rows = useMemo(() => layoutRows(project.tracks), [project.tracks]);
  const tracksHeight = rows.reduce((h, r) => h + r.h, 0);
  const selected = useMemo(() => new Set(selection), [selection]);
  const media = useMemo(() => new Map(project.library.map((l) => [l.id, l])), [project.library]);
  // the video plus half a screen of room to drop things after it
  const width = Math.max(projectDuration(project) * zoom + scroll.width / 2, scroll.width);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = tracksRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const view: TimelineView = { rows, local, showSnap: setSnapLine, showBox: setBox };

  const onPointerDown = (e: Press) => {
    if (e.button !== 0) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const s = editor.get();
    const id = clipIdAt(e.target);
    const found = id && findObject(s.project, id);
    if (!found) return startBoxSelect(e, view);

    const { keyt: keyTime, edge } = (e.target as HTMLElement).dataset;
    if (keyTime !== undefined) {
      select([id]);
      setPlayhead(found.obj.start + Number(keyTime));
      return;
    }
    if (s.tool === 'blade') return cutAt(snapTime(local(e).x / zoom, new Set([id])).t, e.shiftKey ? 'all' : id);

    if (e.shiftKey || e.ctrlKey || e.metaKey) select([id], 'toggle');
    else if (!s.selection.includes(id)) select([id]);
    if (found.track.locked) return;
    if (s.tool === 'slip' && 'in' in found.obj) startSlip(e, found.obj);
    else if (edge) startTrim(e, found, edge as 'l' | 'r', view);
    else startMove(e, found.obj, view);
  };

  const showCutLine = (e: Press) => {
    const id = tool === 'blade' && !e.buttons ? clipIdAt(e.target) : undefined;
    setCutLine(id ? snapTime(local(e).x / zoom, new Set([id])).t : null);
  };

  const onContextMenu = (e: MouseEvent) => {
    const id = clipIdAt(e.target);
    const { x, y } = local(e);
    const t = frameRound(x / zoom);
    if (id) {
      if (!selection.includes(id)) select([id]);
      openContextMenu(e, [
        ...menu3d(id),
        'split',
        { label: 'Split here', onClick: () => splitObjectAt(id, t) },
        '-',
        'cut',
        'copy',
        'paste',
        'duplicate',
        '-',
        'group',
        'ungroup',
        '-',
        'toggleEnabled',
        'delete',
        'rippleDelete',
      ]);
    } else {
      const track = rowAt(rows, y)?.track;
      openContextMenu(e, [
        { label: 'Paste here', onClick: () => paste(t) },
        { label: 'Close gap', disabled: !track, onClick: () => track && closeGapAt(track.id, x / zoom) },
        { label: 'Add marker here', onClick: () => addMarker(t) },
        { label: 'Add text here', onClick: () => addGenerator('text', t) },
        '-',
        'addVideoTrack',
        'addAudioTrack',
      ]);
    }
  };

  // ---------------------------------------------------------------- dropping media, assets, generators and files
  const onDragOver = (e: DragEvent) => {
    const fits = draggedFits(e);
    if (!fits.length) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const { x, y } = local(e);
    const track = rowAt(rows, y)?.track;
    setDropTrack(y >= tracksHeight ? 'new' : track && !track.locked && fits.includes(track.kind) ? track.id : null);
    setSnapLine(snapTime(x / zoom).snapped);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropTrack(null);
    setSnapLine(null);
    const at = snapTime(local(e).x / zoom).t;
    const trackId = dropTrack ?? undefined;
    const item = droppedItem(e);
    if (item?.type === 'library') addLibraryItem(item.id, at, trackId);
    else if (item?.type === 'asset') placeAsset(item.id, at, trackId);
    else if (item?.type === 'generator') addGenerator(item.id as GeneratorKind, at, trackId);
    else if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files], { at, trackId });
  };

  return (
    <div className="timeline">
      <div className="tl-main">
        <TrackHeaders rows={rows} scrollTop={scroll.top} height={tracksHeight} />
        <div ref={scrollRef} className={`tl-scroll tool-${tool}`}>
          <div className="tl-content" style={{ width, minHeight: '100%' }}>
            <Ruler width={width} scrollLeft={scroll.left} viewWidth={scroll.width} />
            <div
              ref={tracksRef}
              style={{ position: 'relative', height: tracksHeight + NEW_TRACK_H }}
              onPointerDown={onPointerDown}
              onPointerMove={showCutLine}
              onPointerLeave={() => setCutLine(null)}
              onContextMenu={onContextMenu}
              onDragOver={onDragOver}
              onDragLeave={() => setDropTrack(null)}
              onDrop={onDrop}
            >
              {rows.map(({ track, y, h }) => (
                <div
                  key={track.id}
                  className={`track-row ${track.kind} ${dropTrack === track.id ? 'drop-ok' : ''} ${track.locked ? 'locked' : ''}`}
                  style={{ top: y, height: h, opacity: track.hidden ? 0.45 : 1 }}
                >
                  {track.objects.map((o) => (
                    <Clip key={o.id} obj={o} item={'source' in o ? media.get(o.source) : undefined} zoom={zoom} height={h} selected={selected.has(o.id)} />
                  ))}
                </div>
              ))}
              <div className={`new-track-zone ${dropTrack === 'new' ? 'drop-ok' : ''}`} style={{ top: tracksHeight, height: NEW_TRACK_H }}>
                {dropTrack === 'new' && 'Drop to create a new track'}
              </div>
              {project.markers.map((m, i) => (
                <div key={i} className="marker-line" style={{ left: m.time * zoom, background: MARKER_CSS[m.color], top: 0 }} />
              ))}
              {box && <div className="marquee" style={{ left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 }} />}
            </div>
            <Playhead scrollRef={scrollRef} />
            {snapLine !== null && <div className="snap-line" style={{ left: snapLine * zoom }} />}
            {cutLine !== null && <div className="blade-line" style={{ left: cutLine * zoom }} />}
          </div>
        </div>
      </div>
      <Navigator scrollRef={scrollRef} scroll={scroll} contentW={width} rows={rows} zoomTo={zoomTo} />
    </div>
  );
}

/** The blade tool: cut one clip, or everything on unlocked tracks. */
function cutAt(t: number, which: string) {
  commit((d) => {
    for (const track of d.tracks.filter((tr) => !tr.locked))
      for (const o of [...track.objects]) if ((which === 'all' || which === o.id) && o.start < t && end(o) > t) splitObject(d, o.id, t);
  });
}

function Playhead({ scrollRef }: { scrollRef: RefObject<HTMLDivElement> }) {
  const playhead = useEditor((s) => s.playhead);
  const zoom = useEditor((s) => s.zoom);
  const playing = useEditor((s) => s.playing);
  // Keep the playhead in view. While playing, page along with it; when it jumps (Home/End, markers, the overview), bring
  // it back in with a little room. This must not react to zooming: useTimelineScroll already keeps the view in place.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const px = playhead * editor.get().zoom;
    const { scrollLeft: left, clientWidth: w } = el;
    const room = Math.min(120, w / 4);
    if (playing && px > left + w - 60) el.scrollLeft = px - 120;
    else if (px > left + w) el.scrollLeft = px - w + room;
    else if (px < left) el.scrollLeft = Math.max(0, px - room);
  }, [playhead, playing, scrollRef]);
  return <div className="playhead" style={{ left: playhead * zoom }} />;
}
