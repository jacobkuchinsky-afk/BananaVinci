// The HTTP side of the server: the API, project files and docs. (The editor page itself is served by Vite: index.ts.)
import express from 'express';
import path from 'node:path';
import type { ServerMessage } from '../src/shared/protocol';
import { refusal } from './guard';
import { sendError } from './http';
import { APP_DIR } from './paths';
import { assetFiles, assetRoutes, projectAssetRoutes, requestRoutes } from './routes/assets';
import { projectFiles, projectRoutes } from './routes/projects';
import { projectScene3dRoutes, scene3dRoutes } from './routes/scene3d';
import { sttRoutes, transcriptRoutes } from './routes/speech';

/** `broadcast` sends a message to every open editor. */
export function createApp(broadcast: (msg: ServerMessage) => void) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const why = refusal(req);
    if (why) res.status(403).json({ error: why });
    else next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '50mb' }));
  api.use('/projects', projectRoutes, projectAssetRoutes, transcriptRoutes(broadcast), projectScene3dRoutes);
  api.use('/assets', assetRoutes);
  api.use('/asset-requests', requestRoutes);
  api.use('/stt', sttRoutes);
  api.use('/3d', scene3dRoutes);
  api.use((req, res) => void res.status(404).json({ error: `no such API: ${req.method} ${req.originalUrl}` }));
  app.use('/api', api);

  app.use('/asset-files', assetFiles);
  app.use('/files', projectFiles);
  app.use('/docs', express.static(path.join(APP_DIR, 'docs')));
  app.use(sendError);
  return app;
}
