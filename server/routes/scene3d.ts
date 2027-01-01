// /api/3d and /api/projects/<name>/3d: sending clips to BananaVinci3D. What comes back arrives through the project file.
import { Router } from 'express';
import { handle } from '../http';
import { find3d } from '../programs';
import { newShot, openClip, openStudio } from '../scene3d';

export const scene3dRoutes = Router();
scene3dRoutes.get('/', handle(() => ({ installed: find3d() !== null })));

export const projectScene3dRoutes = Router();
projectScene3dRoutes.post(
  '/:name/3d/open',
  handle(async (req) => {
    const shot = await openClip(req.params.name, String(req.body?.clip));
    openStudio(shot.scene);
    return shot;
  }),
);
projectScene3dRoutes.post(
  '/:name/3d/new',
  handle((req) => {
    const shot = newShot(req.params.name, 'shot', { at: Number(req.body?.at) || 0, seconds: Number(req.body?.seconds) || 5 });
    openStudio(shot.scene);
    return shot;
  }),
);
