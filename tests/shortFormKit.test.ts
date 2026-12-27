import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { importKit } from '../server/assets/shortFormKit';

describe('short form kit', () => {
  let tmp: string;
  beforeEach(() => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bv-kit-'))));
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('copies every kit file into the project and lists it in the library', async () => {
    const kit = path.join(tmp, 'kit');
    const project = path.join(tmp, 'project');
    const image = path.join(kit, 'my-logo.png');
    fs.mkdirSync(path.join(kit, 'more'), { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=64x32', '-frames:v', '1', image]);
    fs.copyFileSync(image, path.join(kit, 'more', 'my-logo.png'));
    fs.writeFileSync(path.join(kit, 'README.md'), 'not media');

    const items = await importKit(project, kit);
    expect(items.map((i) => i.id)).toEqual(['my-logo', 'my-logo-2']);
    expect(items[0]).toMatchObject({ kind: 'image', file: 'media/my-logo.png', width: 64, height: 32 });
    expect(items[1].file).toBe('media/my-logo_2.png');
    for (const { file } of items) expect(fs.existsSync(path.join(project, file))).toBe(true);
  });

  it('gives a missing kit folder an empty library', async () => {
    expect(await importKit(tmp, path.join(tmp, 'no-such-folder'))).toEqual([]);
  });
});
