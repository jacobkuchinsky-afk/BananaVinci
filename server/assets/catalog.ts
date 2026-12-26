// The shared asset library on disk:
//   assets/assets.yaml              the catalog (names, tags, descriptions)
//   assets/images|audio|video/      files copied into the library
//   linked folders                  folders anywhere on disk; their media files are added automatically and stay put
// Projects never point into this folder. Using an asset copies it into the project (see inProjects.ts).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FSWatcher } from 'chokidar';
import { assetName, cleanTags, emptyCatalog, parseCatalog, serializeCatalog, uniqueAssetName, type Asset, type AssetCatalog } from '../../src/format/assets';
import type { AddAssetsResult, AssetList } from '../../src/shared/protocol';
import { probe } from '../ffmpeg';
import { kindOf, mediaFilesIn, safeFileName } from '../media';
import { ASSETS_DIR, isInside, posix } from '../paths';
import { watchFiles } from '../watch';
import { YamlFile } from '../yamlFile';

export const catalog = new YamlFile<AssetCatalog>(path.join(ASSETS_DIR, 'assets.yaml'), {
  empty: emptyCatalog,
  parse: parseCatalog,
  serialize: serializeCatalog,
});

const FOLDER: Record<Asset['kind'], string> = { image: 'images', video: 'video', audio: 'audio' };
const samePath = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// ----------------------------------------------------------------------------- lookups
export const assetPath = (a: Asset) => (path.isAbsolute(a.file) ? a.file : path.join(ASSETS_DIR, a.file));
export const assetThumbPath = (a: Asset) => path.join(ASSETS_DIR, '.thumbs', `${a.name}.jpg`);
/** Linked assets stay where they are on disk. The others were copied into assets/. */
const isLinked = (a: Asset) => path.isAbsolute(a.file);

const find = (c: AssetCatalog, name: string) => c.assets.find((a) => a.name === name) ?? c.assets.find((a) => a.name === assetName(name));
export const findAsset = (name: string) => find(catalog.load(), name);
/** Like findAsset, but a missing asset is an error. */
export function getAsset(name: string, from = catalog.load()): Asset {
  const a = find(from, name);
  if (!a) throw new Error(`no asset named "${name}" (list them with: npm run asset -- list)`);
  return a;
}

/** The catalog plus a `missing` flag for files that are no longer on disk. */
export function listAssets(): AssetList {
  const { folders, assets } = catalog.load();
  return { folders, assets: assets.map((a) => ({ ...a, missing: !fs.existsSync(assetPath(a)) })), dir: posix(ASSETS_DIR) };
}

// ----------------------------------------------------------------------------- adding
export interface AddOptions {
  name?: string; // only used when adding a single file
  tags?: string[];
  description?: string;
  link?: boolean; // keep files where they are (folders are remembered and watched for new files)
  move?: boolean; // move instead of copy (used for browser uploads, which arrive as temp files)
}

/**
 * Add files and folders to the library. Folders are searched recursively. With `link`, nothing is copied and each
 * folder is remembered, so files dropped into it later show up too.
 */
export function addAssets(paths: string[], opts: AddOptions = {}): Promise<AddAssetsResult> {
  return catalog.update(async (c) => {
    const result: AddAssetsResult = { added: [], existing: [], skipped: [], folders: [] };
    for (const raw of paths) {
      const p = path.resolve(raw.trim().replace(/^"(.*)"$/, '$1'));
      if (!fs.existsSync(p)) throw new Error(`not found: ${p}`);
      if (!fs.statSync(p).isDirectory()) {
        await addFile(c, p, paths.length === 1 ? opts : { ...opts, name: undefined }, result);
        continue;
      }
      let tags = opts.tags ?? [];
      if (opts.link) {
        if (isInside(p, ASSETS_DIR) || samePath(p, ASSETS_DIR)) throw new Error('that folder is already inside the asset library');
        let folder = c.folders.find((f) => samePath(f.path, p));
        if (!folder) c.folders.push((folder = { path: posix(p), tags: cleanTags(tags), exclude: [] }));
        tags = [...folder.tags, ...tags];
        result.folders.push(folder.path);
      }
      for (const f of mediaFilesIn(p)) await addFile(c, f, { ...opts, name: undefined, tags }, result);
    }
    return result;
  });
}

async function addFile(c: AssetCatalog, file: string, opts: AddOptions, result: AddAssetsResult) {
  const kind = kindOf(file);
  if (!kind || kind === 'font') return void result.skipped.push(file); // fonts belong in a project's own library
  const duplicate = await duplicateOf(c, file, !!opts.link);
  if (duplicate) {
    if (opts.move) fs.rmSync(file, { force: true });
    return void result.existing.push(duplicate);
  }
  const info = path.extname(file).toLowerCase() === '.svg' ? {} : await probe(file);
  const realKind: Asset['kind'] = kind === 'video' && info.hasVideo === false ? 'audio' : kind;
  const name = uniqueAssetName(
    assetName(opts.name ?? path.basename(file), realKind),
    c.assets.map((a) => a.name),
  );
  const asset: Asset = {
    name,
    kind: realKind,
    file: opts.link ? posix(file) : store(file, name, realKind, !!opts.move),
    description: opts.description ?? '',
    tags: cleanTags(opts.tags ?? []),
  };
  if (info.width) asset.width = info.width;
  if (info.height) asset.height = info.height;
  if (realKind !== 'image' && info.duration) asset.duration = info.duration;
  if (realKind === 'video') asset.hasAudio = !!info.hasAudio;
  c.assets.push(asset);
  result.added.push(asset);
}

