import { createRoot } from 'react-dom/client';
import * as exporter from './engine/export/exporter';
import * as stills from './engine/export/stills';
import * as playback from './engine/playback';
import * as recorder from './engine/recorder';
import { install } from './install';
import { api } from './state/api';
import { isConnected } from './state/live';
import { loadSetting } from './state/storage';
import * as store from './state/store';
import { openProject } from './state/sync';
import { App } from './ui/App';
import './ui/theme.css';

/** Open the project from last time, or the demo, or whatever there is. */
async function openFirstProject() {
  const names = (await api.listProjects()).map((p) => p.name);
  const name = [loadSetting('lastProject', ''), 'demo'].find((n) => names.includes(n)) ?? names[0];
  if (name) await openProject(name);
  else store.editor.set({ dialog: 'new' });
}

// For the browser console and server/headless.ts: bv.editor.get().project, bv.store.undo(), ...
declare global {
  interface Window {
    bv: object;
  }
}
window.bv = { editor: store.editor, store, playback, recorder, exporter, stills, isConnected };

install();
createRoot(document.getElementById('root')!).render(<App />);
store.attempt(openFirstProject(), "Couldn't open a project");

// Ask before closing the tab with unsaved edits.
window.addEventListener('beforeunload', (e) => {
  if (store.editor.get().dirty) e.preventDefault();
});
