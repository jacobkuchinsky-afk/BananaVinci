// The controls around the picture: the record button above it and the play buttons under it.
import { SMOOTHINGS, type Smoothing } from '../../format/recording';
import { projectDuration } from '../../format/timeline';
import { editor, useEditor } from '../../state/store';
import { COMMANDS, tip } from '../commands';
import { CommandButton } from '../CommandButton';
import { timecode } from '../time';

export function RecordButton({ label }: { label: string }) {
  const recording = useEditor((s) => s.recording);
  return (
    <button
      className={`rec-btn ${recording ? 'on' : ''}`}
      title={tip('record', 'Select an object, press Rec, then perform while the video plays:\nleft-drag = move · scroll = rotate · right-drag = scale (anywhere in the viewer).\nSpace or Rec stops.')}
      onClick={COMMANDS.record.run}
    >
      <span className="rec-dot" /> {recording ? 'Stop' : label}
    </button>
  );
}

export function RecordControls() {
  const recording = useEditor((s) => s.recording);
  const speed = useEditor((s) => s.recordSpeed);
  const smoothing = useEditor((s) => s.recordSmoothing);
  return (
    <div className="rec-controls">
      <RecordButton label="Rec" />
      <select className="input rec-select" title="Playback speed while recording (slower = easier to perform)" value={speed} disabled={recording} onChange={(e) => editor.set({ recordSpeed: Number(e.target.value) })}>
        <option value={1}>1×</option>
        <option value={0.5}>½×</option>
        <option value={0.25}>¼×</option>
      </select>
      <select className="input rec-select" title="How much the recorded motion is smoothed" value={smoothing} disabled={recording} onChange={(e) => editor.set({ recordSmoothing: e.target.value as Smoothing })}>
        {SMOOTHINGS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Transport() {
  const playhead = useEditor((s) => s.playhead);
  const playing = useEditor((s) => s.playing);
  const rate = useEditor((s) => s.rate);
  const fps = useEditor((s) => s.project.project.fps);
  const duration = useEditor((s) => projectDuration(s.project));
  return (
    <div className="transport">
      <span className="timecode" title="Playhead (HH:MM:SS:FF)">
        {timecode(playhead, fps)}
      </span>
      <div className="center">
        <CommandButton id="goToStart" icon="start" size={14} />
        <CommandButton id="previousEdit" icon="prev" size={14} />
        <CommandButton id="frameBack" icon="prev" size={11} />
        <CommandButton id="play" icon={playing ? 'pause' : 'play'} size={16} className={`play-btn ${playing ? 'on-yellow' : ''}`} />
        <CommandButton id="frameForward" icon="next" size={11} />
        <CommandButton id="nextEdit" icon="next" size={14} />
        <CommandButton id="goToEnd" icon="end" size={14} />
        <CommandButton id="loop" icon="loop" size={14} />
      </div>
      <span className="timecode small" style={{ minWidth: 120, textAlign: 'right' }}>
        {playing && rate !== 1 && <b style={{ color: 'var(--yellow)', marginRight: 8 }}>{rate}×</b>}
        {timecode(duration, fps)}
      </span>
    </div>
  );
}
