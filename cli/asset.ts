// The shared asset library: reusable images, sounds and clips in assets/.
//
//   npm run asset -- list [words...]               search by name, tag, kind or description
//   npm run asset -- show <name>                   everything about one asset
//   npm run asset -- add <file-or-folder>... [--name n] [--tags a,b] [--description "..."]
//   npm run asset -- use <name> <project> [--id x] copy an asset into a project and list it in the project's library
//   npm run asset -- tag <name> <tags>             replace its tags (comma separated)
//   npm run asset -- rename <name> <new-name>
//   npm run asset -- describe <name> "<text>"
//   npm run asset -- remove <name>                 copied files go to assets/.trash/
//   npm run asset -- link <folder> [--tags a,b]    keep a folder where it is; its media (and anything added later) joins
//   npm run asset -- unlink <folder>
//   npm run asset -- rescan                        pick up new files in linked folders
//
// Asset requests: ask a person for media the library doesn't have. Each open request is a drop box in the editor
// (Assets tab, Requests). A file dropped there is added to the library under the requested name.
//
//   npm run asset -- request <name> --description "..." [--kind image|audio|video] [--tags a,b] [--project p]
//                                   [--note "how it will be used"] [--links url1,url2] [--remove-background]
//   npm run asset -- requests [open|done]
//   npm run asset -- unrequest <name>
//   npm run asset -- wait [names...] [--project p] [--any] [--timeout secs]
//                                                  wait until requests are filled, and print the entry to add to your
//                                                  project's library. --any stops at the first one. Exit code 3: timed out
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import YAML from 'yaml';
import { cleanTags, searchAssets, type Asset, type AssetRequest } from '../src/format/assets';
import type { AddAssetsResult, LibraryAsset } from '../src/shared/protocol';
import { addAssets, assetPath, catalog, findAsset, getAsset, listAssets, removeAsset, scanLinkedFolders, unlinkFolder, updateAsset } from '../server/assets/catalog';
import { resolveAssetRefs } from '../server/assets/inProjects';
import { addRequest, removeRequest, requests } from '../server/assets/requests';
import { findProjectFile, help, main, show } from './shared';

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string' },
    tags: { type: 'string' },
    description: { type: 'string' },
    id: { type: 'string' },
    kind: { type: 'string' },
    project: { type: 'string' },
    note: { type: 'string' },
    links: { type: 'string' },
    'remove-background': { type: 'boolean' },
    any: { type: 'boolean' },
    timeout: { type: 'string' },
  },
});
const [command, ...args] = positionals;

/** The nth argument. Without it, show the help. */
const need = (n: number) => args[n] ?? help(import.meta.url, 2);
const tags = opts.tags ? cleanTags(opts.tags) : [];

const describe = (a: Asset | LibraryAsset) => {
  const length = a.duration === undefined ? '' : `${a.duration.toFixed(1)}s`;
  const missing = 'missing' in a && a.missing ? '  (FILE MISSING)' : '';
  return `  ${a.name.padEnd(28)} ${a.kind.padEnd(6)} ${length.padStart(6)}  ${a.tags.length ? `[${a.tags.join(', ')}] ` : ''}${a.description}${missing}`;
};

function report(r: AddAssetsResult) {
  for (const f of r.folders) console.log(`linked folder ${f}`);
  for (const a of r.added) console.log(`+ ${a.name}  (${a.kind}, ${a.file})`);
  for (const a of r.existing) console.log(`= ${a.name}  (already in the library)`);
  for (const s of r.skipped) console.log(`- skipped ${s} (not an image, video or audio file)`);
}

