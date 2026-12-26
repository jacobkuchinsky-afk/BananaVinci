// A YAML file that the editor, the command line and people all edit: assets.yaml and requests.yaml.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describeIssue, type Validated } from '../src/format/yamlDoc';
import { workspacePath } from './paths';
import { watchFiles } from './watch';

export const hash = (s: string) => crypto.createHash('sha1').update(s).digest('hex');

export class YamlFile<T> {
  private listeners = new Set<() => void>();
  private lastWritten = ''; // hash of what we wrote, so our own saves don't come back as outside edits
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly file: string,
    private format: { empty: () => T; parse: (text: string) => Validated<T>; serialize: (value: T) => string },
  ) {}

  private text = () => (fs.existsSync(this.file) ? fs.readFileSync(this.file, 'utf8') : '');

  load(): T {
    if (!fs.existsSync(this.file)) return this.format.empty();
    const r = this.format.parse(this.text());
    if (r.ok) return r.value;
    throw new Error(`${workspacePath(this.file)} has errors:\n` + r.errors.map((e) => `  ${describeIssue(e)}`).join('\n'));
  }

  /** Load, change, save. Updates run one at a time, so overlapping requests can't overwrite each other. */
  update<R>(change: (value: T) => Promise<R> | R): Promise<R> {
    const next = this.queue.then(async () => {
      const value = this.load();
      const result = await change(value);
      this.save(this.format.serialize(value));
      return result;
    });
    this.queue = next.catch(() => {});
    return next;
  }

  private save(text: string) {
    if (this.text() === text) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.lastWritten = hash(text);
    fs.writeFileSync(this.file, text, 'utf8');
    this.listeners.forEach((fn) => fn());
  }

  /** Called after every change, whether it came from `update` or (once `watch` runs) from outside. */
  onChange(fn: () => void) {
    this.listeners.add(fn);
  }

  /** Report edits made outside this process: by hand, by an AI or by the command line. */
  watch(label: string) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    watchFiles(this.file, label).on('all', () => {
      const now = hash(this.text());
      if (now === this.lastWritten) return;
      this.lastWritten = now;
      console.log(`[${label}] ${path.basename(this.file)} changed on disk`);
      this.listeners.forEach((fn) => fn());
    });
  }
}
