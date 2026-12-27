// /api/projects: opening, saving and creating projects, and the media and script inside them.
import express, { Router } from 'express';
import path from 'node:path';
import { SUPPORTED } from '../../src/format/mediaTypes';
import { importKit } from '../assets/shortFormKit';
import { exportProxies } from '../export/proxies';
import { HttpError, handle, mediaUpload } from '../http';
import { describeMedia, safeFileName, saveRecording } from '../media';
import { videoThumbnail } from '../ffmpeg';
import { isInside, PROJECTS_DIR } from '../paths';
import { createProject, listProjects, projectDir, readProject, saveProjectAs, writeProject } from '../projects';
import { readScript } from '../scriptPlan';

export const projectRoutes = Router();

projectRoutes.get('/', handle(() => listProjects()));

projectRoutes.post(
  '/',
  handle(async (req) => {
    const name = String(req.body?.name || 'Untitled');
    // a new short form project starts with everything in assets/short-form-kit/ in its library
    return { name: req.body?.format === 'short' ? await createProject(name, 'short', (dir) => importKit(dir)) : await createProject(name) };
  }),
);

projectRoutes.get(
  '/:name',
  handle((req) => {
    const project = readProject(req.params.name);
    if (!project) throw new HttpError(404, `no project named "${req.params.name}"`);
    return project;
  }),
);

projectRoutes.put(
  '/:name',
  express.text({ type: '*/*', limit: '50mb' }),
  handle((req) => ({ file: writeProject(req.params.name, String(req.body)) })),
);

projectRoutes.post(
  '/:name/save-as',
  handle((req) => ({ name: saveProjectAs(req.params.name, String(req.body?.name || 'Copy'), String(req.body?.text || '')) })),
);

const mediaDir = (req: express.Request) => path.join(projectDir(req.params.name), 'media');
projectRoutes.post(
  '/:name/media',
  mediaUpload(mediaDir, (req, original) => safeFileName(mediaDir(req), original)).array('files'),
  handle(async (req) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    const results = await Promise.allSettled(files.map((f) => describeMedia(projectDir(req.params.name), f.filename)));
    return {
      items: results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
      errors: results.flatMap((r) => (r.status === 'rejected' ? [String(r.reason?.message ?? r.reason)] : [])),
      supported: SUPPORTED,
    };
  }),
);

projectRoutes.post(
  '/:name/record',
  express.raw({ type: () => true, limit: '2gb' }),
  handle((req) => saveRecording(projectDir(req.params.name), req.body as Buffer)),
);

projectRoutes.get('/:name/script', handle((req) => readScript(req.params.name)));

projectRoutes.post(
  '/:name/export-proxies',
  handle((req) => exportProxies(req.params.name, req.body?.files ?? [], req.body?.ranges ?? {})),
);

// ----------------------------------------------------------------------------- files
/** /files/<project>/<path>: a file in a project folder, or a video's thumbnail with ?thumb. */
export const projectFiles = Router();
projectFiles.use(async (req, res, next) => {
  if (req.query.thumb === undefined) return next();
  const video = path.join(PROJECTS_DIR, decodeURIComponent(req.path));
  const thumb = isInside(video, PROJECTS_DIR) && (await videoThumbnail(video, path.join(path.dirname(video), '.thumbs', `${path.basename(video)}.jpg`)));
  if (thumb) res.sendFile(thumb, { dotfiles: 'allow' });
  else res.status(404).end();
});
projectFiles.use(express.static(PROJECTS_DIR, { dotfiles: 'allow', fallthrough: false }));
