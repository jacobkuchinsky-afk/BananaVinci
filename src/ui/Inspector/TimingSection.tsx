import { hasSourceTime, type Project, type TimelineObject } from '../../format/schema';
import { frameDur, maxEnd, slip, sourceDuration } from '../../format/timeline';
import { editObjects } from '../../state/store';
import { timecode } from '../time';
import { Field, NumField, Section, Toggle } from './fields';

export function TimingSection({ o, ids, project }: { o: TimelineObject; ids: string[]; project: Project }) {
  const frame = frameDur(project);
  /** Set how long an object lasts, as far as its source file allows. */
  const setDuration = (x: TimelineObject, p: Project, duration: number) => (x.duration = Math.max(frame, Math.min(duration, maxEnd(p, x) - x.start)));
  const setSpeed = (x: TimelineObject, p: Project, speed: number) => {
    if (!hasSourceTime(x)) return;
    const played = x.duration * x.speed; // keep showing the same part of the file
    x.speed = speed;
    setDuration(x, p, played / speed);
  };
  const length = sourceDuration(project, o);
  return (
    <Section title="Timing">
      <NumField label="Start" value={o.start} min={0} step={frame} unit="s" onChange={(v) => editObjects(ids, (x) => (x.start = Math.max(0, v)), 'start')} />
      <NumField label="Duration" value={o.duration} min={frame} step={frame} unit="s" onChange={(v) => editObjects(ids, (x, p) => setDuration(x, p, v), 'duration')} />
      <NumField label="End" value={o.start + o.duration} step={frame} unit="s" onChange={(v) => editObjects(ids, (x, p) => setDuration(x, p, v - x.start), 'duration')} />
      {hasSourceTime(o) && (
        <>
          <NumField label="Source in" value={o.in} min={0} step={frame} unit="s" onChange={(v) => editObjects(ids, (x, p) => slip(p, x, v), 'in')} />
          <NumField label="Speed" value={o.speed} def={1} min={0.1} max={16} step={0.05} precision={2} unit="×" onChange={(v) => editObjects(ids, (x, p) => setSpeed(x, p, v), 'speed')} />
          {length !== undefined && (
            <div className="hint">
              Source length {length.toFixed(2)}s · showing {o.in.toFixed(2)}s – {(o.in + o.duration * o.speed).toFixed(2)}s
            </div>
          )}
        </>
      )}
      <Field label="Enabled">
        <Toggle value={o.enabled} onChange={(v) => editObjects(ids, (x) => (x.enabled = v), 'enabled')} />
        <span className="hint" style={{ marginLeft: 'auto', fontFamily: 'var(--mono)' }}>
          {timecode(o.start, project.project.fps)}
        </span>
      </Field>
    </Section>
  );
}
