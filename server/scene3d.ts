// The link with BananaVinci3D: a clip goes there as a scene folder inside the project, and every render of it comes back
// as a new version in the same place on the timeline. src/format/scene3d.ts has the rules for clips.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { uniqueAssetName } from '../src/format/assets';
import { parseProject } from '../src/format/parse';
import { isShot, shotVersions, showInstead, versionName, type ShotObject } from '../src/format/scene3d';
import type { LibraryItem, Project, TimelineObject } from '../src/format/schema';
import { allIds } from '../src/format/groups';
import { freeTrack } from '../src/format/timeline';
import { describeIssue } from '../src/format/yamlDoc';
import { ffmpeg, probe } from './ffmpeg';
import { describeMedia, kindOf, safeFileName } from './media';
import { find3d } from './programs';
import { projectDir, projectFile, slugify } from './projects';

const HANDLES = 0.5; // seconds of the video on both sides of a clip, so that it can still be trimmed a little

type Quality = NonNullable<LibraryItem['scene3d']>['quality'];
type Where = (string | number)[];

// ----------------------------------------------------------------------------- the project file
interface Opened {
  file: string;
  project: Project;
  /** The YAML itself. Edits go through it, so that the rest of the file stays as somebody wrote it. */
  doc: YAML.Document;
}

function openFile(name: string): Opened {
  const file = projectFile(name);
  if (!file) throw new Error(`no project named "${name}"`);
  const text = fs.readFileSync(file, 'utf8');
  const r = parseProject(text);
  if (!r.ok) throw new Error(`${path.basename(file)} has errors. Fix them first:\n${r.errors.map((e) => `  ${describeIssue(e)}`).join('\n')}`);
  return { file, project: r.project, doc: YAML.parseDocument(text) };
}

function save({ file, doc }: Opened) {
  const text = doc.toString({ lineWidth: 0, flowCollectionPadding: true });
  const r = parseProject(text);
  if (!r.ok) throw new Error(`this would have broken ${path.basename(file)}, so nothing was changed: ${describeIssue(r.errors[0])}`);
  fs.writeFileSync(file, text, 'utf8');
}

/** Every picture and video clip, also those in groups, with its place in the file. */
function shotsIn(project: Project): { obj: ShotObject; at: Where }[] {
  const visit = (objs: TimelineObject[], base: Where): { obj: ShotObject; at: Where }[] =>
    objs.flatMap((o, i) => (o.type === 'group' ? visit(o.objects, [...base, i, 'objects']) : isShot(o) ? [{ obj: o, at: [...base, i] }] : []));
  return project.tracks.flatMap((t, i) => visit(t.objects, ['tracks', i, 'objects']));
}

function change(doc: YAML.Document, at: Where, values: Record<string, unknown>) {
  for (const [key, value] of Object.entries(values)) if (value !== undefined) doc.setIn([...at, key], doc.createNode(value, { flow: true }));
}

function append(doc: YAML.Document, list: Where, value: unknown, flow = true) {
  const node = doc.createNode(value, { flow });
  const there = doc.getIn(list, true);
  if (YAML.isSeq(there)) {
    if (!there.items.length) there.flow = false; // `objects: []`
    there.add(node);
  } else doc.setIn(list, doc.createNode([value], { flow: false }));
}

// ----------------------------------------------------------------------------- to 3D
export interface Shot {
  /** The scene's folder in the project, such as 3d/talking. */
  folder: string;
  /** The same as a full path, for BananaVinci3D's tools. */
  scene: string;
  isNew: boolean;
}

function claimShot(dir: string, wanted: string): { folder: string; full: string } {
  const base = slugify(wanted);
  let name = base;
  for (let n = 2; fs.existsSync(path.join(dir, '3d', name)); n++) name = `${base}-${n}`;
  const full = path.join(dir, '3d', name);
  fs.mkdirSync(full, { recursive: true });
  return { folder: `3d/${name}`, full };
}

const writeScene = (folder: string, scene: object) => fs.writeFileSync(path.join(folder, 'scene.json'), `${JSON.stringify(scene, null, 2)}\n`);

