import { useEffect, useState } from 'react';
import type { ProjectInfo } from '../../shared/protocol';
import { api } from '../../state/api';
import { attempt, editor, useEditor } from '../../state/store';
import { openProject, save } from '../../state/sync';
import { COMMANDS } from '../commands';
import { Icon } from '../icons';
import { closeDialog, Modal } from './Modal';

export function ProjectsDialog() {
  const [projects, setProjects] = useState<ProjectInfo[] | null>(null);
  const current = useEditor((s) => s.projectName);
  useEffect(() => {
    attempt(api.listProjects(), "Couldn't list the projects").then((list) => setProjects(list ?? []));
  }, []);
  const open = async (name: string) => {
    if (editor.get().dirty) await save();
    await openProject(name);
    closeDialog();
  };
  return (
    <Modal
      title="Open Project"
      foot={
        <button className="btn blue" onClick={COMMANDS.newProject.run}>
          <Icon name="plus" size={13} /> New Project
        </button>
      }
    >
      {!projects && <div className="hint">Loading…</div>}
      {projects?.length === 0 && <div className="hint">No projects yet.</div>}
      <div className="project-list">
        {projects?.map((p) => (
          <div key={p.name} className="project-row" onClick={() => open(p.name)} style={p.name === current ? { borderColor: 'var(--yellow)' } : undefined}>
            <Icon name="file" size={16} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600 }}>{p.name}</div>
              <div className="meta">{p.file}</div>
            </div>
            <div className="meta">{new Date(p.modified).toLocaleString()}</div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
