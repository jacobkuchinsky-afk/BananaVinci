import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeProject } from '../../server/projects';
import { STYLE_DIRS, listStyles } from '../../server/styles';
import { FILE, call, read, useServer } from './server';

useServer();
const [own, shipped] = STYLE_DIRS;
const TEXT = '# Game trailer\n\n## Numbers\n\n- 30 to 60 s, and gameplay within the first 3 s.\n'.padEnd(260, '- The title comes last.\n');
const ABOUT = 'A trailer for a game, cut from recorded gameplay. Not for devlogs.';

describe('styles', () => {
  it('lists the ones that come with the editor, with when to use them', async () => {
    const { text } = await call('list_styles');
    for (const name of ['product-launch', 'long-form', 'video-essay', 'clips']) expect(text).toMatch(new RegExp(`^${name}: .{40}`, 'm'));
  });

  it('each of them says when to use it, in a length that create_style takes too, and links to files that are there', () => {
    const files = fs.readdirSync(shipped).map((name) => path.join(shipped, name));
    expect(files.length).toBeGreaterThan(3);
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      const about = /^---\r?\ndescription: (.+)\r?\n---\r?\n/.exec(text)?.[1] ?? '';
      expect([file, about.length > 40 && about.length <= 400, listStyles().some((s) => s.file === file && s.description === about)]).toEqual([file, true, true]);
      for (const [, link] of text.matchAll(/\]\((?!https?:)([^)#]+)/g)) expect([file, link, fs.existsSync(path.resolve(path.dirname(file), link))]).toEqual([file, link, true]);
    }
  });

  it('gives the whole text of one, and helps with a wrong name', async () => {
    const { text } = await call('get_style', { name: 'Product Launch' });
    expect(text).toContain(path.join(shipped, 'product-launch.md'));
    expect(text).toContain('## Check before you show it');
    expect(text).not.toContain('description:');
    expect(await call('get_style', { name: 'product-lunch' })).toMatchObject({ failed: true, text: expect.stringContaining('Did you mean "product-launch"?') });
    expect(await call('get_style', { name: '../AGENTS' })).toMatchObject({ failed: true, text: expect.stringContaining('There is no style') });
  });

  it('makes a new one, which every later call knows, and never writes over it', async () => {
    const made = await call('create_style', { name: 'Game Trailer', description: ABOUT, text: TEXT });
    const file = path.join(own, 'game-trailer.md');
    expect(made.text).toContain(file);
    expect((await call('list_styles')).text).toContain(`game-trailer: ${ABOUT}`);
    expect((await call('get_style', { name: 'game-trailer' })).text).toContain(TEXT.trim());
    const before = fs.readFileSync(file, 'utf8');
    expect(await call('create_style', { name: 'game-trailer', description: ABOUT, text: TEXT.toUpperCase() })).toMatchObject({ failed: true, text: expect.stringContaining(`Edit its file, ${file}`) });
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  });

  it("uses the person's own version of one that comes with the editor, and leaves the original alone", async () => {
    const original = path.join(shipped, 'video-essay.md');
    const before = fs.readFileSync(original, 'utf8');
    expect((await call('create_style', { name: 'video-essay', description: 'How I make mine: "slow", and: quiet', text: TEXT })).text).toContain(`in place of ${original}`);
    expect((await call('get_style', { name: 'video-essay' })).text).toContain('# Game trailer');
    expect((await call('list_styles')).text).toContain('video-essay: How I make mine: "slow", and: quiet');
    expect(fs.readFileSync(original, 'utf8')).toBe(before);
  });

  it('takes a file that somebody wrote by hand, without the lines at its top', async () => {
    fs.mkdirSync(own, { recursive: true });
    fs.writeFileSync(path.join(own, 'vlog.md'), '# Vlog\r\n\r\nA day, told in order.\r\n');
    expect((await call('list_styles')).text).toContain('vlog: A day, told in order.');
  });

  it('is named in the project, so that the next chat knows it', async () => {
    const made = await call('new_project', { name: 'Trailer', style: 'Product launch' });
    expect(made.text).toMatch(/get_style/);
    expect(read('trailer').project).toMatchObject({ style: 'product-launch' });
    expect((await call('list_projects')).text).toMatch(/trailer: .*style product-launch/);
    expect((await call('timeline', { project: 'trailer' })).text).toContain('style product-launch');
    expect((await call('check_project', { project: 'trailer' })).text).toContain('Style: product-launch');
    expect(await call('new_project', { name: 'Nothing', style: 'nope' })).toMatchObject({ failed: true, text: expect.stringContaining('There is no style "nope"') });
    expect((await call('list_projects')).text).not.toContain('nothing');
  });

  it('warns about a style that is not there', async () => {
    writeProject('odd', FILE.replace('name: Test,', 'name: Test, style: nope,'));
    const { text } = await call('check_project', { project: 'odd' });
    expect(text).toMatch(/line 2 .*There is no style "nope"/);
    expect(text).not.toContain('Style: nope');
  });
});
