import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { ExportJob } from '../server/export/job';
import { ffmpeg, probe } from '../server/ffmpeg';
import { projectDir } from '../server/projects';
import { parseProject } from '../src/format/parse';
import type { ExportSettings, ServerMessage } from '../src/shared/protocol';

let server: http.Server;
beforeAll(async () => {
  server = http.createServer(createApp(() => {}));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});
afterAll(() => void server.close());

const port = () => (server.address() as AddressInfo).port;
const call = (url: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port()}${url}`, init);
const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Like `call`, but with headers that fetch doesn't let you set. */
const statusWith = (headers: Record<string, string>) =>
  new Promise((resolve) => http.get({ host: '127.0.0.1', port: port(), path: '/api/projects', headers }, (res) => resolve(res.resume().statusCode)));

describe('projects', () => {
  it('can be created, read and saved', async () => {
    expect(await (await call('/api/projects', json({ name: 'My Video' }))).json()).toEqual({ name: 'my-video' });
    const { text } = await (await call('/api/projects/my-video')).json();
    const edited = text.replace('My Video', 'Renamed');
    await call('/api/projects/my-video', { method: 'PUT', body: edited });
    expect((await (await call('/api/projects/my-video')).json()).text).toBe(edited);
    expect(await (await call('/api/projects')).json()).toMatchObject([{ name: 'my-video' }]);
  });

  it('a second project with the same name gets its own folder', async () => {
    expect(await (await call('/api/projects', json({ name: 'My Video' }))).json()).toEqual({ name: 'my-video-2' });
  });

  it('answers errors as JSON', async () => {
    const missing = await call('/api/projects/nope');
    expect([missing.status, await missing.json()]).toEqual([404, { error: 'no project named "nope"' }]);
    const noRoute = await call('/api/nonsense');
    expect([noRoute.status, Object.keys(await noRoute.json())]).toEqual([404, ['error']]);
  });
});

describe('requests from other web pages', () => {
  it('are refused', async () => {
    expect(await statusWith({ origin: 'https://example.com' })).toBe(403);
    expect(await statusWith({ origin: 'null' })).toBe(403);
    expect(await statusWith({ host: 'evil.example.com' })).toBe(403);
  });
  it('but the editor itself is let in', async () => {
    expect(await statusWith({ origin: `http://127.0.0.1:${port()}` })).toBe(200);
  });
});

it('files outside a project folder are not served', async () => {
  fs.writeFileSync(path.join(process.env.BANANA_WORKSPACE!, 'secret.mp4'), 'x');
  for (const url of ['/files/..%2Fsecret.mp4', '/files/..%2Fsecret.mp4?thumb', '/files/my-video/..%2F..%2Fsecret.mp4']) expect((await call(url)).status, url).not.toBe(200);
});

describe('media', () => {
  it('an uploaded video is described, and its thumbnail is made when it is asked for', async () => {
    const clip = path.join(process.env.BANANA_WORKSPACE!, 'clip.mp4');
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=s=64x36:r=10:d=0.5', '-pix_fmt', 'yuv420p', clip]);
    const form = new FormData();
    form.append('files', new Blob([fs.readFileSync(clip)]), 'my clip.mp4');
    const { items, errors } = await (await call('/api/projects/my-video/media', { method: 'POST', body: form })).json();
    expect(errors).toEqual([]);
    expect(items).toMatchObject([{ kind: 'video', width: 64, height: 36, hasAudio: false }]);

    const thumb = await call(`/files/my-video/${encodeURI(items[0].file)}?thumb`);
    expect([thumb.status, thumb.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
    expect((await call('/files/my-video/media/missing.mp4?thumb')).status).toBe(404);
  });
});

describe('export', () => {
  it('turns frames and sounds into an MP4 of the right length', async () => {
    const dir = projectDir('my-video');
    await ffmpeg(['-f', 'lavfi', '-i', 'sine=d=1', path.join(dir, 'media', 'tone.wav')]);
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=s=64x36:r=10:d=1', '-pix_fmt', 'yuv420p', path.join(dir, 'media', 'silent.mp4')]);
    // (the silent video's entry leaves out `hasAudio`, as one written by hand can)
    const r = parseProject(`
project: { name: t, width: 64, height: 36, fps: 10 }
library:
  - { id: tone, file: media/tone.wav, kind: audio, duration: 1 }
  - { id: silent, file: media/silent.mp4, kind: video, duration: 1 }
tracks:
  - id: v1
    kind: video
    objects:
      - { type: video, source: silent, start: 0, duration: 1 }
  - id: a1
    kind: audio
    objects:
      - { type: audio, source: tone, start: 0, duration: 1, volume: { keyframes: [ { t: 0, v: 0 }, { t: 1, v: 1 } ] } }
`);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));

    const settings: ExportSettings = { start: 0, end: 1, fps: 10, width: 64, height: 36, crf: 23, video: 'rgba' };
    const result = await new Promise<ServerMessage>((resolve) => {
      void ExportJob.start('my-video', r.project, settings, (m) => m.type !== 'export-ack' && resolve(m)).then((job) => {
        for (let i = 0; i < 10; i++) job.frame(Buffer.alloc(64 * 36 * 4, i * 20));
        job.finish();
      });
    });
    if (result.type !== 'export-done') throw new Error(JSON.stringify(result));
    const info = await probe(path.join(dir, result.file));
    expect(info).toMatchObject({ width: 64, height: 36, hasVideo: true, hasAudio: true });
    expect(info.duration).toBeCloseTo(1, 1);
  });
});
