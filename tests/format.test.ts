import { describe, expect, it } from 'vitest';
import { parseProject } from '../src/format/parse';
import { serializeProject } from '../src/format/serialize';
import { emptyProject } from '../src/format/schema';

const minimal = `
project: { name: Test, width: 1280, height: 720 }
library:
  - { id: banana, file: media/banana.png, kind: image }
tracks:
  - id: V1
    kind: video
    objects:
      - type: image
        source: banana
        start: 1
        duration: 4
      - type: text
        text: Hello
        start: 2
        duration: 3
`;

describe('format', () => {
  it('fills defaults and generates ids for minimal objects', () => {
    const r = parseProject(minimal);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    const [img, txt] = r.project.tracks[0].objects;
    expect(img.id).toBe('banana-1');
    expect(txt.id).toBe('text-1');
    expect(img.type === 'image' && img.transform.scale).toBe(1);
    expect(txt.type === 'text' && txt.size).toBe(96);
    expect(r.project.project.fps).toBe(30);
  });

  it('round-trips parse -> serialize -> parse identically', () => {
    const a = parseProject(minimal);
    if (!a.ok) throw new Error();
    const text = serializeProject(a.project);
    const b = parseProject(text);
    if (!b.ok) throw new Error(JSON.stringify(b.errors));
    expect(b.project).toEqual(a.project);
    expect(serializeProject(b.project)).toBe(text);
    expect(text).toContain('transform: { x: 0, y: 0, scale: 1');
    expect(text.startsWith('# BananaVinci project file')).toBe(true);
  });

  it('serializes an empty project', () => {
    const r = parseProject(serializeProject(emptyProject('X')));
    expect(r.ok).toBe(true);
  });

  it('reports unknown keys with path and line', () => {
    const r = parseProject(minimal.replace('text: Hello', 'text: Hello\n        fontsize: 12'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0].message).toContain('fontsize');
    expect(r.errors[0].path).toBe('tracks[0].objects[1]');
    expect(r.errors[0].line).toBe(15);
  });

  it('reports wrong types', () => {
    const r = parseProject(minimal.replace('start: 2', 'start: soon'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0].path).toBe('tracks[0].objects[1].start');
    expect(r.errors[0].line).toBe(15);
  });

  it('reports YAML syntax errors with a line', () => {
    const r = parseProject('project:\n  name: [oops\n');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0].line).toBeGreaterThan(0);
  });

  it('rejects dangling sources and wrong track kinds', () => {
    const r = parseProject(minimal.replace('source: banana', 'source: nope'));
    expect(r.ok).toBe(false);
    const r2 = parseProject(minimal.replace('kind: video', 'kind: audio'));
    expect(r2.ok).toBe(false);
  });

  it('renames duplicate ids with a warning', () => {
    const r = parseProject(minimal.replace('type: image', 'id: a\n        type: image').replace('type: text', 'id: a\n        type: text'));
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.project.tracks[0].objects[1].id).toBe('text-1');
    expect(r.warnings.length).toBe(1);
  });
});

describe('fade curves', () => {
  it('equal-power fades follow a quarter sine and keep a crossfade at constant power', async () => {
    const { fadeFactor } = await import('../src/format/values');
    // linear stays linear
    expect(fadeFactor(0.25, 10, 1, 0)).toBeCloseTo(0.25);
    expect(fadeFactor(0.25, 10, 1, 0, 'linear')).toBeCloseTo(0.25);
    // equal power: sin(x * pi / 2)
    expect(fadeFactor(0.5, 10, 1, 0, 'equalPower')).toBeCloseTo(Math.SQRT1_2);
    expect(fadeFactor(9.5, 10, 0, 1, 'equalPower')).toBeCloseTo(Math.SQRT1_2);
    expect(fadeFactor(5, 10, 1, 1, 'equalPower')).toBe(1);
    // an outgoing and an incoming clip crossfading over 1 s: power (g1² + g2²) stays 1 the whole way
    for (const x of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const out = fadeFactor(9 + x, 10, 0, 1, 'equalPower');
      const inn = fadeFactor(x, 10, 1, 0, 'equalPower');
      expect(out * out + inn * inn).toBeCloseTo(1, 5);
    }
  });

  it('round-trips fadeCurve and leaves it out when linear', () => {
    const text = `
project: { name: T }
library:
  - { id: s, file: media/s.wav, kind: audio, duration: 10 }
tracks:
  - id: A1
    kind: audio
    objects:
      - { id: a, type: audio, source: s, start: 0, duration: 5, fadeOut: 1, fadeCurve: equalPower }
      - { id: b, type: audio, source: s, start: 5, duration: 5, fadeIn: 1 }
`;
    const r = parseProject(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const out = serializeProject(r.project);
    expect(out).toContain('fadeCurve: equalPower');
    expect(out.match(/fadeCurve/g)?.length).toBe(1); // the linear clip doesn't get one
    const again = parseProject(out);
    expect(again.ok && again.project.tracks[0].objects[0]).toMatchObject({ fadeCurve: 'equalPower' });
  });
});

describe('export volume expression', () => {
  it('never divides by a zero-width piece (that made ffmpeg silence keyframed clips)', async () => {
    const { volumeFilter } = await import('../server/export/audioGraph');
    const L = { type: 'linear' };
    const vol = { keyframes: [ { t: 0, v: 1, ease: L }, { t: 42.8733, v: 1, ease: L }, { t: 43.4733, v: 0.7, ease: L } ] } as any;
    for (const [skip, len] of [[32.0333, 12.24], [0, 44.2733], [5, 3.3333], [0, 0.07], [1, 10.1]]) {
      const f = volumeFilter(vol, skip, len);
      expect(f).not.toMatch(/\/0\.0000\b/);
      expect(f).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe('font files', () => {
  it('accepts a font in the library and a text object using it', () => {
    const text = `
project: { name: T }
library:
  - { id: marker-hand, file: media/marker-hand.ttf, kind: font }
tracks:
  - id: V1
    kind: video
    objects:
      - { id: t1, type: text, start: 0, duration: 2, text: hello there, font: "marker-hand, sans-serif" }
`;
    const r = parseProject(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.library[0].kind).toBe('font');
    expect(serializeProject(r.project)).toContain('kind: font');
  });

  it('quotes family names only when they are not plain identifiers', async () => {
    const { fontFamily } = await import('../src/format/fonts');
    expect(fontFamily('marker-hand')).toBe('marker-hand');
    expect(fontFamily('9lives')).toBe('"9lives"');
    expect(fontFamily('my font')).toBe('"my font"');
  });

  it('lists font files as supported imports', async () => {
    const { SUPPORTED, FONT } = await import('../src/format/mediaTypes');
    for (const ext of ['.ttf', '.otf', '.woff', '.woff2']) expect(FONT).toContain(ext);
    expect(SUPPORTED).toContain('.ttf');
  });
});
