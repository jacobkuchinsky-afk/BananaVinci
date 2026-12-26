// Live listening for the teleprompter: the browser streams the microphone here while someone reads the script, and
// python/stt_live.py says which words it heard, a few times a second.
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import readline from 'node:readline';
import type { WebSocket } from 'ws';
import type { ListenClientMessage, ListenServerMessage } from '../src/shared/protocol';
import { startPython } from './python';
import { cachedModels } from './transcribe';

const RATE = 16000;
const WINDOW_S = 4; // how much recent audio each request transcribes
const MIN_NEW_S = 0.35; // wait for at least this much new audio between requests

type Reply = { id: number; text?: string; error?: string; ms?: number };
let worker: { child: ChildProcessWithoutNullStreams; ready: Promise<string>; pending: Map<number, (r: Reply) => void> } | null = null;
let users = 0;
let stopTimer: ReturnType<typeof setTimeout> | null = null;
let nextId = 1;

function liveModel() {
  const m = cachedModels();
  return ['base.en', 'small.en', 'tiny.en', 'base', 'small'].find((x) => m.includes(x)) ?? 'base.en';
}

function getWorker() {
  if (worker && worker.child.exitCode === null) return worker;
  const child = startPython('stt_live.py', ['--model', liveModel()]);
  const pending = new Map<number, (r: Reply) => void>();
  let markReady: (s: string) => void;
  let fail: (e: Error) => void;
  const ready = new Promise<string>((res, rej) => ((markReady = res), (fail = rej)));
  ready.catch(() => {});
  let err = '';
  child.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.ready) {
      console.log(`[teleprompter] live listening ready (${msg.model} on ${msg.device})`);
      return markReady(`${msg.model} on ${msg.device}`);
    }
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  });
  child.on('error', (e) => fail(e)); // no Python at all
  child.on('exit', (code) => {
    fail(new Error(`the listening worker stopped (${code}): ${err.trim().split('\n').pop() ?? ''}`));
    for (const fn of pending.values()) fn({ id: 0, error: 'the listening worker stopped' });
    if (worker?.child === child) worker = null;
  });
  worker = { child, ready, pending };
  return worker;
}

function hear(audio: Int16Array, prompt: string): Promise<Reply> {
  const w = getWorker();
  const id = nextId++;
  return new Promise((resolve) => {
    w.pending.set(id, resolve);
    w.child.stdin.write(JSON.stringify({ id, audio: Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength).toString('base64'), prompt }) + '\n');
  });
}

/**
 * One listening session. The browser sends 16 kHz mono int16 audio as binary messages, and `prompt` messages with the
 * words said last (as context). The answer is a `heard` message a few times a second.
 */
export function listenSession(ws: WebSocket) {
  const send = (msg: ListenServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));
  users++;
  if (stopTimer) clearTimeout(stopTimer);
  const w = getWorker();
  w.ready.then(
    (engine) => send({ type: 'ready', engine }),
    (e) => send({ type: 'error', message: String(e.message ?? e) }),
  );
  const buf = new Int16Array(RATE * WINDOW_S);
  let filled = 0;
  let fresh = 0; // samples received since the last request
  let loud = false; // was any of the new audio above the noise floor
  let busy = false;
  let prompt = '';
  let closed = false;

  const tick = async () => {
    if (busy || closed || fresh < RATE * MIN_NEW_S) return;
    if (!loud) return void (fresh = 0); // silence: nothing to follow (and Whisper invents words on silence)
    busy = true;
    fresh = 0;
    loud = false;
    try {
      await w.ready;
      const r = await hear(buf.slice(buf.length - filled), prompt);
      if (!closed) send(r.error ? { type: 'error', message: r.error } : { type: 'heard', text: r.text ?? '', ms: r.ms });
    } catch {
      /* reported through `ready` */
    } finally {
      busy = false;
    }
    tick();
  };

  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      const msg = JSON.parse(String(data)) as ListenClientMessage;
      prompt = msg.text.slice(0, 800);
      return;
    }
    const b = data as Buffer;
    const s = new Int16Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 2));
    const n = Math.min(s.length, buf.length);
    buf.copyWithin(0, n);
    buf.set(s.subarray(s.length - n), buf.length - n);
    filled = Math.min(buf.length, filled + n);
    fresh += n;
    loud ||= s.some((v) => Math.abs(v) > 700);
    tick();
  });
  ws.on('close', () => {
    closed = true;
    users--;
    // keep the model loaded for a while: the next take usually follows soon
    if (users <= 0) stopTimer = setTimeout(() => worker?.child.stdin.end(), 10 * 60 * 1000);
  });
}
