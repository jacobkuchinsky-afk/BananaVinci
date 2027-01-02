import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { stopEditor } from './editor';
import { leaveNote } from './editorCode';
import { instructions } from './instructions';
import { allJobs } from './jobs';
import { registerLook } from './tools/look';
import { registerMediaTools } from './tools/media';
import { registerProjectTools } from './tools/projects';
import { registerScene3dTools } from './tools/scene3d';
import { registerSlowTools } from './tools/slow';
import { registerStyleTools } from './tools/styles';

function createServer() {
  const server = new McpServer({ name: 'bananavinci', version: '1.0.0' }, { instructions: instructions() });
  registerProjectTools(server);
  registerStyleTools(server);
  registerLook(server);
  registerMediaTools(server);
  registerSlowTools(server);
  registerScene3dTools(server);
  return server;
}

export function serve() {
  leaveNote(); // so that BananaVinci3D finds this editor, also when it was never opened
  serveStdio(createServer, { onerror: (e) => console.error('[mcp]', e.message) });
  let ending = false;
  const end = () => {
    if (ending) return;
    ending = true;
    allJobs().forEach((job) => job.cancel());
    setTimeout(() => process.exit(), 5000).unref();
    void stopEditor().finally(() => process.exit());
  };
  process.stdin.once('end', end).once('close', end);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, end);
}
