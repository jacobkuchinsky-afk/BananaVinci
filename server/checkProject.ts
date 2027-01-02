// Everything that is wrong with a project file, with the line and the fix. `npm run check` and the MCP server use it.
import fs from 'node:fs';
import path from 'node:path';
import { parseProject } from '../src/format/parse';
import type { Project } from '../src/format/schema';
import { shortFormWarnings } from '../src/format/shortForm';
import { describeIssue, openYaml } from '../src/format/yamlDoc';
import { resolveAssetRefs, type ResolvedRefs } from './assets/inProjects';
import { readStyle } from './styles';

export interface Checked {
  /** Null when the file has errors. */
  project: Project | null;
  errors: string[];
  warnings: string[];
  /** Things to know about a vertical video. */
  shortForm: string[];
  /** Assets that were copied in just now, for entries such as `{ id: boom, asset: explosion-sfx }`. */
  copied: ResolvedRefs['resolved'];
}

export async function checkProject(file: string): Promise<Checked> {
  const { resolved: copied, errors: assetErrors } = await resolveAssetRefs(file);
  const text = fs.readFileSync(file, 'utf8');
  const r = parseProject(text);
  if (!r.ok) return { project: null, errors: [...assetErrors, ...r.errors.map(describeIssue)], warnings: [], shortForm: [], copied };
  return {
    project: r.project,
    errors: assetErrors,
    warnings: [...r.warnings.map(describeIssue), ...missingFiles(text, r.project, path.dirname(file)), ...unknownStyle(text, r.project)],
    shortForm: shortFormWarnings(r.project),
    copied,
  };
}

function missingFiles(text: string, project: Project, dir: string): string[] {
  const missing = project.library.flatMap((item, i) => (fs.existsSync(path.join(dir, item.file)) ? [] : [{ item, i }]));
  const yaml = missing.length ? openYaml(text) : null; // for the line numbers
  if (!yaml?.ok) return [];
  return missing.map(({ item, i }) => describeIssue(yaml.doc.issue(`there is no file ${item.file}. Put it there, or correct the path`, ['library', i, 'file'])));
}

function unknownStyle(text: string, { project: { style } }: Project): string[] {
  try {
    if (style) readStyle(style);
    return [];
  } catch (e) {
    const yaml = openYaml(text);
    return yaml.ok ? [describeIssue(yaml.doc.issue((e as Error).message, ['project', 'style']))] : [];
  }
}
