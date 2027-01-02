import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { projectDir, projectFile, writeProject } from '../../server/projects';
import { FILE, HOME_3D, call, inWorkspace, json, read, start, useServer } from './server';

const client = useServer();

describe('what an AI gets to see first', () => {
  it('has these tools, each with a description', async () => {
    const { tools } = await client().listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ['list_projects', 'new_project', 'check_project', 'timeline', 'look', 'transcribe', 'find_asset', 'use_asset', 'request_asset', 'export', 'job', 'shots_3d', 'open_in_3d', 'new_3d_shot', 'bring_in', 'show_version', 'list_styles', 'get_style', 'create_style'].sort(),
    );
    expect(tools.filter((t) => !t.description || !t.annotations)).toEqual([]);
  });

  it('is sent to the guide first, in a text that no program cuts off', async () => {
    const text = client().getInstructions()!;
    const guide = /: (.*AGENTS\.md)$/.exec(text.split('\n')[0])?.[1];
    expect(guide && fs.existsSync(guide)).toBe(true);
    expect(text).toContain('BananaVinci3D');
    expect(text.length).toBeLessThan(2000);
  });

  it('hears nothing about 3D when BananaVinci3D is not there', async () => {
    const other = await start({ BANANA_3D: 'off' });
    expect(other.client.getInstructions()).not.toContain('3D');
    expect(await call('new_3d_shot', { project: 'test', name: 'x', at: 0 }, other.client)).toMatchObject({ failed: true, text: expect.stringContaining("isn't on this computer") });
    expect(fs.existsSync(path.join(projectDir('test'), '3d'))).toBe(false);
    await other.client.close();
  });
});

describe('projects', () => {
  it('lists them with the path to edit', async () => {
    const { text } = await call('list_projects');
    expect(text).toContain('test: 4 s, 320x180, 10 fps');
    expect(text).toContain(projectFile('test')!);
  });

  it('makes a short that starts with the kit', async () => {
    const { text } = await call('new_project', { name: 'My Short', short: true });
    expect(text).toContain(projectFile('my-short')!);
    expect(read('my-short')).toMatchObject({ project: { width: 1080, height: 1920 }, library: [{ id: 'logo' }] });
  });

  it('finds mistakes, and says where and what to do', async () => {
    const broken = FILE.replace('fill: "#ff0000",', 'fill: "#ff0000", scale: 2,').replace('duration: 2, in: 1', 'duration: 2, in: 1, fadein: 1').replace('source: film', 'source: flim');
    writeProject('broken', broken);
    const { text, failed } = await call('check_project', { project: 'broken' });
    expect(failed).toBe(false);
    expect(text).toContain('line 10  tracks[0].objects[0]: unknown property "scale". It belongs under transform:.');
    expect(text).toContain('line 12  tracks[0].objects[2]: unknown property "fadein". Did you mean "fadeIn"?');
    writeProject('broken', FILE.replace('source: film', 'source: flim'));
    expect((await call('check_project', { project: 'broken' })).text).toContain('source "flim" is not in the library. Did you mean "film"?');
    expect((await call('look', { project: 'broken', at: 0 }))).toMatchObject({ failed: true, text: expect.stringContaining('line 12') });
  });

  it('says that a file is valid, and which media is missing', async () => {
    const { text } = await call('check_project', { project: projectFile('test')! });
    expect(text).toContain('Valid: 2 tracks, 4 objects, 4 s');
    expect(text).toContain('line 5  library[1].file: there is no file media/lost.png');
  });

  it('copies in an asset that the file only names', async () => {
    writeProject('named', FILE.replace('library:', 'library:\n  - { asset: red-square }'));
    const both = await Promise.all([call('check_project', { project: 'named' }), call('check_project', { project: 'named' })]);
    expect(both.map((r) => r.text).join()).toContain('Use it with source: red-square');
    expect(fs.readdirSync(path.join(projectDir('named'), 'media')).filter((f) => f.startsWith('red'))).toEqual(['red-square.png']);
  });

  it('only works inside projects/', async () => {
    fs.writeFileSync(inWorkspace('outside.banana'), FILE);
    for (const project of [inWorkspace('outside.banana'), '../outside.banana']) {
      expect(await call('check_project', { project })).toMatchObject({ failed: true, text: expect.stringContaining('is outside') });
    }
    expect(await call('timeline', { project: 'tset' })).toMatchObject({ failed: true, text: expect.stringContaining('Did you mean "test"?') });
  });
});

