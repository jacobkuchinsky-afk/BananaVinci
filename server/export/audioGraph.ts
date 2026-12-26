// The sound of an export: one ffmpeg filter graph that trims, fades and mixes every audible object.
import path from 'node:path';
import { playedMedia } from '../../src/format/groups';
import type { Animatable, Project } from '../../src/format/schema';
import { isAnimated, valueAt } from '../../src/format/values';
import type { ExportSettings } from '../../src/shared/protocol';

function atempoChain(speed: number): string[] {
  const out: string[] = [];
  let s = speed;
  while (s > 2) (out.push('atempo=2'), (s /= 2));
  while (s < 0.5) (out.push('atempo=0.5'), (s /= 0.5));
  if (Math.abs(s - 1) > 1e-6) out.push(`atempo=${s.toFixed(6)}`);
  return out;
}

/** Seconds as ffmpeg options take them. */
export const seconds = (n: number) => Math.max(0, n).toFixed(4);

/**
 * ffmpeg volume filter. Keyframed volume becomes a piecewise-linear expression sampled from the
 * curve (so easing/overshoot is kept). `t` inside the filter = seconds since this clip started playing.
 */
export function volumeFilter(v: Animatable, skip: number, len: number): string {
  if (!isAnimated(v)) return `volume=${Math.max(0, v).toFixed(4)}`;
  // Sample on an exact grid. (Adding `step` up repeatedly drifted, leaving a ~1e-8 s last piece whose width printed as
  // 0.0000: its 0/0 made the whole expression NaN, and ffmpeg then silences the clip.)
  const n = Math.max(1, Math.ceil(len / Math.max(1 / 20, len / 200)));
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = (len * i) / n;
    pts.push([t, Math.max(0, valueAt(v, skip + t))]);
  }
  const terms = [`${pts[0][1].toFixed(4)}*lt(t,0)`];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ta, va] = pts[i];
    const [tb, vb] = pts[i + 1];
    if (tb - ta < 1e-4) continue; // would print as a zero width
    terms.push(`gte(t,${ta.toFixed(4)})*lt(t,${tb.toFixed(4)})*(${va.toFixed(4)}+${(vb - va).toFixed(4)}*(t-${ta.toFixed(4)})/${(tb - ta).toFixed(4)})`);
  }
  const lastPt = pts[pts.length - 1];
  terms.push(`${lastPt[1].toFixed(4)}*gte(t,${lastPt[0].toFixed(4)})`);
  // ffmpeg's expression parser has a recursion limit, so sum the pieces as a balanced tree (depth ≈ log2 n).
  const tree = (a: string[]): string => (a.length === 1 ? a[0] : `(${tree(a.slice(0, a.length >> 1))}+${tree(a.slice(a.length >> 1))})`);
  // ffmpeg also evaluates once at startup with t = NAN; answer with the first value then
  return `volume='if(isnan(t),${pts[0][1].toFixed(4)},${tree(terms)})':eval=frame`;
}

/**
 * ffmpeg inputs + filter graph for every audible object inside [start, end), including the sounds inside groups.
 * Each media file is opened once and split for every clip that uses it, so a group with hundreds of pops doesn't turn
 * into hundreds of inputs (or a command line longer than Windows allows; the graph itself goes to a script file).
 */
export function buildAudioGraph(project: Project, dir: string, range: Pick<ExportSettings, 'start' | 'end'>, firstInput: number) {
  const anySolo = project.tracks.some((t) => t.kind === 'audio' && t.solo);
  const uses = new Map<string, string[]>(); // file -> filter chains (each starts from its own split of that file)

  for (const { obj: o, track, gain } of playedMedia(project)) {
    if (track.kind === 'audio' && (track.muted || (anySolo && !track.solo))) continue;
    if (!o.enabled) continue;
    if (o.type === 'video' && o.muted) continue;
    const lib = project.library.find((l) => l.id === o.source);
    if (!lib || (lib.kind === 'video' && lib.hasAudio === false)) continue;
    const vol = valueAt(o.volume, 0);
    if ((!isAnimated(o.volume) && vol <= 0) || gain <= 0) continue;
    const clipStart = Math.max(o.start, range.start);
    const clipEnd = Math.min(o.start + o.duration, range.end);
    if (clipEnd <= clipStart + 1e-4) continue;
    const skip = clipStart - o.start; // timeline seconds cut off at the front
    const len = clipEnd - clipStart; // timeline seconds that play
    const from = o.in + skip * o.speed;
    const fl: string[] = [`atrim=start=${seconds(from)}:duration=${seconds(len * o.speed)}`, 'asetpts=PTS-STARTPTS', ...atempoChain(o.speed), volumeFilter(o.volume, skip, len)];
    if (gain !== 1) fl.push(`volume=${gain.toFixed(4)}`);
    const curve = o.fadeCurve === 'equalPower' ? 'qsin' : 'tri';
    if (o.fadeIn > skip) fl.push(`afade=t=in:st=0:d=${seconds(o.fadeIn - skip)}:curve=${curve}`);
    const tailCut = o.start + o.duration - clipEnd;
    if (o.fadeOut > tailCut) {
      const d = Math.min(o.fadeOut - tailCut, len);
      fl.push(`afade=t=out:st=${seconds(len - d)}:d=${seconds(d)}:curve=${curve}`);
    }
    fl.push(`adelay=${Math.round((clipStart - range.start) * 1000)}:all=1`);
    const file = path.join(dir, lib.file);
    if (!uses.has(file)) uses.set(file, []);
    uses.get(file)!.push(fl.join(','));
  }
  if (!uses.size) return null;

  const inputs: string[] = [];
  const chains: string[] = [];
  const labels: string[] = [];
  let idx = firstInput;
  let n = 0;
  for (const [file, list] of uses) {
    inputs.push('-i', file);
    const outs = list.map((_, i) => `[s${idx}_${i}]`);
    chains.push(list.length === 1 ? `[${idx}:a]anull${outs[0]}` : `[${idx}:a]asplit=${list.length}${outs.join('')}`);
    list.forEach((chain, i) => {
      chains.push(`${outs[i]}${chain}[a${n}]`);
      labels.push(`[a${n}]`);
      n++;
    });
    idx++;
  }
  // Everything is mixed over a silent bed of exactly the export's length. (An endless apad + atrim at the end hangs
  // ffmpeg 8 once an asplit is in the graph.)
  const total = seconds(range.end - range.start);
  const bed = `anullsrc=r=48000:cl=stereo,atrim=0:${total}[bed]`;
  const mix = `[bed]${labels.join('')}amix=inputs=${labels.length + 1}:normalize=0:duration=first[aout]`;
  return { inputs, filter: [bed, ...chains, mix].join(';\n') };
}
