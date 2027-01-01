// Moving media between the shared asset library and a project. Files are always copied, so a project keeps working when
// the library changes later. `asset: <name>` on a library entry remembers where its file came from.
import fs from 'node:fs';
import path from 'node:path';
import YAML, { isMap } from 'yaml';
import { assetName, uniqueAssetName, type Asset } from '../../src/format/assets';
import { unresolvedAssets } from '../../src/format/parse';
import type { LibraryItem } from '../../src/format/schema';
import type { ImportedMedia } from '../../src/shared/protocol';
import { describeMedia, safeFileName } from '../media';
import { fileInProject } from '../projects';
import { addAssets, assetPath, getAsset, type AddOptions } from './catalog';

/** Copy an asset into <projectDir>/media/ and describe it as a library entry. */
export async function copyAssetIntoProject(projectDir: string, name: string): Promise<ImportedMedia> {
  const a = getAsset(name);
  const src = assetPath(a);
  if (!fs.existsSync(src)) throw new Error(`the file for asset "${a.name}" is missing: ${src}`);
  const mediaDir = path.join(projectDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  const fileName = safeFileName(mediaDir, a.name + path.extname(src).toLowerCase());
  fs.copyFileSync(src, path.join(mediaDir, fileName));
  return { ...(await describeMedia(projectDir, fileName)), suggestedId: a.name, asset: a.name };
}

export interface ResolvedRefs {
  resolved: { id: string; asset: string; file: string }[];
  errors: string[];
}

/**
 * Fill in library entries written as `{ id: boom, asset: explosion-sfx }`: copy each asset into the project and add its
 * file, kind and size. Edits the YAML in place, so comments survive.
 */
export async function resolveAssetRefs(bananaFile: string): Promise<ResolvedRefs> {
  if (!readPending(bananaFile).pending.length) return { resolved: [], errors: [] };
  // An open editor, `npm run check` and the MCP server all do this after a change. Without taking turns, every asset was
  // copied twice.
  return oneAtATime(path.join(path.dirname(bananaFile), 'media', '.copying'), () => copyPending(bananaFile));
}

function readPending(bananaFile: string) {
  const text = fs.readFileSync(bananaFile, 'utf8');
  try {
    const raw: unknown = YAML.parse(text);
    return { text, raw, pending: unresolvedAssets(raw) };
  } catch {
    return { text, raw: null, pending: [] }; // syntax errors are reported by the normal parser
  }
}

/** Across programs too: whoever makes the folder `lock` goes first. One that was left behind by a crash expires. */
async function oneAtATime<T>(lock: string, work: () => Promise<T>): Promise<T> {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  for (;;) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      const made = fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0;
      if (Date.now() - made > 60_000) fs.rmSync(lock, { recursive: true, force: true });
      else await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  try {
    return await work();
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

async function copyPending(bananaFile: string): Promise<ResolvedRefs> {
  const { text, raw, pending } = readPending(bananaFile);
  const out: ResolvedRefs = { resolved: [], errors: [] };
  if (!pending.length) return out;
  const doc = YAML.parseDocument(text);
  const lib = (raw as { library: (Partial<LibraryItem> | null)[] }).library;
  const usedIds = new Set(lib.map((l) => l?.id).filter(Boolean) as string[]);
  for (const p of pending) {
    const node = doc.getIn(['library', p.index], true);
    if (!isMap(node)) continue;
    try {
      // the same asset may already be there under another id: share its file instead of copying it again
      const twin = lib.find((l) => l?.file && l.asset && assetName(l.asset) === assetName(p.asset)) as LibraryItem | undefined;
      const item: ImportedMedia = twin ? { ...twin, suggestedId: twin.asset! } : await copyAssetIntoProject(path.dirname(bananaFile), p.asset);
      const id = p.id ?? uniqueAssetName(item.suggestedId, usedIds);
      usedIds.add(id);
      if (!p.id) node.items.unshift(doc.createPair('id', id));
      node.set('asset', item.asset);
      for (const k of ['file', 'kind', 'width', 'height', 'duration', 'hasAudio'] as const) if (item[k] !== undefined && !node.has(k)) node.set(k, item[k]);
      out.resolved.push({ id, asset: item.asset!, file: item.file });
    } catch (e) {
      out.errors.push(`library[${p.index}]: ${(e as Error).message}`);
    }
  }
  if (out.resolved.length) fs.writeFileSync(bananaFile, doc.toString({ lineWidth: 0 }), 'utf8');
  return out;
}

/**
 * Copy an asset into a project and list it in the project's library. An asset that is there already stays as it is, unless
 * `id` asks for it under another one. The entry is written complete, so an open editor has nothing left to copy.
 */
export async function useAsset(bananaFile: string, name: string, id?: string): Promise<{ id: string; file: string; isNew: boolean }> {
  const asset = getAsset(name).name;
  const read = () => {
    const doc = YAML.parseDocument(fs.readFileSync(bananaFile, 'utf8'));
    if (doc.errors.length) throw new Error(`${path.basename(bananaFile)} has errors. Fix them first: ${doc.errors[0].message.split('\n')[0]}`);
    return { doc, library: (doc.toJS()?.library ?? []) as Partial<LibraryItem>[] };
  };
  const { library } = read();
  const taken = (l: Partial<LibraryItem>[]) => id && l.some((item) => item?.id === id && item.asset !== asset);
  if (taken(library)) throw new Error(`the library of this project already has something else with the id "${id}"`);
  const there = library.find((l) => l?.asset === asset && l.id && l.file && (!id || l.id === id));
  if (there) return { id: there.id!, file: there.file!, isNew: false };

  const { suggestedId, ...item } = await copyAssetIntoProject(path.dirname(bananaFile), asset);
  const now = read(); // the file may have changed while the asset was copied
  const entry = { id: id ?? uniqueAssetName(suggestedId, now.library.flatMap((l) => l?.id ?? [])), ...item };
  if (!YAML.isSeq(now.doc.get('library'))) now.doc.set('library', now.doc.createNode([]));
  const list = now.doc.get('library') as YAML.YAMLSeq;
  if (!list.items.length) list.flow = false; // `library: []`
  list.add(now.doc.createNode(entry, { flow: true }));
  fs.writeFileSync(bananaFile, now.doc.toString({ lineWidth: 0 }), 'utf8');
  return { id: entry.id, file: entry.file, isNew: true };
}

/** Copy one of a project's media files into the asset library. */
export async function saveMediaAsAsset(project: string, relFile: string, opts: Omit<AddOptions, 'link' | 'move'>): Promise<Asset> {
  const file = fileInProject(project, relFile);
  if (!file) throw new Error(`not a file in this project: ${relFile}`);
  const { added, existing } = await addAssets([file], opts);
  return added[0] ?? existing[0];
}
