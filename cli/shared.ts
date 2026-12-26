// What every command-line tool needs: finding a project, and failing with a readable message.
import fs from 'node:fs';
import path from 'node:path';
import { parseProject } from '../src/format/parse';
import type { Project } from '../src/format/schema';
import { describeIssue, type FormatIssue } from '../src/format/yamlDoc';
import { projectFile } from '../server/projects';

/** The .banana file that a project name (`my-video`) or a path (`projects/my-video/my-video.banana`) stands for. */
export function findProjectFile(nameOrPath: string): string {
  const file = nameOrPath.endsWith('.banana') ? path.resolve(nameOrPath) : projectFile(nameOrPath);
  if (!file || !fs.existsSync(file)) throw new Error(`no project "${nameOrPath}"`);
  return file;
}

/** Read a project file. Throws with every problem in it, one per line. */
export function readProjectFile(file: string): { project: Project; warnings: FormatIssue[] } {
  const r = parseProject(fs.readFileSync(file, 'utf8'));
  if (!r.ok) throw new Error(`${show(file)} has errors:\n${r.errors.map((e) => `  ${describeIssue(e)}`).join('\n')}`);
  return r;
}

/** A path the way you would type it here. */
export const show = (file: string) => path.relative(process.cwd(), file) || file;

/** The comment at the top of a tool's own file is its help text. */
export function help(toolUrl: string, exitCode = 0): never {
  const lines = fs.readFileSync(new URL(toolUrl), 'utf8').split('\n');
  const end = lines.findIndex((l) => !l.startsWith('//'));
  console.log(lines.slice(0, end).map((l) => l.slice(3)).join('\n'));
  process.exit(exitCode);
}

/** Run a tool. An error ends it with its message and exit code 1. */
export function main(run: () => Promise<void> | void) {
  Promise.resolve()
    .then(run)
    .catch((e) => {
      console.error(`✗ ${e?.message ?? e}`);
      process.exitCode = 1;
    });
}
