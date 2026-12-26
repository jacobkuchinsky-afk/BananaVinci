// The shared asset library: assets/assets.yaml plus the files next to it.
// Projects copy an asset into their own media/ folder when they use it, so a project never breaks if the
// library changes later. The catalog gives every asset a stable, readable name that people and AI can ask for.
import YAML from 'yaml';
import { z } from 'zod';
import { openYaml, type FormatIssue, type Validated } from './yamlDoc';

export const CATALOG_VERSION = 1;

/** Lowercase words joined by dashes: `explosion-sfx`, `red-arrow`. */
export const ASSET_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const AssetSchema = z
  .object({
    name: z.string().regex(ASSET_NAME_RE, 'asset names are lowercase words joined by dashes, like "explosion-sfx"'),
    kind: z.enum(['image', 'video', 'audio']),
    file: z.string().min(1), // relative to assets/ (copied in), or an absolute path (inside a linked folder)
    description: z.string().default(''),
    tags: z.array(z.string().min(1)).default([]),
    width: z.number().optional(),
    height: z.number().optional(),
    duration: z.number().optional(), // seconds (video/audio)
    hasAudio: z.boolean().optional(), // video files with a sound track
  })
  .strict();
export type Asset = z.output<typeof AssetSchema>;

/** A folder outside assets/ whose media files are added automatically (files stay where they are). */
export const LinkedFolderSchema = z.union([
  z.string().min(1).transform((path) => ({ path, tags: [] as string[], exclude: [] as string[] })),
  z
    .object({
      path: z.string().min(1),
      tags: z.array(z.string().min(1)).default([]), // given to every asset found in this folder
      exclude: z.array(z.string()).default([]), // file names (relative to the folder) removed from the library
    })
    .strict(),
]);
export type LinkedFolder = { path: string; tags: string[]; exclude: string[] };

export const AssetCatalogSchema = z
  .object({
    format: z.literal(CATALOG_VERSION).default(CATALOG_VERSION),
    folders: z.array(LinkedFolderSchema).default([]),
    assets: z.array(AssetSchema).default([]),
  })
  .strict();
export type AssetCatalog = { format: number; folders: LinkedFolder[]; assets: Asset[] };

export const emptyCatalog = (): AssetCatalog => ({ format: CATALOG_VERSION, folders: [], assets: [] });

export function parseCatalog(text: string): Validated<AssetCatalog> {
  return parseNamed(text, AssetCatalogSchema, (c) => c.assets, 'assets', 'asset name');
}

/** Parse a file that holds a list of named entries, and make sure no name is used twice. */
function parseNamed<S extends z.ZodType>(text: string, schema: S, entries: (value: z.output<S>) => { name: string }[], key: string, what: string): Validated<z.output<S>> {
  const opened = openYaml(text);
  if (!opened.ok) return opened;
  const { doc } = opened;
  const r = doc.validate(schema);
  if (!r.ok) return r;
  const errors: FormatIssue[] = [];
  const seen = new Set<string>();
  entries(r.value).forEach((e, i) => {
    if (seen.has(e.name)) errors.push(doc.issue(`duplicate ${what} "${e.name}"`, [key, i, 'name']));
    seen.add(e.name);
  });
  return errors.length ? { ok: false, errors } : r;
}

const CATALOG_HEADER = ` BananaVinci asset library: reusable media shared by every project.
 Safe to edit by hand or by AI. The editor picks up changes automatically.

 Use an asset in a project by its name. In a .banana file, add a library entry with just an id and the asset:
     library:
       - { id: boom, asset: explosion-sfx }
 and the file is copied into the project's media/ folder (by the running editor, or by npm run check).

 name:   unique, lowercase-with-dashes. This is what you refer to.
 file:   relative to this folder, or an absolute path for files inside a linked folder.
 folders: linked folders. Media files in them are added automatically and stay where they are.
 Full reference: docs/BANANA_FORMAT.md (section "Asset library")`;

export function serializeCatalog(c: AssetCatalog): string {
  const plain = {
    format: c.format,
    folders: c.folders.map((f) => (f.tags.length || f.exclude.length ? { path: f.path, tags: f.tags, exclude: f.exclude } : f.path)),
    assets: [...c.assets]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => {
        const out: Record<string, unknown> = { name: a.name, kind: a.kind, file: a.file, description: a.description, tags: a.tags };
        for (const k of ['width', 'height', 'duration', 'hasAudio'] as const) if (a[k] !== undefined) out[k] = a[k];
        return out;
      }),
  };
  return writeYaml(plain, CATALOG_HEADER);
}

/** One entry per block with a blank line between them, and short lists (tags, exclude) on one line. */
function writeYaml(plain: object, header: string): string {
  const doc = new YAML.Document(plain);
  doc.commentBefore = header;
  YAML.visit(doc, {
    Pair(_, pair) {
      const key = YAML.isScalar(pair.key) ? String(pair.key.value) : '';
      if ((key === 'tags' || key === 'exclude') && YAML.isSeq(pair.value)) pair.value.flow = true;
    },
    Seq(_, seq) {
      seq.items.forEach((item, i) => {
        if (i > 0 && YAML.isMap(item) && item.has('name')) item.spaceBefore = true;
      });
    },
  });
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false, defaultStringType: 'PLAIN', defaultKeyType: 'PLAIN' });
}

