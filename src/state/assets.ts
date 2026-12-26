// The shared asset library (assets/assets.yaml) as the editor sees it, and moving media between it and the open
// project.
import { create } from 'zustand';
import type { Asset, LinkedFolder } from '../format/assets';
import type { AddAssetsResult, LibraryAsset } from '../shared/protocol';
import { api } from './api';
import { addLibraryItem, addToLibrary } from './library';
import { onMessage } from './live';
import { attempt, commit, editor, toast } from './store';

interface AssetState {
  assets: LibraryAsset[];
  folders: LinkedFolder[];
  loaded: boolean;
  error: string | null;
  version: number; // goes up on every reload, so thumbnails refresh after a rename
}

export const useAssets = create<AssetState>(() => ({ assets: [], folders: [], loaded: false, error: null, version: 0 }));

export async function refreshAssets() {
  try {
    const { assets, folders } = await api.listAssets();
    useAssets.setState((s) => ({ assets, folders, loaded: true, error: null, version: s.version + 1 }));
  } catch (e) {
    useAssets.setState({ loaded: true, error: (e as Error).message });
  }
}

/** Reload the library when its file changes. */
export const installAssets = () => onMessage('assets-changed', refreshAssets);

export const assetFileUrl = (a: Asset, thumb = false) => `/asset-files/${encodeURIComponent(a.name)}?v=${useAssets.getState().version}${thumb ? '&thumb' : ''}`;

// ----------------------------------------------------------------------------- editing the library
function reportAdded(r: AddAssetsResult | undefined) {
  if (!r) return;
  const parts = [
    r.folders.length && `Linked ${r.folders.join(', ')}`,
    r.added.length && `Added ${r.added.map((a) => a.name).join(', ')}`,
    r.existing.length && `${r.existing.length} already in the library`,
    r.skipped.length && `${r.skipped.length} unsupported file(s) skipped`,
  ].filter(Boolean);
  toast(parts.join(' · ') || 'Nothing to add', r.added.length || r.folders.length ? 'success' : 'info');
  refreshAssets();
}

/** Files dropped or picked in the browser: copied into assets/. */
export async function uploadAssets(files: File[]) {
  if (!files.length) return;
  toast(`Adding ${files.length} file${files.length > 1 ? 's' : ''} to the asset library…`);
  reportAdded(await attempt(api.uploadAssets(files), "Couldn't add the files"));
}

/** Files or folders on this computer. `link` leaves them where they are (and watches a folder for new files). */
export async function addAssetPaths(paths: string[], opts: { link?: boolean; tags?: string[] } = {}): Promise<boolean> {
  const added = await attempt(api.addAssetPaths(paths, opts), "Couldn't add that path");
  reportAdded(added);
  return !!added;
}

export async function unlinkFolder(path: string) {
  const r = await attempt(api.unlinkFolder(path), "Couldn't unlink the folder");
  if (!r) return;
  toast(`Unlinked folder (${r.removed} asset${r.removed === 1 ? '' : 's'} removed from the library, files untouched)`, 'success');
  refreshAssets();
}

export async function updateAsset(name: string, patch: Parameters<typeof api.updateAsset>[1]): Promise<Asset | undefined> {
  const r = await attempt(api.updateAsset(name, patch), "Couldn't change the asset");
  if (r) await refreshAssets();
  return r?.asset;
}

export async function removeAsset(name: string) {
  if (!confirm(`Remove "${name}" from the asset library?\n\nProjects that already use it keep their own copy.`)) return;
  if (await attempt(api.removeAsset(name), "Couldn't remove the asset")) refreshAssets();
}

// ----------------------------------------------------------------------------- the library and the open project
/** Copy an asset into the open project, unless it's already there. Returns its library id. */
export async function ensureAssetInProject(name: string): Promise<string | undefined> {
  const { projectName, project } = editor.get();
  if (!projectName) return;
  const existing = project.library.find((l) => l.asset === name);
  if (existing) return existing.id;
  const r = await attempt(api.copyAssetIntoProject(projectName, name), "Couldn't use the asset");
  if (!r) return;
  let id = '';
  commit((d) => {
    id = addToLibrary(d, r.item);
  });
  return id;
}

/** Put an asset on the timeline (at the playhead unless a time or track is given). */
export async function placeAsset(name: string, at?: number, trackId?: string) {
  const id = await ensureAssetInProject(name);
  if (id) addLibraryItem(id, at, trackId);
}

/** Save one of the project's media files into the asset library, and note on the project's item where it went. */
export async function saveLibraryItemAsAsset(id: string) {
  const { projectName, project } = editor.get();
  const item = project.library.find((l) => l.id === id);
  if (!item || !projectName) return;
  const r = await attempt(api.saveMediaAsAsset(projectName, item.file, item.id), "Couldn't save to the asset library");
  if (!r) return;
  commit((d) => {
    const it = d.library.find((l) => l.id === id);
    if (it) it.asset = r.asset.name;
  });
  toast(`Saved to the asset library as "${r.asset.name}"`, 'success');
  refreshAssets();
}
