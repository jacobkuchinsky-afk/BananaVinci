// Ctrl+V into an asset request: it goes to the box under the mouse (or the one clicked last), so you can copy an image
// anywhere ("Copy image" in a browser, a screenshot, a file) and paste it without downloading it first.
import { create } from 'zustand';
import { fulfilRequest } from '../state/requests';
import { toast } from '../state/store';

const useTarget = create<{ name: string | null }>(() => ({ name: null }));

/** True while the box of request `name` is the one that takes a paste. */
export const useIsPasteTarget = (name: string) => useTarget((s) => s.name === name);
export const isPasteTarget = (name: string) => useTarget.getState().name === name;
export const setPasteTarget = (name: string | null) => useTarget.setState({ name });
/** True while a request box is ready to receive a paste (the timeline's Ctrl+V steps aside). */
export const hasPasteTarget = () => useTarget.getState().name !== null;

/** Pull a usable file or URL out of a drop or paste. */
export function fileOrUrl(data: DataTransfer): File | string | null {
  const file = data.files[0] ?? [...data.items].find((i) => i.kind === 'file')?.getAsFile();
  if (file) return file;
  const image = /<img[^>]+src=["']([^"']+)["']/i.exec(data.getData('text/html'))?.[1];
  const link = data
    .getData('text/uri-list')
    .split(/\r?\n/)
    .find((line) => line && !line.startsWith('#'));
  const text = data.getData('text/plain').trim();
  return image || link || (isUrl(text) ? text : null);
}
const isUrl = (text: string) => /^(https?:|data:)/i.test(text);

export function installRequestPaste() {
  document.addEventListener('paste', (e) => {
    const el = e.target;
    if (el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
    const { name } = useTarget.getState();
    const pasted = name && e.clipboardData && fileOrUrl(e.clipboardData);
    if (!pasted) return;
    e.preventDefault();
    fulfilRequest(name, pasted);
  });
}

/** Read the clipboard directly (the Paste button). */
export async function pasteFromClipboard(name: string) {
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => /^(image|audio|video)\//.test(t));
      if (!type) continue;
      const ext = type.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg');
      return fulfilRequest(name, new File([await item.getType(type)], `${name}.${ext}`, { type }));
    }
    const text = (await navigator.clipboard.readText()).trim();
    if (isUrl(text)) return fulfilRequest(name, text);
    toast('The clipboard has no image. Right-click an image and choose "Copy image", then try again.', 'error');
  } catch {
    toast('The browser blocked clipboard access. Hover the box and press Ctrl+V instead.', 'error');
  }
}
