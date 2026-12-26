// Bringing things into the open project: importing files into its library, and placing library items and generated
// objects (text, shapes) on the timeline.
import { uniqueAssetName } from '../format/assets';
import { addTrack, end, findObject, freeTrack, insertObject } from '../format/timeline';
import { fontFamily } from '../format/fonts';
import { walkObjects } from '../format/groups';
import { defaultsFor, trackKindFor, type LibraryItem, type Project, type TimelineObject } from '../format/schema';
import type { ImportedMedia } from '../shared/protocol';
import { api } from './api';
import { commit, editor, select, toast } from './store';

// ----------------------------------------------------------------------------- generated objects
export const GENERATORS = [
  { kind: 'text', label: 'Text' },
  { kind: 'shape', label: 'Rectangle' },
  { kind: 'ellipse', label: 'Ellipse' },
  { kind: 'solid', label: 'Solid Color' },
  { kind: 'adjustment', label: 'Adjustment' },
] as const;
export type GeneratorKind = (typeof GENERATORS)[number]['kind'];

function generatorObject(kind: GeneratorKind, start: number, { project }: Project): TimelineObject {
  const base = { start, duration: 4 };
  switch (kind) {
    case 'text':
      return defaultsFor('text', { ...base, text: 'Your Title' });
    case 'shape':
      return defaultsFor('shape', { ...base, shape: 'rect', cornerRadius: 16 });
    case 'ellipse':
      return defaultsFor('shape', { ...base, shape: 'ellipse', width: 300, height: 300, fill: '#facc15' });
    case 'solid':
      return defaultsFor('shape', { ...base, shape: 'solid', fill: '#1c1c1f', width: project.width, height: project.height });
    case 'adjustment':
      return defaultsFor('adjustment', { ...base, effects: [{ type: 'contrast', amount: 1.15 }, { type: 'saturation', amount: 1.3 }] });
  }
}

export function addGenerator(kind: GeneratorKind, at = editor.get().playhead, trackId?: string) {
  placeObject(generatorObject(kind, at, editor.get().project), trackId);
}

// ----------------------------------------------------------------------------- library items
/** Add an imported file to a project's library under an id nothing else uses. Returns that id. */
export function addToLibrary(p: Project, { suggestedId, ...item }: ImportedMedia): string {
  const id = uniqueAssetName(suggestedId, p.library.map((l) => l.id));
  p.library.push({ id, ...item });
  return id;
}

/** The timeline object for a library item. A video dropped on an audio track becomes its sound (`asAudio`). */
function libraryObject(item: LibraryItem, start: number, asAudio: boolean): TimelineObject {
  const source = item.id;
  const duration = item.duration ?? 5;
  switch (item.kind) {
    case 'font':
      return defaultsFor('text', { start, duration, text: 'Text', font: `${fontFamily(item.id)}, sans-serif` });
    case 'image':
      return defaultsFor('image', { source, start, duration });
    case 'audio':
      return defaultsFor('audio', { source, start, duration });
    case 'video':
      return asAudio ? defaultsFor('audio', { source, start, duration }) : defaultsFor('video', { source, start, duration, muted: item.hasAudio === false });
  }
}

export function addLibraryItem(id: string, at = editor.get().playhead, trackId?: string) {
  const { project } = editor.get();
  const item = project.library.find((l) => l.id === id);
  if (!item) return;
  const target = project.tracks.find((t) => t.id === trackId);
  placeObject(libraryObject(item, at, target?.kind === 'audio'), trackId);
}

/** Copy files into the project. With `place`, also put them on the timeline one after another. */
export async function importFiles(files: File[], place?: { at: number; trackId?: string }) {
  const { projectName } = editor.get();
  if (!projectName || !files.length) return;
  toast(`Importing ${files.length} file${files.length > 1 ? 's' : ''}…`);
  try {
    const { items, errors } = await api.uploadMedia(projectName, files);
    for (const e of errors) toast(e, 'error');
    if (!items.length) {
      if (!errors.length) toast('No supported files (images, video, audio, fonts)', 'error');
      return;
    }
    let added: string[] = [];
    commit((d) => {
      added = items.map((item) => addToLibrary(d, item));
    });
    toast(`Imported ${added.join(', ')}`, 'success');
    if (!place) return;
    let at = place.at;
    for (const id of added) {
      addLibraryItem(id, at, place.trackId);
      const placed = findObject(editor.get().project, editor.get().selection[0] ?? '');
      if (placed) at = end(placed.obj);
    }
  } catch (e) {
    toast(`Import failed: ${(e as Error).message}`, 'error');
  }
}

export function removeLibraryItem(id: string) {
  const usesIt = (o: TimelineObject) => 'source' in o && o.source === id;
  let uses = 0;
  for (const t of editor.get().project.tracks) walkObjects(t.objects, (o) => usesIt(o) && uses++);
  if (uses && !confirm(`"${id}" is used by ${uses} object(s) on the timeline. Remove it and those objects?`)) return;
  const keep = (objs: TimelineObject[]): TimelineObject[] => objs.filter((o) => !usesIt(o)).map((o) => (o.type === 'group' ? { ...o, objects: keep(o.objects) } : o));
  commit((d) => {
    d.library = d.library.filter((l) => l.id !== id);
    for (const t of d.tracks) t.objects = keep(t.objects);
  });
  editor.set({ selectedLibrary: null });
}

// ----------------------------------------------------------------------------- the timeline
/** Put an object on a track and select it. Without a usable `trackId` it goes on a free track; 'new' makes one. */
export function placeObject(obj: TimelineObject, trackId?: string) {
  const kind = trackKindFor(obj.type);
  // text and shapes go over everything else; pictures and sounds take the first free spot
  const onTop = kind === 'video' && obj.type !== 'video' && obj.type !== 'image';
  let id = '';
  commit((d) => {
    const asked = d.tracks.find((t) => t.id === trackId && t.kind === kind && !t.locked);
    const track = asked ?? (trackId === 'new' ? addTrack(d, kind) : freeTrack(d, kind, obj.start, end(obj), onTop));
    id = insertObject(d, track.id, obj).id;
  });
  select([id]);
}
