import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { probe } from '../../server/ffmpeg';
import { projectDir, writeProject } from '../../server/projects';
import { SLOW, call, json, useServer } from './server';

useServer();

describe('slow work', () => {
  it(
    'exports a part as a job',
    async () => {
      const job = await json('export', { project: 'test', from: 0.5, to: 2.5, draft: true });
      expect(job.state).toBe('running');
      let now = job;
      while (['waiting', 'running'].includes(now.state)) now = await json('job', { id: job.job, wait_seconds: 50 });
      expect(now).toMatchObject({ state: 'done', size: '160x90' });
      expect(path.dirname(now.file)).toBe(path.join(projectDir('test'), 'renders'));
      expect(await probe(now.file)).toMatchObject({ width: 160, height: 90, hasAudio: true });
      expect(Math.abs((await probe(now.file)).duration! - 2)).toBeLessThan(0.15);
    },
    SLOW,
  );

  it(
    'cancels one that waits and one that runs',
    async () => {
      writeProject('endless', `project: { fps: 60 }\ntracks:\n  - id: V1\n    kind: video\n    objects:\n      - { id: s, type: shape, duration: 3600 }\n`);
      const first = await json('export', { project: 'endless' });
      const second = await json('export', { project: 'test' });
      expect((await json('job', { id: second.job }))).toMatchObject({ state: 'waiting' });
      expect(await json('job', { id: second.job, cancel: true })).toMatchObject({ state: 'cancelled' });
      expect((await json('job', { id: first.job })).state).toMatch(/waiting|running/);
      expect(await json('job', { id: first.job, cancel: true })).toMatchObject({ state: 'cancelled' });
      expect((await json('job', {})).jobs.length).toBeGreaterThanOrEqual(3);
    },
    SLOW,
  );

  it('says what speech-to-text needs', async () => {
    expect(await call('transcribe', { project: 'test' })).toMatchObject({ failed: true, text: expect.stringContaining('npm run setup:python') });
    expect(await call('job', { id: 'export-99' })).toMatchObject({ failed: true, text: expect.stringContaining('There is no job') });
  });
});