const commands: Record<string, () => Promise<void> | void> = {
  list() {
    const { assets, folders } = listAssets();
    const found = searchAssets(assets, args.join(' '));
    console.log(`${found.length} of ${assets.length} assets in ${show(catalog.file)}${args.length ? ` matching "${args.join(' ')}"` : ''}`);
    for (const a of found) console.log(describe(a));
    if (!args.length && folders.length) console.log(`\nlinked folders:\n${folders.map((f) => `  ${f.path}`).join('\n')}`);
  },
  show() {
    const a = getAsset(need(0));
    console.log(YAML.stringify({ ...a, path: assetPath(a), exists: fs.existsSync(assetPath(a)) }).trim());
  },
  async add() {
    need(0);
    report(await addAssets(args, { name: opts.name, tags, description: opts.description }));
  },
  async link() {
    need(0);
    report(await addAssets(args, { link: true, tags }));
  },
  async unlink() {
    console.log(`unlinked. ${await unlinkFolder(need(0))} assets left the library (their files are untouched)`);
  },
  async rescan() {
    const added = await scanLinkedFolders();
    console.log(added.length ? added.map((a) => `+ ${a.name}`).join('\n') : 'nothing new in linked folders');
  },
  tag: async () => console.log(describe(await updateAsset(need(0), { tags: args.slice(1).join(',') }))),
  rename: async () => console.log(describe(await updateAsset(need(0), { name: need(1) }))),
  describe: async () => console.log(describe(await updateAsset(need(0), { description: args.slice(1).join(' ') }))),
  remove: async () => console.log(`removed ${(await removeAsset(need(0))).name}`),

  async use() {
    const asset = getAsset(need(0));
    const file = findProjectFile(need(1));
    const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'));
    const library = (doc.toJS()?.library ?? []) as { id?: string; asset?: string }[];
    const already = library.find((l) => l?.asset === asset.name);
    if (already && !opts.id) return console.log(`✓ already in ${show(file)}. Use it with  source: ${already.id}`);
    if (!YAML.isSeq(doc.get('library'))) doc.set('library', doc.createNode([]));
    doc.addIn(['library'], doc.createNode({ asset: asset.name, ...(opts.id ? { id: opts.id } : {}) }));
    fs.writeFileSync(file, doc.toString({ lineWidth: 0 }));
    const { resolved, errors } = await resolveAssetRefs(file);
    for (const r of resolved) console.log(`✓ ${show(file)}: copied to ${r.file}. Use it with  source: ${r.id}`);
    if (errors.length) throw new Error(errors.join('\n'));
  },

  async request() {
    const r = await addRequest({
      name: need(0),
      kind: opts.kind as AssetRequest['kind'] | undefined,
      description: opts.description ?? args.slice(1).join(' '),
      tags: opts.tags,
      project: opts.project,
      note: opts.note,
      links: opts.links?.split(',').map((s) => s.trim()).filter(Boolean),
      removeBackground: opts['remove-background'],
    });
    console.log(`requested ${r.kind} "${r.name}"${r.removeBackground ? ' (its background will be removed)' : ''}. It now has a drop box in the editor (Assets, Requests)`);
  },
  requests() {
    const all = requests.load();
    const open = all.filter((r) => r.status === 'open').length;
    console.log(`${open} open, ${all.length - open} done  (${show(requests.file)})`);
    for (const r of all.filter((r) => !args[0] || r.status === args[0])) {
      const state = r.status === 'done' ? `→ asset "${r.asset}"` : r.description;
      console.log(`  ${r.status === 'done' ? '✓' : '·'} ${r.name.padEnd(26)} ${r.kind.padEnd(6)} ${state}${r.project ? `  [${r.project}]` : ''}`);
    }
  },
  async unrequest() {
    await removeRequest(need(0));
    console.log(`removed request "${args[0]}"`);
  },
  wait: waitForRequests,
};
commands.search = commands.list;

async function waitForRequests() {
  const wanted = args.length
    ? args
    : requests
        .load()
        .filter((r) => r.status === 'open' && (!opts.project || r.project === opts.project))
        .map((r) => r.name);
  if (!wanted.length) return console.log('no open requests to wait for');
  const unknown = wanted.filter((n) => !requests.load().some((r) => r.name === n));
  if (unknown.length) throw new Error(`no request named ${unknown.join(', ')}`);

  const pending = new Set(wanted);
  const finished = () => !pending.size || (opts.any && pending.size < wanted.length);
  const deadline = opts.timeout ? Date.now() + Number(opts.timeout) * 1000 : Infinity;
  console.log(`waiting for ${opts.any ? 'any of ' : ''}${wanted.join(', ')} ...`);
  for (;;) {
    for (const name of filled(pending)) pending.delete(name);
    if (finished()) return;
    if (Date.now() > deadline) {
      console.log(`timed out. Still open: ${[...pending].join(', ')}`);
      process.exitCode = 3;
      return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** The pending requests that were just filled or removed. Prints a line for each. */
function filled(pending: Set<string>): string[] {
  let all: AssetRequest[];
  try {
    all = requests.load();
  } catch {
    return []; // someone is in the middle of editing the file
  }
  return [...pending].filter((name) => {
    const r = all.find((x) => x.name === name);
    if (r?.status === 'open') return false;
    const asset = r?.asset && findAsset(r.asset);
    console.log(asset ? `✓ ${name} (${asset.kind}, ${asset.file}). Add to the library:  - { id: ${name}, asset: ${asset.name} }` : `✗ ${name}: the request was removed`);
    return true;
  });
}

const run = commands[command ?? ''];
if (!run) help(import.meta.url, command ? 2 : 0);
main(run);
