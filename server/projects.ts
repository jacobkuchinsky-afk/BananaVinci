// Project folders on disk: projects/<name>/<name>.banana (+ media/, renders/)
import fs from 'node:fs';
import path from 'node:path';
import { emptyProject, type LibraryItem, type ProjectFormat } from '../src/format/schema';
import { serializeProject } from '../src/format/serialize';
import type { ProjectInfo } from '../src/shared/protocol';
import { APP_DIR, PROJECTS_DIR, isInside, workspacePath } from './paths';
import { watchFiles } from './watch';
import { hash } from './yamlFile';

export function slugify(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'project';
}

/** A project's folder. The name is reduced to letters, digits and dashes, so it can't point outside projects/. */
export const projectDir = (name: string) => path.join(PROJECTS_DIR, slugify(name));

/** The .banana file in a project folder (prefers <name>.banana). */
export function projectFile(name: string): string | null {
  const dir = projectDir(name);
  if (!fs.existsSync(dir)) return null;
  const preferred = path.join(dir, `${slugify(name)}.banana`);
  if (fs.existsSync(preferred)) return preferred;
  const any = fs.readdirSync(dir).find((f) => f.endsWith('.banana') && !f.startsWith('.'));
  return any ? path.join(dir, any) : null;
}

/** The absolute path of a file that belongs to a project, or null when it is missing or outside the project. */
export function fileInProject(name: string, relFile: string): string | null {
  const file = path.resolve(projectDir(name), relFile);
  return isInside(file, projectDir(name)) && fs.existsSync(file) ? file : null;
}

/** Create projects/. The first time, put the example project in it so there is something to open. */
export function prepareProjects() {
  if (fs.existsSync(PROJECTS_DIR)) return;
  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
  const examples = path.join(APP_DIR, 'examples');
  if (fs.existsSync(examples)) fs.cpSync(examples, PROJECTS_DIR, { recursive: true });
}

/** Every project, the last edited one first. */
export function listProjects(): ProjectInfo[] {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  return fs
    .readdirSync(PROJECTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => {
      const file = projectFile(d.name);
      return file ? [{ name: d.name, file: workspacePath(file), modified: fs.statSync(file).mtimeMs }] : [];
    })
    .sort((a, b) => b.modified - a.modified);
}

/** Called after a project file was written by the editor or changed on disk. */
export const projectChangeHooks = new Set<(name: string, text: string) => void>();

/** Hash of the last content we wrote per file, so our own saves don't come back as outside changes. */
const lastWritten = new Map<string, string>();

export function readProject(name: string) {
  const file = projectFile(name);
  return file ? { name: slugify(name), file: workspacePath(file), text: fs.readFileSync(file, 'utf8') } : null;
}

export function writeProject(name: string, text: string): string {
  const dir = projectDir(name);
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'renders'), { recursive: true });
  const file = projectFile(name) ?? path.join(dir, `${slugify(name)}.banana`);
  lastWritten.set(file, hash(text));
  fs.writeFileSync(file, text, 'utf8');
  projectChangeHooks.forEach((h) => h(slugify(name), text));
  return workspacePath(file);
}

/** Reserve a folder for a new project: `my-video`, or `my-video-2` when that exists. */
function claimFolder(displayName: string): string {
  const base = slugify(displayName);
  let slug = base;
  for (let n = 2; fs.existsSync(path.join(PROJECTS_DIR, slug)); n++) slug = `${base}-${n}`;
  fs.mkdirSync(path.join(PROJECTS_DIR, slug, 'media'), { recursive: true });
  return slug;
}

/** `starter` fills the new project's library. It gets the project folder, already created, to copy media into. */
export async function createProject(displayName: string, format: ProjectFormat = 'long', starter?: (dir: string) => Promise<LibraryItem[]>, style?: string) {
  const name = claimFolder(displayName);
  const project = emptyProject(displayName, format);
  project.project.style = style;
  if (starter) project.library.push(...(await starter(projectDir(name))));
  writeProject(name, serializeProject(project));
  return name;
}

export function saveProjectAs(from: string, displayName: string, text: string) {
  const name = claimFolder(displayName);
  const media = path.join(projectDir(from), 'media');
  if (fs.existsSync(media)) fs.cpSync(media, path.join(projectDir(name), 'media'), { recursive: true });
  writeProject(name, text);
  return name;
}

// ----------------------------------------------------------------------------- watching
/**
 * Report project files that were edited outside the editor. `prepare` runs first and may rewrite the file (to copy in
 * the assets it asks for). When it returns true, the rewrite causes its own change event.
 */
export function watchProjects(onChange: (name: string, text: string) => void, prepare: (file: string) => Promise<boolean>) {
  const changed = async (file: string) => {
    const name = path.basename(path.dirname(file));
    // Scripts may keep temporary copies next to the project file. Those must never be pushed into the open editor.
    if (!file.endsWith('.banana') || projectFile(name) !== path.resolve(file)) return;
    if (await prepare(file).catch(() => false)) return;
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      return; // deleted again already
    }
    if (lastWritten.get(file) === hash(text)) return;
    lastWritten.set(file, hash(text));
    projectChangeHooks.forEach((h) => h(name, text));
    onChange(name, text);
  };
  watchFiles(PROJECTS_DIR, 'projects', { depth: 1 }).on('change', changed).on('add', changed);
}

/** Tell the editor when a media file is replaced in place (same name, new contents). */
export function watchProjectMedia(onChange: (name: string, relFile: string) => void) {
  const parts = (file: string) => path.relative(PROJECTS_DIR, file).split(path.sep);
  const changed = (file: string) => {
    const [name, ...rest] = parts(file);
    if (rest.length >= 2 && rest[0] === 'media') onChange(name, rest.join('/'));
  };
  watchFiles(PROJECTS_DIR, 'media', {
    depth: 3, // media/<file>, and one folder deeper
    // Watch as little as possible: every extra file is one that Windows can lock (EBUSY).
    ignored: (p: string) => /[\\/]\.[^\\/]+$/.test(p) || (parts(p).length >= 2 && parts(p)[1] !== 'media'),
    awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
  })
    .on('change', changed)
    .on('add', changed); // a file replaced by a rename arrives as 'add'
}
