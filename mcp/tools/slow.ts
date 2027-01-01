import type { McpServer } from '@modelcontextprotocol/server';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod/v4';
import { ADDS, facts, s } from '../answers';
import { withPage } from '../editor';
import { cancelExport, checkEngine, probe, projectDuration, runExport, speechItems, transcribeProject, transcriptFiles } from '../editorCode';
import { allJobs, findJob, startJob } from '../jobs';
import { findOwnProject, findProject, readProject } from '../projects';
import { PROJECT } from './projects';

const FOLLOW = 'Call job with this id and wait_seconds: 50 until it is done.';

export function registerSlowTools(server: McpServer) {
  server.registerTool(
    'transcribe',
    {
      title: 'Speech to text',
      description:
        'Find every spoken word in a project and its time. Only works through sound that is new since the last time. Answers at once with a job. Afterwards timeline shows the words, and the transcript file has all of them, in timeline seconds.',
      inputSchema: z.strictObject({
        project: PROJECT,
        sources: z.array(z.string()).optional().describe('Only these library ids. Default: everything that has sound'),
        again: z.boolean().default(false).describe('Also do what was transcribed before'),
      }),
      annotations: { ...ADDS, idempotentHint: true },
    },
    async ({ project: wanted, sources, again }) => {
      const { name, file } = findOwnProject(wanted);
      const talks = speechItems(readProject(file).project).map((l) => l.id);
      const unknown = sources?.filter((id) => !talks.includes(id)) ?? [];
      if (unknown.length) throw new Error(`No sound in the library with the id ${unknown.join(', ')}. There is ${talks.join(', ') || 'none at all'}.`);
      if (!talks.length) throw new Error(`Nothing in the library of ${name} has sound. Record or bring_in a voice first.`);
      const engine = await checkEngine();
      if (!engine.ok) throw new Error(engine.message);

      const transcript = transcriptFiles(name).yaml;
      const job = startJob('transcribe', name, async (progress, signal) => {
        const done = await transcribeProject(name, { ids: sources, force: again, signal }, (p) => {
          if (p.phase === 'preparing' || p.phase === 'transcribing') progress({ done: (p.index! - 1 + (p.pct ?? 0)) / p.total!, step: `${p.item}, ${p.index} of ${p.total}` });
        });
        return { transcribed: done, ...(done.length ? {} : { note: 'Everything was transcribed already. again: true does it once more.' }), transcript_exists: fs.existsSync(transcript) };
      });
      return facts({ ...job.report(), transcript, next: FOLLOW });
    },
  );

  server.registerTool(
    'export',
    {
      title: 'Export a video',
      description: 'Export a project, or a part of it, to an MP4 with sound, as its file is now. Answers at once with a job. Look at the moments you changed first: that is much faster than an export.',
      inputSchema: z.strictObject({
        project: PROJECT,
        from: z.number().min(0).optional().describe('Seconds. Default: the start'),
        to: z.number().min(0).optional().describe('Seconds. Default: the end'),
        draft: z.boolean().default(false).describe('true: half the size and lower quality, to check movement and sound. false: full size'),
        file_name: z.string().min(1).max(80).optional().describe("Without an ending. Default: the project's name"),
      }),
      annotations: ADDS,
    },
    ({ project: wanted, from = 0, to, draft, file_name }) => {
      const { name, dir, file } = findProject(wanted);
      const { project } = readProject(file);
      const length = projectDuration(project);
      const until = Math.min(to ?? length, length);
      if (until <= from) throw new Error(`There is nothing to export from ${s(from)} to ${s(until)} s: ${name} is ${s(length)} s long.`);
      const options = { start: from, end: until, scale: draft ? 0.5 : 1, crf: draft ? 24 : 18, fileName: file_name ?? `${project.project.name}${draft ? ' draft' : ''}` };

      const job = startJob('export', name, (progress, signal) =>
        withPage(name, async (page) => {
          const stop = () => void cancelExport(page).catch(() => {});
          signal.addEventListener('abort', stop, { once: true });
          signal.throwIfAborted();
          const made = await runExport(page, project, options, (p) => progress({ done: p.status === 'rendering' ? p.frame / p.total : p.status === 'preparing' ? 0 : 1, step: STEPS[p.status] ?? p.status }));
          const full = path.join(dir, made);
          const { width, height, duration } = await probe(full);
          return { file: full, seconds: duration, size: `${width}x${height}`, megabytes: Number((fs.statSync(full).size / 1e6).toFixed(1)) };
        }),
      );
      return facts({ ...job.report(), exports: `${s(from)} to ${s(until)} s of ${name}`, next: FOLLOW });
    },
  );

  server.registerTool(
    'job',
    {
      title: 'Follow or cancel a job',
      description:
        'How far an export or a transcription is: its state, percent and seconds left, and the result when it is done. To wait, set wait_seconds to 50, and call again if it is not done. Without an id it lists all jobs.',
      inputSchema: z.strictObject({
        id: z.string().optional().describe('From export or transcribe'),
        wait_seconds: z.number().min(0).max(50).default(0).describe('Answer when the job ends, or after this long'),
        cancel: z.boolean().default(false).describe('Stop the job'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, wait_seconds, cancel }, ctx) => {
      if (id === undefined) return facts({ jobs: allJobs().map((j) => j.report()) });
      const job = findJob(id);
      if (!job) throw new Error(`There is no job "${id}". ${allJobs().length ? `There are ${allJobs().map((j) => j.id).join(', ')}.` : 'Jobs are forgotten when this server restarts. Start it again.'}`);
      if (cancel) job.cancel();
      await until(job.finished, cancel ? 20 : wait_seconds, ctx.mcpReq.signal);
      return facts(job.report());
    },
  );
}

const STEPS: Record<string, string> = { preparing: 'getting the media ready', rendering: 'drawing the frames', encoding: 'finishing the file' };

function until(finished: Promise<void>, seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const late = setTimeout(resolve, seconds * 1000);
    signal.addEventListener('abort', () => resolve(), { once: true });
    void finished.then(resolve).finally(() => clearTimeout(late));
  });
}
