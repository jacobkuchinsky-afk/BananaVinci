// The short form kit: assets/short-form-kit/ holds the media that every short form project of yours starts with (a
// character, props, sounds). Creating one copies each file in it into the new project and lists it in the project's library.
import fs from 'node:fs';
import path from 'node:path';
import { uniqueAssetName } from '../../src/format/assets';
import type { LibraryItem } from '../../src/format/schema';
import { describeMedia, mediaFilesIn, safeFileName } from '../media';
import { ASSETS_DIR } from '../paths';

export const SHORT_FORM_KIT_DIR = path.join(ASSETS_DIR, 'short-form-kit');

/** Copy every media file in `kitDir` (subfolders included) into `projectDir`/media and describe each as a library item. */
export async function importKit(projectDir: string, kitDir = SHORT_FORM_KIT_DIR): Promise<LibraryItem[]> {
  if (!fs.existsSync(kitDir)) return [];
  const mediaDir = path.join(projectDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  const items: LibraryItem[] = [];
  for (const src of mediaFilesIn(kitDir)) {
    try {
      const name = safeFileName(mediaDir, path.basename(src));
      fs.copyFileSync(src, path.join(mediaDir, name));
      const { suggestedId, ...item } = await describeMedia(projectDir, name);
      const id = uniqueAssetName(
        /^[a-z]/.test(suggestedId) ? suggestedId : `kit-${suggestedId}`,
        items.map((i) => i.id),
      );
      items.push({ id, ...item });
    } catch (e) {
      console.warn(`[short form kit] skipped ${src}: ${(e as Error).message}`);
    }
  }
  return items;
}
