// The WebSockets: /ws carries live updates and exports, /ws/listen the teleprompter's microphone.
import type { Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ClientMessage, ServerMessage } from '../src/shared/protocol';
import { ExportJob } from './export/job';
import { refusal } from './guard';
import { listenSession } from './teleprompter';

export function attachSockets(server: Server) {
  const live = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 ** 2 }); // one message can be a whole raw frame
  const listen = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 ** 2 });
  live.on('connection', editorSession);
  listen.on('connection', listenSession);

  server.on('upgrade', (req, socket, head) => {
    const target = req.url === '/ws' ? live : req.url === '/ws/listen' ? listen : null;
    if (!target) return; // Vite's own socket (hot reload)
    if (refusal(req)) return void socket.destroy();
    target.handleUpgrade(req, socket, head, (ws) => target.emit('connection', ws, req));
  });

  return {
    /** Send a message to every open editor. */
    broadcast(msg: ServerMessage) {
      const data = JSON.stringify(msg);
      for (const ws of live.clients) if (ws.readyState === ws.OPEN) ws.send(data);
    },
  };
}

/** One open editor. It can run one export at a time. */
function editorSession(ws: WebSocket) {
  let job: ExportJob | null = null;
  const send = (msg: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));
  const cancel = () => {
    job?.cancel();
    job = null;
  };

  ws.on('message', async (data, isBinary) => {
    if (isBinary) return job?.frame(data as Buffer);
    const msg = JSON.parse(String(data)) as ClientMessage;
    if (msg.type === 'export-end') job?.finish();
    else cancel();
    if (msg.type !== 'export-start') return;
    try {
      job = await ExportJob.start(msg.projectName, msg.project, msg.settings, send);
      if (ws.readyState === ws.OPEN) send({ type: 'export-ready' });
      else cancel();
    } catch (e) {
      send({ type: 'export-error', message: (e as Error).message });
    }
  });
  ws.on('close', cancel);
}
