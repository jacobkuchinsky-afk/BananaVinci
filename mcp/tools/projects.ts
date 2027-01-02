import type { McpServer } from '@modelcontextprotocol/server';
import path from 'node:path';
import fs from 'node:fs';
import * as z from 'zod/v4';
import { ADDS, READS, part, s, text } from '../answers';
import { checkProject, createProject, folders, importKit, listProjects, listStyles, parseProject, projectDuration, projectFile, readStyle, type Project } from '../editorCode';
import { findProject } from '../projects';
import { timeline } from './timeline';

export const PROJECT = z.string().min(1).describe('Its name, such as my-video, or the full path of its .banana file');
const SKIP = z.number().int().min(0).default(0).describe('Leave out this many from the top, to see the rest of a long list');

const LIST_MAX = 40;
const PROBLEMS_MAX = 40;

/** What list_projects tells about a file. Reading a large one takes half a second, so it is kept until the file changes. */
const known = new Map<string, { modified: number; about: string }>();
function about(file: string): string {
  const modified = fs.statSync(file).mtimeMs;
  const before = known.get(file);
  if (before?.modified === modified) return before.about;
  const r = parseProject(fs.readFileSync(file, 'utf8'));
  const describe = (p: Project) => `${s(projectDuration(p))} s, ${p.project.width}x${p.project.height}, ${p.project.fps} fps${p.project.style ? `, style ${p.project.style}` : ''}`;
  const told = r.ok ? describe(r.project) : `has ${r.errors.length} error${r.errors.length > 1 ? 's' : ''}, see check_project`;
  known.set(file, { modified, about: told });
  return told;
}

const day = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace('T', ' ');

export function registerProjectTools(server: McpServer) {
  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description: 'All video projects, the last edited one first: name, length, picture size, last edit and the full path of the .banana file, which is the text file you edit.',
      inputSchema: z.strictObject({ skip: SKIP }),
      annotations: READS,
    },
    ({ skip }) => {
      const all = listProjects();
      if (!all.length) return text(`There are no projects in ${folders.projects} yet. new_project makes one.`);
      const { shown, rest } = part(all, skip, LIST_MAX);
      const lines = shown.map((p) => {
        const file = projectFile(p!.name)!;
        return `${p!.name}: ${about(file)}, edited ${day(p!.modified)}\n  ${file}`;
      });
      return text(`${all.length} projects\n${lines.join('\n')}${rest}`);
    },
  );

  server.registerTool(
    'new_project',
    {
      title: 'New project',
      description:
        'Make an empty project and return the path of its file, which you then edit as text. A short (1080x1920) starts with the files of the short form kit already in its library, so always start shorts with this.',
      inputSchema: z.strictObject({
        name: z.string().min(1).max(100).describe('Any text. The folder gets a name made from it'),
        short: z.boolean().default(false).describe('true: vertical, for Shorts, Reels and TikTok. false: 1920x1080'),
        style: z.string().min(1).optional().describe('The kind of video, from list_styles, such as product-launch'),
      }),
      annotations: ADDS,
    },
    async ({ name, short, style: wanted }) => {
      const style = wanted && readStyle(wanted).name; // before anything is made
      const made = await createProject(name, short ? 'short' : 'long', short ? (dir) => importKit(dir) : undefined, style);
      const file = projectFile(made)!;
      const r = parseProject(fs.readFileSync(file, 'utf8'));
      const kit = r.ok && r.project.library.length ? ` Its library already has: ${r.project.library.map((l) => l.id).join(', ')}.` : '';
      return text(`Made "${made}": ${file}\nEdit this file. Media goes into ${path.join(path.dirname(file), 'media')}.${kit}\n${style ? `It follows the style "${style}". Read that with get_style before you plan the video.` : `It has no style yet. If one of these fits, read it with get_style and put \`style: <its name>\` under \`project:\`. ${listStyles().map((x) => x.name).join(', ')}`}`);
    },
  );

  server.registerTool(
    'check_project',
    {
      title: 'Check a project',
      description:
        'Call this after every edit of a .banana file. It is fast. Returns every problem with its line and how to fix it, or that the file is valid. Library entries written as `{ id: boom, asset: explosion-sfx }` are filled in first, by copying the asset into the project.',
      inputSchema: z.strictObject({ project: PROJECT }),
      annotations: { ...ADDS, idempotentHint: true },
    },
    async ({ project: wanted }) => {
      const { file } = findProject(wanted);
      const { project, errors, warnings, shortForm, copied } = await checkProject(file);
      const list = (title: string, items: string[]) => {
        if (!items.length) return [];
        const more = items.length - PROBLEMS_MAX;
        return [`${title}:`, ...items.slice(0, PROBLEMS_MAX).map((e) => `  ${e}`), ...(more > 0 ? [`  and ${more} more. Fix these first, then check again`] : [])];
      };
      const verdict = project
        ? `${errors.length ? 'The file can be read, but not every asset was found' : 'Valid'}: ${project.tracks.length} tracks, ${project.tracks.reduce((n, t) => n + t.objects.length, 0)} objects, ${s(projectDuration(project))} s`
        : `${errors.length} error${errors.length > 1 ? 's' : ''}. The editor keeps the last version that worked until they are fixed`;
      return text(
        [
          verdict,
          ...(listStyles().some((x) => x.name === project?.project.style) ? [`Style: ${project!.project.style}. Before you show the video, go through the checks at the end of it, see get_style`] : []),
          ...list('Errors', errors),
          ...list('Warnings', warnings),
          ...list('Short form', shortForm),
          ...copied.map((c) => `Copied the asset "${c.asset}" to ${c.file}. Use it with source: ${c.id}`),
        ].join('\n'),
      );
    },
  );

  server.registerTool(
    'timeline',
    {
      title: 'Read the timeline',
      description:
        'What is on the tracks at a moment or in a range, from back to front, with ids, sources, lines in the file and notes, and the words spoken there with the second each begins. Use the words to time pictures. For the whole video, leave out at, from and to.',
      inputSchema: z.strictObject({
        project: PROJECT,
        at: z.number().min(0).optional().describe('One moment, in seconds'),
        from: z.number().min(0).optional().describe('Start of a range, in seconds'),
        to: z.number().min(0).optional().describe('End of the range, in seconds'),
        inside: z.string().optional().describe('The id of a group: list what is in it instead of the tracks'),
      }),
      annotations: READS,
    },
    (args) => text(timeline(findProject(args.project), args)),
  );
}
