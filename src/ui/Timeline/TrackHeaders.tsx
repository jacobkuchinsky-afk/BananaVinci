import type { Track } from '../../format/schema';
import { newTrack, removeTrack } from '../../state/actions';
import { commit, editor, useEditor } from '../../state/store';
import { CommandButton } from '../CommandButton';
import { Icon } from '../icons';
import { openContextMenu } from '../Menu';
import { RULER_H, type Row } from './layout';

/** The column left of the tracks: names, hide, mute, solo and lock. */
export function TrackHeaders({ rows, scrollTop, height }: { rows: Row[]; scrollTop: number; height: number }) {
  return (
    <div className="tl-headers">
      <div className="tl-corner" style={{ height: RULER_H, gap: 4 }}>
        <CommandButton id="addVideoTrack" icon="plus" size={12} className="sm" />
        <span>Video</span>
        <CommandButton id="addAudioTrack" icon="plus" size={12} className="sm" />
        <span>Audio</span>
      </div>
      <div className="tl-headers-inner">
        <div style={{ position: 'absolute', left: 0, right: 0, top: -scrollTop, height }}>
          {rows.map((r) => (
            <TrackHeader key={r.track.id} row={r} />
          ))}
        </div>
      </div>
    </div>
  );
}

function TrackHeader({ row: { track, y, h } }: { row: Row }) {
  const selected = useEditor((s) => s.selectedTrack === track.id);
  const { id, kind, name, hidden, muted, solo, locked, objects } = track;
  const set = (change: Partial<Track>, coalesce?: string) => commit((d) => Object.assign(d.tracks.find((t) => t.id === id)!, change), { coalesce });
  return (
    <div
      className={`track-head ${kind} ${selected ? 'sel' : ''}`}
      style={{ top: y, height: h }}
      onPointerDown={() => editor.set({ selectedTrack: id })}
      onContextMenu={(e) =>
        openContextMenu(e, [
          { label: `Add ${kind} track`, onClick: () => newTrack(kind) },
          { label: `Delete track ${id}`, onClick: () => removeTrack(id) },
        ])
      }
    >
      <div className="top-row">
        <span className="tid">{id}</span>
        <input className="tname" value={name} onChange={(e) => set({ name: e.target.value }, `name:${id}`)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      </div>
      <div className="top-row">
        <div className="btns">
          {kind === 'video' ? (
            <button className={`tbtn ${hidden ? 'on-h' : ''}`} title={hidden ? 'Show track' : 'Hide track'} onClick={() => set({ hidden: !hidden })}>
              <Icon name={hidden ? 'eyeOff' : 'eye'} size={11} />
            </button>
          ) : (
            <>
              <button className={`tbtn ${muted ? 'on-m' : ''}`} title="Mute" onClick={() => set({ muted: !muted })}>
                M
              </button>
              <button className={`tbtn ${solo ? 'on-s' : ''}`} title="Solo" onClick={() => set({ solo: !solo })}>
                S
              </button>
            </>
          )}
          <button className={`tbtn ${locked ? 'on-l' : ''}`} title={locked ? 'Unlock' : 'Lock'} onClick={() => set({ locked: !locked })}>
            <Icon name={locked ? 'lock' : 'unlock'} size={11} />
          </button>
        </div>
        <span className="count">
          {objects.length} {objects.length === 1 ? 'object' : 'objects'}
        </span>
      </div>
    </div>
  );
}
