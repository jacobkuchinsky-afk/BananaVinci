import { describe, expect, it } from 'vitest';
import { followPosition, parseScript, scriptWords } from '../src/format/script';

const text = `
title: Babies vs AI
beats:
  - heading: Hook
    say: Babies learn uber-duber fast.
    show: Baby pops in on "babies".
  - say: Funny thing is, my AI learns pretty fast too.
    show: ChatGPT logo next to the baby.
  - say: But it needs about 5,000 tokens a second to keep up.
  - say: And that is where batching comes in.
    show: Batching diagram whooshes in.
`;

describe('script file', () => {
  it('parses beats with defaults', () => {
    const r = parseScript(text);
    if (!r.ok) throw new Error(r.error);
    expect(r.script.title).toBe('Babies vs AI');
    expect(r.script.beats).toHaveLength(4);
    expect(r.script.beats[2].show).toBe('');
    expect(r.script.beats[0].heading).toBe('Hook');
  });

  it('rejects unknown keys', () => {
    const r = parseScript('beats:\n  - say: hi\n    sya: oops\n');
    expect(r.ok).toBe(false);
  });
});

describe('following the voice', () => {
  const r = parseScript(text);
  if (!r.ok) throw new Error(r.error);
  const words = scriptWords(r.script);
  const after = (phrase: string) => {
    const s = words.map((w) => w.norm).join(' ');
    const i = s.indexOf(phrase);
    return s.slice(0, i + phrase.length).split(' ').length;
  };

  it('finds the end of what was heard', () => {
    expect(followPosition(words, 'babies learn uber duber fast', 0)).toBe(after('fast'));
    expect(followPosition(words, 'funny thing is my ai learns', 5)).toBe(after('my ai learns'));
  });

  it('copes with recognizer spelling and numbers', () => {
    // "five thousand" isn't "5000", but the rest of the words still place it
    expect(followPosition(words, 'it needs about five thousand tokens a second', 13)).toBe(after('a second'));
    expect(followPosition(words, 'needs about 5000 tokens a second', 13)).toBe(after('a second'));
    expect(followPosition(words, 'and thats where batching', 20)).toBe(after('batching'));
  });

  it('skips ahead a line, and ignores off-script talk', () => {
    expect(followPosition(words, 'that is where batching comes in', 5)).toBe(words.length);
    expect(followPosition(words, 'hold on let me get some water', 5)).toBe(null);
  });
});
