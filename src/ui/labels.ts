// Names and icons for the things on the timeline and in the media pool.
import type { LibraryItem, ObjectType, TimelineObject } from '../format/schema';
import { countDeep } from '../format/groups';
import type { IconName } from './icons';

export const OBJECT_ICON: Record<ObjectType, IconName> = { video: 'video', image: 'image', audio: 'audio', text: 'text', shape: 'shape', adjustment: 'adjust', group: 'group' };
export const MEDIA_ICON: Record<LibraryItem['kind'], IconName> = { video: 'video', image: 'image', audio: 'audio', font: 'text' };

/** What to call an object on screen. */
export function objectLabel(o: TimelineObject): string {
  switch (o.type) {
    case 'text':
      return o.text.replace(/\n/g, ' ') || 'Text';
    case 'shape':
      return { solid: 'Solid Color', ellipse: 'Ellipse', rect: 'Rectangle' }[o.shape];
    case 'adjustment':
      return 'Adjustment';
    case 'group':
      return `Group · ${countDeep(o)} objects`;
    default:
      return o.source;
  }
}
