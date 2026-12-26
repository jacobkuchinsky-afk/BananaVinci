// Dragging: following the mouse after a press, and what is carried from the left panel to the timeline.
import type { DragEvent } from 'react';

/** Follow the mouse until its button is released. */
export function trackPointer(onMove: (e: PointerEvent) => void, onRelease?: (e: PointerEvent) => void) {
  const release = (e: PointerEvent) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', release);
    onRelease?.(e);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', release);
}

// ----------------------------------------------------------------------------- things dropped on the timeline
/** What is being dragged: a library item, an asset (by name), or something to generate. */
export interface DraggedItem {
  type: 'library' | 'asset' | 'generator';
  id: string;
}

const ITEM = 'application/x-bananavinci';
// The browser hides the data until the drop but shows its types, so the kinds of track it fits are types too.
const FITS = { video: 'application/x-bananavinci-video', audio: 'application/x-bananavinci-audio' };

/** Start dragging `item`. It can be dropped on tracks of these kinds. */
export function startItemDrag(e: DragEvent, item: DraggedItem, fits: ('video' | 'audio')[]) {
  e.dataTransfer.setData(ITEM, JSON.stringify(item));
  for (const kind of fits) e.dataTransfer.setData(FITS[kind], '1');
  e.dataTransfer.effectAllowed = 'copy';
}

/** The kinds of track a library item or asset can go on: a video with sound also fits an audio track. */
export const tracksFor = (item: { kind: string; hasAudio?: boolean }): ('video' | 'audio')[] =>
  item.kind === 'audio' ? ['audio'] : item.kind === 'video' && item.hasAudio ? ['video', 'audio'] : ['video'];

export const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

/** The kinds of track the dragged thing can go on (none: it isn't for the timeline). Files can go anywhere. */
export function draggedFits(e: DragEvent): ('video' | 'audio')[] {
  if (hasFiles(e)) return ['video', 'audio'];
  return (['video', 'audio'] as const).filter((kind) => e.dataTransfer.types.includes(FITS[kind]));
}

export function droppedItem(e: DragEvent): DraggedItem | null {
  const data = e.dataTransfer.getData(ITEM);
  return data ? (JSON.parse(data) as DraggedItem) : null;
}
