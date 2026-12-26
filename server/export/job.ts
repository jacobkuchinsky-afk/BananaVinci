// One MP4 export. The browser draws every frame with the same compositor as the preview and sends it here. ffmpeg
// encodes the frames (or copies them, when the browser encoded them itself) and mixes in the sound.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Project } from '../../src/format/schema';
import type { ExportSettings, ServerMessage } from '../../src/shared/protocol';
import { ffmpegVersion } from '../ffmpeg';
import { withKnownAudio } from '../media';
import { posix } from '../paths';
import { projectDir, slugify } from '../projects';
import { buildAudioGraph, seconds } from './audioGraph';

export class ExportJob {
  private stderr = '';
  private frames = 0;

  private constructor(
    private proc: ChildProcessWithoutNullStreams,
    private send: (msg: ServerMessage) => void,
  ) {
    proc.stderr.on('data', (d) => (this.stderr = (this.stderr + d).slice(-2000)));
    proc.stdin.on('error', () => {}); // ffmpeg quit early: 'close' reports why
  }

  /** Start ffmpeg. Progress, the result and errors are reported through `send`. */
  static async start(projectName: string, project: Project, s: ExportSettings, send: (msg: ServerMessage) => void): Promise<ExportJob> {
    const dir = projectDir(projectName);
    fs.mkdirSync(path.join(dir, 'renders'), { recursive: true });
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const file = path.join(dir, 'renders', `${slugify(s.fileName || project.project.name)}-${stamp}.mp4`);
    const graphFile = file.replace(/\.mp4$/, '.filtergraph.txt');

    const proc = spawn('ffmpeg', await exportArgs(await withKnownAudio(project, dir), dir, s, graphFile, file));
    const job = new ExportJob(proc, send);
    proc.on('error', (e) => send({ type: 'export-error', message: e.message }));
    proc.on('close', (code) => {
      fs.rmSync(graphFile, { force: true });
      if (code === 0) return send({ type: 'export-done', project: projectName, file: posix(path.relative(dir, file)) });
      fs.rmSync(file, { force: true }); // cancelled or failed: what was written so far doesn't play
      if (code !== null) send({ type: 'export-error', message: job.stderr || `ffmpeg exited with ${code}` });
    });
    return job;
  }

  /** Write one frame. The reply comes once ffmpeg has room for more, so the browser can wait for it. */
  frame(data: Buffer) {
    const frame = ++this.frames;
    const accepted = () => this.send({ type: 'export-ack', frame });
    if (this.proc.stdin.write(data)) accepted();
    else this.proc.stdin.once('drain', accepted);
  }

  finish() {
    this.proc.stdin.end();
  }

  cancel() {
    this.proc.kill('SIGKILL');
  }
}

async function exportArgs(project: Project, dir: string, s: ExportSettings, graphFile: string, out: string): Promise<string[]> {
  const h264 = s.video === 'h264';
  const args = ['-y', '-v', 'error', '-framerate', String(s.fps)];
  if (h264) args.push('-f', 'h264', '-i', 'pipe:0');
  else args.push('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${s.width}x${s.height}`, '-i', 'pipe:0');

  const toYuv = `scale=${s.width}:${s.height}:flags=lanczos,format=yuv420p`;
  const audio = buildAudioGraph(project, dir, s, 1);
  if (audio) {
    // The graph has a chain for every sound, which can be too long for a command line, so it goes in a file.
    fs.writeFileSync(graphFile, h264 ? audio.filter : `[0:v]${toYuv}[vout];\n${audio.filter}`);
    const version = await ffmpegVersion();
    const fromFile = version !== null && version < 7 ? '-filter_complex_script' : '-/filter_complex'; // renamed in ffmpeg 7
    args.push(...audio.inputs, fromFile, graphFile, '-map', h264 ? '0:v' : '[vout]', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k');
  } else if (!h264) args.push('-vf', toYuv);

  // Raw H.264 carries no timestamps, and ffmpeg guesses wrong after the first second or two. The browser sends the frames
  // in order and without B-frames, so frame N belongs at N / fps.
  if (h264) args.push('-c:v', 'copy', '-bsf:v', `setts=ts=N/(${s.fps}*TB):duration=1/(${s.fps}*TB)`);
  else args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', String(s.crf), '-r', String(s.fps));
  args.push('-t', seconds(s.end - s.start), '-movflags', '+faststart', out);
  return args;
}
