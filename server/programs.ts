// Finding BananaVinci3D on this computer, and letting it find this editor. Each program leaves a small note in
// ~/.bananavinci/programs/ when it starts. Nothing has to be set up, and each works without the other.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_DIR, PROJECTS_DIR, posix } from './paths';

const notesDir = () => process.env.BANANA_PROGRAMS || path.join(os.homedir(), '.bananavinci', 'programs');

interface Note {
  program: string;
  folder: string;
}

/** Say where this editor and its projects are. Failing is fine: BananaVinci3D then looks in the folders beside it. */
export function leaveNote() {
  const folder = posix(APP_DIR);
  const name = `bananavinci-${crypto.createHash('sha1').update(folder.toLowerCase()).digest('hex').slice(0, 8)}.json`;
  try {
    fs.mkdirSync(notesDir(), { recursive: true });
    fs.writeFileSync(path.join(notesDir(), name), JSON.stringify({ program: 'bananavinci', folder, projects: posix(PROJECTS_DIR) }, null, 2));
  } catch (e) {
    console.warn(`[3d] could not write ${notesDir()}:`, (e as Error).message);
  }
}

const is3d = (folder: string) => fs.existsSync(path.join(folder, 'mcp', 'server.py')) && fs.existsSync(path.join(folder, 'studio', 'server', 'app.py'));

/** Notes of BananaVinci3D, the one that was started last first. */
function notedFolders(): string[] {
  const files = fs.existsSync(notesDir()) ? fs.readdirSync(notesDir()).filter((f) => f.startsWith('bananavinci3d-') && f.endsWith('.json')) : [];
  return files
    .map((f) => path.join(notesDir(), f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .flatMap((f) => {
      try {
        return (JSON.parse(fs.readFileSync(f, 'utf8')) as Note).folder;
      } catch {
        return []; // half written, or edited by hand
      }
    });
}

function besideUs(): string[] {
  const parent = path.dirname(APP_DIR);
  return fs
    .readdirSync(parent, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /banana.*3d/i.test(d.name))
    .map((d) => path.join(parent, d.name));
}

/** The folder of BananaVinci3D, or null when it isn't on this computer. BANANA_3D names it outright; "off" hides it. */
export function find3d(): string | null {
  const given = process.env.BANANA_3D;
  if (given) return given !== 'off' && is3d(given) ? path.resolve(given) : null;
  return notedFolders().find(is3d) ?? besideUs().find(is3d) ?? null;
}
