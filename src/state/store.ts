// The editor's state: the open project with its undo history, what is selected, and what the screen shows.
//
// There are three ways to change it. Pick the right one:
//   commit(recipe)                  an edit to the project. One undo step. (editObjects: the same, for objects by id.)
//   setLive(before, recipe) ...     an edit that follows the mouse. Call setLive on every move, always from the same
//   endLive(before)                 `before`, then endLive once. The whole drag becomes one undo step.
//   editor.set({ ... })             anything that isn't part of the project (selection, playhead, open dialog).
import { freeze, produce } from 'immer';
import { create } from 'zustand';
import { emptyProject, type Project, type TimelineObject } from '../format/schema';
import { parseProject } from '../format/parse';
import type { FormatIssue } from '../format/yamlDoc';
import { serializeProject } from '../format/serialize';
import { findObject, projectDuration } from '../format/timeline';
import type { Smoothing } from '../format/recording';
import { loadSetting } from './storage';

export type Tool = 'select' | 'blade' | 'slip';

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'success';
}

export interface ExportProgress {
  frame: number;
  total: number;
  status: 'preparing' | 'rendering' | 'encoding' | 'done' | 'error' | 'cancelled';
  message?: string;
  /** Frames rendered per second so far (for the time-left estimate). */
  speed?: number;
  file?: string;
}

export interface EditorState {
  projectName: string | null;
  projectFile: string;
  project: Project;
  dirty: boolean;
  saving: boolean;
  past: Project[];
  future: Project[];
  coalesce: { key: string; time: number } | null;

  selection: string[];
  selectedLibrary: string | null;
  selectedTrack: string | null;

  playhead: number;
  playing: boolean;
  rate: number;
  loop: boolean;
  inPoint: number | null;
  outPoint: number | null;

  tool: Tool;
  snapping: boolean;
  zoom: number; // timeline pixels per second
  autosave: boolean;
  /** Vertical projects: shade where YouTube's Shorts UI covers the picture. */
  safeZones: boolean;

  diskErrors: FormatIssue[] | null; // the file on disk currently fails to parse
  conflict: Project | null; // external change arrived while we had unsaved edits
  toasts: Toast[];
  dialog: null | 'export' | 'projects' | 'shortcuts' | 'saveAs' | 'new';
  exportProgress: ExportProgress | null;
  libraryVersion: number;

  bottomTab: 'timeline' | 'graph' | 'transcript' | 'script';
  /** Graph editor: which property curve is shown, and which keyframes (by object-local time) are selected. */
  graphPath: string;
  graphKeys: number[];

  recording: boolean;
  recordTarget: string | null;
  recordSpeed: number; // playback rate while recording (0.5 = slow motion, easier to perform)
  recordSmoothing: Smoothing;
}

const HISTORY_LIMIT = 200;
let toastId = 1;

const initial: EditorState = {
  projectName: null,
  projectFile: '',
  project: freeze(emptyProject(), true),
  dirty: false,
  saving: false,
  past: [],
  future: [],
  coalesce: null,
  selection: [],
  selectedLibrary: null,
  selectedTrack: null,
  playhead: 0,
  playing: false,
  rate: 1,
  loop: false,
  inPoint: null,
  outPoint: null,
  tool: 'select',
  snapping: true,
  zoom: 60,
  autosave: loadSetting('autosave', true),
  safeZones: loadSetting('safeZones', false),
  diskErrors: null,
  conflict: null,
  toasts: [],
  dialog: null,
  exportProgress: null,
  libraryVersion: 0,
  bottomTab: 'timeline',
  graphPath: 'transform.x',
  graphKeys: [],
  recording: false,
  recordTarget: null,
  recordSpeed: 1,
  recordSmoothing: 'exact',
};

export const useEditor = create<EditorState>()(() => initial);
const set = useEditor.setState;
const get = useEditor.getState;

// ----------------------------------------------------------------------------- project / history

/** Show a project file. Returns false when it has errors (the editor lists them). */
export function loadProject(name: string, file: string, text: string): boolean {
  const r = parseProject(text);
  if (!r.ok) {
    set({ projectName: name, projectFile: file, diskErrors: r.errors, project: freeze(emptyProject(name), true), dirty: false, past: [], future: [] });
    toast(`${file} has errors. Fix the file and it will reload`, 'error');
    return false;
  }
  set({
    projectName: name,
    projectFile: file,
    project: freeze(r.project, true),
    dirty: false,
    past: [],
    future: [],
    selection: [],
    selectedLibrary: null,
    playhead: 0,
    playing: false,
    inPoint: null,
    outPoint: null,
    diskErrors: null,
    conflict: null,
  });
  for (const w of r.warnings) toast(`line ${w.line}: ${w.message}`, 'info');
  return true;
}

