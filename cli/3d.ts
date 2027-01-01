// Work with BananaVinci3D, the program that makes and renders 3D scenes.
//
//   npm run 3d                                     where BananaVinci3D is, and the guide an AI reads first
//   npm run 3d -- list <project>                   its 3D shots, their versions and the clips that show them
//   npm run 3d -- open <project> <clip id>         make a 3D scene around the part of the video that a clip shows
//   npm run 3d -- new <project> <name>             start a 3D shot from nothing, in the project's size and speed
//   npm run 3d -- bring <project> <file>           take a picture or video into the project
//   npm run 3d -- use <project> <clip id> <which>  show another version: 2, or original
//
//   --studio           also open the scene in Studio, the window for people (open, new)
//   --name my-shot     name of the scene's folder (open)
//   --at 12.5          where on the timeline it goes, in seconds (new: at its first render, bring)
//   --seconds 5        how long it is (new)
//   --transparent      nothing behind the things, to lay over other clips (new)
//   --scene 3d/my-shot the file is a render of this scene: its clips show it from now on (bring)
//   --quality proof    for a rough render (bring)
//   --json             answer as one line of JSON, for other programs
//
// A whole clip that BananaVinci3D renders from a scene in projects/<name>/3d/ comes back by itself. `bring` is for
// everything else. None of these need the editor to be open. If it is, it shows the change at once.
import { parseArgs } from 'node:util';
import path from 'node:path';
import { find3d } from '../server/programs';
import { bringBack, listShots, newShot, openClip, openStudio, useVersion, type Shot } from '../server/scene3d';
import { help, main } from './shared';

main(async () => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      studio: { type: 'boolean' },
      name: { type: 'string' },
      at: { type: 'string' },
      seconds: { type: 'string' },
      transparent: { type: 'boolean' },
      scene: { type: 'string' },
      quality: { type: 'string', default: 'final' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) help(import.meta.url);
  const number = (option: 'at' | 'seconds') => {
    const value = values[option];
    if (value === undefined) return undefined;
    if (!(Number(value) >= 0)) throw new Error(`--${option} must be a number of seconds`);
    return Number(value);
  };
  const say = (data: unknown, text: string) => console.log(values.json ? JSON.stringify(data) : text);
  const sayShot = (shot: Shot) => {
    if (values.studio) openStudio(shot.scene);
    say(shot, `${shot.isNew ? '✓ made' : '✓ it already has'} ${shot.folder}\n  scene for BananaVinci3D's tools: ${shot.scene}`);
  };

  const [what, project, ...rest] = positionals;
  const needs = (...names: string[]) => {
    if (!project || rest.length < names.length) throw new Error(`usage: npm run 3d -- ${what} <project> ${names.map((n) => `<${n}>`).join(' ')}`);
  };
  switch (what) {
    case undefined: {
      const home = find3d();
      const guide = home && path.join(home, 'AGENTS.md');
      say({ installed: !!home, folder: home, guide }, home ? `✓ BananaVinci3D is in ${home}\n  Read this before you make a scene: ${guide}` : '○ BananaVinci3D is not on this computer. The editor works without it.\n    Is it somewhere else? Start it once, or set BANANA_3D to its folder.');
      return;
    }
    case 'list': {
      needs();
      const shots = listShots(project);
      const lines = shots.map((s) => [`${s.folder}  (${s.versions.join(', ') || 'not rendered yet'})`, ...s.clips.map((c) => `  ${c.id} at ${c.start.toFixed(2)} s shows ${c.shows}`)].join('\n'));
      return say(shots, lines.join('\n') || `no 3D shots in ${project}`);
    }
    case 'open':
      needs('clip id');
      return sayShot(await openClip(project, rest[0], values.name));
    case 'new':
      needs('name');
      return sayShot(newShot(project, rest[0], { at: number('at'), seconds: number('seconds'), transparent: values.transparent }));
    case 'bring': {
      needs('file');
      if (!['proof', 'final', 'reference'].includes(values.quality)) throw new Error('--quality must be proof, final or reference');
      const done = await bringBack(project, rest[0], { folder: values.scene, quality: values.quality as 'final', at: number('at') });
      const shown = done.clips.length ? `shown by ${done.clips.join(', ')}` : 'in the media pool, not on the timeline';
      return say(done, [`✓ ${done.item}: ${shown}`, ...done.warnings.map((w) => `  ! ${w}`)].join('\n'));
    }
    case 'use': {
      needs('clip id', 'version');
      const item = useVersion(project, rest[0], rest[1]);
      return say({ item }, `✓ ${rest[0]} shows ${item}`);
    }
    default:
      help(import.meta.url, 1);
  }
});
