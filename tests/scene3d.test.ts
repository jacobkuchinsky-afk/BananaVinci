import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportProxies } from '../server/export/proxies';
import { ffmpeg, probe } from '../server/ffmpeg';
import { find3d } from '../server/programs';
import { projectDir, projectFile, writeProject } from '../server/projects';
import { bringBack, listShots, newShot, openClip, useVersion } from '../server/scene3d';
import { parseProject } from '../src/format/parse';
import { showInstead } from '../src/format/scene3d';
import type { LibraryItem, Project, VideoObject } from '../src/format/schema';
import { serializeProject } from '../src/format/serialize';

const tmp = (name: string) => path.join(process.env.BANANA_WORKSPACE!, name);
const film = (file: string, seconds: number, size: string, color = 'testsrc') =>
  ffmpeg(['-f', 'lavfi', '-i', `${color}=s=${size}:r=10:d=${seconds}`, '-f', 'lavfi', '-i', `sine=d=${seconds}`, '-pix_fmt', 'yuv420p', file]);

function read(name: string): Project {
  const r = parseProject(fs.readFileSync(projectFile(name)!, 'utf8'));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.project;
}
const clip = (name: string, id: string) => read(name).tracks.flatMap((t) => t.objects.flatMap((o) => (o.type === 'group' ? o.objects : [o]))).find((o) => o.id === id) as VideoObject;

const FILE = `# a comment somebody wrote
project: { name: t, width: 128, height: 72, fps: 10 }
library:
  - { id: talking, file: media/talking.mp4, kind: video, width: 128, height: 72, duration: 6, hasAudio: true }
tracks:
  - id: V1
    kind: video
    objects:
      - { id: one, type: video, source: talking, start: 1, duration: 1, in: 2, speed: 2, crop: { left: 10 } }
      - id: packed
        type: group
        start: 5
        duration: 2
        objects:
          - { id: inner, type: video, source: talking, start: 0, duration: 1, in: 1 }
`;

beforeAll(async () => {
  for (const name of ['there', 'group', 'fresh', 'clear']) writeProject(name, FILE);
  await Promise.all([film(tmp('talking.mp4'), 6, '128x72'), film(tmp('rough.mp4'), 3, '64x36'), film(tmp('final.mp4'), 3, '128x72')]);
  for (const name of ['there', 'group']) fs.copyFileSync(tmp('talking.mp4'), path.join(projectDir(name), 'media', 'talking.mp4'));
});

describe('a clip goes to 3D and comes back', () => {
  it('as a scene around the part it shows, without using the disk twice', async () => {
    const shot = await openClip('there', 'one');
    expect(shot).toMatchObject({ folder: '3d/talking', isNew: true });
    expect(JSON.parse(fs.readFileSync(path.join(shot.scene, 'scene.json'), 'utf8'))).toEqual({
      format: 'bv3d/1',
      footage: { file: 'footage/talking.mp4', from_s: 1.5, to_s: 4.5 },
    });
    expect(fs.statSync(path.join(shot.scene, 'footage', 'talking.mp4')).nlink).toBe(2);
    expect(clip('there', 'one').scene3d).toEqual({ folder: '3d/talking', original: 'talking' });
    expect(fs.readFileSync(projectFile('there')!, 'utf8')).toContain('# a comment somebody wrote');
    expect(await openClip('there', 'one')).toMatchObject({ folder: '3d/talking', isNew: false });
  });

  it('first rough, then final, at the same moment with its trim, speed and crop', async () => {
    const rough = await bringBack('there', tmp('rough.mp4'), { folder: '3d/talking', quality: 'proof' });
    expect(rough).toMatchObject({ item: 'talking-v1', clips: ['one'], warnings: [] });
    // crop counts in pixels, so the rough one was made as large as the original
    expect(await probe(path.join(projectDir('there'), rough.file))).toMatchObject({ width: 128, height: 72, hasAudio: true });
    expect(clip('there', 'one')).toMatchObject({ source: 'talking-v1', start: 1, duration: 1, in: 0.5, speed: 2, crop: { left: 10 } });

    expect(await bringBack('there', tmp('final.mp4'), { folder: '3d/talking' })).toMatchObject({ item: 'talking-v2', clips: ['one'] });
    expect(clip('there', 'one')).toMatchObject({ source: 'talking-v2', in: 0.5 });
    expect(listShots('there')).toMatchObject([{ folder: '3d/talking', versions: ['version 1 (rough)', 'version 2'], clips: [{ id: 'one', shows: 'talking-v2' }] }]);
  });

  it('and can show an older version or the filmed video again', () => {
    useVersion('there', 'one', 'original');
    expect(clip('there', 'one')).toMatchObject({ source: 'talking', in: 2 });
    useVersion('there', 'one', '1');
    expect(clip('there', 'one')).toMatchObject({ source: 'talking-v1', in: 0.5 });
    expect(() => useVersion('there', 'one', '7')).toThrow('version 1 (rough), version 2, and original');
  });

  it('later rough versions go away once nothing shows them', async () => {
    useVersion('there', 'one', '2');
    await bringBack('there', tmp('final.mp4'), { folder: '3d/talking' });
    expect(read('there').library.map((l) => l.id)).toEqual(['talking', 'talking-v2', 'talking-v3']);
    expect(fs.existsSync(path.join(projectDir('there'), 'media', 'talking-v1.mp4'))).toBe(false);
  });

  it('but not when the render misses a part of the clip', async () => {
    const scene = path.join(projectDir('there'), '3d/talking/scene.json');
    fs.writeFileSync(scene, fs.readFileSync(scene, 'utf8').replace('1.5', '3'));
    const r = await bringBack('there', tmp('final.mp4'), { folder: '3d/talking' });
    expect(r.clips).toEqual([]);
    expect(r.warnings[0]).toContain('from_s');
    expect(clip('there', 'one').source).toBe('talking-v3');
  });

  it('also from inside a group', async () => {
    await openClip('group', 'inner', 'My shot');
    expect(await bringBack('group', tmp('final.mp4'), { folder: '3d/my-shot' })).toMatchObject({ item: 'my-shot-v1', clips: ['inner'] });
    expect(clip('group', 'inner')).toMatchObject({ source: 'my-shot-v1', in: 0.5 });
  });
});

