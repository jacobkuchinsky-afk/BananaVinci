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
  const text = fs.readFileSync(bananaFile, 'utf8');
  const out: ResolvedRefs = { resolved: [], errors: [] };
  let raw: unknown;
  try {
    raw = YAML.parse(text);
  } catch {
    return out; // syntax errors are reported by the normal parser
  }
  const pending = unresolvedAssets(raw);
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

/** Copy one of a project's media files into the asset library. */
export async function saveMediaAsAsset(project: string, relFile: string, opts: Omit<AddOptions, 'link' | 'move'>): Promise<Asset> {
  const file = fileInProject(project, relFile);
  if (!file) throw new Error(`not a file in this project: ${relFile}`);
  const { added, existing } = await addAssets([file], opts);
  return added[0] ?? existing[0];
}
