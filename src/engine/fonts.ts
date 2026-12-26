// Font files in a project's library (kind: font) are registered with the browser under their library id, so a text
// object can use `font: my-font, sans-serif`. The preview and the export both draw through this browser, so loading
// them here covers both.
import type { LibraryItem, Project } from '../format/schema';
import { mediaUrl } from '../state/mediaUrls';
import { editor, useEditor } from '../state/store';

const loaded = new Map<string, Promise<boolean>>(); // key: id + url (a replaced file gets a new url)
const faces = new Map<string, FontFace>(); // by library id

function load(item: LibraryItem): Promise<boolean> {
  const url = mediaUrl(item);
  const key = `${item.id}|${url}`;
  let p = loaded.get(key);
  if (!p) {
    p = (async () => {
      try {
        const face = new FontFace(item.id, `url("${url}")`);
        await face.load();
        const old = faces.get(item.id);
        if (old) document.fonts.delete(old);
        document.fonts.add(face);
        faces.set(item.id, face);
        return true;
      } catch (e) {
        console.warn(`[fonts] could not load ${item.file}:`, e);
        return false;
      }
    })();
    loaded.set(key, p);
  }
  return p;
}

/** Load every font in the project's library. Resolves true when something new became available. */
export async function ensureFonts(project: Project): Promise<boolean> {
  const fonts = project.library.filter((l) => l.kind === 'font');
  const fresh = fonts.filter((f) => !loaded.has(`${f.id}|${mediaUrl(f)}`)); // new, or its file was replaced
  const results = await Promise.all(fonts.map(load));
  return fresh.length > 0 && results.some(Boolean);
}

/** Keep the browser's fonts in step with the open project's library, and redraw once a new font arrives. */
export function installFontLoader() {
  const sync = () =>
    ensureFonts(editor.get().project).then((changed) => {
      if (changed) editor.set({ project: { ...editor.get().project } }); // redraw text that was waiting for it
    });
  sync();
  useEditor.subscribe((s, prev) => {
    if (s.project.library !== prev.project.library || s.libraryVersion !== prev.libraryVersion) sync();
  });
}
