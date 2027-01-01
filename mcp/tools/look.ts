import type { McpServer } from '@modelcontextprotocol/server';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod/v4';
import { READS, s } from '../answers';
import { withKeptPage } from '../editor';
import { drawStills, projectDuration } from '../editorCode';
import { findProject, readProject } from '../projects';
import { PROJECT } from './projects';

/** An AI sees no more than this, and base64 makes a picture a third bigger. The answer has to stay under 1 MB. */
const MAX_SIDE = 1568;
const MAX_BYTES = 700_000;
const MOMENTS = 20;

export function registerLook(server: McpServer) {
  server.registerTool(
    'look',
    {
      title: 'Look at the picture',
      description:
        'The finished picture at one or several moments, drawn exactly as the export draws it. Several become one sheet with the time above each picture. Look after every change that can be seen, and use zoom for small things.',
      inputSchema: z.strictObject({
        project: PROJECT,
        at: z
          .union([z.number(), z.array(z.number()).min(1).max(MOMENTS)])
          .describe(`Seconds on the timeline: 12.5, or up to ${MOMENTS} moments such as [1, 1.2, 1.4] to see a movement. Fewer are larger`),
        zoom: z
          .strictObject({
            x: z.number().default(0).describe('Pixels from the center of the picture, as in the file'),
            y: z.number().default(0).describe('Pixels from the center, down is positive'),
            times: z.number().min(1).max(20).default(3).describe('How much larger'),
          })
          .optional()
          .describe('Show only the part around a point, larger'),
      }),
      annotations: READS,
    },
    async ({ project: wanted, at, zoom }) => {
      const { name, dir, file } = findProject(wanted);
      const { project } = readProject(file);
      const { fps } = project.project;
      const length = projectDuration(project);
      const last = Math.max(0, Math.ceil(length * fps - 1e-6) - 1);
      const times = [at].flat().map((t) => {
        if (t < 0 || t > length + 1e-6) throw new Error(`${s(t)} s isn't in the video: ${name} goes from 0 to ${s(length)} s.`);
        return Math.min(Math.floor(t * fps + 1e-6), last) / fps; // the frame that an export has there
      });
      const missing = project.library.filter((l) => !fs.existsSync(path.join(dir, l.file)));
      const still = await withKeptPage(name, project, (page) => drawStills(page, project, { times, zoom, maxSide: MAX_SIDE, maxBytes: MAX_BYTES, missing: missing.map((l) => l.id) }));

      const notes = [
        `${name} at ${times.map(s).join(', ')} s${zoom ? `, ${s(zoom.times)}x larger around x ${s(zoom.x)}, y ${s(zoom.y)}` : ''}. ${still.width}x${still.height} pixels.`,
        ...(missing.length ? [`Not in the picture, because the file is missing: ${missing.slice(0, 10).map((l) => `${l.id} (${l.file})`).join(', ')}`] : []),
        ...(still.unreadable.length ? [`Not in the picture, because the browser can't read the video: ${still.unreadable.join(', ')}`] : []),
      ];
      return {
        content: [
          { type: 'image', data: still.jpeg, mimeType: 'image/jpeg' },
          { type: 'text', text: notes.join('\n') },
        ],
      };
    },
  );
}
