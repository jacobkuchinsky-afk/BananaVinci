import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyProject } from '../src/format/schema';
import { parseProject } from '../src/format/parse';
import { serializeProject } from '../src/format/serialize';
import { freeTrack } from '../src/format/timeline';
import { snapBlock, snapTime } from '../src/state/snap';
import { applyExternal, commit, editObjects, editor, endLive, loadProject, redo, setLive, undo } from '../src/state/store';

const FILE = `
project: { name: t, width: 1920, height: 1080, fps: 30 }
tracks:
  - id: v1
    kind: video
    objects:
      - { id: a, type: text, text: A, start: 0, duration: 2 }
      - { id: b, type: text, text: B, start: 5, duration: 2 }
`;
const startOf = (id: string) => editor.get().project.tracks[0].objects.find((o) => o.id === id)?.start;
const steps = () => editor.get().past.length;

beforeEach(() => void loadProject('t', 'projects/t/t.banana', FILE));

describe('undo history', () => {
  it('one edit is one step, and undo and redo walk through them', () => {
    editObjects(['a'], (o) => void (o.start = 1));
    editObjects(['a'], (o) => void (o.start = 2));
    expect(steps()).toBe(2);
    undo();
    expect(startOf('a')).toBe(1);
    redo();
    expect(startOf('a')).toBe(2);
  });

  it('quick edits with the same key merge into one step, later ones do not', () => {
    const now = vi.spyOn(performance, 'now');
    for (const [time, start] of [[1000, 1], [1300, 2], [1600, 3]]) {
      now.mockReturnValue(time);
      editObjects(['a'], (o) => void (o.start = start), 'start');
    }
    expect(steps()).toBe(1);
    now.mockReturnValue(5000);
    editObjects(['a'], (o) => void (o.start = 4), 'start');
    expect(steps()).toBe(2);
    now.mockRestore();
  });

  it('a drag is one step, and a drag that goes nowhere is none', () => {
    const before = editor.get().project;
    for (const start of [1, 2, 3]) setLive(before, (d) => void (d.tracks[0].objects[0].start = start));
    endLive(before);
    expect([steps(), startOf('a')]).toEqual([1, 3]);
    endLive(editor.get().project);
    expect(steps()).toBe(1);
  });

  it('an edit that changes nothing leaves no step', () => {
    commit(() => {});
    expect([steps(), editor.get().dirty]).toEqual([0, false]);
  });

  it('removed objects leave the selection', () => {
    editor.set({ selection: ['a', 'b'] });
    commit((d) => void d.tracks[0].objects.shift());
    expect(editor.get().selection).toEqual(['b']);
  });
});

describe('the file changes on disk', () => {
  const edited = FILE.replace('text: A', 'text: changed');
  const textOf = () => (editor.get().project.tracks[0].objects[0] as { text: string }).text;

  it('is loaded right away when there are no unsaved edits, and can be undone', () => {
    applyExternal(edited);
    expect(textOf()).toBe('changed');
    undo();
    expect(textOf()).toBe('A');
  });

  it('asks first when there are unsaved edits', () => {
    editObjects(['a'], (o) => void (o.start = 1));
    applyExternal(edited);
    expect(textOf()).toBe('A');
    expect(editor.get().conflict).not.toBeNull();
  });

  it('keeps the last good version while the file has errors', () => {
    applyExternal('tracks: nonsense');
    expect(editor.get().diskErrors?.length).toBeGreaterThan(0);
    expect(textOf()).toBe('A');
    applyExternal(FILE);
    expect(editor.get().diskErrors).toBeNull();
  });
});

describe('snapping', () => {
  beforeEach(() => editor.set({ snapping: true, zoom: 90, playhead: 3 })); // 90 px a second: snaps within 0.1 s

  it('goes to the nearest edge, marker or playhead, or else to a whole frame', () => {
    expect(snapTime(2.05)).toEqual({ t: 2, snapped: 2 });
    expect(snapTime(3.05)).toEqual({ t: 3, snapped: 3 });
    expect(snapTime(4.01)).toEqual({ t: 4, snapped: null });
    expect(snapTime(2.05, new Set(['a'])).snapped).toBeNull();
  });

  it('a block snaps with the edge that is closer', () => {
    const { adjust, snapped } = snapBlock(3.96, 4.96, new Set());
    expect(snapped).toBe(5);
    expect(adjust).toBeCloseTo(0.04);
  });
});

describe('freeTrack', () => {
  it('reuses a track with room and adds one when there is none', () => {
    const r = parseProject(FILE);
    if (!r.ok) throw new Error('bad test file');
    const p = r.project;
    expect(freeTrack(p, 'video', 2, 5).id).toBe('v1');
    expect(freeTrack(p, 'video', 1, 3).id).not.toBe('v1');
    expect(p.tracks).toHaveLength(2);
  });
});

it('a new project saves and loads as the same project', () => {
  const text = serializeProject(emptyProject('New one'));
  expect(loadProject('new-one', 'x', text)).toBe(true);
  expect(serializeProject(editor.get().project)).toBe(text);
});
