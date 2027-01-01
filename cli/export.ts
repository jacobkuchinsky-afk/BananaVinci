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
import path from 'node:path';
import { projectDuration } from '../src/format/timeline';
import type { ExportOptions } from '../src/engine/export/exporter';
import type { ExportProgress } from '../src/state/store';
import { launchBrowser, openProjectPage, runExport } from '../server/headless';
import { findProjectFile, help, main, readProjectFile, show } from './shared';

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

  const browser = await launchBrowser();
  try {
    const page = await openProjectPage(browser, values.url, path.basename(path.dirname(file)));
    const result = await runExport(page, project, options, showProgress());
    console.log(show(path.join(path.dirname(file), result)));
  } finally {
    await browser.close();
  }
});

/** One line that is written over, or in a log one line per step. */
function showProgress(): (p: ExportProgress) => void {
  let line = '';
  return (p) => {
    const next = p.status === 'rendering' ? `frame ${p.frame} of ${p.total}${p.speed ? `, ${p.speed.toFixed(0)} fps` : ''}` : p.status;
    if (next !== line) process.stderr.write(process.stderr.isTTY ? `\r\x1b[K${next}` : line === '' || p.status !== 'rendering' ? `${next}\n` : '');
    line = next;
    if (process.stderr.isTTY && ['done', 'error', 'cancelled'].includes(p.status)) process.stderr.write('\n');
  };
}
