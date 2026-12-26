// /api/assets (the shared asset library) and /api/asset-requests (media someone is waiting for).
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { addAssets, assetPath, assetThumbPath, findAsset, listAssets, removeAsset, unlinkFolder, updateAsset } from '../assets/catalog';
import { copyAssetIntoProject, saveMediaAsAsset } from '../assets/inProjects';
import { addRequest, fulfilRequest, fulfilRequestFromUrl, incomingFolder, removeRequest, requests, updateRequest } from '../assets/requests';
import { videoThumbnail } from '../ffmpeg';
import { handle, mediaUpload } from '../http';
import { projectDir } from '../projects';

// One folder per file, so the original name (which becomes the asset's name) is kept.
const upload = mediaUpload(incomingFolder, (_req, original) => path.basename(original));
const cleanUp = (files: Express.Multer.File[]) => files.forEach((f) => fs.rmSync(path.dirname(f.path), { recursive: true, force: true }));

// ----------------------------------------------------------------------------- the library
export const assetRoutes = Router();

assetRoutes.get('/', handle(() => listAssets()));

assetRoutes.post(
  '/upload',
  upload.array('files'),
  handle(async (req) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    try {
      return await addAssets(files.map((f) => f.path), { move: true, tags: String(req.body?.tags ?? '').split(',') });
    } finally {
      cleanUp(files);
    }
  }),
);

/** Add files or folders from anywhere on disk. `link` keeps them in place and watches folders for new files. */
assetRoutes.post(
  '/add-paths',
  handle((req) => {
    const { paths = [], link, tags, name, description } = req.body ?? {};
    if (!paths.length) throw new Error('give a file or folder path');
    return addAssets(paths.map(String), { link: !!link, tags, name, description });
  }),
);

assetRoutes.post('/unlink', handle(async (req) => ({ removed: await unlinkFolder(String(req.body?.path ?? '')) })));
assetRoutes.patch('/:name', handle(async (req) => ({ asset: await updateAsset(req.params.name, req.body ?? {}) })));
assetRoutes.delete('/:name', handle(async (req) => ({ asset: await removeAsset(req.params.name) })));

// ----------------------------------------------------------------------------- requests
export const requestRoutes = Router();

requestRoutes.get('/', handle(() => ({ requests: requests.load() })));
requestRoutes.post('/', handle(async (req) => ({ request: await addRequest(req.body ?? {}) })));
requestRoutes.patch('/:name', handle(async (req) => ({ request: await updateRequest(req.params.name, req.body ?? {}) })));
requestRoutes.delete('/:name', handle((req) => removeRequest(req.params.name)));

/** Fill a request with an uploaded file, or with a link. */
requestRoutes.post(
  '/:name/fulfil',
  upload.single('file'),
  handle(async (req) => {
    if (!req.file) {
      if (!req.body?.url) throw new Error('drop or paste a file (or an image link)');
      return fulfilRequestFromUrl(req.params.name, String(req.body.url));
    }
    try {
      return await fulfilRequest(req.params.name, req.file.path);
    } finally {
      cleanUp([req.file]);
    }
  }),
);

// ----------------------------------------------------------------------------- between the library and a project
export const projectAssetRoutes = Router({ mergeParams: true });

/** Copy an asset into the project. The browser adds the library entry. */
projectAssetRoutes.post(
  '/:project/use-asset',
  handle(async (req) => ({ item: await copyAssetIntoProject(projectDir(req.params.project), String(req.body?.asset ?? '')) })),
);

/** Copy one of the project's media files into the asset library. */
projectAssetRoutes.post(
  '/:project/save-asset',
  handle(async (req) => {
    const { file, name, tags, description } = req.body ?? {};
    return { asset: await saveMediaAsAsset(req.params.project, String(file ?? ''), { name, tags, description }) };
  }),
);

// ----------------------------------------------------------------------------- files
/** /asset-files/<name>: the asset itself, or its thumbnail with ?thumb. Linked assets can live anywhere on disk. */
export const assetFiles = Router();
assetFiles.get('/:name', async (req, res) => {
  const a = findAsset(req.params.name);
  const wantsThumb = a?.kind === 'video' && req.query.thumb !== undefined;
  const file = a && (wantsThumb ? await videoThumbnail(assetPath(a), assetThumbPath(a)) : assetPath(a));
  if (!file) return void res.status(404).end();
  res.sendFile(file, { dotfiles: 'allow' }, (e) => e && !res.headersSent && res.status(404).end());
});