/** Changes a project in place. It gets a draft (from immer), so the original is never touched. */
export type Recipe = (draft: Project) => void;

const change = (p: Project, recipe: Recipe): Project =>
  produce(p, (draft) => {
    recipe(draft as Project);
  });

/** Apply an edit as one undo step. Edits with the same `coalesce` key within 700 ms merge into one step. */
export function commit(recipe: Recipe, opts: { coalesce?: string } = {}) {
  const s = get();
  const next = change(s.project, recipe);
  if (next === s.project) return;
  const now = performance.now();
  const merge = opts.coalesce && s.coalesce && s.coalesce.key === opts.coalesce && now - s.coalesce.time < 700;
  set({
    project: next,
    past: merge ? s.past : [...s.past.slice(-HISTORY_LIMIT + 1), s.project],
    future: [],
    dirty: true,
    coalesce: opts.coalesce ? { key: opts.coalesce, time: now } : null,
  });
  pruneSelection();
}

/** Change some objects by id, as one undo step. Changes in a row with the same `key` (dragging a slider) merge into one. */
export function editObjects(ids: string[], edit: (o: TimelineObject, project: Project) => void, key?: string) {
  commit(
    (d) => {
      for (const id of ids) {
        const found = findObject(d, id);
        if (found) edit(found.obj, d);
      }
    },
    { coalesce: key && `${ids.join(',')}:${key}` },
  );
}

/** During a drag: show `before` with `recipe` applied, without an undo step. */
export function setLive(before: Project, recipe: Recipe) {
  set({ project: change(before, recipe) });
}

/** Finish a drag: record `before` as the undo step. */
export function endLive(before: Project) {
  const s = get();
  if (s.project === before) return;
  set({ past: [...s.past.slice(-HISTORY_LIMIT + 1), before], future: [], dirty: true, coalesce: null });
  pruneSelection();
}

export function undo() {
  const s = get();
  const prev = s.past[s.past.length - 1];
  if (!prev) return;
  set({ project: prev, past: s.past.slice(0, -1), future: [s.project, ...s.future], dirty: true, coalesce: null });
  pruneSelection();
}

export function redo() {
  const s = get();
  const next = s.future[0];
  if (!next) return;
  set({ project: next, future: s.future.slice(1), past: [...s.past, s.project], dirty: true, coalesce: null });
  pruneSelection();
}

function pruneSelection() {
  const s = get();
  const sel = s.selection.filter((id) => findObject(s.project, id));
  if (sel.length !== s.selection.length) set({ selection: sel });
}

/** The file changed on disk (an AI or another editor saved it). */
export function applyExternal(text: string) {
  const r = parseProject(text);
  if (!r.ok) {
    set({ diskErrors: r.errors });
    return;
  }
  const s = get();
  set({ diskErrors: null });
  if (serializeProject(r.project) === serializeProject(s.project)) {
    set({ dirty: false });
    return;
  }
  if (s.dirty) {
    set({ conflict: freeze(r.project, true) });
    return;
  }
  replaceFromDisk(r.project);
  toast('Reloaded: the project file changed on disk', 'info');
  for (const w of r.warnings) toast(`line ${w.line}: ${w.message}`, 'info');
}

export function replaceFromDisk(p: Project) {
  const s = get();
  set({
    project: freeze(p, true),
    past: [...s.past.slice(-HISTORY_LIMIT + 1), s.project],
    future: [],
    dirty: false,
    conflict: null,
    coalesce: null,
  });
  pruneSelection();
}

// ----------------------------------------------------------------------------- selection / ui

/** Select objects. `toggle` adds or removes them from the current selection (Shift+click). */
export function select(ids: string[], mode: 'replace' | 'toggle' = 'replace') {
  const s = get();
  const kept = s.selection.filter((id) => !ids.includes(id));
  const selection = mode === 'replace' ? ids : [...kept, ...ids.filter((id) => !s.selection.includes(id))];
  set({ selection, selectedLibrary: selection.length ? null : s.selectedLibrary });
}

export function setPlayhead(t: number) {
  const s = get();
  const fps = s.project.project.fps;
  const max = Math.max(projectDuration(s.project), 0) + 3600;
  set({ playhead: Math.min(Math.max(0, Math.round(t * fps) / fps), max) });
}

export function toast(text: string, kind: Toast['kind'] = 'info') {
  const id = toastId++;
  set({ toasts: [...get().toasts.slice(-4), { id, text, kind }] });
  setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), kind === 'error' ? 7000 : 3500);
}

/** Wait for `work`. When it fails, show `whatFailed` and the reason, and resolve to undefined. */
export async function attempt<T>(work: Promise<T>, whatFailed: string): Promise<T | undefined> {
  try {
    return await work;
  } catch (e) {
    toast(`${whatFailed}: ${(e as Error).message}`, 'error');
  }
}

export const editor = { get, set };
