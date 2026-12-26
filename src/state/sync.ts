// Keeping the open project and its file the same: opening, saving, autosave, and picking up outside changes.
import { serializeProject } from '../format/serialize';
import { api } from './api';
import { onMessage } from './live';
import { saveSetting } from './storage';
import { applyExternal, editor, loadProject, toast, useEditor } from './store';

const AUTOSAVE_DELAY = 900; // ms after the last edit

export async function openProject(name: string) {
  const p = await api.readProject(name);
  if (loadProject(p.name, p.file, p.text)) saveSetting('lastProject', p.name);
}

export async function save(): Promise<boolean> {
  const { projectName, project } = editor.get();
  if (!projectName) return false;
  editor.set({ saving: true });
  try {
    await api.writeProject(projectName, serializeProject(project));
    // edits made while saving still have to be saved
    editor.set((s) => ({ saving: false, dirty: s.project !== project, diskErrors: null }));
    return true;
  } catch (e) {
    editor.set({ saving: false });
    toast(`Save failed: ${(e as Error).message}`, 'error');
    return false;
  }
}

export function setAutosave(on: boolean) {
  editor.set({ autosave: on });
  saveSetting('autosave', on);
}

/** Follow changes in both directions: outside edits into the editor, and (with autosave on) edits into the file. */
export function installSync() {
  onMessage('file-changed', ({ project, text }) => {
    if (project === editor.get().projectName) applyExternal(text);
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const due = () => {
    const s = editor.get();
    // never overwrite a file that is broken on disk, or that has changes the person hasn't decided about
    return s.autosave && s.dirty && !s.diskErrors && !s.conflict && !!s.projectName;
  };
  useEditor.subscribe((s, prev) => {
    if (s.project === prev.project && s.dirty === prev.dirty && s.autosave === prev.autosave) return;
    if (!due()) return;
    clearTimeout(timer);
    timer = setTimeout(() => due() && save(), AUTOSAVE_DELAY);
  });
}