describe('timeline', () => {
  it('shows a moment: ids, sources, lines and notes', async () => {
    const { text } = await call('timeline', { project: 'test', at: 1.6 });
    expect(text).toContain("1-2  blue: solid #0000ff, line 11. Note: turns blue on 'blue'");
    expect(text).toContain('1.5-2  box: group of 1 objects');
    expect(text).not.toContain('clip:');
    expect(text).not.toContain('red:');
  });

  it('shows a range with the words that are heard there', async () => {
    const { text } = await call('timeline', { project: 'test', from: 2 });
    expect(text).toContain('2-4  clip: video film (media/film.mp4), its seconds 1-3, line 12');
    expect(text).toContain('clip: 2.50 hello');
    expect(text).not.toContain('cut');
  });

  it('looks into a group, in seconds of the timeline', async () => {
    expect((await call('timeline', { project: 'test', inside: 'box' })).text).toContain('1.5-2  dot: rect #ffffff, line 21');
  });

  it('cuts a long list, and says how to go on', async () => {
    const many = Array.from({ length: 300 }, (_, i) => `      - { id: s${i}, type: shape, start: ${i}, duration: 1 }`).join('\n');
    writeProject('long', `tracks:\n  - id: V1\n    kind: video\n    objects:\n${many}\n`);
    const first = (await call('timeline', { project: 'long' })).text;
    expect(first).toContain('180 more begin at 120 s or later. Call this again with from: 120');
    expect((await call('timeline', { project: 'long', from: 120 })).text).toContain('120-121  s120:');
  });
});

describe('assets', () => {
  it('finds one and copies it into a project, once', async () => {
    expect((await call('find_asset', { words: 'square' })).text).toContain('red-square: image, 64x64 [shape] A red square');
    expect((await call('find_asset', { words: 'square drawing' })).text).toMatch(/1 fit one of the words[\s\S]*red-square/);
    expect((await call('use_asset', { project: 'test', asset: 'red-square' })).text).toContain('source: red-square');
    expect((await call('use_asset', { project: 'test', asset: 'red-square' })).text).toContain('Already there');
    expect(read('test').library.filter((l) => l.asset === 'red-square')).toMatchObject([{ id: 'red-square', file: 'media/red-square.png', kind: 'image', width: 64 }]);
    expect(fs.readFileSync(projectFile('test')!, 'utf8')).toContain('# a comment somebody wrote');
    expect(await call('use_asset', { project: 'test', asset: 'red-sqare' })).toMatchObject({ failed: true, text: expect.stringContaining('Did you mean "red-square"?') });
  });

  it('asks the person for what is missing', async () => {
    await call('request_asset', { name: 'green-frog', description: 'A green frog from the side', project: 'test', remove_background: true });
    expect(fs.readFileSync(inWorkspace('assets', 'requests.yaml'), 'utf8')).toMatch(/green-frog[\s\S]*A green frog from the side/);
    expect((await call('find_asset', { words: 'frog' })).text).toContain('Asked for and not there yet: green-frog (for test)');
  });
});

describe('3D', () => {
  it('goes there with a clip, and its render comes back as a version', async () => {
    const shot = await json('open_in_3d', { project: 'test', clip: 'clip' });
    expect(shot).toMatchObject({ scene: path.join(projectDir('test'), '3d', 'film'), is_new: true, guide: path.join(HOME_3D, 'AGENTS.md') });
    expect(fs.existsSync(path.join(shot.scene, 'scene.json'))).toBe(true);

    const film = path.join(projectDir('test'), 'media', 'film.mp4');
    const back = await call('bring_in', { project: 'test', file: film, scene: shot.scene });
    expect(back.text).toContain('These clips show it now: clip');
    expect((await call('shots_3d', { project: 'test' })).text).toMatch(/3d\/film: version 1[\s\S]*clip clip at 2-4 s shows film-v1/);
    expect((await call('show_version', { project: 'test', clip: 'clip', version: 'original' })).text).toContain('shows film now');
    expect((await call('show_version', { project: 'test', clip: 'clip', version: 1 })).text).toContain('shows film-v1 now');
  });

  it('starts a shot from nothing', async () => {
    const shot = await json('new_3d_shot', { project: 'test', name: 'Logo', at: 1, seconds: 2, transparent: true });
    expect(JSON.parse(fs.readFileSync(path.join(shot.scene, 'scene.json'), 'utf8'))).toMatchObject({ clip: { seconds: [0, 2], size: [320, 180] }, 'x-bananavinci': { at: 1 } });
  });

  it('takes in any file, and no scene of somebody else', async () => {
    const { text } = await call('bring_in', { project: 'test', file: inWorkspace('red.png'), at: 3 });
    expect(text).toContain('source: red');
    expect(read('test').tracks.flatMap((t) => t.objects).find((o) => 'source' in o && o.source === 'red')).toMatchObject({ start: 3 });
    expect(await call('bring_in', { project: 'test', file: 'red.png' })).toMatchObject({ failed: true, text: expect.stringContaining('full path') });
    expect(await call('bring_in', { project: 'test', file: inWorkspace('red.png'), scene: '../../x' })).toMatchObject({ failed: true, text: expect.stringContaining('It has 3d/film') });
  });
});
