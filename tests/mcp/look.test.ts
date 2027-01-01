import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ffmpeg } from '../../server/ffmpeg';
import { projectDir, writeProject } from '../../server/projects';
import { FILE, SLOW, call, colorAt, useServer } from './server';

useServer();

describe('look', () => {
  it(
    'shows what is there at a moment',
    async () => {
      const red = await call('look', { project: 'test', at: 0.5 });
      expect(red.failed, red.text).toBe(false);
      expect(red.text).toContain('320x180');
      expect(colorAt(red.image!, 0.5, 0.5)).toBe('red');
      expect(red.text).toContain('lost (media/lost.png)');
    },
    SLOW,
  );

  it(
    'puts several moments on one sheet, and follows the file',
    async () => {
      const sheet = await call('look', { project: 'test', at: [0, 1.6] });
      // one above the other, with the time above each
      expect([0.3, 0.7].map((y) => colorAt(sheet.image!, 0.5, y))).toEqual(['red', 'blue']);
      writeProject('test', FILE.replace('#ff0000', '#0000ff'));
      expect(colorAt((await call('look', { project: 'test', at: 0.5 })).image!, 0.5, 0.5)).toBe('blue');
      writeProject('test', FILE);
    },
    SLOW,
  );

  it(
    'comes closer, in the coordinates of the file',
    async () => {
      const whole = await call('look', { project: 'test', at: 1.6 });
      expect(colorAt(whole.image!, 0.5, 0.5)).toBe('blue');
      const close = await call('look', { project: 'test', at: 1.6, zoom: { x: 100, y: 50, times: 6 } });
      expect(colorAt(close.image!, 0.5, 0.5)).toBe('white');
    },
    SLOW,
  );

  it(
    'stays under 1 MB for a large and busy picture',
    async () => {
      writeProject('busy', `project: { width: 3840, height: 2160, fps: 10 }\nlibrary:\n  - { id: noise, file: media/noise.png, kind: image }\ntracks:\n  - id: V1\n    kind: video\n    objects:\n      - { id: n, type: image, source: noise, duration: 2, fit: cover }\n`);
      await ffmpeg(['-f', 'lavfi', '-i', 'color=gray:s=1920x1080,noise=alls=100:allf=t', '-frames:v', '1', path.join(projectDir('busy'), 'media', 'noise.png')]);
      const r = await call('look', { project: 'busy', at: [0, 0.5, 1, 1.5] });
      expect(r.failed, r.text).toBe(false);
      expect(r.image!.length).toBeLessThan(1_000_000);
    },
    SLOW,
  );

  it('refuses a moment after the end', async () => {
    expect(await call('look', { project: 'test', at: 9 })).toMatchObject({ failed: true, text: expect.stringContaining('goes from 0 to 4 s') });
  });
});
