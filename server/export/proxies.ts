// All-keyframe copies of the project's videos, used only by the export. The export seeks every video once per frame, and
// a normal file (one keyframe every few seconds) has to decode from the last keyframe each time: 40-180 ms a frame. When
// every frame is a keyframe, a seek decodes one frame (about 7 ms). The copies are kept in media/.export-proxies/ until
// the source file changes. Deleting that folder is safe.
import fs from 'node:fs';
import path from 'node:path';
import type { ExportProxies, RangeProxy, TimeRange } from '../../src/shared/protocol';
import { ffmpeg, probe } from '../ffmpeg';
import { fileInProject, projectDir } from '../projects';

const FOLDER = 'media/.export-proxies';

/** Copies that are being made right now, so two exports don't make the same one twice. */
const running = new Map<string, Promise<void>>();

function keyframeCopy(input: string[], out: string): Promise<void> {
  if (fs.existsSync(out)) return Promise.resolve();
  let job = running.get(out);
  if (!job) {
    const tmp = `${out}.part.mp4`;
    job = ffmpeg([...input, '-map', '0:v:0', '-an', '-fps_mode', 'passthrough', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-g', '1', '-pix_fmt', 'yuv420p', tmp])
      .then(() => fs.renameSync(tmp, out))
      .catch((e) => {
        fs.rmSync(tmp, { force: true });
        throw e;
      })
      .finally(() => running.delete(out));
    running.set(out, job);
  }
  return job;
}

/** A name that changes whenever the file does. Entries for older versions of the file are deleted from `folder`. */
function versionedName(src: string, folder: string, suffix = ''): string {
  const { size, mtimeMs } = fs.statSync(src);
  const base = path.basename(src);
  const name = `${base}.${size}-${Math.round(mtimeMs)}${suffix}`;
  fs.mkdirSync(folder, { recursive: true });
  for (const old of fs.readdirSync(folder)) if (old.startsWith(`${base}.`) && old !== name) fs.rmSync(path.join(folder, old), { recursive: true, force: true });
  return name;
}

async function wholeFile(dir: string, src: string): Promise<string> {
  const name = versionedName(src, path.join(dir, FOLDER), '.mp4');
  await keyframeCopy(['-i', src], path.join(dir, FOLDER, name));
  return `${FOLDER}/${name}`;
}

/** Copies of just the stretches an export uses. (A copy of a whole film takes an hour and tens of gigabytes.) */
async function stretches(dir: string, src: string, ranges: TimeRange[]): Promise<RangeProxy[]> {
  const folder = `${FOLDER}/ranges/${versionedName(src, path.join(dir, FOLDER, 'ranges'))}`;
  fs.mkdirSync(path.join(dir, folder), { recursive: true });
  const { fps = 0 } = await probe(src);
  const jobs = ranges.map(([a, b]) => {
    // Start just before a frame boundary, so that frame is the copy's first one, at time 0.
    const start = Number(Math.max(0, fps ? Math.floor(a * fps + 1e-6) / fps - 0.0001 : a).toFixed(4));
    const end = b + (fps ? 1 / fps : 0.05);
    const file = `${folder}/${start.toFixed(4)}-${end.toFixed(4)}.mp4`;
    const make = () => keyframeCopy(['-ss', start.toFixed(4), '-t', (end - start).toFixed(4), '-i', src], path.join(dir, file));
    return { proxy: { start, end, file }, make };
  });
  for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map((j) => j.make())); // a few at a time
  return jobs.map((j) => j.proxy);
}

/** Make the copies an export asks for. A file that fails is left out: the original still works, only slower. */
export async function exportProxies(project: string, files: string[], ranges: Record<string, TimeRange[]>): Promise<ExportProxies> {
  const dir = projectDir(project);
  const out: ExportProxies = { files: {}, ranges: {} };
  const attempt = async (rel: string, make: (src: string) => Promise<void>) => {
    const src = fileInProject(project, rel);
    if (!src || (await probe(src)).hasAlpha) return; // these copies are H.264, which can't be see-through
    await make(src).catch((e) => console.warn(`[export] no fast copy of ${rel}:`, (e as Error).message));
  };
  for (const rel of new Set(files)) await attempt(rel, async (src) => void (out.files[rel] = await wholeFile(dir, src)));
  for (const [rel, list] of Object.entries(ranges)) await attempt(rel, async (src) => void (out.ranges[rel] = await stretches(dir, src, list)));
  return out;
}
