import { useState } from 'react';
import type { ProjectFormat } from '../../format/schema';
import { serializeProject } from '../../format/serialize';
import { api } from '../../state/api';
import { attempt, editor } from '../../state/store';
import { openProject, save } from '../../state/sync';
import { closeDialog, Modal } from './Modal';

const FORMATS: { value: ProjectFormat; label: string; size: string }[] = [
  { value: 'long', label: 'Video', size: '1920×1080 · 16:9' },
  { value: 'short', label: 'Short', size: '1080×1920 · 9:16 · up to 3 min' },
];

/** Asks for a name, for a new project or for a copy of the open one. */
export function NameDialog({ mode }: { mode: 'new' | 'saveAs' }) {
  const [name, setName] = useState(mode === 'saveAs' ? `${editor.get().project.project.name} copy` : 'My Video');
  const [format, setFormat] = useState<ProjectFormat>('long');

  const create = async () => {
    const wanted = name.trim();
    const { project, projectName, dirty } = editor.get();
    if (!wanted) return;
    if (mode === 'new' && dirty) await save();
    const work =
      mode === 'new' ? api.createProject(wanted, format) : api.saveProjectAs(projectName!, wanted, serializeProject({ ...project, project: { ...project.project, name: wanted } }));
    const created = await attempt(work, "Couldn't create the project");
    if (!created) return;
    await openProject(created.name);
    closeDialog();
  };

  return (
    <Modal
      title={mode === 'new' ? 'New Project' : 'Save Project As'}
      foot={
        <>
          <button className="btn" onClick={closeDialog}>
            Cancel
          </button>
          <button className="btn primary" onClick={create} disabled={!name.trim()}>
            {mode === 'new' ? 'Create' : 'Save copy'}
          </button>
        </>
      }
    >
      <div className="form-row">
        <label>Project name</label>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
      </div>
      {mode === 'new' && (
        <div className="form-row">
          <label>Format</label>
          <div className="format-pick" role="radiogroup">
            {FORMATS.map(({ value, label, size }) => (
              <button key={value} role="radio" aria-checked={format === value} className={format === value ? 'on' : ''} onClick={() => setFormat(value)}>
                <span className={`frame ${value}`} />
                <span>
                  <b>{label}</b>
                  <span className="meta">{size}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="hint">
        Creates a folder in <code>projects/</code> with a <code>.banana</code> file, a <code>media/</code> folder{mode === 'saveAs' && ' (media is copied)'} and a <code>renders/</code> folder.
      </div>
    </Modal>
  );
}
