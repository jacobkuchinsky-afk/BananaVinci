import { describe, expect, it } from 'vitest';
import { parseProject } from '../src/format/parse';
import { findObject, ungroupObject, ungroupProblem } from '../src/format/timeline';
import { animatedPaths } from '../src/format/values';
import type { GroupObject, Project } from '../src/format/schema';

function group(transform: string, childRotation = 0): Project {
  const r = parseProject(`
project: { name: t, width: 1920, height: 1080, fps: 30 }
tracks:
  - id: v1
    kind: video
    objects:
      - id: g
        type: group
        start: 1
        duration: 2
        transform: ${transform}
        objects:
          - { id: box, type: shape, start: 0, duration: 2, transform: { x: 100, y: 50, rotation: ${childRotation} } }
`);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.project;
}
const transformOf = (p: Project, id: string) => (findObject(p, id)!.obj as GroupObject).transform;

describe('stretched groups', () => {
  it('stretch keyframes on a group count as animation', () => {
    const p = group('{ scaleX: { keyframes: [ { t: 0, v: 1 }, { t: 1, v: 2 } ] } }');
    expect(animatedPaths(findObject(p, 'g')!.obj)).toEqual(['transform.scaleX']);
    expect(ungroupProblem(findObject(p, 'g')!.obj as GroupObject)).toMatch(/animated/);
  });

  it('ungrouping keeps the stretch', () => {
    const p = group('{ x: 10, scale: 2, scaleX: 1.5 }');
    expect(ungroupObject(p, 'g')).toEqual(['box']);
    expect(transformOf(p, 'box')).toMatchObject({ x: 10 + 100 * 3, y: 100, scale: 2, scaleX: 1.5 });
  });

  it('refuses to ungroup when a rotated object would come out skewed', () => {
    expect(ungroupObject(group('{ scaleX: 1.5 }', 30), 'g')).toEqual([]);
  });
});
