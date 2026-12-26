// Microphone recording (voice-over): pick a mic, watch its level, count down, record while the
// timeline plays, then drop the take onto an audio track at the point where recording started.
import { create } from 'zustand';
import { freeTrack, insertObject } from '../format/timeline';
import { defaultsFor } from '../format/schema';
import { api } from '../state/api';
import { addToLibrary } from '../state/library';
import { loadSetting, saveSetting } from '../state/storage';
import { commit, editor, select, toast } from '../state/store';
import { getAudioContext } from './mediaCache';
import { pause, pauseHooks, play, setKeepRolling, setPreviewMuted } from './playback';

export type VoiceStatus = 'idle' | 'countdown' | 'recording' | 'saving';

interface VoiceState {
  open: boolean;
  devices: { id: string; label: string }[];
  deviceId: string;
  status: VoiceStatus;
  countdown: number; // seconds left in the countdown
  countdownSecs: number; // 0 = no countdown
  playAlong: boolean; // play the timeline while recording
  muteWhileRecording: boolean; // silence the preview while recording (avoid speaker bleed)
  noiseSuppression: boolean;
  startedAt: number; // performance.now() when recording began
  startTime: number; // timeline seconds where the take starts
  error: string | null;
}

export const useVoice = create<VoiceState>()(() => ({
  open: false,
  devices: [],
  deviceId: loadSetting('voice.deviceId', ''),
  status: 'idle',
  countdown: 0,
  countdownSecs: loadSetting('voice.countdownSecs', 3),
  playAlong: loadSetting('voice.playAlong', true),
  muteWhileRecording: loadSetting('voice.muteWhileRecording', true),
  noiseSuppression: loadSetting('voice.noiseSuppression', false), // off: browsers dull the voice, and the server cleans up every take
  startedAt: 0,
  startTime: 0,
  error: null,
}));
const V = useVoice;

let stream: MediaStream | null = null;
let analyser: AnalyserNode | null = null;
let sourceNode: MediaStreamAudioSourceNode | null = null;
let recorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let countdownTimer: ReturnType<typeof setTimeout> | null = null;

export const getAnalyser = () => analyser;
/** The open microphone (null until openMic). The script teleprompter listens to it too. */
export const getMicStream = () => stream;

/** List microphones. Labels are only available after permission has been granted once. */
export async function refreshDevices() {
  const all = await navigator.mediaDevices.enumerateDevices();
  const devices = all
    .filter((d) => d.kind === 'audioinput')
    .map((d, i) => ({ id: d.deviceId, label: d.label || (d.deviceId === 'default' ? 'Default microphone' : `Microphone ${i + 1}`) }));
  const cur = V.getState().deviceId;
  V.setState({ devices, deviceId: devices.some((d) => d.id === cur) ? cur : (devices[0]?.id ?? '') });
}

/** Open (or re-open) the selected microphone and connect the level meter. */
export async function openMic(deviceId = V.getState().deviceId) {
  closeMic();
  try {
    const ns = V.getState().noiseSuppression;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: ns,
        autoGainControl: false,
        channelCount: 1,
      },
    });
    const ctx = getAudioContext();
    sourceNode = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    sourceNode.connect(analyser); // analyser only: we never play the mic back (no feedback)
    const actual = stream.getAudioTracks()[0]?.getSettings().deviceId;
    V.setState({ error: null, deviceId: actual ?? deviceId });
    saveSetting('voice.deviceId', actual ?? deviceId);
    await refreshDevices();
  } catch (e: any) {
    const msg =
      e?.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow it in the browser (padlock icon in the address bar) and try again.'
        : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError'
          ? 'That microphone is not available. Pick another one.'
          : `Could not open the microphone: ${e?.message ?? e}`;
    V.setState({ error: msg });
  }
}

export function closeMic() {
  sourceNode?.disconnect();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  analyser = null;
  sourceNode = null;
}

export async function openVoicePanel() {
  V.setState({ open: true });
  await openMic();
}

export function closeVoicePanel() {
  if (V.getState().status !== 'idle') cancelVoice();
  closeMic();
  V.setState({ open: false });
}

export function setVoiceOption<K extends 'countdownSecs' | 'playAlong' | 'muteWhileRecording' | 'noiseSuppression'>(key: K, value: VoiceState[K]) {
  V.setState({ [key]: value } as Partial<VoiceState>);
  saveSetting(`voice.${key}`, value);
  if (key === 'noiseSuppression') openMic();
}

