import { useEffect, useState } from 'react';
import { cancelExport, runExport } from '../../engine/export/exporter';
import type { Project } from '../../format/schema';
import { SHORT_FORM, isNineBySixteen, isVertical } from '../../format/shortForm';
import { projectDuration } from '../../format/timeline';
import { fileUrl } from '../../state/mediaUrls';
import { editor, useEditor, type ExportProgress } from '../../state/store';
import { Icon } from '../icons';
import { timecode } from '../time';
import { Modal } from './Modal';

const SCALES = [
  { value: 1, label: 'Full' },
  { value: 0.75, label: '75%' },
  { value: 0.5, label: 'Half' },
  { value: 0.25, label: 'Quarter (fast preview)' },
];
/** x264 / H.264 quality: lower is better. */
const QUALITIES = [
  { value: 14, label: 'Very high (larger file)' },
  { value: 18, label: 'High' },
  { value: 23, label: 'Medium' },
  { value: 28, label: 'Low (small file)' },
];
const RUNNING = ['preparing', 'rendering', 'encoding'];

export function ExportDialog() {
  const project = useEditor((s) => s.project);
  const projectName = useEditor((s) => s.projectName);
  const inPoint = useEditor((s) => s.inPoint);
  const outPoint = useEditor((s) => s.outPoint);
  const progress = useEditor((s) => s.exportProgress);
  const { width, height, fps, name } = project.project;

  const hasRange = inPoint !== null || outPoint !== null;
  const [onlyRange, setOnlyRange] = useState(hasRange);
  const [scale, setScale] = useState(1);
  const [crf, setCrf] = useState(18);
  const [fileName, setFileName] = useState(name);

  const start = (onlyRange && inPoint) || 0;
  const end = (onlyRange && outPoint) || projectDuration(project);
  const busy = !!progress && RUNNING.includes(progress.status);
  const close = () => {
    if (!busy) editor.set({ dialog: null, exportProgress: null });
  };
  const even = (px: number) => Math.round((px * scale) / 2) * 2; // H.264 needs even sizes

  // forget the result of the last export when the dialog goes away
  useEffect(
    () => () => {
      const last = editor.get().exportProgress;
      if (last && !RUNNING.includes(last.status)) editor.set({ exportProgress: null });
    },
    [],
  );

  return (
    <Modal
      title="Export MP4"
      onClose={close}
      foot={
        busy ? (
          <button className="btn" onClick={cancelExport}>
            Cancel
          </button>
        ) : (
          <>
            <button className="btn" onClick={close}>
              Close
            </button>
            <button className="btn primary" disabled={end <= start} onClick={() => runExport(editor.get().project, { start, end, scale, crf, fileName })}>
              <Icon name="export" size={13} /> Render
            </button>
          </>
        )
      }
    >
      <div className="form-row">
        <label>File name</label>
        <input className="input" value={fileName} onChange={(e) => setFileName(e.target.value)} disabled={busy} />
      </div>
      <div className="form-row">
        <label>Range</label>
        <div className="seg">
          <button className={onlyRange ? '' : 'on'} onClick={() => setOnlyRange(false)}>
            Whole timeline
          </button>
          <button className={onlyRange ? 'on' : ''} onClick={() => setOnlyRange(true)} disabled={!hasRange}>
            In / Out
          </button>
        </div>
      </div>
      <div className="form-row">
        <label />
        <span className="hint">
          {timecode(start, fps)} → {timecode(end, fps)} · {(end - start).toFixed(2)}s · {Math.round((end - start) * fps)} frames
        </span>
      </div>
      {isVertical(project) && (
        <div className="form-row">
          <label>Short form</label>
          <ShortFormCheck project={project} seconds={end - start} />
        </div>
      )}
      <div className="form-row">
        <label>Resolution</label>
        <select className="input" value={scale} onChange={(e) => setScale(Number(e.target.value))}>
          {SCALES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="form-row">
        <label>Quality</label>
        <select className="input" value={crf} onChange={(e) => setCrf(Number(e.target.value))}>
          {QUALITIES.map((q) => (
            <option key={q.value} value={q.value}>
              {q.label}
            </option>
          ))}
        </select>
      </div>
      <div className="form-row">
        <label>Output</label>
        <span className="code">
          projects/{projectName}/renders/ · H.264 + AAC · {even(width)}×{even(height)} @ {fps}fps
        </span>
      </div>
      {progress && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
          <div className="progress">
            <div style={{ width: `${(progress.frame / progress.total) * 100}%` }} />
          </div>
          <div className="hint">
            <ProgressText {...progress} />
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Whether the video has the shape and length that short form apps accept. */
function ShortFormCheck({ project, seconds }: { project: Project; seconds: number }) {
  const length = `${seconds.toFixed(1)} s`;
  if (seconds > SHORT_FORM.maxDuration)
    return (
      <span className="hint error">
        {length} is over {SHORT_FORM.maxDuration} s, which is too long for some short form apps. Set In / Out to export a part.
      </span>
    );
  if (!isNineBySixteen(project)) return <span className="hint error">The canvas isn't 9:16, so it won't fill a phone's screen.</span>;
  return (
    <span className="hint">
      9:16, {length} of {SHORT_FORM.maxDuration} s: ready for short form apps.
    </span>
  );
}

const timeLeft = (s: number) => (s < 60 ? `${Math.ceil(s)} s` : `${Math.ceil(s / 60)} min`);

function ProgressText({ status, frame, total, speed, message, file }: ExportProgress) {
  switch (status) {
    case 'preparing':
      return 'Preparing videos for fast seeking (once per video file)…';
    case 'rendering':
      if (message) return <span style={{ color: 'var(--yellow)' }}>{message}</span>;
      return `Rendering frame ${frame} / ${total}…${speed ? ` ${speed.toFixed(0)} fps, about ${timeLeft((total - frame) / speed)} left` : ''}`;
    case 'encoding':
      return 'Finishing encode and mixing audio…';
    case 'cancelled':
      return 'Cancelled.';
    case 'error':
      return <span className="hint error">{message}</span>;
    case 'done':
      return (
        <>
          Done →{' '}
          <a href={fileUrl(file!)} target="_blank" style={{ color: 'var(--yellow)' }}>
            {file}
          </a>
        </>
      );
  }
}
