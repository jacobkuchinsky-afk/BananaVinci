// Which project a tool is asked about: by its name, or by the full path of its .banana file.
import fs from 'node:fs';
import path from 'node:path';
import { closest, describeIssue, folders, isInside, listProjects, parseProject, projectFile, type Project } from './editorCode';

export interface Found {
  /** The project's folder in projects/. */
  name: string;
  dir: string;
  /** The .banana file. */
  file: string;
}

export function findProject(nameOrPath: string): Found {
  if (/[\\/]|\.banana$/i.test(nameOrPath)) {
    const file = path.resolve(folders.projects, nameOrPath);
    if (!isInside(file, folders.projects)) throw new Error(`${file} is outside ${folders.projects}. The tools only work on projects in there.`);
    if (!fs.existsSync(file)) throw new Error(`There is no file ${file}. list_projects has the paths.`);
    const name = path.relative(folders.projects, file).split(path.sep)[0];
    if (fs.statSync(file).isDirectory()) return findProject(name);
    if (!file.endsWith('.banana')) throw new Error(`${file} isn't a .banana file.`);
    if (!isInside(fs.realpathSync(file), fs.realpathSync(folders.projects))) throw new Error(`${file} leads outside ${folders.projects}.`);
    return { name, dir: path.join(folders.projects, name), file };
  }
  const names = listProjects().map((p) => p!.name);
  const file = names.includes(nameOrPath) || projectFile(nameOrPath) ? projectFile(nameOrPath) : null;
  if (!file) {
    const meant = closest(nameOrPath, names) ?? names.find((n) => n.includes(nameOrPath.toLowerCase()));
    throw new Error(`There is no project "${nameOrPath}". ${meant ? `Did you mean "${meant}"?` : 'list_projects shows all of them.'}`);
  }
  return { name: path.basename(path.dirname(file)), dir: path.dirname(file), file };
}

/** For tools that change the project: a copy of the file beside it won't do. */
export function findOwnProject(nameOrPath: string): Found {
  const found = findProject(nameOrPath);
  const own = projectFile(found.name);
  if (own && path.resolve(own) !== path.resolve(found.file)) throw new Error(`${found.file} is a copy. This tool only works on the project's own file, ${own}.`);
  return found;
}

export function readProject(file: string): { project: Project; text: string } {
  const text = fs.readFileSync(file, 'utf8');
  const r = parseProject(text);
  if (!r.ok) throw new Error(`${file} has errors. Fix them first:\n${r.errors.slice(0, 10).map(describeIssue).join('\n')}${r.errors.length > 10 ? `\nand ${r.errors.length - 10} more, see check_project` : ''}`);
  return { project: r.project, text };
}

/** The file that an AI wants to take in. It can be anywhere, so it has to be named in full. */
export function takeIn(file: string): string {
  if (!path.isAbsolute(file)) throw new Error(`"${file}" isn't a full path. Give the whole path of the file.`);
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(`There is no file ${file}.`);
  return file;
}
