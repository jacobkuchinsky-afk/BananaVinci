import type { McpServer } from '@modelcontextprotocol/server';
import path from 'node:path';
import * as z from 'zod/v4';
import { ADDS, READS, facts, text, s } from '../answers';
import { find3d, listShots, newShot, openClip, openStudio, useVersion } from '../editorCode';
import { findOwnProject, findProject } from '../projects';
import { PROJECT } from './projects';

const STUDIO = z.boolean().default(false).describe("Also open the scene in Studio, BananaVinci3D's window, for the person");

function home3d(): string {
  const home = find3d();
  if (!home) throw new Error("BananaVinci3D isn't on this computer, so nothing was made. Do it with flat graphics here, or ask the person to install it. If it is installed, start it once, or set BANANA_3D to its folder.");
  return home;
}

function answer(home: string, shot: { folder: string; scene: string; isNew: boolean }, studio: boolean) {
  let window = {};
  if (studio) {
    try {
      openStudio(shot.scene);
      window = { studio: 'opening' };
    } catch (e) {
      window = { studio: `didn't open: ${(e as Error).message}` };
    }
  }
  return facts({
    scene: shot.scene,
    folder: shot.folder,
    is_new: shot.isNew,
    guide: path.join(home, 'AGENTS.md'),
    next: 'Read the guide, then work on the scene with the bananavinci3d tools and give them this full scene path. Its clip renders come back onto the timeline by themselves.',
    ...window,
  });
}

export function registerScene3dTools(server: McpServer) {
  server.registerTool(
    'shots_3d',
    {
      title: 'List 3D shots',
      description: 'The 3D shots of a project: the full path of each scene, its rendered versions, and which clips show them.',
      inputSchema: z.strictObject({ project: PROJECT }),
      annotations: READS,
    },
    ({ project }) => {
      const { name } = findProject(project);
      const shots = listShots(name);
      if (!shots.length) return text(`${name} has no 3D shots. open_in_3d makes one around a clip, new_3d_shot starts one from nothing.`);
      return text(
        shots
          .map((shot) => {
            const clips = shot.clips.map((c) => `\n  clip ${c.id} at ${s(c.start)}-${s(c.start + c.duration)} s shows ${c.shows}`).join('');
            return `${shot.folder}: ${shot.versions.join(', ') || 'no render yet'}\n  ${shot.scene}${clips || '\n  no clip shows it'}`;
          })
          .join('\n'),
      );
    },
  );

  server.registerTool(
    'open_in_3d',
    {
      title: 'Open a clip in 3D',
      description:
        'Make a BananaVinci3D scene around the part of a filmed video that a clip shows, to put 3D things into it. Returns the full path of the scene and where the guide of BananaVinci3D is. A clip that has a scene already gets that one.',
      inputSchema: z.strictObject({
        project: PROJECT,
        clip: z.string().min(1).describe('The id of a video clip, from timeline'),
        name: z.string().min(1).max(60).optional().describe("Name of the scene's folder. Default: the name of the video"),
        studio: STUDIO,
      }),
      annotations: { ...ADDS, idempotentHint: true },
    },
    async ({ project, clip, name, studio }) => {
      const home = home3d();
      return answer(home, await openClip(findOwnProject(project).name, clip, name), studio);
    },
  );

  server.registerTool(
    'new_3d_shot',
    {
      title: 'Start a 3D shot from nothing',
      description: 'Make an empty BananaVinci3D scene in the size and speed of a project. Its first render goes onto the timeline at the second you give.',
      inputSchema: z.strictObject({
        project: PROJECT,
        name: z.string().min(1).max(60).describe("Name of the scene's folder"),
        at: z.number().min(0).describe('Where on the timeline it goes, in seconds'),
        seconds: z.number().positive().max(600).default(5).describe('How long it is'),
        transparent: z.boolean().default(false).describe('Nothing behind the things, to lay the shot over other clips'),
        studio: STUDIO,
      }),
      annotations: ADDS,
    },
    ({ project, name, at, seconds, transparent, studio }) => {
      const home = home3d();
      return answer(home, newShot(findOwnProject(project).name, name, { at, seconds, transparent }), studio);
    },
  );

  server.registerTool(
    'show_version',
    {
      title: 'Choose a version of a 3D shot',
      description: 'Let a clip show another version of its 3D shot, or the video as it was filmed. Trim, speed and crop stay.',
      inputSchema: z.strictObject({
        project: PROJECT,
        clip: z.string().min(1).describe('The id of the clip, from shots_3d'),
        version: z.union([z.number().int().positive(), z.literal('original')]).describe('Such as 2, or original for the filmed video'),
      }),
      annotations: { ...ADDS, idempotentHint: true },
    },
    ({ project, clip, version }) => text(`"${clip}" shows ${useVersion(findOwnProject(project).name, clip, String(version))} now.`),
  );
}
