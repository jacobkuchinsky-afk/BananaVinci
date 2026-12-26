import { describe, expect, it } from 'vitest';
import { effectsToFilter } from '../src/engine/compositor';
import { mergeRanges } from '../src/engine/export/clipSources';
import { COMMANDS, keyOf } from '../src/ui/commands';
import { curveRange, curveScale, gridLines } from '../src/ui/Graph/curveMath';
import { calculate } from '../src/ui/Inspector/calculate';

describe('keyboard shortcuts', () => {
  const press = (key: string, code: string, held: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) =>
    keyOf({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held });

  it('no two commands share a key', () => {
    const keys = Object.values(COMMANDS).flatMap((c) => c.keys ?? []);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  it('names keys the way the commands write them', () => {
    expect(press('z', 'KeyZ', { ctrlKey: true })).toBe('Ctrl+Z');
    expect(press('Z', 'KeyZ', { metaKey: true, shiftKey: true })).toBe('Ctrl+Shift+Z');
    expect(press('≈', 'KeyX', { altKey: true })).toBe('Alt+X'); // a Mac keyboard
    expect(press('!', 'Digit1', { shiftKey: true })).toBe('Shift+1');
    expect(press('?', 'Slash', { shiftKey: true })).toBe('?');
    expect(press(' ', 'Space')).toBe('Space');
  });
});

describe('calculate', () => {
  it.each([
    ['1920/2', 960],
    ['(2 + 0.5) * 3', 7.5],
    ['10-4-3', 3],
    ['-5+2', -3],
    ['.5', 0.5],
  ])('%s = %d', (text, value) => expect(calculate(text)).toBe(value));

  it.each(['', 'abc', '2+', '(1', 'alert(1)'])('"%s" is not a sum', (text) => expect(calculate(text)).toBeNaN());
});

describe('the curve view', () => {
  const prop = { path: 'transform.x', label: 'X', step: 1 };

  it('converts between pixels and values both ways', () => {
    const scale = curveScale({ t0: 0, t1: 4, v0: -10, v1: 10 }, 800, 300);
    expect(scale.time(scale.x(1.5))).toBeCloseTo(1.5);
    expect(scale.value(scale.y(7))).toBeCloseTo(7);
  });

  it('leaves room around the curve, also when it is flat', () => {
    const { v0, v1 } = curveRange(0, 2, prop);
    expect(v0).toBeLessThan(0);
    expect(v1).toBeGreaterThan(0);
  });

  it('puts grid lines on round numbers', () => {
    expect(gridLines(0, 10, 5)).toEqual({ step: 2, at: [0, 2, 4, 6, 8, 10] });
  });
});

it('effects become one canvas filter, without the ones that are off', () => {
  expect(effectsToFilter([])).toBe('none');
  const blur = { type: 'blur' as const, amount: 4, enabled: true };
  expect(effectsToFilter([blur], 2)).toBe('blur(8px)');
  expect(effectsToFilter([{ ...blur, enabled: false }])).toBe('none');
});

it('stretches of a long video that nearly touch are copied once', () => {
  const use = (clip: string, from: number, to: number) => ({ clip, file: 'media/film.mp4', range: [from, to] as [number, number] });
  expect(mergeRanges([use('c', 100, 101), use('a', 10, 12), use('b', 13, 14)])).toEqual({ 'media/film.mp4': [[9.75, 14.25], [99.75, 101.25]] });
});