/** The same file in two places without using the disk twice. Another drive needs a real copy. */
function share(from: string, to: string) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.linkSync(from, to);
  } catch {
    fs.copyFileSync(from, to);
  }
}

/** Make a 3D scene around the part of a video that a clip shows. A clip that has a scene already gets that one. */
export async function openClip(name: string, clipId: string, shotName?: string): Promise<Shot> {
  const opened = openFile(name);
  const dir = projectDir(name);
  const found = shotsIn(opened.project).find(({ obj }) => obj.id === clipId);
  if (!found) throw new Error(`no video clip "${clipId}" in ${name}`);
  const { obj, at } = found;
  if (obj.scene3d) {
    const scene = path.join(dir, obj.scene3d.folder);
    if (!fs.existsSync(path.join(scene, 'scene.json'))) throw new Error(`the 3D scene ${obj.scene3d.folder} isn't in this project anymore`);
    return { folder: obj.scene3d.folder, scene, isNew: false };
  }
  const item = opened.project.library.find((l) => l.id === obj.source)!;
  if (obj.type !== 'video') throw new Error(`"${clipId}" is an image. Only a video clip can be opened in 3D. To use the image in a scene, name ../../${item.file} there.`);
  const source = path.join(dir, item.file);
  if (!fs.existsSync(source)) throw new Error(`the file of "${item.id}" is missing: ${item.file}`);

  const { fps = opened.project.project.fps, duration = Infinity } = await probe(source);
  const frame = (seconds: number) => Number((Math.round(seconds * fps) / fps).toFixed(4));
  const from = frame(Math.max(0, obj.in - HANDLES));
  const to = obj.in + obj.duration * obj.speed + HANDLES;

  const shot = claimShot(dir, shotName || item.id);
  share(source, path.join(shot.full, 'footage', path.basename(item.file)));
  const part = { ...(from > 0 ? { from_s: from } : {}), ...(to < duration ? { to_s: frame(to) } : {}) };
  writeScene(shot.full, { format: 'bv3d/1', footage: { file: `footage/${path.basename(item.file)}`, ...part } });
  change(opened.doc, at, { scene3d: { folder: shot.folder, original: item.id } });
  save(opened);
  return { folder: shot.folder, scene: shot.full, isNew: true };
}

/** Start a 3D shot from nothing, in the size and speed of the project. Its first render goes onto the timeline at `at`. */
export function newShot(name: string, shotName: string, opts: { at?: number; seconds?: number; transparent?: boolean } = {}): Shot {
  const { project } = openFile(name);
  const { width, height, fps } = project.project;
  const shot = claimShot(projectDir(name), shotName);
  writeScene(shot.full, {
    format: 'bv3d/1',
    ...(opts.at === undefined ? {} : { 'x-bananavinci': { at: opts.at } }),
    clip: { seconds: [0, opts.seconds ?? 5], fps, size: [width, height] },
    camera: { position: [2.6, -3.6, 1.7], look_at: [0, 0, 0.45], lens_mm: 40 },
    materials: { ground: { preset: 'plaster', color: [0.62, 0.61, 0.59] } },
    objects: opts.transparent ? {} : { ground: { mesh: 'plane', material: 'ground', scale: [30, 30, 1] } },
    lights: {},
    sky: { type: 'daylight', sun_height_deg: 38, sun_direction_deg: 215 },
    look: { exposure: 'auto', film: 'agx', ...(opts.transparent ? { transparent: true } : {}) },
  });
  return { folder: shot.folder, scene: shot.full, isNew: true };
}

/** Open a scene in Studio, BananaVinci3D's window. A new video is worked out right away. */
export function openStudio(scene: string) {
  const home = find3d();
  if (!home) throw new Error('BananaVinci3D was not found on this computer. Start it once, or set BANANA_3D to its folder.');
  if (!fs.existsSync(path.join(home, 'studio', 'web', 'dist'))) throw new Error(`Studio's window isn't built yet. Run ${path.join(home, 'studio', 'studio.cmd')} once.`);
  const studio = spawn('python', ['-m', 'server', scene, '--track'], {
    env: { ...process.env, PYTHONPATH: path.join(home, 'studio') },
    detached: true, // it stays open when the editor closes
    windowsHide: true,
    stdio: 'ignore',
  });
  studio.on('error', (e) => console.warn("[3d] Studio didn't start:", e.message));
  studio.unref();
}

