import type { Project, ProjectSettings } from '../../format/schema';
import { commit, useEditor } from '../../state/store';
import { Icon } from '../icons';
import { ColorField, Field, PairField, Section, SelectField, TextField } from './fields';

const SIZES: [width: number, height: number, name: string][] = [
  [1920, 1080, '1080p landscape'],
  [1280, 720, '720p landscape'],
  [3840, 2160, '4K UHD'],
  [1080, 1920, 'Vertical / short form'],
  [1080, 1080, 'Square'],
  [1080, 1350, 'Portrait 4:5'],
];
const FRAME_RATES = [23.976, 24, 25, 30, 50, 60];

/** Shown when nothing is selected. */
export function ProjectInspector({ project }: { project: Project }) {
  const { name, width, height, fps, background } = project.project;
  const file = useEditor((s) => s.projectFile);
  const set = (change: Partial<ProjectSettings>) => commit((d) => Object.assign(d.project, change), { coalesce: `project:${Object.keys(change)}` });
  const pixels = (v: number) => Math.max(16, Math.round(v));
  return (
    <>
      <div className="insp-title">
        <Icon name="file" size={15} />
        <span className="type-chip">project</span>
        <span className="name">{name}</span>
      </div>
      <Section title="Project Settings">
        <TextField label="Name" value={name} onChange={(v) => set({ name: v })} />
        <PairField label="Resolution" la="W" lb="H" a={width} b={height} onA={(v) => set({ width: pixels(v) })} onB={(v) => set({ height: pixels(v) })} />
        <Field label="Presets">
          <select
            className="input"
            value=""
            onChange={(e) => {
              const [w, h] = SIZES[Number(e.target.value)];
              set({ width: w, height: h });
            }}
          >
            <option value="" disabled hidden>
              Choose…
            </option>
            {SIZES.map(([w, h, label], i) => (
              <option key={label} value={i}>
                {label} ({w}×{h})
              </option>
            ))}
          </select>
        </Field>
        <SelectField label="Frame rate" value={String(fps)} onChange={(v) => set({ fps: Number(v) })} options={FRAME_RATES.map((r) => ({ value: String(r), label: `${r} fps` }))} />
        <ColorField label="Background" value={background} def="#000000" onChange={(v) => set({ background: v })} />
      </Section>
      <Section title="Project File">
        <Field label="File">
          <span className="code" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }} title={file}>
            {file}
          </span>
        </Field>
        <Field label="Contents">
          {project.tracks.length} tracks · {project.tracks.reduce((n, t) => n + t.objects.length, 0)} objects · {project.library.length} media
        </Field>
        <div className="hint">
          This is a plain YAML file. Edit it in any editor, or let an AI edit it: BananaVinci reloads it live. See <code>docs/BANANA_FORMAT.md</code>.
        </div>
      </Section>
      <div className="empty">
        <div className="big">Nothing selected</div>
        Click an object on the timeline or in the viewer to edit its properties.
      </div>
    </>
  );
}
