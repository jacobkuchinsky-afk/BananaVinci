// The script plan (projects/<name>/<name>.script.yaml): what is said and what is on screen meanwhile.
import fs from 'node:fs';
import path from 'node:path';
import { PROJECTS_DIR, workspacePath } from './paths';
import { projectDir, slugify } from './projects';
import { watchFiles } from './watch';

const scriptFile = (name: string) => path.join(projectDir(name), `${slugify(name)}.script.yaml`);

/** `text` is null when the project has no script. */
export function readScript(name: string): { file: string; text: string | null } {
  const file = scriptFile(name);
  return { file: workspacePath(file), text: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null };
}

/** Call `onChange` when a project's script is created, edited or deleted (`text` is null then). */
export function watchScripts(onChange: (name: string, text: string | null) => void) {
  const depth = (p: string) => path.relative(PROJECTS_DIR, p).split(path.sep).length;
  watchFiles(PROJECTS_DIR, 'scripts', {
    depth: 1,
    ignored: (p: string) => depth(p) === 2 && !p.endsWith('.script.yaml'),
  }).on('all', (_event, file) => {
    const name = path.basename(path.dirname(file));
    if (path.basename(file) === `${name}.script.yaml`) onChange(name, readScript(name).text);
  });
}