// ----------------------------------------------------------------------------- back from 3D
export interface Brought {
  /** The new library item. */
  item: string;
  file: string;
  /** Clips that show it now. */
  clips: string[];
  warnings: string[];
}

function sceneFacts(dir: string, folder: string): { from: number; at?: number } {
  const file = path.join(dir, folder, 'scene.json');
  if (!fs.existsSync(file)) throw new Error(`there is no scene in ${folder}`);
  const scene = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { from: Number(scene.footage?.from_s ?? 0), at: scene['x-bananavinci']?.at };
}

/**
 * Take a finished file into the project. With `folder` it is a render of that scene: it becomes its next version, and
 * the scene's clips show it. Without, or when no clip shows the scene yet, it goes onto the timeline only if `at` says where.
 */
export async function bringBack(name: string, file: string, opts: { folder?: string; quality?: Quality; at?: number } = {}): Promise<Brought> {
  const { folder, quality = 'final' } = opts;
  const source = path.resolve(file);
  if (!fs.existsSync(source)) throw new Error(`there is no file ${source}`);
  if (!kindOf(source)) throw new Error(`${path.basename(source)} isn't a picture, sound or video that BananaVinci can import`);
  const dir = projectDir(name);
  const before = openFile(name).project;
  const facts = folder ? sceneFacts(dir, folder) : undefined;
  const filmed = before.library.find((l) => l.id === shotsIn(before).find(({ obj }) => obj.scene3d?.folder === folder)?.obj.scene3d?.original);
  const version = 1 + Math.max(0, ...(folder ? shotVersions(before.library, folder).map((l) => l.scene3d!.version) : []));

  // the slow part, before the project file is read again
  const media = path.join(dir, 'media');
  fs.mkdirSync(media, { recursive: true });
  const title = folder ? `${path.basename(folder)}-v${version}` : path.basename(source, path.extname(source));
  const copy = safeFileName(media, title + path.extname(source).toLowerCase());
  await copyAtSize(source, path.join(media, copy), filmed);
  const { suggestedId, ...facts3d } = await describeMedia(dir, copy);
  const begins = filmed ? await frameOf(path.join(dir, filmed.file), facts!.from) : 0;

  const opened = openFile(name);
  const { project, doc } = opened;
  const id = uniqueAssetName(folder ? title : suggestedId, project.library.map((l) => l.id));
  const item: LibraryItem = { id, ...facts3d, ...(folder ? { scene3d: { folder, version, quality, offset: begins } } : {}) };
  append(doc, ['library'], item);

  const out: Brought = { item: id, file: item.file, clips: [], warnings: [] };
  const linked = folder ? shotsIn(project).filter(({ obj }) => obj.scene3d?.folder === folder && obj.type === item.kind) : [];
  for (const { obj, at } of linked) {
    const swap = showInstead(obj, project.library.find((l) => l.id === obj.source), item);
    if (swap) {
      change(doc, at, swap);
      out.clips.push(obj.id);
    } else out.warnings.push(`"${obj.id}" stays as it was: it shows a part of the video that this render doesn't have. Change from_s and to_s under footage in ${folder}/scene.json, and render again.`);
  }
  const start = opts.at ?? (version === 1 ? facts?.at : undefined);
  if (!linked.length && start !== undefined) out.clips.push(place(opened, item, start, folder));
  const old = quality === 'proof' ? [] : roughOnes(project, folder, version, doc);
  save(opened);
  for (const gone of old) fs.rmSync(path.join(dir, gone), { force: true });
  return out;
}

