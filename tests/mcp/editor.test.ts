import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { describe, expect, it } from 'vitest';
import { APP_DIR } from '../../server/paths';
import { projectDir } from '../../server/projects';
import { freePort } from '../../mcp/editor';
import { OWN, SERVER, SLOW, call, read, start, useServer } from './server';

useServer();

describe('the editor behind it', () => {
  const until = async (ok: () => boolean | Promise<boolean>) => {
    while (!(await ok())) await new Promise((r) => setTimeout(r, 50));
  };
  const answers = (url: string) => fetch(url).then(() => true, () => false);

  it(
    'is hidden, and stops after a while without work',
    async () => {
      const other = await start({ BANANA_MCP_IDLE_SECONDS: '0.5' });
      expect((await call('look', { project: 'test', at: 0 }, other.client)).failed).toBe(false);
      const url = /hidden editor at (\S+)/.exec(other.errors())![1];
      await until(() => other.errors().includes('stopped the hidden editor'));
      expect(await answers(url)).toBe(false);
      // and comes back when it is needed
      expect((await call('look', { project: 'test', at: 0 }, other.client)).failed).toBe(false);
      const again = /hidden editor at (\S+)\s*$/.exec(other.errors().trim())![1];
      await other.client.close();
      await until(async () => !(await answers(again)));
    },
    SLOW,
  );

  it(
    "is the person's own when that one runs, and is left running",
    async () => {
      const port = String(await freePort());
      const yours = spawn(process.execPath, [path.join(APP_DIR, 'mcp', 'hidden-editor.mjs')], { cwd: APP_DIR, env: { ...process.env, ...OWN, PORT: port }, stdio: ['pipe', 'pipe', 'ignore'] });
      await new Promise<void>((resolve) => yours.stdout.on('data', (d) => String(d).includes('running at') && resolve()));
      const other = await start({ PORT: port, BANANA_MCP_IDLE_SECONDS: '0.2' });
      const r = await call('look', { project: 'test', at: 0 }, other.client);
      expect(r.failed, r.text).toBe(false);
      expect(other.errors()).toMatch(new RegExp(`using the editor that is running at \\S+:${port}`));
      expect(other.errors()).not.toContain('started a hidden editor');
      await other.client.close();
      expect(await answers(`http://localhost:${port}/api/projects`)).toBe(true);
      yours.stdin.end();
    },
    SLOW,
  );

  it(
    'works with a nearly empty environment, and writes only messages to stdout',
    async () => {
      const bare = process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : { PATH: process.env.PATH, HOME: process.env.HOME };
      const server = spawn(process.execPath, [SERVER], { cwd: os.tmpdir(), env: { ...bare, ...OWN }, stdio: ['pipe', 'pipe', 'inherit'] });
      const answered = new Map<number, (m: any) => void>();
      const lines: string[] = [];
      readline.createInterface({ input: server.stdout }).on('line', (line) => {
        lines.push(line);
        const m = JSON.parse(line);
        answered.get(m.id)?.(m);
      });
      let id = 0;
      const send = (method: string, params: object) =>
        new Promise<any>((resolve) => {
          answered.set(++id, resolve);
          server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
        });
      await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bare', version: '1' } });
      server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      const tool = (name: string, args: object) => send('tools/call', { name, arguments: args });

      const look = await tool('look', { project: 'test', at: 1 });
      expect(look.result.content[0], JSON.stringify(look).slice(0, 500)).toMatchObject({ type: 'image' });
      // this one needs ffprobe, so the PATH was found too
      const brought = await tool('bring_in', { project: 'test', file: path.join(projectDir('test'), 'media', 'film.mp4') });
      expect(brought.result.isError, JSON.stringify(brought)).toBeFalsy();
      expect(read('test').library.at(-1)).toMatchObject({ duration: 4, width: 320 });
      const ended = new Promise((resolve) => server.once('exit', resolve));
      server.stdin.end();
      await ended;
      expect(lines.every((l) => JSON.parse(l).jsonrpc === '2.0')).toBe(true);
    },
    SLOW,
  );
});
