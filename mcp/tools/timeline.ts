import YAML, { LineCounter, isNode } from 'yaml';
import { s, shorten } from '../answers';
import {
  countDeep,
  end,
  loadSourceTranscripts,
  projectDuration,
  speechItems,
  timelineTranscript,
  type Project,
  type TimelineObject,
  type Track,
} from '../editorCode';
import { readProject, type Found } from '../projects';

const OBJECTS_MAX = 120;
const WORDS_MAX = 500;

interface Wanted {
  at?: number;
  from?: number;
  to?: number;
  inside?: string;
}

interface Entry {
  track: Track;
  obj: TimelineObject;
  path: (string | number)[];
}

export function timeline({ name, file }: Found, { at, from = at ?? 0, to = at, inside }: Wanted): string {
  const { project, text } = readProject(file);
  const length = projectDuration(project);
  const until = to ?? length;
  if (at === undefined && until < from) throw new Error(`to (${s(until)}) is before from (${s(from)}).`);
  if (from > 0 && from >= length) throw new Error(`${s(from)} s is after the end: ${name} is ${s(length)} s long.`);
  const isThere = (start: number, stop: number) => (until > from ? start < until && stop > from : start <= from && stop > from);

  const all = inside ? insideGroup(project, inside) : project.tracks.flatMap((track, t) => track.objects.map((obj, i): Entry => ({ track, obj, path: ['tracks', t, 'objects', i] })));
  const there = all.filter(({ obj }) => isThere(obj.start, end(obj)));
  // a long list ends at a moment, so that the next call can go on from there
  const inOrder = [...there].sort((a, b) => a.obj.start - b.obj.start);
  const cutAt = there.length > OBJECTS_MAX ? inOrder[OBJECTS_MAX].obj.start : Infinity;
  const shown = new Set(inOrder.slice(0, OBJECTS_MAX));

  const lineOf = linesOf(text);
  const head = `${name}: ${s(length)} s, ${project.project.width}x${project.project.height}, ${project.project.fps} fps${project.project.style ? `, style ${project.project.style} (read it with get_style)` : ''}`;
  const where = at !== undefined && to === at ? `at ${s(at)} s` : `from ${s(from)} to ${s(until)} s`;
  const out = [`${head}. ${inside ? `Inside the group "${inside}"` : 'Tracks from back to front'}, ${where}:`];
  let last: Track | null = null;
  for (const entry of there) {
    if (!shown.has(entry)) continue;
    const { track, obj } = entry;
    if (track !== last) out.push(`${track.id} "${track.name}", ${track.kind}${track.hidden ? ', hidden' : ''}${track.muted ? ', muted' : ''}`);
    last = track;
    out.push(`  ${s(obj.start)}-${s(end(obj))}  ${obj.id}: ${describe(project, obj)}, line ${lineOf(entry.path)}${obj.note ? `. Note: ${shorten(obj.note, 140)}` : ''}`);
  }
  if (!there.length) out.push('  nothing');
  if (cutAt < Infinity) out.push(`${there.length - OBJECTS_MAX} more begin at ${s(cutAt)} s or later. Call this again with from: ${s(cutAt)}${to === undefined ? '' : `, to: ${s(to)}`}`);

  if (!inside) out.push(...spoken(name, project, isThere, Math.min(cutAt, Infinity)), ...markers(project, from, until));
  return out.join('\n');
}

function insideGroup(project: Project, id: string): Entry[] {
  const search = (track: Track, objects: TimelineObject[], path: (string | number)[], offset: number): Entry[] | null => {
    for (const [i, obj] of objects.entries()) {
      if (obj.type !== 'group') continue;
      const inner = [...path, i, 'objects'];
      const begins = offset + obj.start;
      if (obj.id === id) return obj.objects.map((child, n) => ({ track, obj: { ...child, start: begins + child.start }, path: [...inner, n] }));
      const deeper = search(track, obj.objects, inner, begins);
      if (deeper) return deeper;
    }
    return null;
  };
  for (const [t, track] of project.tracks.entries()) {
    const found = search(track, track.objects, ['tracks', t, 'objects'], 0);
    if (found) return found;
  }
  throw new Error(`There is no group "${id}" in this project. Call timeline without inside to see the ids.`);
}