/** A rough render has half the size. Cropping counts in pixels, so it gets the size of the video it stands in for. */
async function copyAtSize(from: string, to: string, like: LibraryItem | undefined) {
  const { width, height, hasVideo } = like?.width && like.height ? await probe(from) : {};
  if (hasVideo && kindOf(from) === 'video' && (width !== like!.width || height !== like!.height))
    await ffmpeg(['-i', from, '-vf', `scale=${like!.width}:${like!.height}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'copy', to]);
  else fs.copyFileSync(from, to);
}

async function frameOf(video: string, seconds: number): Promise<number> {
  const { fps } = await probe(video);
  return fps ? Number((Math.round(seconds * fps) / fps).toFixed(4)) : seconds;
}

/** Put an item on the first free video track. Returns the new clip's id. */
function place({ project, doc }: Opened, item: LibraryItem, start: number, folder?: string): string {
  const audio = item.kind === 'audio';
  const duration = item.duration ?? 5;
  const known = project.tracks.length;
  const track = freeTrack(project, audio ? 'audio' : 'video', start, start + duration, !audio);
  if (project.tracks.length > known) {
    const tracks = doc.getIn(['tracks'], true);
    const node = doc.createNode({ id: track.id, kind: track.kind, objects: [] });
    if (YAML.isSeq(tracks)) tracks.items.splice(project.tracks.indexOf(track), 0, node);
    else doc.setIn(['tracks'], doc.createNode([{ id: track.id, kind: track.kind, objects: [] }]));
  }
  const id = uniqueAssetName(`${item.id}-clip`, allIds(project));
  const clip = { id, type: item.kind, source: item.id, start, duration, ...(item.kind === 'video' && item.hasAudio === false ? { muted: true } : {}), ...(folder ? { scene3d: { folder } } : {}) };
  append(doc, ['tracks', project.tracks.indexOf(track), 'objects'], clip, false);
  return id;
}

/** Drop the rough versions that a later final render has replaced, unless a clip still shows one. Returns their files. */
function roughOnes(project: Project, folder: string | undefined, version: number, doc: YAML.Document): string[] {
  // the one just before this stays, so that Undo in an open editor still finds its file
  const rough = folder ? shotVersions(project.library, folder).filter((l) => l.scene3d!.quality === 'proof' && l.scene3d!.version < version - 1) : [];
  const unused = rough.filter((l) => !shotsIn(project).some(({ obj }) => obj.source === l.id));
  const indexes = unused.map((l) => project.library.indexOf(l)).sort((a, b) => b - a);
  for (const i of indexes) doc.deleteIn(['library', i]);
  return unused.map((l) => l.file);
}

// ----------------------------------------------------------------------------- looking, and choosing a version
/** Let a clip show another version of its scene (`3`), or the video it started from (`original`). */
export function useVersion(name: string, clipId: string, which: string): string {
  const opened = openFile(name);
  const { project } = opened;
  const found = shotsIn(project).find(({ obj }) => obj.id === clipId);
  if (!found?.obj.scene3d) throw new Error(`"${clipId}" isn't a 3D shot in ${name}`);
  const { folder, original } = found.obj.scene3d;
  const versions = shotVersions(project.library, folder).filter((l) => l.kind === found.obj.type);
  const item = which === 'original' ? project.library.find((l) => l.id === original) : versions.find((l) => String(l.scene3d!.version) === which);
  if (!item) throw new Error(`"${clipId}" has ${versions.map(versionName).join(', ') || 'no render yet'}${original ? ', and original' : ''}`);
  const swap = showInstead(found.obj, project.library.find((l) => l.id === found.obj.source), item);
  if (!swap) throw new Error(`${item.id} doesn't reach over the whole clip. Trim the clip first.`);
  change(opened.doc, found.at, swap);
  save(opened);
  return item.id;
}

export interface ShotInfo {
  folder: string;
  scene: string;
  versions: string[];
  clips: { id: string; start: number; duration: number; shows: string }[];
}

/** Every 3D scene of a project, with its versions and clips. */
export function listShots(name: string): ShotInfo[] {
  const { project } = openFile(name);
  const root = path.join(projectDir(name), '3d');
  const shots = fs.existsSync(root) ? fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'scene.json'))) : [];
  return shots.map((d) => ({
    folder: `3d/${d}`,
    scene: path.join(root, d),
    versions: shotVersions(project.library, `3d/${d}`).map(versionName),
    clips: shotsIn(project).flatMap(({ obj }) => (obj.scene3d?.folder === `3d/${d}` ? [{ id: obj.id, start: obj.start, duration: obj.duration, shows: obj.source }] : [])),
  }));
}
