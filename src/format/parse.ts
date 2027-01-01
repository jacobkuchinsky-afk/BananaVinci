// YAML text -> validated Project.
// Lenient: missing properties get defaults and missing ids get generated.
// Strict: unknown keys, wrong types and dangling references are errors, reported with a line number.
import { closest, whereItBelongs } from './hints';
import { EASE_PRESETS, ProjectSchema, trackKindFor, type Project, type TimelineObject } from './schema';
import { openYaml, type FormatIssue, type YamlDoc, type YamlPath } from './yamlDoc';

export type ParseResult =
  | { ok: true; project: Project; warnings: FormatIssue[] }
  | { ok: false; errors: FormatIssue[] };

export function parseProject(text: string): ParseResult {
  const opened = openYaml(text);
  if (!opened.ok) return opened;
  const { doc } = opened;

  const pending = unresolvedAssets(doc.raw);
  if (pending.length) {
    return {
      ok: false,
      errors: pending.map(({ index, asset }) =>
        doc.issue(`asset "${asset}" hasn't been copied into the project yet: run npm run check (or keep the editor open) to fill in its file`, ['library', index]),
      ),
    };
  }

  const res = doc.validate(
    ProjectSchema,
    (path) =>
      path[path.length - 1] === 'ease'
        ? `an ease name (${EASE_PRESETS.join(', ')}) or { type: back | spring | bezier, … }`
        : 'a number or { keyframes: [ { t, v, ease } ] }',
    (path, key) => whereItBelongs(doc.raw, path, key),
  );
  if (!res.ok) return res;

  const project = res.value as Project;
  const { errors, warnings } = checkReferences(project, doc.issue);
  if (errors.length) return { ok: false, errors };
  return { ok: true, project, warnings };
}

/** Library entries written as `{ id, asset: <name> }` that still need their file copied in from the asset library. */
export function unresolvedAssets(raw: unknown): { index: number; id?: string; asset: string }[] {
  const lib = (raw as { library?: unknown })?.library;
  if (!Array.isArray(lib)) return [];
  return lib.flatMap((item, index) =>
    item && typeof item === 'object' && typeof item.asset === 'string' && !item.file ? [{ index, id: item.id, asset: item.asset as string }] : [],
  );
}

/** Cross-object checks zod can't express; also assigns missing / duplicate ids. */
function checkReferences(project: Project, issue: YamlDoc['issue']) {
  const errors: FormatIssue[] = [];
  const warnings: FormatIssue[] = [];
  const libIds = new Set<string>();
  project.library.forEach((item, i) => {
    if (libIds.has(item.id)) errors.push(issue(`duplicate library id "${item.id}"`, ['library', i, 'id']));
    libIds.add(item.id);
  });
  const libKind = new Map(project.library.map((l) => [l.id, l.kind]));

  const trackIds = new Set<string>();
  project.tracks.forEach((track, ti) => {
    if (trackIds.has(track.id)) errors.push(issue(`duplicate track id "${track.id}"`, ['tracks', ti, 'id']));
    trackIds.add(track.id);
    const check = (o: TimelineObject, p: YamlPath, inGroup: boolean) => {
      if (!inGroup && trackKindFor(o.type) !== track.kind)
        errors.push(issue(`a ${o.type} object can't go on ${track.kind} track "${track.id}". Move it to a track with kind: ${trackKindFor(o.type)}`, p));
      if (inGroup && o.type === 'adjustment')
        errors.push(issue(`adjustment objects can't go inside a group. Put it directly on a video track`, p));
      if ('source' in o) {
        const kind = libKind.get(o.source);
        if (!kind) {
          const meant = closest(o.source, libIds);
          errors.push(issue(`source "${o.source}" is not in the library. ${meant ? `Did you mean "${meant}"?` : 'Add it under library:'}`, [...p, 'source']));
        }
        else if (kind !== o.type && !(o.type === 'audio' && kind === 'video'))
          errors.push(issue(`source "${o.source}" is ${kind}, but object type is ${o.type}`, [...p, 'source']));
      }
      if (o.type === 'group') o.objects.forEach((c, ci) => check(c, [...p, 'objects', ci], true));
    };
    track.objects.forEach((o, oi) => check(o, ['tracks', ti, 'objects', oi], false));
  });

  // ids: assign missing, fix duplicates
  const used = new Set<string>();
  const all: { o: TimelineObject; path: YamlPath }[] = [];
  const collect = (objs: TimelineObject[], base: YamlPath) =>
    objs.forEach((o, oi) => {
      all.push({ o, path: [...base, oi] });
      if (o.type === 'group') collect(o.objects, [...base, oi, 'objects']);
    });
  project.tracks.forEach((t, ti) => collect(t.objects, ['tracks', ti, 'objects']));
  for (const { o } of all) if (o.id && !used.has(o.id)) used.add(o.id);
  const seen = new Set<string>();
  for (const { o, path } of all) {
    if (o.id && !seen.has(o.id)) {
      seen.add(o.id);
      continue;
    }
    const old = o.id;
    o.id = uniqueId(idBase(o), used);
    seen.add(o.id);
    if (old) warnings.push(issue(`duplicate id "${old}" renamed to "${o.id}"`, path));
  }
  return { errors, warnings };
}

export function idBase(o: { type: string; source?: string }): string {
  const s = 'source' in o && o.source ? o.source : o.type;
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || o.type;
}

export function uniqueId(base: string, used: Set<string>): string {
  let n = 1;
  while (used.has(`${base}-${n}`)) n++;
  const id = `${base}-${n}`;
  used.add(id);
  return id;
}
