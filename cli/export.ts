// Export a project to an MP4 without opening the editor yourself. BananaVinci has to be running (npm start).
//
//   npm run export -- my-video
//   npm run export -- my-video --from 12 --to 20     only these seconds
//   npm run export -- my-video --scale 0.5           half the resolution, for a quick check
//   npm run export -- my-video --quality 14          x264 CRF: lower is better and bigger (default 18)
//   npm run export -- my-video --name final          name of the file
//   npm run export -- my-video --url http://localhost:5200
//
// It opens the editor in a hidden Google Chrome (or Microsoft Edge) and runs the same export as File > Export, so the
// result is exactly what the preview shows. It exports the file as it was last saved.
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { projectDuration } from '../src/format/timeline';
import type { ExportOptions } from '../src/engine/export/exporter';
import type { Project } from '../src/format/schema';
import type { EditorState, ExportProgress } from '../src/state/store';
import { findProjectFile, help, main, readProjectFile, show } from './shared';

/** What the page makes available to us (`window.bv` in src/main.tsx). */
interface Editor {
  editor: { get(): EditorState };
  exporter: { runExport(project: Project, options: ExportOptions): Promise<void> };
}

/** Chrome and Edge can encode H.264 themselves; the Chromium that Playwright downloads can't. */
async function openBrowser() {
  const args = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'];
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, args });
    } catch {
      // not installed: try the next one
    }
  }
  throw new Error('exporting needs Google Chrome or Microsoft Edge to be installed');
}

main(async () => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      from: { type: 'string' },
      to: { type: 'string' },
      scale: { type: 'string', default: '1' },
      quality: { type: 'string', default: '18' },
      name: { type: 'string' },
      url: { type: 'string', default: `http://localhost:${process.env.PORT || 5173}` },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || positionals.length !== 1) help(import.meta.url, values.help ? 0 : 1);

  const file = findProjectFile(positionals[0]);
  const { project } = readProjectFile(file);
  const options: ExportOptions = {
    start: Number(values.from ?? 0),
    end: Number(values.to ?? projectDuration(project)),
    scale: Number(values.scale),
    crf: Number(values.quality),
    fileName: values.name ?? project.project.name,
  };
  if (Object.values(options).some(Number.isNaN)) throw new Error('--from, --to, --scale and --quality must be numbers');
  if (options.end <= options.start) throw new Error('there is nothing to export: the end is not after the start');

  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    const projectName = path.basename(path.dirname(file));
    // open this project, and never write to its file
    await page.addInitScript((name) => {
      localStorage.setItem('bv.lastProject', JSON.stringify(name));
      localStorage.setItem('bv.autosave', 'false');
    }, projectName);
    await page.goto(values.url).catch(() => {
      throw new Error(`can't reach BananaVinci at ${values.url}. Start it with "npm start".`);
    });
    await page.waitForFunction((name) => (window.bv as Editor | undefined)?.editor.get().projectName === name, projectName, { timeout: 60_000 });

    await page.evaluate((opts) => {
      const { editor, exporter } = window.bv as Editor;
      void exporter.runExport(editor.get().project, opts);
    }, options);
    const result = await followProgress(() => page.evaluate(() => (window.bv as Editor).editor.get().exportProgress));
    if (result.status !== 'done') throw new Error(result.message ?? 'the export was cancelled');
    console.log(show(path.join(path.dirname(file), result.file!)));
  } finally {
    await browser.close();
  }
});

/** Show the progress twice a second until the export has ended. */
async function followProgress(read: () => Promise<ExportProgress | null>): Promise<ExportProgress> {
  let line = '';
  for (;;) {
    const p = await read();
    if (!p) throw new Error("the export didn't start");
    const next = p.status === 'rendering' ? `frame ${p.frame} of ${p.total}${p.speed ? `, ${p.speed.toFixed(0)} fps` : ''}` : p.status;
    if (next !== line) process.stderr.write(process.stderr.isTTY ? `\r\x1b[K${next}` : line === '' || p.status !== 'rendering' ? `${next}\n` : '');
    line = next;
    if (['done', 'error', 'cancelled'].includes(p.status)) {
      if (process.stderr.isTTY) process.stderr.write('\n');
      return p;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
