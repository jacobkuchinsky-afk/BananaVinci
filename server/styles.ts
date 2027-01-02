// Styles: each .md file in styles/ and assets/styles/ tells an AI how to make one kind of video. It is read next to AGENTS.md, which has the
// rules for every video. docs/STYLES.md explains how to write one.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { closest } from '../src/format/hints';
import { APP_DIR, ASSETS_DIR } from './paths';
import { slugify } from './projects';

/** Your own styles, then the ones that come with the editor. New ones go into the first folder, and a name in there wins. */
export const STYLE_DIRS = [path.join(ASSETS_DIR, 'styles'), path.join(APP_DIR, 'styles')];

export interface Style {
  name: string;
  /** When to use it. */
  description: string;
  file: string;
  /** It is in the folder that new styles go into, so its file is there to be edited. */
  own: boolean;
}

const START = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** What the file says before its text. One that somebody wrote without it works, too: then its first sentence has to do. */
function descriptionOf(text: string): string {
  const start = START.exec(text);
  try {
    const { description } = (start && YAML.parse(start[1])) ?? {};
    if (typeof description === 'string' && description.trim()) return description.trim();
  } catch {
    // not YAML: the text is still a style
  }
  const first = text.replace(START, '').split('\n').find((line) => line.trim() && !line.startsWith('#'));
  return first?.trim() ?? '';
}

export function listStyles(): Style[] {
  const found = new Map<string, Style>();
  STYLE_DIRS.forEach((dir, i) => {
    for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
      const name = entry.replace(/\.md$/, '');
      if (name === entry || found.has(name)) continue;
      const file = path.join(dir, entry);
      found.set(name, { name, description: descriptionOf(fs.readFileSync(file, 'utf8')), file, own: i === 0 });
    }
  });
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function readStyle(wanted: string): Style & { text: string } {
  const all = listStyles();
  const names = all.map((s) => s.name);
  const name = slugify(wanted.replace(/\.md$/i, ''));
  const style = all.find((s) => s.name === wanted) ?? all.find((s) => s.name === name);
  if (!style) {
    const meant = closest(name, names) ?? names.find((n) => n.includes(name) || name.includes(n));
    throw new Error(`There is no style "${wanted}". ${meant ? `Did you mean "${meant}"? ` : ''}There is ${names.join(', ') || 'none yet'}.`);
  }
  return { ...style, text: fs.readFileSync(style.file, 'utf8').replace(START, '').trim() };
}

/** Writes a new style. One that is there already is changed in its own file, as text, so that nothing in it gets lost. */
export function createStyle(wanted: string, description: string, text: string): { style: Style; insteadOf?: string } {
  const name = slugify(wanted.replace(/\.md$/i, ''));
  const before = listStyles().find((s) => s.name === name);
  if (before?.own) throw new Error(`There is a style "${name}" already. Edit its file, ${before.file}, or take another name.`);
  const body = text.replace(START, '').trim(); // the description has its own argument
  if (!body) throw new Error('The style has no text.');
  const about = description.replace(/\s+/g, ' ').trim();
  const file = path.join(STYLE_DIRS[0], `${name}.md`);
  fs.mkdirSync(STYLE_DIRS[0], { recursive: true });
  fs.writeFileSync(file, `---\n${YAML.stringify({ description: about }, { lineWidth: 0 })}---\n\n${body}\n`, { flag: 'wx' });
  return { style: { name, description: about, file, own: true }, insteadOf: before?.file };
}
