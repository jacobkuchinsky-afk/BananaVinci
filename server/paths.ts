// Where things live on disk. The code and your work are separate: set BANANA_WORKSPACE (in the shell or in .env) to
// keep projects/ and assets/ somewhere else.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder this code is in. */
export const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(APP_DIR, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile); // variables that are already set win

/** The folder that holds projects/ and assets/. */
export const WORKSPACE = path.resolve(process.env.BANANA_WORKSPACE || APP_DIR);
export const PROJECTS_DIR = path.join(WORKSPACE, 'projects');
export const ASSETS_DIR = path.join(WORKSPACE, 'assets');

export const posix = (p: string) => p.replace(/\\/g, '/');
/** A path as shown to people and sent to the browser: relative to the workspace, with forward slashes. */
export const workspacePath = (file: string) => posix(path.relative(WORKSPACE, file));

/** True when `file` is somewhere below `dir` (not `dir` itself). */
export function isInside(file: string, dir: string): boolean {
  const rel = path.relative(path.resolve(dir), path.resolve(file));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}
