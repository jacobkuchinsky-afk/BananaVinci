// For the tests in this folder: starts the real MCP server the way an AI program does. Each test file gets its own temporary
// workspace and its own server, so they run at the same time.
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { ffmpeg } from '../../server/ffmpeg';
import { APP_DIR } from '../../server/paths';
import { projectDir, projectFile, writeProject } from '../../server/projects';
import { serializeCatalog } from '../../src/format/assets';
import { parseProject } from '../../src/format/parse';

export const WORKSPACE = process.env.BANANA_WORKSPACE!;
export const SERVER = path.join(APP_DIR, 'mcp', 'server.mjs');
export const inWorkspace = (...parts: string[]) => path.join(WORKSPACE, ...parts);
export const HOME_3D = inWorkspace('BananaVinci3D');
export const OWN = { BANANA_WORKSPACE: WORKSPACE, BANANA_PROGRAMS: inWorkspace('programs'), BANANA_3D: HOME_3D, BANANA_PYTHON: inWorkspace('no-python'), PORT: '1' };
export const SLOW = 90_000;

// red for a second, then blue, with a white title that comes in at 1.5 s
export const FILE = `# a comment somebody wrote
project: { name: Test, width: 320, height: 180, fps: 10 }
library:
  - { id: film, file: media/film.mp4, kind: video, width: 320, height: 180, duration: 4, hasAudio: true }
  - { id: lost, file: media/lost.png, kind: image }
tracks:
  - id: V1
    kind: video
    objects:
      - { id: red, type: shape, shape: solid, fill: "#ff0000", start: 0, duration: 1 }
      - { id: blue, type: shape, shape: solid, fill: "#0000ff", start: 1, duration: 1, note: turns blue on 'blue' }
      - { id: clip, type: video, source: film, start: 2, duration: 2, in: 1 }
  - id: V2
    kind: video
    objects:
      - id: box
        type: group
        start: 1.5
        duration: 0.5
        objects:
          - { id: dot, type: shape, width: 40, height: 40, fill: "#ffffff", start: 0, duration: 0.5, transform: { x: 100, y: 50 } }
`;

let client: Client;

export async function start(env: Record<string, string> = {}): Promise<{ client: Client; errors: () => string }> {
  const transport = new StdioClientTransport({ command: process.execPath, args: [SERVER], cwd: os.tmpdir(), env: { ...OWN, ...env }, stderr: 'pipe' });
  let errors = '';
  transport.stderr!.on('data', (d) => (errors += d));
  const made = new Client({ name: 'test', version: '1' });
  await made.connect(transport);
  return { client: made, errors: () => errors };
}

export interface Answer {
  text: string;
  image?: string;
  failed: boolean;
}
export async function call(name: string, args: Record<string, unknown> = {}, on = client): Promise<Answer> {
  const r = await on.callTool({ name, arguments: args }, { timeout: SLOW });
  const content = r.content as { type: string; text?: string; data?: string }[];
  return { text: content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), image: content.find((c) => c.type === 'image')?.data, failed: !!r.isError };
}
export const json = async (name: string, args: Record<string, unknown>) => {
  const r = await call(name, args);
  expect(r.text).toMatch(/^{/);
  return JSON.parse(r.text);
};
export const read = (name: string) => {
  const r = parseProject(fs.readFileSync(projectFile(name)!, 'utf8'));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.project;
};

/** The color at a spot of a JPEG, both from 0 to 1. */
export function colorAt(jpeg: string, x: number, y: number): 'red' | 'blue' | 'white' | 'other' {
  const size = 50;
  const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', '-', '-vf', `scale=${size}:${size}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: Buffer.from(jpeg, 'base64') });
  const at = (Math.floor(y * size) * size + Math.floor(x * size)) * 3;
  const [r, g, b] = rgb.subarray(at, at + 3);
  if (r > 200 && g > 200 && b > 200) return 'white';
  if (r > 200 && g < 60 && b < 60) return 'red';
  if (b > 200 && r < 60 && g < 60) return 'blue';
  return 'other';
}

/** A project called test, a shared library, a stand-in for BananaVinci3D, and a server that knows them. */
export function useServer(): () => Client {
  beforeAll(async () => {
    writeProject('test', FILE);
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=s=320x180:r=10:d=4', '-f', 'lavfi', '-i', 'sine=d=4', '-pix_fmt', 'yuv420p', path.join(projectDir('test'), 'media', 'film.mp4')]);
    await ffmpeg(['-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', inWorkspace('red.png')]);
  
    fs.mkdirSync(inWorkspace('assets', 'short-form-kit'), { recursive: true });
    fs.copyFileSync(inWorkspace('red.png'), inWorkspace('assets', 'red-square.png'));
    fs.copyFileSync(inWorkspace('red.png'), inWorkspace('assets', 'short-form-kit', 'logo.png'));
    const asset = { name: 'red-square', file: 'red-square.png', kind: 'image' as const, tags: ['shape'], description: 'A red square', width: 64, height: 64 };
    fs.writeFileSync(inWorkspace('assets', 'assets.yaml'), serializeCatalog({ format: 1, folders: [], assets: [asset] }));
  
    for (const file of ['mcp/server.py', 'studio/server/app.py', 'AGENTS.md']) {
      fs.mkdirSync(path.dirname(path.join(HOME_3D, file)), { recursive: true });
      fs.writeFileSync(path.join(HOME_3D, file), '');
    }
  
    // what speech-to-text would have left behind
    const film = fs.statSync(path.join(projectDir('test'), 'media', 'film.mp4'));
    fs.mkdirSync(path.join(projectDir('test'), 'transcripts'));
    const words = [{ start: 0.2, end: 0.5, word: 'cut', p: 1 }, { start: 1.5, end: 1.8, word: 'hello', p: 1 }];
    fs.writeFileSync(
      path.join(projectDir('test'), 'transcripts', 'film.json'),
      JSON.stringify({ source: 'film', file: 'media/film.mp4', fileSize: film.size, fileMtime: film.mtimeMs, model: 'x', language: 'en', duration: 4, segments: [{ start: 0.2, end: 1.8, text: 'cut hello', words }] }),
    );
  
    ({ client } = await start());
  }, SLOW);
  afterAll(() => client?.close());
  return () => client;
}
