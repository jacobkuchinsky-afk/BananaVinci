// What to do about a property that doesn't exist: where it belongs, what was probably meant, or what is allowed there.
import {
  AdjustmentObjectSchema,
  AudioObjectSchema,
  CropSchema,
  GroupObjectSchema,
  ImageObjectSchema,
  LibraryItemSchema,
  MarkerSchema,
  ProjectSchema,
  ShapeObjectSchema,
  TextObjectSchema,
  TransformSchema,
  VideoObjectSchema,
  defaultsFor,
  type ObjectType,
  type TextObject,
} from './schema';
import type { YamlPath } from './yamlDoc';

const keys = (o: object) => Object.keys(o);

/** The blocks inside an object, such as `transform:`, and what can stand in each. The first one that fits wins. */
const transform = keys(TransformSchema.shape);
const crop = keys(CropSchema.shape);
const { outline, background, shadow } = defaultsFor<TextObject>('text');
const OBJECTS: Record<ObjectType, { own: string[]; blocks: Record<string, string[]> }> = {
  video: { own: keys(VideoObjectSchema.shape), blocks: { transform, crop } },
  image: { own: keys(ImageObjectSchema.shape), blocks: { transform, crop } },
  audio: { own: keys(AudioObjectSchema.shape), blocks: {} },
  text: { own: keys(TextObjectSchema.shape), blocks: { transform, outline: keys(outline), background: keys(background), shadow: keys(shadow) } },
  shape: { own: keys(ShapeObjectSchema.shape), blocks: { transform } },
  adjustment: { own: keys(AdjustmentObjectSchema.shape), blocks: {} },
  group: { own: keys(GroupObjectSchema.shape), blocks: { transform } },
};
const TRACK = ['id', 'kind', 'name', 'hidden', 'muted', 'solo', 'locked', 'objects'];
const SETTINGS = ['name', 'width', 'height', 'fps', 'background', 'style'];

/** Names from other programs, and what they are called here. */
const ALSO_KNOWN_AS: Record<string, string> = {
  end: 'duration',
  time: 'start',
  at: 'start',
  trim: 'in',
  src: 'source',
  fontsize: 'size',
  fontfamily: 'font',
  hidden: 'enabled',
  visible: 'enabled',
  disabled: 'enabled',
  colour: 'color',
  content: 'text',
  layer: 'tracks',
  clips: 'objects',
};

/** One sentence about the unknown property `key` in the value at `path`. */
export function whereItBelongs(raw: unknown, path: YamlPath, key: string): string {
  const spot = spotAt(raw, path);
  if (!spot) return '';
  const { own, blocks, parent } = spot;
  const holding = (k: string) => Object.keys(blocks).find((name) => blocks[name].includes(k));

  const block = holding(key);
  if (block) return `It belongs under ${block}:.`;
  if (parent?.own.includes(key)) return `It belongs beside ${parent.block}:, not in it.`;
  const sibling = parent && Object.keys(parent.blocks).find((name) => parent.blocks[name].includes(key));
  if (sibling) return `It belongs under ${sibling}:.`;

  const alias = ALSO_KNOWN_AS[key.toLowerCase()];
  const meant = alias && own.includes(alias) ? alias : closest(key, [...own, ...Object.values(blocks).flat()]);
  if (meant) return own.includes(meant) ? `Did you mean "${meant}"?` : `Did you mean "${meant}", under ${holding(meant)}:?`;
  return own.length ? `Allowed here: ${own.join(', ')}.` : '';
}

interface Spot {
  own: string[];
  blocks: Record<string, string[]>;
  /** Set inside a block such as `transform:`. */
  parent?: { block: string; own: string[]; blocks: Record<string, string[]> };
}

function spotAt(raw: unknown, path: YamlPath): Spot | null {
  const [top, , third, , ...rest] = path;
  const plain = (own: string[]): Spot => ({ own, blocks: {} });
  if (!path.length) return plain(keys(ProjectSchema.shape));
  if (top === 'project') return plain(SETTINGS);
  if (top === 'library' && path.length === 2) return plain(keys(LibraryItemSchema.shape));
  if (top === 'markers') return plain(keys(MarkerSchema.shape));
  if (top !== 'tracks') return null;
  if (path.length === 2) return plain(TRACK);
  if (third !== 'objects') return null;

  let end = 4; // tracks, 0, objects, 0
  for (let at = 0; rest[at] === 'objects' && at + 1 < rest.length; at += 2) end += 2; // inside groups
  const object = path.slice(0, end).reduce<any>((v, k) => v?.[k], raw);
  const known = OBJECTS[object?.type as ObjectType];
  if (!known) return null;
  if (path.length === end) return known;
  const block = String(path[end]);
  if (path.length === end + 1 && known.blocks[block]) return { own: known.blocks[block], blocks: {}, parent: { block, ...known } };
  return null;
}

/** The candidate that is spelled almost the same, if there is one. */
export function closest(word: string, candidates: Iterable<string>): string | undefined {
  const allowed = word.length < 4 ? 1 : word.length < 8 ? 2 : 3;
  let best: { name: string; off: number } | undefined;
  for (const name of candidates) {
    const off = distance(word.toLowerCase(), name.toLowerCase());
    if (off <= allowed && off < name.length && off < (best?.off ?? Infinity)) best = { name, off };
  }
  return best?.name;
}

/** How many letters have to be added, dropped or changed to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