function describe(project: Project, o: TimelineObject): string {
  const off = o.enabled ? '' : ' (turned off)';
  const shot = 'scene3d' in o && o.scene3d ? `, 3D shot ${o.scene3d.folder}` : '';
  switch (o.type) {
    case 'video':
    case 'audio': {
      const speed = o.speed === 1 ? '' : ` at ${s(o.speed)}x speed`;
      const silent = o.type === 'video' && o.muted ? ', muted' : '';
      return `${o.type}${off} ${o.source} (${fileOf(project, o.source)}), its seconds ${s(o.in)}-${s(o.in + o.duration * o.speed)}${speed}${silent}${shot}`;
    }
    case 'image':
      return `image${off} ${o.source} (${fileOf(project, o.source)})${shot}`;
    case 'text':
      return `text${off} "${shorten(o.text, 80)}"`;
    case 'shape':
      return `${o.shape}${off} ${o.fill}`;
    case 'adjustment':
      return `adjustment${off}: ${o.effects.map((e) => e.type).join(', ') || 'no effects'}`;
    case 'group':
      return `group${off} of ${countDeep(o)} objects, see inside: ${o.id}`;
  }
}

const fileOf = (project: Project, id: string) => project.library.find((l) => l.id === id)?.file;

/** Where each object begins in the file. */
function linesOf(text: string): (path: (string | number)[]) => number | '?' {
  const lines = new LineCounter();
  const doc = YAML.parseDocument(text, { lineCounter: lines });
  return (path) => {
    const node = doc.getIn(path, true);
    return isNode(node) && node.range ? lines.linePos(node.range[0]).line : '?';
  };
}

function spoken(name: string, project: Project, isThere: (start: number, stop: number) => boolean, before: number): string[] {
  const sources = loadSourceTranscripts(name, project);
  const without = speechItems(project).filter((item) => !sources[item.id] && project.tracks.some((t) => t.objects.some((o) => 'source' in o && o.source === item.id && isThere(o.start, end(o)))));
  const words = timelineTranscript(project, sources).flatMap((segment) => segment.words.filter((w) => w.start < before && isThere(w.start, Math.max(w.end, w.start + 0.01))).map((w) => ({ ...w, object: segment.object })));
  const out: string[] = [];
  if (words.length) {
    out.push('Spoken, with the second each word begins:');
    let object = '';
    let row: string[] = [];
    const flush = () => row.length && out.push(`  ${object}: ${row.join(' ')}`);
    for (const w of words.slice(0, WORDS_MAX)) {
      if (w.object !== object || row.length >= 24) {
        flush();
        [object, row] = [w.object, []];
      }
      row.push(`${w.start.toFixed(2)} ${w.word}`);
    }
    flush();
    if (words.length > WORDS_MAX) out.push(`  ${words.length - WORDS_MAX} more words: call this again with from: ${s(words[WORDS_MAX].start)}`);
  }
  if (without.length) out.push(`Not transcribed, so spoken words in them aren't listed: ${without.slice(0, 8).map((l) => l.id).join(', ')}${without.length > 8 ? ` and ${without.length - 8} more` : ''}. Call transcribe if somebody talks there.`);
  return out;
}

function markers(project: Project, from: number, until: number): string[] {
  const there = project.markers.filter((m) => m.time >= from && m.time <= until);
  return there.length ? [`Markers: ${there.slice(0, 40).map((m) => `${s(m.time)} ${m.name || m.color}`).join(', ')}${there.length > 40 ? `, and ${there.length - 40} more` : ''}`] : [];
}