function beep(freq: number, dur = 0.09) {
  try {
    const ctx = getAudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur);
  } catch {}
}

/** Red button: count down, then record. */
export async function startVoice() {
  const s = V.getState();
  if (s.status !== 'idle') return;
  if (!stream) await openMic();
  if (!stream) return;
  if (editor.get().playing) pause();
  if (s.countdownSecs <= 0) return beginRecording();
  V.setState({ status: 'countdown', countdown: s.countdownSecs });
  const step = (n: number) => {
    if (V.getState().status !== 'countdown') return;
    if (n <= 0) return beginRecording();
    V.setState({ countdown: n });
    beep(n === 1 ? 880 : 660);
    countdownTimer = setTimeout(() => step(n - 1), 1000);
  };
  step(s.countdownSecs);
}

function pickMime() {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return options.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? '';
}

function beginRecording() {
  if (!stream) return;
  const s = V.getState();
  chunks = [];
  const mime = pickMime();
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 192000 } : undefined);
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => finishRecording();
  recorder.onstart = () => {
    // the take starts where the playhead is the moment the recorder actually starts
    V.setState({ status: 'recording', startedAt: performance.now(), startTime: editor.get().playhead, countdown: 0 });
  };
  recorder.onerror = () => endUnexpectedly('the browser stopped the recorder');
  // if the microphone goes away mid-take (unplugged, Bluetooth headset switching mode, taken by another app), say so
  for (const track of stream.getAudioTracks()) track.onended = () => endUnexpectedly('the microphone disconnected or was taken by another app');
  if (s.muteWhileRecording) setPreviewMuted(true);
  setKeepRolling(true); // the timeline keeps playing past its end / Out point until you stop
  recorder.start(250);
  if (s.playAlong) play();
}

function endUnexpectedly(why: string) {
  if (V.getState().status !== 'recording') return;
  toast(`Recording stopped: ${why}. What was recorded so far is kept.`, 'error');
  stopVoice();
}

/** Stop button (or Space / reaching the end of the timeline). */
export function stopVoice() {
  const s = V.getState();
  if (s.status === 'countdown') return cancelVoice();
  if (s.status !== 'recording' || !recorder) return;
  setKeepRolling(false);
  if (recorder.state !== 'inactive') recorder.stop();
  if (editor.get().playing) pause();
  setPreviewMuted(false);
}

export function cancelVoice() {
  if (countdownTimer) clearTimeout(countdownTimer);
  countdownTimer = null;
  if (recorder && recorder.state !== 'inactive') {
    recorder.onstop = null;
    recorder.stop();
  }
  recorder = null;
  chunks = [];
  setKeepRolling(false);
  setPreviewMuted(false);
  if (editor.get().playing) pause();
  V.setState({ status: 'idle', countdown: 0 });
}


async function finishRecording() {
  const s = V.getState();
  const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
  recorder = null;
  chunks = [];
  setPreviewMuted(false);
  const name = editor.get().projectName;
  if (!name || blob.size < 1000) {
    V.setState({ status: 'idle' });
    toast('Recording was empty', 'error');
    return;
  }
  V.setState({ status: 'saving' });
  try {
    const { item, warning } = await api.uploadRecording(name, blob);
    const duration = item.duration ?? 1;
    let placed = '';
    let trackId = '';
    commit((d) => {
      const source = addToLibrary(d, item);
      const track = freeTrack(d, 'audio', s.startTime, s.startTime + duration);
      placed = insertObject(d, track.id, defaultsFor('audio', { source, start: s.startTime, duration }), false).id;
      trackId = track.id;
    });
    select([placed]);
    if (warning) toast(warning, 'error');
    else toast(`Voice recording added to ${trackId} at ${s.startTime.toFixed(2)}s`, 'success');
  } catch (e) {
    toast(`Saving the recording failed: ${(e as Error).message}`, 'error');
  } finally {
    V.setState({ status: 'idle' });
  }
}

export function installVoice() {
  // pausing the timeline ends the take (it doesn't pause by itself at the end while recording: see setKeepRolling)
  pauseHooks.add(() => {
    if (V.getState().status === 'recording') stopVoice();
  });
  // a microphone was plugged in or out (`mediaDevices` is missing on pages that aren't on https or localhost)
  navigator.mediaDevices?.addEventListener('devicechange', () => {
    if (V.getState().open) refreshDevices();
  });
}
