// Starts BananaVinci: the API, live updates and the editor page, all on one port.
import http from 'node:http';
import path from 'node:path';
import { createServer as createVite } from 'vite';
import { createApp } from './app';
import { catalog, watchAssets } from './assets/catalog';
import { resolveAssetRefs } from './assets/inProjects';
import { requests } from './assets/requests';
import { HOST } from './guard';
import { APP_DIR, ASSETS_DIR, PROJECTS_DIR } from './paths';
import { leaveNote } from './programs';
import { prepareProjects, projectChangeHooks, watchProjectMedia, watchProjects } from './projects';
import { watchScripts } from './scriptPlan';
import { attachSockets } from './sockets';
import { scheduleTranscriptRefresh } from './transcribe';

const PORT = Number(process.env.PORT || 5173);

prepareProjects();
leaveNote();

const server = http.createServer();
const { broadcast } = attachSockets(server);
const app = createApp(broadcast);
server.on('request', app);

// ----------------------------------------------------------------------------- files that change on disk
watchProjects(
  (project, text) => {
    console.log(`[projects] ${project} changed on disk, updating the editor`);
    broadcast({ type: 'file-changed', project, text });
  },
  // `- { id: boom, asset: explosion-sfx }`, written by hand or by an AI: copy the asset in before the editor sees it
  async (file) => {
    const { resolved, errors } = await resolveAssetRefs(file);
    for (const r of resolved) console.log(`[assets] ${path.basename(file)}: copied asset "${r.asset}" to ${r.file}`);
    for (const e of errors) console.log(`[assets] ${path.basename(file)}: ${e}`);
    return resolved.length > 0;
  },
);
projectChangeHooks.add(scheduleTranscriptRefresh);
watchProjectMedia((project, file) => broadcast({ type: 'media-changed', project, file }));
watchScripts((project, text) => broadcast({ type: 'script-changed', project, text }));

catalog.onChange(() => broadcast({ type: 'assets-changed' }));
watchAssets();
requests.onChange(() => broadcast({ type: 'asset-requests-changed' }));
requests.watch('asset requests');

// ----------------------------------------------------------------------------- the editor page
const vite = await createVite({
  root: APP_DIR,
  appType: 'spa',
  server: { middlewareMode: true, hmr: { server }, allowedHosts: true }, // guard.ts checks the host
});
app.use(vite.middlewares);

server.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.error(`Port ${PORT} is already in use. Is BananaVinci running in another window? To use another port, set PORT.`);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`\n  BananaVinci is running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}\n\n  Projects: ${PROJECTS_DIR}\n  Assets:   ${ASSETS_DIR}\n`);
});
