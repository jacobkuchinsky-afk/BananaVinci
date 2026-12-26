// The script plan of a video: projects/<name>/<name>.script.yaml.
// A list of beats, each with what is said (`say`) and what is on screen meanwhile (`show`). The editor shows it in the
// Script tab and as a teleprompter that follows the speaker's voice.
import { z } from 'zod';
import { describeIssue, openYaml } from './yamlDoc';

export const BeatSchema = z
  .object({
    say: z.string().default(''),
    show: z.string().default(''),
    heading: z.string().optional(), // starts a new part of the video ("Hook", "Payoff")
  })
  .strict();

export const ScriptSchema = z
  .object({
    title: z.string().default(''),
    beats: z.array(BeatSchema).default([]),
  })
  .strict();

export type Beat = z.infer<typeof BeatSchema>;
export type Script = z.infer<typeof ScriptSchema>;

export type ScriptParse = { ok: true; script: Script } | { ok: false; error: string };

export function parseScript(text: string): ScriptParse {
  const opened = openYaml(text);
  const r = opened.ok ? opened.doc.validate(ScriptSchema) : opened;
  return r.ok ? { ok: true, script: r.value } : { ok: false, error: r.errors.map(describeIssue).join('\n') };
}

// ----------------------------------------------------------------------------- following the voice

/** One spoken word of the script, in reading order. */
export interface ScriptWord {
  text: string; // as written
  norm: string; // lowercase, letters and digits only (for matching)
  beat: number;
}

const NUMBER_WORDS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', twenty: '20', thirty: '30', forty: '40', fifty: '50', hundred: '100', thousand: '1000',
};

export function normWord(w: string): string {
  const n = w.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '');
  return NUMBER_WORDS[n] ?? n;
}

/** Split text into words for matching ("5,000" stays one word, "uber-duber" becomes two). */
export function splitWords(text: string): string[] {
  return text
    .replace(/(\d),(\d)/g, '$1$2')
    .split(/[\s\-–—/]+/)
    .filter((w) => normWord(w));
}

export function scriptWords(script: Script): ScriptWord[] {
  const out: ScriptWord[] = [];
  script.beats.forEach((b, beat) => {
    for (const w of splitWords(b.say)) out.push({ text: w, norm: normWord(w), beat });
  });
  return out;
}

/** Two words match when equal, or close enough for a recognizer's spelling ("colour"/"color", "gonna"/"going"). */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  if (a.startsWith(b) || b.startsWith(a)) return true;
  // one edit apart
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/**
 * Where in the script the speaker is, given what was just heard (the last few seconds, recognized).
 * Returns the index of the script word after the last one heard, or null when the heard words don't
 * match the script well enough (talking off-script, noise). `pos` is the current position: the search
 * looks a little behind it (re-reading a line) and a long way ahead (skipping a line).
 */
export function followPosition(words: ScriptWord[], heard: string, pos: number, opts = { behind: 12, ahead: 80 }): number | null {
  const h = splitWords(heard).map(normWord).filter(Boolean).slice(-8);
  if (!h.length || !words.length) return null;
  const from = Math.max(1, pos - opts.behind);
  const to = Math.min(words.length, pos + opts.ahead);
  let best: { end: number; score: number } | null = null;
  for (let end = from; end <= to; end++) {
    // align the heard words backwards against the script ending at `end` (LCS on a short window)
    const span = words.slice(Math.max(0, end - h.length - 3), end).map((w) => w.norm);
    const dp: number[][] = Array.from({ length: h.length + 1 }, () => new Array(span.length + 1).fill(0));
    for (let i = 1; i <= h.length; i++)
      for (let j = 1; j <= span.length; j++) dp[i][j] = same(h[i - 1], span[j - 1]) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    let score = dp[h.length][span.length];
    // the newest heard word should be the script word just before `end`
    if (same(h[h.length - 1], words[end - 1].norm)) score += 0.5;
    // prefer staying close to where we are, then moving forward over moving back
    score -= Math.abs(end - pos) * 0.004 + (end < pos ? 0.3 : 0);
    if (!best || score > best.score) best = { end, score };
  }
  if (!best) return null;
  const needed = Math.min(3, h.length);
  return best.score >= needed - 0.2 ? best.end : null;
}
