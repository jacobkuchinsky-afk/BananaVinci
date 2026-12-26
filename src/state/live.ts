// The live connection to the server (/ws): file changes and progress come in, exports go out.
import type { ClientMessage, ServerMessage } from '../shared/protocol';

type Handler<T extends ServerMessage['type']> = (msg: Extract<ServerMessage, { type: T }>) => void;

const handlers = new Map<ServerMessage['type'], Set<Handler<any>>>();
const disconnected = new Set<() => void>();
let socket: WebSocket | null = null;

/** Call `fn` for every message of this type. Returns a function that stops it. */
export function onMessage<T extends ServerMessage['type']>(type: T, fn: Handler<T>): () => void {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type)!.add(fn);
  return () => void handlers.get(type)!.delete(fn);
}

/** Call `fn` when the connection drops. Returns a function that stops it. */
export function onDisconnect(fn: () => void): () => void {
  disconnected.add(fn);
  return () => void disconnected.delete(fn);
}

export const isConnected = () => socket?.readyState === WebSocket.OPEN;
export const send = (msg: ClientMessage) => socket?.send(JSON.stringify(msg));
/** One frame of an export (see ClientMessage). */
export const sendFrame = (data: BufferSource) => socket?.send(data);

export const socketUrl = (path: string) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;

/** Connect, and reconnect whenever the server restarts. */
export function connect() {
  const ws = new WebSocket(socketUrl('/ws'));
  ws.onopen = () => (socket = ws);
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data) as ServerMessage;
    handlers.get(msg.type)?.forEach((fn) => fn(msg));
  };
  ws.onclose = () => {
    socket = null;
    disconnected.forEach((fn) => fn());
    setTimeout(connect, 1000);
  };
}
