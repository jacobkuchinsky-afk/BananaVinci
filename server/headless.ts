// The editor in a hidden Chrome or Edge, for everything that needs its compositor without somebody at the window:
// `npm run export`, and the pictures and exports of the MCP server.
import { chromium, type Browser, type Page } from 'playwright-core';
import type { ExportOptions } from '../src/engine/export/exporter';
import type { Still, StillOptions } from '../src/engine/export/stills';
import type { Project } from '../src/format/schema';
import type { EditorState, ExportProgress } from '../src/state/store';

/** What the page makes available to us (`window.bv` in src/main.tsx). */
interface EditorPage {
  editor: { get(): EditorState };
  exporter: { runExport(project: Project, options: ExportOptions): Promise<void>; cancelExport(): void };
  stills: { drawStills(project: Project, options: StillOptions): Promise<Still> };
  isConnected(): boolean;
}

/** Chrome and Edge can encode H.264 themselves; the Chromium that Playwright downloads can't. */
export async function launchBrowser(): Promise<Browser> {
  const args = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'];
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, args });
    } catch {
      // not installed: try the next one
    }
  }
  throw new Error('drawing and exporting need Google Chrome or Microsoft Edge to be installed');
}

/** Open a project in a page of its own. The page never writes to the project's file. */
export async function openProjectPage(browser: Browser, url: string, project: string): Promise<Page> {
  const page = await browser.newPage();
  try {
    await page.addInitScript((name) => {
      localStorage.setItem('bv.lastProject', JSON.stringify(name));
      localStorage.setItem('bv.autosave', 'false');
    }, project);
    await page.goto(url).catch(() => {
      throw new Error(`can't reach BananaVinci at ${url}. Start it with "npm start".`);
    });
    await page.waitForFunction(
      (name) => {
        const bv = window.bv as EditorPage | undefined;
        return bv?.editor.get().projectName === name && bv.isConnected();
      },
      project,
      { timeout: 45_000 },
    );
    return page;
  } catch (e) {
    await page.close().catch(() => {});
    throw e;
  }
}

/** Draw moments of a project, as it is given here and not as the page has it. */
export const drawStills = (page: Page, project: Project, options: StillOptions): Promise<Still> =>
  page.evaluate(([p, o]) => (window.bv as EditorPage).stills.drawStills(p, o), [project, options] as const);

/** Export a project. Returns the new file, relative to the project's folder. */
export async function runExport(page: Page, project: Project, options: ExportOptions, onProgress: (p: ExportProgress) => void): Promise<string> {
  await page.evaluate(([p, o]) => void (window.bv as EditorPage).exporter.runExport(p, o), [project, options] as const);
  for (;;) {
    const p = await page.evaluate(() => (window.bv as EditorPage).editor.get().exportProgress);
    if (!p) throw new Error("the export didn't start");
    onProgress(p);
    if (p.status === 'done') return p.file!;
    if (p.status === 'error' || p.status === 'cancelled') throw new Error(p.message ?? 'the export was cancelled');
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

export const cancelExport = (page: Page) => page.evaluate(() => (window.bv as EditorPage).exporter.cancelExport());