describe('a shot made in 3D from nothing', () => {
  it('lands where it was started, and only once', async () => {
    const shot = newShot('fresh', 'Logo', { at: 1.5, seconds: 3 });
    expect(JSON.parse(fs.readFileSync(path.join(shot.scene, 'scene.json'), 'utf8'))).toMatchObject({ clip: { seconds: [0, 3], fps: 10, size: [128, 72] } });
    const { clips } = await bringBack('fresh', tmp('final.mp4'), { folder: shot.folder });
    // V1 is taken at that time, so it gets a track above
    expect(read('fresh').tracks.map((t) => [t.id, t.objects.length])).toEqual([['V1', 2], ['V2', 1]]);
    expect(clip('fresh', clips[0])).toMatchObject({ source: 'logo-v1', start: 1.5, duration: 3, scene3d: { folder: '3d/logo' } });
    expect((await bringBack('fresh', tmp('talking.mp4'), { folder: shot.folder })).clips).toEqual(clips);
    expect(clip('fresh', clips[0])).toMatchObject({ source: 'logo-v2', duration: 6 }); // it was whole, and stays whole
  });

  it('a file from anywhere goes into the media pool', async () => {
    expect(await bringBack('fresh', tmp('final.mp4'))).toMatchObject({ item: 'final', clips: [] });
  });
});

it('see-through video stays see-through, also in an export', async () => {
  const mov = tmp('ghost.mov');
  await ffmpeg(['-f', 'lavfi', '-i', 'color=red@0.5:s=64x36:r=10:d=1,format=yuva444p10le', '-c:v', 'prores_ks', '-profile:v', '4444', mov]);
  const { file } = await bringBack('clear', mov);
  const full = path.join(projectDir('clear'), file);
  expect(file).toMatch(/\.webm$/);
  expect(await probe(full)).toMatchObject({ hasAlpha: true, videoCodec: 'vp9' });
  const rgba = execFileSync('ffmpeg', ['-v', 'error', '-c:v', 'libvpx-vp9', '-i', full, '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', '-']);
  expect(rgba[3]).toBeGreaterThan(110);
  expect(rgba[3]).toBeLessThan(145);
  expect((await exportProxies('clear', [file], {})).files).toEqual({});
});

it('the link survives a save in the editor', () => {
  const again = parseProject(serializeProject(read('there')));
  expect(again.ok && again.project).toEqual(read('there'));
});

it('a clip is never moved to a moment that the other file lacks', () => {
  const o = { type: 'video', in: 0.2, duration: 1, speed: 1, scene3d: { folder: '3d/x', original: 'a' } } as VideoObject;
  const v = { id: 'x-v1', duration: 3, scene3d: { folder: '3d/x', version: 1, offset: 1 } } as LibraryItem;
  expect(showInstead(o, undefined, v)).toBeNull();
  expect(showInstead({ ...o, in: 1.5 }, undefined, v)).toEqual({ source: 'x-v1', in: 0.5 });
});

it('finds BananaVinci3D by the note it left, or not at all', () => {
  const home = tmp('somewhere/3d');
  for (const f of ['mcp/server.py', 'studio/server/app.py']) {
    fs.mkdirSync(path.dirname(path.join(home, f)), { recursive: true });
    fs.writeFileSync(path.join(home, f), '');
  }
  process.env.BANANA_PROGRAMS = tmp('notes');
  fs.mkdirSync(tmp('notes'));
  fs.writeFileSync(path.join(tmp('notes'), 'bananavinci3d-1.json'), JSON.stringify({ program: 'bananavinci3d', folder: home }));
  expect(find3d()).toBe(home);
  process.env.BANANA_3D = 'off';
  expect(find3d()).toBeNull();
});
