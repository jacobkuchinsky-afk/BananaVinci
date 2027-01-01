// The editor's side of the link with BananaVinci3D. Nothing of it shows when that program isn't on this computer.
import { create } from 'zustand';
import { isShot, shotVersions, showInstead, versionName } from '../format/scene3d';
import type { LibraryItem, TimelineObject } from '../format/schema';
import { findObject } from '../format/timeline';
import { api } from './api';
import { editor, editObjects, toast } from './store';
import { save } from './sync';

export const use3d = create(() => ({ installed: false }));

export function install3d() {
  api.find3d().then((found) => use3d.setState(found), () => {}); // without an answer the menus stay as they are
}

/** The server changes the project file, so what is on screen has to be in it first. */
async function inStudio(make: (project: string) => Promise<{ folder: string }>) {
  const { projectName, dirty } = editor.get();
  if (!projectName || (dirty && !(await save()))) return;
  try {
    const { folder } = await make(projectName);
    toast(`Opening ${folder} in BananaVinci3D. What you render there comes back here by itself.`, 'success');
  } catch (e) {
    toast(`Couldn't open it in 3D: ${(e as Error).message}`, 'error');
  }
}

export const openIn3d = (clip: string) => inStudio((project) => api.openIn3d(project, clip));

/** A 3D shot from nothing, as long as the In to Out range when there is one. */
export function newShot3d() {
  const { playhead, inPoint, outPoint } = editor.get();
  const range = inPoint !== null && outPoint !== null && outPoint > inPoint;
  void inStudio((project) => api.newShot3d(project, range ? inPoint : playhead, range ? outPoint - inPoint : 5));
}

/** Everything a clip can show: its video as filmed, and each render, the newest first. */
export function shownChoices(obj: TimelineObject, library: LibraryItem[]): { label: string; item: LibraryItem; now: boolean }[] {
  if (!isShot(obj) || !obj.scene3d) return [];
  const original = library.find((l) => l.id === obj.scene3d!.original);
  const versions = shotVersions(library, obj.scene3d.folder).filter((l) => l.kind === obj.type).reverse();
  return [...versions.map((item) => ({ label: `3D ${versionName(item)}`, item })), ...(original ? [{ label: 'As filmed', item: original }] : [])].map((c) => ({ ...c, now: c.item.id === obj.source }));
}

export function showVersion(clip: string, item: LibraryItem) {
  const { project } = editor.get();
  const obj = findObject(project, clip)?.obj;
  if (!obj || !isShot(obj)) return;
  const swap = showInstead(obj, project.library.find((l) => l.id === obj.source), item);
  if (!swap) return toast("That version doesn't reach over the whole clip. Trim the clip first.", 'error');
  editObjects([clip], (o) => void Object.assign(o, swap));
}