/** Copy (or move) a file into assets/. Returns its path relative to assets/. */
function store(file: string, name: string, kind: Asset['kind'], move: boolean): string {
  const dir = path.join(ASSETS_DIR, FOLDER[kind]);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, safeFileName(dir, name + path.extname(file).toLowerCase()));
  if (move) fs.renameSync(file, dest);
  else fs.copyFileSync(file, dest);
  return posix(path.relative(ASSETS_DIR, dest));
}

/** An asset that is this very file, or (unless linking) one with identical contents. */
async function duplicateOf(c: AssetCatalog, file: string, link: boolean): Promise<Asset | undefined> {
  const same = c.assets.find((a) => samePath(assetPath(a), file));
  if (same || link) return same;
  const { size } = fs.statSync(file);
  const candidates = c.assets.filter((a) => fs.existsSync(assetPath(a)) && fs.statSync(assetPath(a)).size === size);
  if (!candidates.length) return undefined;
  const wanted = await fileHash(file);
  for (const a of candidates) if ((await fileHash(assetPath(a))) === wanted) return a;
  return undefined;
}

function fileHash(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });
}

// ----------------------------------------------------------------------------- editing
export function updateAsset(name: string, patch: { name?: string; tags?: string[] | string; description?: string }): Promise<Asset> {
  return catalog.update((c) => {
    const a = getAsset(name, c);
    if (patch.name !== undefined && assetName(patch.name) !== a.name) rename(c, a, assetName(patch.name));
    if (patch.tags !== undefined) a.tags = cleanTags(patch.tags);
    if (patch.description !== undefined) a.description = patch.description.trim();
    return a;
  });
}

function rename(c: AssetCatalog, a: Asset, next: string) {
  if (c.assets.some((x) => x.name === next)) throw new Error(`there is already an asset named "${next}"`);
  const oldThumb = assetThumbPath(a);
  const src = assetPath(a);
  if (!isLinked(a) && fs.existsSync(src)) {
    // copied files are named after their asset
    const dir = path.dirname(src);
    const dest = path.join(dir, safeFileName(dir, next + path.extname(src)));
    fs.renameSync(src, dest);
    a.file = posix(path.relative(ASSETS_DIR, dest));
  }
  a.name = next;
  if (fs.existsSync(oldThumb)) fs.renameSync(oldThumb, assetThumbPath(a));
}

/** Remove an asset. Copied files go to assets/.trash/. Linked files stay put and are left out of future scans. */
export function removeAsset(name: string): Promise<Asset> {
  return catalog.update((c) => {
    const a = getAsset(name, c);
    c.assets = c.assets.filter((x) => x !== a);
    if (isLinked(a)) {
      const folder = c.folders.find((f) => isInside(a.file, f.path));
      folder?.exclude.push(posix(path.relative(folder.path, a.file)));
    } else if (fs.existsSync(assetPath(a))) {
      const trash = path.join(ASSETS_DIR, '.trash');
      fs.mkdirSync(trash, { recursive: true });
      fs.renameSync(assetPath(a), path.join(trash, safeFileName(trash, path.basename(a.file))));
    }
    fs.rmSync(assetThumbPath(a), { force: true });
    return a;
  });
}

// ----------------------------------------------------------------------------- linked folders
/** Stop watching a linked folder and drop the assets that came from it. The files themselves are untouched. */
export function unlinkFolder(folder: string): Promise<number> {
  return catalog.update((c) => {
    const before = c.assets.length;
    c.folders = c.folders.filter((f) => !samePath(f.path, folder));
    c.assets = c.assets.filter((a) => !(isLinked(a) && isInside(a.file, folder)));
    return before - c.assets.length;
  });
}

/** Pick up files that appeared in linked folders since the last scan. */
export function scanLinkedFolders(): Promise<Asset[]> {
  return catalog.update(async (c) => {
    const result: AddAssetsResult = { added: [], existing: [], skipped: [], folders: [] };
    for (const folder of c.folders) {
      if (!fs.existsSync(folder.path)) continue;
      for (const f of mediaFilesIn(folder.path)) {
        if (folder.exclude.some((e) => samePath(path.resolve(folder.path, e), f))) continue;
        await addFile(c, f, { link: true, tags: folder.tags }, result);
      }
    }
    return result.added;
  });
}

/** Watch the catalog for hand edits, and linked folders for new files. */
export function watchAssets() {
  let watcher: FSWatcher | null = null;
  let watched = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rescan = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const added = await scanLinkedFolders().catch(() => []);
      if (added.length) console.log(`[assets] added ${added.map((a) => a.name).join(', ')}`);
    }, 400);
  };
  const watchFolders = () => {
    let folders: string[];
    try {
      folders = catalog.load().folders.map((f) => f.path).filter((p) => fs.existsSync(p));
    } catch {
      return; // the catalog has a mistake in it; the editor shows it
    }
    if (folders.join('\n') === watched) return;
    watched = folders.join('\n');
    watcher?.close();
    watcher = folders.length ? watchFiles(folders, 'asset folders', { awaitWriteFinish: { stabilityThreshold: 500, pollInterval: 100 } }).on('add', rescan).on('ready', rescan) : null;
  };
  catalog.onChange(watchFolders);
  catalog.watch('assets');
  watchFolders();
}