/** Turn any text (a file name, a title) into a valid asset name. */
export function assetName(text: string, fallback = 'asset'): string {
  return (
    text
      .toLowerCase()
      .replace(/\.[a-z0-9]{2,5}$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/, '') || fallback
  );
}

export function uniqueAssetName(base: string, used: Iterable<string>): string {
  const taken = new Set(used);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** Normalise a free-form tag list ("SFX, boom" → ["sfx", "boom"]). */
export function cleanTags(tags: string | string[]): string[] {
  const list = Array.isArray(tags) ? tags : tags.split(/[,\n]/);
  return [...new Set(list.map((t) => t.trim().toLowerCase()).filter(Boolean))];
}

/**
 * Search assets. Every word must match the name, a tag, the description, the kind or the file name.
 * Results are ranked: exact name, then name/tag hits, then description hits.
 */
export function searchAssets<T extends Asset>(assets: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...assets].sort((a, b) => a.name.localeCompare(b.name));
  const scored: { a: T; score: number }[] = [];
  for (const a of assets) {
    let score = 0;
    let all = true;
    for (const w of words) {
      const s =
        a.name === w ? 100 : a.tags.includes(w) ? 40 : a.name.includes(w) ? 30 : a.kind === w ? 20 : a.tags.some((t) => t.includes(w)) ? 15 : a.description.toLowerCase().includes(w) ? 10 : a.file.toLowerCase().includes(w) ? 5 : 0;
      if (!s) {
        all = false;
        break;
      }
      score += s;
    }
    if (all) scored.push({ a, score });
  }
  return scored.sort((x, y) => y.score - x.score || x.a.name.localeCompare(y.a.name)).map((s) => s.a);
}

// ----------------------------------------------------------------------------- asset requests
// assets/requests.yaml: media someone (usually an AI editing a project) wants but the library doesn't have yet.
// The editor shows each open request as a drop box; dropping or pasting a file adds it to the library under
// the requested name and marks the request done.

export const AssetRequestSchema = z
  .object({
    name: z.string().regex(ASSET_NAME_RE, 'request names are lowercase words joined by dashes, like "cartoon-baby"'),
    kind: z.enum(['image', 'video', 'audio']).default('image'),
    description: z.string().default(''), // what it should look / sound like
    tags: z.array(z.string().min(1)).default([]),
    project: z.string().optional(), // project that wants it
    note: z.string().optional(), // how it will be used ("pops in when I say 'babies' at 0.9 s")
    links: z.array(z.string()).default([]), // suggested sources
    removeBackground: z.boolean().default(false), // cut the subject out (transparent background) when the file arrives
    status: z.enum(['open', 'done']).default('open'),
    asset: z.string().optional(), // the asset that fulfilled it (usually the same as name)
    requested: z.string().optional(), // ISO date
    fulfilled: z.string().optional(), // ISO date
  })
  .strict();
export type AssetRequest = z.output<typeof AssetRequestSchema>;

const RequestsFileSchema = z.object({ requests: z.array(AssetRequestSchema).default([]) }).strict();

export function parseRequests(text: string): Validated<AssetRequest[]> {
  const r = parseNamed(text, RequestsFileSchema, (f) => f.requests, 'requests', 'request');
  return r.ok ? { ok: true, value: r.value.requests } : r;
}

const REQUESTS_HEADER = ` Asset requests: media that is wanted but not in the asset library yet.
 An AI (or you) adds a request here or with:  npm run asset -- request <name> --description "…"
 The editor shows every open request as a drop box (Assets tab → Requests). Drop or paste a file there and it
 is added to the library under that name and marked done; then use it as  - { id: x, asset: <name> }.
 Safe to edit by hand. Fields: name, kind (image|audio|video), description, tags, project, note, links,
 removeBackground (true = cut the subject out to a transparent PNG when the image arrives), status.`;

export function serializeRequests(requests: AssetRequest[]): string {
  const order = (r: AssetRequest) => (r.status === 'open' ? 0 : 1);
  const plain = {
    requests: [...requests]
      .sort((a, b) => order(a) - order(b) || (a.requested ?? '').localeCompare(b.requested ?? ''))
      .map((r) => {
        const out: Record<string, unknown> = { name: r.name, kind: r.kind, description: r.description, tags: r.tags };
        for (const k of ['project', 'note'] as const) if (r[k]) out[k] = r[k];
        if (r.links.length) out.links = r.links;
        out.removeBackground = r.removeBackground;
        out.status = r.status;
        for (const k of ['asset', 'requested', 'fulfilled'] as const) if (r[k]) out[k] = r[k];
        return out;
      }),
  };
  return writeYaml(plain, REQUESTS_HEADER);
}
