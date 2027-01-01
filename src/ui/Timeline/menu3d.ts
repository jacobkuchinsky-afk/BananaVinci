// What the right-click menu of a clip offers for BananaVinci3D.
import { findObject } from '../../format/timeline';
import { openIn3d, showVersion, shownChoices, use3d } from '../../state/scene3d';
import { editor } from '../../state/store';
import type { MenuEntry } from '../Menu';

const MOST = 6; // versions in the menu. The media pool has the older ones.

export function menu3d(clip: string): MenuEntry[] {
  const { project } = editor.get();
  const obj = findObject(project, clip)?.obj;
  if (obj?.type !== 'video' && obj?.type !== 'image') return [];
  const choices = shownChoices(obj, project.library);
  const filmed = choices.filter((c) => !c.item.scene3d);
  const shown = [...choices.filter((c) => c.item.scene3d).slice(0, MOST), ...filmed];
  const canOpen = use3d.getState().installed && (obj.type === 'video' || !!obj.scene3d);
  const entries: MenuEntry[] = [
    ...(canOpen ? [{ label: obj.scene3d ? 'Open its 3D scene' : 'Open in 3D', onClick: () => void openIn3d(clip) }] : []),
    ...shown.map(({ label, item, now }) => ({ label: now ? `${label} (shown now)` : `Show ${item.scene3d ? label : 'it as filmed'}`, disabled: now, onClick: () => showVersion(clip, item) })),
  ];
  return entries.length ? [...entries, '-'] : [];
}
