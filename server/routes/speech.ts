// Speech-to-text: /api/stt/status, and the transcripts of a project.
import { Router } from 'express';
import { parseProject } from '../../src/format/parse';
import type { ServerMessage } from '../../src/shared/protocol';
import { HttpError, handle } from '../http';
import { readProject } from '../projects';
import { cachedModels, checkEngine, defaultModel, loadSourceTranscripts, transcribeProject, transcriptFiles } from '../transcribe';

export const sttRoutes = Router();
sttRoutes.get('/status', handle(async () => ({ engine: await checkEngine(), models: cachedModels(), defaultModel: defaultModel() })));

export function transcriptRoutes(broadcast: (msg: ServerMessage) => void) {
  const routes = Router();
  const running = new Set<string>();

  routes.get(
    '/:project/transcripts',
    handle((req) => {
      const name = req.params.project;
      const parsed = parseProject(readProject(name)?.text ?? '');
      return parsed.ok ? { sources: loadSourceTranscripts(name, parsed.project), files: transcriptFiles(name) } : { sources: {} };
    }),
  );

  /** Answers at once. Progress and the result arrive over the socket. */
  routes.post(
    '/:project/transcribe',
    handle((req) => {
      const project = req.params.project;
      if (running.has(project)) throw new HttpError(409, 'A transcription is already running for this project');
      running.add(project);
      transcribeProject(project, { model: req.body?.model, force: !!req.body?.force }, (p) => broadcast({ type: 'stt-progress', project, ...p }))
        .then((transcribed) => broadcast({ type: 'stt-done', project, transcribed }))
        .catch((e) => broadcast({ type: 'stt-error', project, message: String(e?.message ?? e) }))
        .finally(() => running.delete(project));
      return { started: true };
    }),
  );
  return routes;
}
