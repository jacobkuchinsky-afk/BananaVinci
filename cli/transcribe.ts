// Transcribe a project's speech, with the time of every word.
//
//   npm run transcribe -- <project> [--model small.en] [--force]
//   npm run transcribe -- <project> --captions           also add the words as caption objects
//   npm run transcribe -- <project> --remove-captions    remove those captions again
//
// Writes next to the .banana file:
//   <name>.transcript.yaml          every word with its time on the TIMELINE (read this to edit by speech)
//   <name>.srt                      the same words as subtitles
//   transcripts/<library-id>.json   word times inside each media file (a cache)
// Needs the optional Python tools: npm run setup:python
import path from 'node:path';
import { parseArgs } from 'node:util';
import { serializeProject } from '../src/format/serialize';
import { applyCaptions, buildCaptions, captionOptionsFor, removeCaptions, timelineTranscript } from '../src/format/transcript';
import { writeProject } from '../server/projects';
import { checkEngine, defaultModel, loadSourceTranscripts, transcribeProject, transcriptFiles, writeTimelineTranscript } from '../server/transcribe';
import { findProjectFile, help, main, readProjectFile, show } from './shared';

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: { model: { type: 'string' }, force: { type: 'boolean' }, captions: { type: 'boolean' }, 'remove-captions': { type: 'boolean' } },
});
if (positionals.length !== 1) help(import.meta.url, 2);

main(async () => {
  const file = findProjectFile(positionals[0]);
  const name = path.basename(path.dirname(file));

  if (opts['remove-captions']) {
    const { project } = readProjectFile(file);
    console.log(`Removed ${removeCaptions(project)} captions.`);
    writeProject(name, serializeProject(project));
    writeTimelineTranscript(name, project);
    return;
  }

  const engine = await checkEngine();
  if (!engine.ok) throw new Error(engine.message);
  const model = opts.model ?? defaultModel();
  console.log(`Transcribing "${name}" with ${engine.message}, model ${model}`);
  const done = await transcribeProject(name, { model, force: opts.force }, (p) => {
    if (p.phase !== 'done') process.stdout.write(`\r  [${p.index}/${p.total}] ${p.item}: ${Math.round((p.pct ?? 0) * 100)}%   `);
  });
  console.log(done.length ? `\nTranscribed: ${done.join(', ')}` : 'Everything was already transcribed (use --force to redo it).');

  const { project } = readProjectFile(file);
  const segments = timelineTranscript(project, loadSourceTranscripts(name, project));
  if (opts.captions) {
    const { count, track } = applyCaptions(project, buildCaptions(segments, captionOptionsFor(project)));
    writeProject(name, serializeProject(project));
    writeTimelineTranscript(name, project);
    console.log(`Added ${count} captions on track ${track}.`);
  }
  const files = transcriptFiles(name);
  console.log(`Transcript: ${show(files.yaml)} (${segments.reduce((n, s) => n + s.words.length, 0)} words)\nSubtitles:  ${show(files.srt)}`);
});
