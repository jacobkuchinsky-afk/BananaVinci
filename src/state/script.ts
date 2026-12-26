// The script plan (<name>.script.yaml): what to say and what to show, read off the teleprompter while recording.
import { create } from 'zustand';
import { followPosition, parseScript, scriptWords, type Script, type ScriptWord } from '../format/script';
import { api } from './api';
import { onMessage } from './live';
import { loadSetting, saveSetting } from './storage';
import { attempt, editor, useEditor } from './store';

interface ScriptState {
  loadedFor: string | null;
  file: string;
  script: Script | null; // null: no script file
  error: string | null; // the file has mistakes in it
  words: ScriptWord[];
  pos: number; // index of the next script word to be said
  heardAt: number; // performance.now() when the voice last matched the script
  prompter: boolean; // show the big teleprompter over the viewer while recording
}

export const useScript = create<ScriptState>()(() => ({
  loadedFor: null,
  file: '',
  script: null,
  error: null,
  words: [],
  pos: 0,
  heardAt: 0,
  prompter: loadSetting('teleprompter', true),
}));
const { getState: get, setState: set } = useScript;

function show(text: string | null) {
  const { projectName } = editor.get();
  if (text === null) return set({ loadedFor: projectName, script: null, error: null, words: [], pos: 0 });
  const r = parseScript(text);
  if (!r.ok) return set({ loadedFor: projectName, error: r.error });
  const words = scriptWords(r.script);
  // an edit to the script keeps your place in it; another project starts at the top
  const pos = get().loadedFor === projectName ? Math.min(get().pos, words.length) : 0;
  set({ loadedFor: projectName, script: r.script, error: null, words, pos });
}

export async function loadScript() {
  const { projectName } = editor.get();
  if (!projectName) return;
  const r = await attempt(api.readScript(projectName), "Couldn't load the script");
  if (!r || editor.get().projectName !== projectName) return;
  set({ file: r.file });
  show(r.text);
}

/** Load the open project's script, and reload it when its file changes. */
export function installScript() {
  onMessage('script-changed', ({ project, text }) => project === editor.get().projectName && show(text));
  useEditor.subscribe((s, prev) => s.projectName !== prev.projectName && loadScript());
}

/** Jump to the start of a beat (clicking a line). */
export function goToBeat(beat: number) {
  const { words } = get();
  const i = words.findIndex((w) => w.beat >= beat);
  set({ pos: i < 0 ? words.length : i });
}

/** Move along with what was just heard. Words that aren't in the script are ignored. */
export function followVoice(heard: string) {
  const { words, pos } = get();
  const next = followPosition(words, heard, pos);
  if (next !== null) set({ pos: next, heardAt: performance.now() });
}

/** The beat being read right now (the last one, once everything was said). */
export const currentBeat = ({ words, pos }: Pick<ScriptState, 'words' | 'pos'>) => words[Math.min(pos, words.length - 1)]?.beat ?? 0;

export function setPrompter(on: boolean) {
  set({ prompter: on });
  saveSetting('teleprompter', on);
}
