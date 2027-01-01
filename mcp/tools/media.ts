import type { McpServer } from '@modelcontextprotocol/server';
import path from 'node:path';
import * as z from 'zod/v4';
import { ADDS, READS, part, s, shorten, text } from '../answers';
import { addRequest, bringBack, closest, listAssets, listShots, requests, searchAssets, useAsset } from '../editorCode';
import { findOwnProject, takeIn, type Found } from '../projects';
import { PROJECT } from './projects';

const ASSETS_MAX = 30;

export function registerMediaTools(server: McpServer) {
  server.registerTool(
    'find_asset',
    {
      title: 'Search the shared library',
      description:
        'Search the pictures, sounds and clips that all projects share, by name, tag, kind or description. Also lists what was asked for with request_asset and whether it has come. Search here before you ask for something.',
      inputSchema: z.strictObject({
        words: z.string().default('').describe('Such as "pop" or "baby audio". Empty: everything'),
        skip: z.number().int().min(0).default(0).describe('Leave out this many from the top, to see the rest of a long list'),
      }),
      annotations: READS,
    },
    ({ words, skip }) => {
      const { assets, dir } = listAssets();
      const fits = searchAssets(assets, words);
      // somebody looks for a "pop sound", and here it is called pop-sfx
      const found = fits.length ? fits : [...new Set(words.split(/\s+/).flatMap((word) => searchAssets(assets, word)))];
      const { shown, rest } = part(found, skip, ASSETS_MAX);
      const lines = shown.map((a) => {
        const size = a.duration !== undefined ? `, ${s(a.duration)} s` : a.width ? `, ${a.width}x${a.height}` : '';
        return `  ${a.name}: ${a.kind}${size}${a.tags.length ? ` [${a.tags.join(', ')}]` : ''} ${shorten(a.description, 160)}${a.missing ? ' (its file is missing)' : ''}`;
      });
      const open = requests.load().filter((r) => r.status === 'open');
      return text(
        [
          `${fits.length} of ${assets.length} assets in ${dir}${words ? ` fit "${words}"` : ''}${fits.length || !found.length ? '' : `. ${found.length} fit one of the words`}${lines.length ? '. Copy one into a project with use_asset:' : ''}`,
          ...lines,
          ...(open.length ? [`Asked for and not there yet: ${open.slice(0, 20).map((r) => `${r.name}${r.project ? ` (for ${r.project})` : ''}`).join(', ')}`] : []),
        ].join('\n') + rest,
      );
    },
  );

  server.registerTool(
    'use_asset',
    {
      title: 'Copy an asset into a project',
      description:
        "Copy something from the shared library into a project's media folder and list it in the project's library. Returns the id to write as `source:`. It doesn't put it on the timeline: you do that in the file.",
      inputSchema: z.strictObject({
        project: PROJECT,
        asset: z.string().min(1).describe('The name that find_asset shows'),
        id: z.string().min(1).optional().describe('The id it gets in this project. Default: its name'),
      }),
      annotations: { ...ADDS, idempotentHint: true },
    },
    async ({ project, asset, id }) => {
      const { file } = findOwnProject(project);
      const { assets } = listAssets();
      if (!assets.some((a) => a.name === asset)) {
        const meant = closest(asset, assets.map((a) => a.name)) ?? searchAssets(assets, asset.replace(/-/g, ' '))[0]?.name;
        throw new Error(`There is no asset "${asset}". ${meant ? `Did you mean "${meant}"?` : 'Search with find_asset, or ask for it with request_asset.'}`);
      }
      const used = await useAsset(file, asset, id);
      return text(`${used.isNew ? `Copied to ${used.file}` : `Already there as ${used.file}`}. Use it with source: ${used.id}`);
    },
  );

  server.registerTool(
    'request_asset',
    {
      title: 'Ask for an asset',
      description:
        'Ask the person for a picture, sound or clip that the shared library does not have. It appears as a box in the editor, under Assets, Requests, where they drop the file. Tell them what you asked for. find_asset shows when it is there. Never draw or invent a stand-in.',
      inputSchema: z.strictObject({
        name: z.string().min(1).describe('The name it will have in the library, such as cartoon-baby'),
        description: z.string().min(1).describe('What to look for, so that a person finds the right thing fast'),
        kind: z.enum(['image', 'audio', 'video']).default('image'),
        project: PROJECT.optional(),
        note: z.string().optional().describe("How it will be used, such as: pops in on 'babies' at 0.9 s"),
        tags: z.array(z.string()).default([]),
        links: z.array(z.url()).default([]).describe('Good candidates, if you found some'),
        remove_background: z.boolean().default(false).describe('Cut the subject out when the picture comes in'),
      }),
      annotations: ADDS,
    },
    async ({ project, remove_background, ...request }) => {
      const r = await addRequest({ ...request, project: project && findOwnProject(project).name, removeBackground: remove_background });
      return text(`Asked for the ${r.kind} "${r.name}". Tell the person: it has a box in the editor, under Assets, Requests. When find_asset shows it, call use_asset.`);
    },
  );

  server.registerTool(
    'bring_in',
    {
      title: 'Take a file into a project',
      description:
        "Copy any picture, sound or video on this computer into a project and list it in its library. With `scene` it is a render of that 3D scene: it becomes its next version, and the scene's clips show it from now on. BananaVinci3D does that by itself for clips it renders.",
      inputSchema: z.strictObject({
        project: PROJECT,
        file: z.string().min(1).describe('The full path of the file. It stays where it is'),
        at: z.number().min(0).optional().describe('Also put it on the timeline at this second, on a free track'),
        scene: z.string().optional().describe('The 3D scene it was rendered from: 3d/my-shot, or the full path of its folder'),
        quality: z.enum(['proof', 'final', 'reference']).default('final').describe('For a render: proof is a rough one, which a later final one replaces'),
      }),
      annotations: ADDS,
    },
    async ({ project, file, at, scene, quality }) => {
      const found = findOwnProject(project);
      const folder = scene === undefined ? undefined : sceneFolder(found, scene);
      const r = await bringBack(found.name, takeIn(file), { at, folder, quality });
      return text(
        [
          `${r.file} is in the library. Use it with source: ${r.item}`,
          r.clips.length ? `${folder ? 'These clips show it now' : 'It is on the timeline as'}: ${r.clips.join(', ')}` : "It isn't on the timeline yet. Add a clip for it in the file.",
          ...r.warnings,
        ].join('\n'),
      );
    },
  );
}

/** One of the project's own scenes, as the folder name that the project file uses. */
export function sceneFolder({ name, dir }: Found, scene: string): string {
  const given = path.isAbsolute(scene) ? path.relative(dir, scene) : scene;
  const folder = given.replace(/\\/g, '/').replace(/\/(scene\.json)?$/, '');
  const all = listShots(name).map((shot) => shot.folder);
  const match = all.find((f) => f === folder || f === `3d/${folder}`);
  if (!match) throw new Error(`${name} has no 3D scene "${scene}". ${all.length ? `It has ${all.join(', ')}.` : 'Make one with open_in_3d or new_3d_shot.'}`);
  return match;
}
