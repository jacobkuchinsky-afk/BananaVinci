import { describe, expect, it } from 'vitest';
import { parseProject } from '../src/format/parse';
import { emptyProject } from '../src/format/schema';
import { SHORT_FORM_SAFE_AREA, SHORT_FORM_UI_ZONES, shortFormWarnings } from '../src/format/shortForm';
import { applyCaptions, buildCaptions, captionOptionsFor, timelineTranscript, wrapCaption, type SourceTranscript } from '../src/format/transcript';

const parse = (yaml: string) => {
  const r = parseProject(yaml);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.project;
};

const vertical = (objects: string, size = 'width: 1080, height: 1920') =>
  parse(`
project: { ${size} }
library: [ { id: talk, file: media/talk.wav, kind: audio, duration: 300 }, { id: pic, file: media/pic.png, kind: image } ]
tracks:
  - { id: V1, kind: video, objects: [ { type: image, source: pic, start: 0, duration: 5 } ] }
  - { id: A1, kind: audio, objects: ${objects} }
`);

describe('short form checks', () => {
  it('a new short project is 1080×1920 and passes', () => {
    const p = emptyProject('x', 'short');
    expect([p.project.width, p.project.height]).toEqual([1080, 1920]);
    expect(shortFormWarnings(vertical('[ { type: audio, source: talk, start: 0, duration: 30 } ]'))).toEqual([]);
  });

  it('flags a vertical video over 3 minutes, a non-9:16 canvas and an empty first frame', () => {
    expect(shortFormWarnings(vertical('[ { type: audio, source: talk, start: 0, duration: 181 } ]'))[0]).toMatch(/180 s/);
    expect(shortFormWarnings(vertical('[]', 'width: 1080, height: 1350')).join()).toMatch(/not 9:16/);
    const late = parse(`
project: { width: 1080, height: 1920 }
library: [ { id: pic, file: media/pic.png, kind: image } ]
tracks: [ { id: V1, kind: video, objects: [ { type: image, source: pic, start: 1, duration: 5 } ] } ]
`);
    expect(shortFormWarnings(late).join()).toMatch(/first frame/);
  });

  it('never checks landscape projects', () => {
    expect(shortFormWarnings(emptyProject('x', 'long'))).toEqual([]);
  });

  it('the safe area touches no UI zone', () => {
    const a = SHORT_FORM_SAFE_AREA;
    for (const z of SHORT_FORM_UI_ZONES) {
      const overlap = a.x < z.x + z.w && z.x < a.x + a.w && a.y < z.y + z.h && z.y < a.y + a.h;
      expect(overlap, z.name).toBe(false);
    }
  });
});

describe('vertical captions', () => {
  const words = 'So basically babies learn by just hearing their parents talk all day long.'.split(' ');
  const src: SourceTranscript = {
    source: 'talk',
    file: 'media/talk.wav',
    fileSize: 1,
    fileMtime: 1,
    engine: 'test',
    model: 'test',
    language: 'en',
    duration: 300,
    createdAt: '',
    segments: [{ start: 0, end: 6, text: '', words: words.map((word, i) => ({ start: i * 0.4, end: i * 0.4 + 0.35, word })) }],
  };

  it('come in short chunks that fit the safe area, above the title zone, popping in', () => {
    const p = vertical('[ { id: c, type: audio, source: talk, start: 0, duration: 30 } ]');
    const caps = buildCaptions(timelineTranscript(p, { talk: src }), captionOptionsFor(p));
    expect(caps.length).toBeGreaterThanOrEqual(5);
    applyCaptions(p, caps);
    const objs = p.tracks.find((t) => t.name === 'Captions')!.objects;
    for (const o of objs) {
      if (o.type !== 'text') throw new Error('not text');
      for (const line of o.text.split('\n')) expect(line.length, o.text).toBeLessThanOrEqual(16);
      const y = 1920 / 2 + (o.transform.y as number);
      expect(y).toBeGreaterThan(SHORT_FORM_SAFE_AREA.y);
      expect(y + (o.size as number) * 2).toBeLessThan(SHORT_FORM_SAFE_AREA.y + SHORT_FORM_SAFE_AREA.h);
      expect(typeof o.transform.scale).toBe('object'); // pop-in keyframes
    }
  });

  it('wraps at the space nearest the middle', () => {
    expect(wrapCaption('hearing their parents', 16)).toBe('hearing their\nparents');
    expect(wrapCaption('short one', 16)).toBe('short one');
  });
});
