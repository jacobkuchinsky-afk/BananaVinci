// Speech-to-text as the editor sees it: what was heard in each source file, the running job, and captions made from it.
import { create } from 'zustand';
import { applyCaptions, buildCaptions, captionOptionsFor, removeCaptions, timelineTranscript, type SourceTranscript } from '../format/transcript';
import type { SttProgress, SttStatus } from '../shared/protocol';
import { api } from './api';
import { onMessage } from './live';
import { loadSetting, saveSetting } from './storage';
import { attempt, commit, editor, toast, useEditor } from './store';
import { save } from './sync';

interface TranscriptState {
  sources: Record<string, SourceTranscript>;
  loadedFor: string | null; // the project these transcripts belong to
  engine: SttStatus['engine'] | null;
  models: string[];
  model: string;
  job: SttProgress | null;
  files: { yaml: string; srt: string } | null;
}

export const useTranscripts = create<TranscriptState>()(() => ({
  sources: {},
  loadedFor: null,
  engine: null,
  models: [],
  model: loadSetting('sttModel', ''),
  job: null,
  files: null,
}));
const { getState: get, setState: set } = useTranscripts;

export async function loadTranscripts() {
  const { projectName } = editor.get();
  if (!projectName) return;
  const loaded = await attempt(Promise.all([api.sttStatus(), api.transcripts(projectName)]), "Couldn't load the transcripts");
  if (!loaded || editor.get().projectName !== projectName) return;
  const [{ engine, models, defaultModel }, { sources, files }] = loaded;
  set((s) => ({ sources, files: files ?? null, loadedFor: projectName, engine, models, model: models.includes(s.model) ? s.model : defaultModel }));
}

export function setSttModel(model: string) {
  set({ model });
  saveSetting('sttModel', model);
}

export async function startTranscription(force = false) {
  const { projectName, dirty, diskErrors } = editor.get();
  if (!projectName) return;
  if (dirty && !diskErrors && !(await save())) return; // the server reads the project from its file
  set({ job: { phase: 'preparing', pct: 0 } });
  if (!(await attempt(api.transcribe(projectName, get().model, force), "Couldn't start transcribing"))) set({ job: null });
}

export function addCaptions() {
  const segments = timelineTranscript(editor.get().project, get().sources);
  if (!segments.length) return toast('Nothing to caption yet. Transcribe the audio first.', 'error');
  let made = { track: '', count: 0 };
  commit((d) => {
    made = applyCaptions(d, buildCaptions(segments, captionOptionsFor(d)));
  });
  toast(`Added ${made.count} captions on track ${made.track}. Select them all to restyle at once.`, 'success');
}

export function clearCaptions() {
  let n = 0;
  commit((d) => {
    n = removeCaptions(d);
  });
  toast(n ? `Removed ${n} auto-captions` : 'No auto-captions to remove');
}

/** Follow transcription jobs, and load the transcripts of whichever project is open. */
export function installTranscripts() {
  const isOpen = (project: string) => project === editor.get().projectName;
  onMessage('stt-progress', ({ project, phase, item, index, total, pct }) => isOpen(project) && set({ job: { phase, item, index, total, pct } }));
  onMessage('stt-done', ({ project, transcribed }) => {
    if (!isOpen(project)) return;
    set({ job: null });
    loadTranscripts();
    toast(transcribed.length ? `Transcribed ${transcribed.join(', ')}` : 'Everything was already transcribed', 'success');
  });
  onMessage('stt-error', ({ project, message }) => {
    if (!isOpen(project)) return;
    set({ job: null });
    toast(`Transcription failed: ${message}`, 'error');
  });
  useEditor.subscribe((s, prev) => {
    if (s.projectName === prev.projectName) return;
    set({ sources: {}, loadedFor: null, files: null, job: null });
    loadTranscripts();
  });
}
