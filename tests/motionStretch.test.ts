import { describe, expect, it } from 'vitest';
import { pathValueAt, samplesToPath } from '../src/format/recording';
import { MotionPathSchema } from '../src/format/schema';

describe('recorded stretch (scaleX / scaleY)', () => {
  it('is kept in a motion path and played back', () => {
    const path = samplesToPath([
      { t: 0, v: { scaleX: 1, scaleY: 1 } },
      { t: 0.5, v: { scaleX: 2.5, scaleY: 0.6 } },
      { t: 1, v: { scaleX: 1, scaleY: 1 } },
    ]);
    expect(path).not.toBeNull();
    expect(MotionPathSchema.safeParse(path).success).toBe(true);
    expect(pathValueAt([path!], 'scaleX', 0.5)).toBeCloseTo(2.5, 2);
    expect(pathValueAt([path!], 'scaleY', 0.5)).toBeCloseTo(0.6, 2);
    expect(pathValueAt([path!], 'x', 0.5)).toBeUndefined();
  });
});
