// Listens to the microphone while you record or rehearse, and moves the teleprompter along with your voice. The audio
// goes to the server (/ws/listen), which answers with the words it heard.
import { create } from 'zustand';
import type { ListenClientMessage, ListenServerMessage } from '../shared/protocol';
import { socketUrl } from '../state/live';
import { followVoice, useScript } from '../state/script';
import { getAudioContext } from './mediaCache';
import { getMicStream, openMic, useVoice } from './voice';

const SEND_RATE = 16000; // samples per second the speech model expects
const CONTEXT_WORDS = 40;

interface ListenerState {
  status: 'off' | 'starting' | 'on' | 'error';
  message: string;
  rehearsing: boolean; // listening without recording
}

export const useListener = create<ListenerState>()(() => ({ status: 'off', message: '', rehearsing: false }));
const { getState: get, setState: set } = useListener;

let socket: WebSocket | null = null;
let disconnectMic = () => {};

/**
 * Tell the speech model what was just said, so it hears the next words better. It must not get the lines that are
 * coming up: it would finish a half-heard line by itself, and the teleprompter would run ahead of the voice.
 */
function sendContext() {
  if (socket?.readyState !== WebSocket.OPEN) return;
  const { words, pos } = useScript.getState();
  const text = words.slice(Math.max(0, pos - CONTEXT_WORDS), pos).map((w) => w.text).join(' ');
  socket.send(JSON.stringify({ type: 'prompt', text } satisfies ListenClientMessage));
}

/** Convert the microphone's audio to what the server expects: 16 kHz, 16-bit. */
function resample(input: Float32Array, rate: number): Int16Array<ArrayBuffer> {
  const ratio = rate / SEND_RATE;
  const out = new Int16Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    // average the samples this one stands for (a cheap low-pass)
    const from = Math.floor(i * ratio);
    const to = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j++) sum += input[j];
    out[i] = Math.max(-32768, Math.min(32767, Math.round((sum / Math.max(1, to - from)) * 32767)));
  }
  return out;
}

/** Send the microphone to `ws` until the returned function is called. */
function streamMic(stream: MediaStream, ws: WebSocket) {
  const ctx = getAudioContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  const mic = ctx.createMediaStreamSource(stream);
  const reader = ctx.createScriptProcessor(4096, 1, 1);
  const silence = ctx.createGain();
  silence.gain.value = 0; // a ScriptProcessor only runs when it's connected to the speakers, so connect it silently
  reader.onaudioprocess = (e) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(resample(e.inputBuffer.getChannelData(0), ctx.sampleRate).buffer);
  };
  mic.connect(reader).connect(silence).connect(ctx.destination);
  return () => {
    reader.onaudioprocess = null;
    for (const node of [mic, reader, silence]) node.disconnect();
  };
}

async function startListening() {
  disconnect();
  if (!useScript.getState().words.length) return;
  if (!getMicStream()) await openMic();
  const stream = getMicStream();
  if (!stream) return set({ status: 'error', message: useVoice.getState().error ?? 'No microphone' });

  set({ status: 'starting', message: 'Loading speech recognition…' });
  const ws = new WebSocket(socketUrl('/ws/listen'));
  socket = ws;
  ws.onopen = sendContext;
  ws.onmessage = (e) => {
    if (socket !== ws) return;
    const msg = JSON.parse(e.data) as ListenServerMessage;
    if (msg.type === 'ready') set({ status: 'on', message: `Following your voice (${msg.engine})` });
    if (msg.type === 'error') set({ status: 'error', message: msg.message });
    if (msg.type === 'heard') followVoice(msg.text);
  };
  ws.onclose = () => {
    if (socket === ws && get().status !== 'error') set({ status: 'off', message: '' });
  };
  disconnectMic = streamMic(stream, ws);
}

function disconnect() {
  disconnectMic();
  disconnectMic = () => {};
  const ws = socket;
  socket = null;
  ws?.close();
}

export function stopListening() {
  disconnect();
  set({ status: 'off', message: '', rehearsing: false });
}

/** Listen without recording: practise the script and watch the teleprompter follow. */
export async function toggleRehearsal() {
  if (get().rehearsing) return stopListening();
  set({ rehearsing: true });
  await startListening();
}

/** Follow the script during every voice-over take, whichever button started it. */
export function installListener() {
  const recording = (status: string) => status === 'countdown' || status === 'recording';
  useVoice.subscribe((v, prev) => {
    if (recording(v.status) === recording(prev.status)) return;
    if (recording(v.status)) {
      set({ rehearsing: false });
      startListening(); // a take opens the microphone again, so connect to the new stream
    } else stopListening();
  });
  // a jump (or a matched word) changes what the speech model should expect next
  useScript.subscribe((s, prev) => s.pos !== prev.pos && sendContext());
}
