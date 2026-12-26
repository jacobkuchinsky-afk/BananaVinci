// Where the browser loads a project's files from.
import type { LibraryItem } from '../format/schema';
import { onMessage } from './live';
import { editor } from './store';

/** URL of a file in the open project (media, thumbnails, renders). */
export const fileUrl = (rel: string) => `/files/${[editor.get().projectName ?? '', ...rel.split('/')].map(encodeURIComponent).join('/')}`;

/** How often each file was replaced on disk since the page opened. */
const versions = new Map<string, number>();
const version = (file: string) => versions.get(file) ?? 0;

/** URL of a library item's file. It changes when the file is replaced, so the browser never shows an old copy. */
export const mediaUrl = (item: LibraryItem) => `${fileUrl(item.file)}?v=${version(item.file)}-${item.width ?? ''}x${item.height ?? ''}-${item.duration ?? ''}`;

/** A small picture of a library item. */
export const thumbUrl = (item: LibraryItem) => `${mediaUrl(item)}${item.kind === 'video' ? '&thumb' : ''}`;

/** Reload media whose file was replaced on disk. */
export function installMediaReload() {
  onMessage('media-changed', ({ project, file }) => {
    if (project !== editor.get().projectName) return;
    versions.set(file, version(file) + 1);
    // a new project object makes everything that draws this file draw it again
    editor.set((s) => ({ libraryVersion: s.libraryVersion + 1, project: { ...s.project } }));
  });
}
