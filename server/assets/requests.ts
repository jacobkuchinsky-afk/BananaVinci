// Asset requests (assets/requests.yaml): media that someone wants and the library doesn't have yet. The editor shows
// each open request as a drop box. A file dropped there joins the library under the requested name.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AssetRequestSchema, assetName, cleanTags, parseRequests, serializeRequests, type AssetRequest } from '../../src/format/assets';
import type { FulfilledRequest } from '../../src/shared/protocol';
import { kindOf } from '../media';
import { ASSETS_DIR } from '../paths';
import { PYTHON_SETUP_HINT, runPython } from '../python';
import { YamlFile } from '../yamlFile';
import { addAssets, catalog } from './catalog';

export const requests = new YamlFile<AssetRequest[]>(path.join(ASSETS_DIR, 'requests.yaml'), {
  empty: () => [],
  parse: parseRequests,
  serialize: serializeRequests,
});

const defined = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

function getRequest(name: string, list = requests.load()): AssetRequest {
  const r = list.find((x) => x.name === name);
  if (!r) throw new Error(`no request named "${name}"`);
  return r;
}

export type RequestInput = { name: string } & Partial<Omit<AssetRequest, 'name' | 'tags'>> & { tags?: string[] | string };

/** Add a request (or update an open one with the same name). */
export function addRequest(input: RequestInput): Promise<AssetRequest> {
  return requests.update((list) => {
    const name = assetName(input.name);
    const existing = list.find((r) => r.name === name);
    if (existing?.status === 'done') throw new Error(`"${name}" was already fulfilled (asset "${existing.asset}"). Remove the request first to ask again.`);
    if (!existing && catalog.load().assets.some((a) => a.name === name)) throw new Error(`the asset library already has "${name}", so use it directly`);
    const request = AssetRequestSchema.parse({
      ...(existing ?? { requested: new Date().toISOString() }),
      ...defined(input),
      name,
      tags: cleanTags(input.tags ?? existing?.tags ?? []),
      status: 'open',
    });
    if (existing) Object.assign(existing, request);
    else list.push(request);
    return request;
  });
}

export function updateRequest(name: string, patch: Partial<Pick<AssetRequest, 'removeBackground' | 'description' | 'note' | 'kind'>>): Promise<AssetRequest> {
  const { removeBackground, description, note, kind } = patch;
  return requests.update((list) => Object.assign(getRequest(name, list), defined({ removeBackground, description, note, kind })));
}

export function removeRequest(name: string): Promise<void> {
  return requests.update((list) => void list.splice(list.indexOf(getRequest(name, list)), 1));
}

const A_KIND = { image: 'an image', audio: 'an audio file', video: 'a video file', font: 'a font' };

/**
 * A file arrived for a request: cut out its subject if asked to, add it to the library under the requested name, and
 * mark the request done. The file is an upload, so it is moved, not copied.
 */
export async function fulfilRequest(name: string, file: string): Promise<FulfilledRequest> {
  const req = getRequest(name);
  const kind = kindOf(file);
  if (!kind) throw new Error(`that file type is not supported (${path.extname(file) || 'no extension'})`);
  // a video can stand in for a sound: only its sound track is used
  if (kind !== req.kind && !(req.kind === 'audio' && kind === 'video')) throw new Error(`"${name}" asks for ${A_KIND[req.kind]}, but this is ${A_KIND[kind]}`);
  const cuttable = kind === 'image' && !/\.(svg|gif)$/i.test(file);
  const src = req.removeBackground && cuttable ? await cutOut(file) : file;
  const { added, existing } = await addAssets([src], { move: true, name: req.name, tags: req.tags, description: req.description || req.note || '' });
  const asset = added[0] ?? existing[0];
  if (!asset) throw new Error('the file could not be added');
  const request = await requests.update((list) => Object.assign(getRequest(name, list), { status: 'done' as const, asset: asset.name, fulfilled: new Date().toISOString() }));
  return { request, asset };
}

/** Remove an image's background. Returns the new file, next to the original. */
async function cutOut(src: string): Promise<string> {
  const out = src.replace(/\.[^.\\/]+$/, '') + '.cutout.png';
  try {
    await runPython('remove_bg.py', [src, out]);
  } catch (e) {
    throw new Error(`background removal needs the optional Python tools: ${PYTHON_SETUP_HINT}\n${(e as Error).message}`);
  }
  return out;
}

/** Give `fn` an empty folder inside assets/ for files on their way into the library. It is deleted afterwards. */
export async function withIncomingFolder<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = incomingFolder();
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function incomingFolder(): string {
  const dir = path.join(ASSETS_DIR, '.incoming', crypto.randomUUID());
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/flac': '.flac',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

/** Fill a request from a link (an image dragged out of another browser tab) or a data: URL. */
export function fulfilRequestFromUrl(name: string, url: string): Promise<FulfilledRequest> {
  return withIncomingFolder(async (dir) => {
    const { type, data } = await download(url);
    const linkExt = url.startsWith('data:') ? '' : path.extname(new URL(url).pathname).toLowerCase();
    const ext = EXTENSIONS[type] ?? (kindOf(`file${linkExt}`) ? linkExt : null);
    if (!ext) throw new Error(`unsupported file type (${type || 'unknown'})`);
    const file = path.join(dir, `${assetName(name)}${ext}`);
    fs.writeFileSync(file, data);
    return fulfilRequest(name, file);
  });
}

async function download(url: string): Promise<{ type: string; data: Buffer }> {
  if (!/^(https?:\/\/|data:)/i.test(url)) throw new Error('not a web link');
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (BananaVinci asset request)' } });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type === 'text/html') throw new Error('that link is a web page, not a file. Drag the image itself, or right-click it and choose "Copy image", then paste.');
  return { type, data: Buffer.from(await res.arrayBuffer()) };
}
