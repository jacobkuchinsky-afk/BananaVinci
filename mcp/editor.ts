// The compositor draws in a browser, so pictures and exports need the editor. If yours is running, that one is used and
// left alone. Otherwise a hidden one is started, and stopped again after a while without work.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { folders, launchBrowser, listProjects, openProjectPage, type Project } from './editorCode';

const IDLE_MS = Number(process.env.BANANA_MCP_IDLE_SECONDS || 300) * 1000;
const START_MS = 45_000;

interface Running {
  url: string;
  browser: Browser;
  /** Only when it is ours to stop. */
  hidden?: ChildProcess;
}

let starting: Promise<Running> | null = null;
let users = 0;
let idle: NodeJS.Timeout | undefined;

/** Run `work` with a page that has `project` open, in a browser nobody sees. */
export async function withPage<T>(project: string, work: (page: Page) => Promise<T>): Promise<T> {
  return inUse(async () => {
    const { url, browser } = await running();
    const page = await openProjectPage(browser, url, project);
    try {
      return await work(page);
    } finally {
      await page.close().catch(() => {});
    }
  });
}

// ----------------------------------------------------------------------------- a page that stays open, for pictures
interface Kept {
  name: string;
  page: Page;
  browser: Browser;
  /** Size and date of every file it may have loaded. */
  files: Map<string, string>;
}
let kept: Kept | null = null;
let turn: Promise<unknown> = Promise.resolve();

/** Like `withPage`, and faster from the second time on, because the page and what it loaded are kept. One at a time. */
export function withKeptPage<T>(name: string, project: Project, work: (page: Page) => Promise<T>): Promise<T> {
  const next = turn.then(() =>
    inUse(async () => {
      const { url, browser } = await running();
      const files = stamps(name, project);
      const replaced = kept && [...files].some(([file, stamp]) => (kept!.files.get(file) ?? stamp) !== stamp);
      if (!kept || kept.name !== name || kept.browser !== browser || kept.page.isClosed() || replaced) {
        await kept?.page.close().catch(() => {});
        kept = null;
        kept = { name, browser, page: await openProjectPage(browser, url, name), files };
      }
      for (const [file, stamp] of files) kept.files.set(file, stamp);
      try {
        return await work(kept.page);
      } catch (e) {
        await kept.page.close().catch(() => {}); // start fresh the next time
        kept = null;
        throw e;
      }
    }),
  );
  turn = next.catch(() => {});
  return next;
}

function stamps(name: string, project: Project): Map<string, string> {
  return new Map(
    project.library.flatMap((l) => {
      const s = fs.statSync(path.join(folders.projects, name, l.file), { throwIfNoEntry: false });
      return s ? [[l.file, `${s.size}-${s.mtimeMs}`] as const] : [];
    }),
  );
}

// ----------------------------------------------------------------------------- starting and stopping
async function inUse<T>(work: () => Promise<T>): Promise<T> {
  clearTimeout(idle);
  users++;
  try {
    return await work();
  } finally {
    if (--users === 0) idle = setTimeout(() => void stopEditor(), IDLE_MS);
  }
}

async function running(): Promise<Running> {
  const now = await starting?.catch(() => null);
  if (now && now.browser.isConnected() && (now.hidden ? now.hidden.exitCode === null : await answers(now.url))) return now;
  await stopEditor();
  starting = start();
  return starting;
}

async function start(): Promise<Running> {
  const browser = await launchBrowser();
  try {
    const yours = await findYours();
    if (yours) console.error(`[mcp] using the editor that is running at ${yours}`);
    return yours ? { url: yours, browser } : { ...(await startHidden()), browser };
  } catch (e) {
    await browser.close().catch(() => {});
    throw e;
  }
}

/** Close the browser, and the editor if we started it. */
export async function stopEditor(): Promise<void> {
  clearTimeout(idle);
  const was = starting;
  starting = null;
  kept = null;
  const now = await was?.catch(() => null);
  if (!now) return;
  await now.browser.close().catch(() => {});
  if (now.hidden && now.hidden.exitCode === null) {
    const gone = new Promise((resolve) => now.hidden!.once('exit', resolve));
    now.hidden.stdin!.end();
    await gone;
    console.error(`[mcp] stopped the hidden editor at ${now.url}`);
  }
}

const ask = (url: string) => fetch(url, { signal: AbortSignal.timeout(1500) }).catch(() => null);
const answers = async (url: string) => !!(await ask(`${url}/api/projects`))?.ok;

/** The editor that a person has running, if it has the same projects and is new enough to draw pictures. */
async function findYours(): Promise<string | null> {
  const ports = [...new Set([process.env.PORT || '5173', '5173'])];
  // Two editors can share a port, one on each of these, and "localhost" would reach either.
  for (const url of ports.flatMap((port) => [`http://127.0.0.1:${port}`, `http://[::1]:${port}`])) {
    const theirs: unknown = await (await ask(`${url}/api/projects`))?.json().catch(() => null);
    // Another copy of BananaVinci, with other projects, may be running there.
    const list = (projects: unknown) => Array.isArray(projects) && projects.length > 0 && projects.map((p) => `${p.name} ${p.modified}`).join('\n');
    if (!list(theirs) || list(theirs) !== list(listProjects())) continue;
    const stills = await ask(`${url}/src/engine/export/stills.ts`);
    if (stills?.headers.get('content-type')?.includes('javascript')) return url;
  }
  return null;
}

async function startHidden(): Promise<{ url: string; hidden: ChildProcess }> {
  const port = await freePort();
  const hidden = spawn(process.execPath, [path.join(folders.app, 'mcp', 'hidden-editor.mjs')], {
    cwd: folders.app,
    env: { ...process.env, PORT: String(port), BANANA_HOST: '127.0.0.1' },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  hidden.stdin.on('error', () => {}); // it may be gone already
  let said = '';
  await new Promise<void>((resolve, reject) => {
    const fail = (why: string) => {
      hidden.kill();
      reject(new Error(`the hidden editor didn't start: ${why}\n${said.trim().split('\n').slice(-8).join('\n')}`));
    };
    const late = setTimeout(() => fail(`no answer after ${START_MS / 1000} s`), START_MS);
    const hear = (data: Buffer) => {
      said = (said + data).slice(-4000);
      if (!said.includes(`:${port}`) || !said.includes('running at')) return;
      clearTimeout(late);
      resolve();
    };
    hidden.stdout.on('data', hear);
    hidden.stderr.on('data', hear);
    hidden.once('error', (e) => fail(e.message));
    hidden.once('exit', (code) => (clearTimeout(late), fail(`it stopped with exit code ${code}`)));
  });
  console.error(`[mcp] started a hidden editor at http://127.0.0.1:${port}`);
  return { url: `http://127.0.0.1:${port}`, hidden };
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}
