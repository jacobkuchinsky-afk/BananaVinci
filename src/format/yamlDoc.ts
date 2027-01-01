// Reads any of BananaVinci's YAML files against its schema, and turns every problem into a message with a line number.
// Used by the project file (parse.ts), the asset files (assets.ts) and the script plan (script.ts).
import YAML, { LineCounter, isNode } from 'yaml';
import type { z } from 'zod';

export type YamlPath = (string | number)[];

export interface FormatIssue {
  message: string;
  path: string; // e.g. tracks[1].objects[0].size
  line?: number; // 1-based
}

export type Validated<T> = { ok: true; value: T } | { ok: false; errors: FormatIssue[] };

export interface YamlDoc {
  /** The file as plain JavaScript values, before validation. */
  raw: unknown;
  /** Report a problem at `path`. `at` picks a different line to point at. */
  issue(message: string, path: YamlPath, at?: YamlPath): FormatIssue;
  /**
   * `expected` describes what belongs at a path where the schema allows several different shapes, and `hint` says in one
   * sentence what to do about an unknown property.
   */
  validate<S extends z.ZodType>(schema: S, expected?: (path: YamlPath) => string, hint?: (path: YamlPath, key: string) => string): Validated<z.output<S>>;
}

export function openYaml(text: string): { ok: true; doc: YamlDoc } | { ok: false; errors: FormatIssue[] } {
  const lines = new LineCounter();
  const yaml = YAML.parseDocument(text, { lineCounter: lines, uniqueKeys: true });
  if (yaml.errors.length) {
    return { ok: false, errors: yaml.errors.map((e) => ({ message: e.message.split('\n')[0], path: '', line: e.linePos?.[0]?.line })) };
  }
  const raw: unknown = yaml.toJS() ?? {};

  /** The line of the value at `path`, or of the closest parent that exists. */
  const lineOf = (path: YamlPath): number | undefined => {
    for (let n = path.length; n >= 0; n--) {
      const node = yaml.getIn(path.slice(0, n), true);
      if (isNode(node) && node.range) return lines.linePos(node.range[0]).line;
    }
    return undefined;
  };
  const issue: YamlDoc['issue'] = (message, path, at = path) => ({ message, path: formatPath(path), line: lineOf(at) });

  return {
    ok: true,
    doc: {
      raw,
      issue,
      validate(schema, expected = () => 'a different value', hint = () => '') {
        const r = schema.safeParse(raw);
        if (r.success) return { ok: true, value: r.data };
        return {
          ok: false,
          errors: r.error.issues.map((i) => {
            const { message, path, at } = explain(i as ZodIssue, [], raw, expected, hint);
            return issue(message, path, at);
          }),
        };
      },
    },
  };
}

type ZodIssue = z.core.$ZodIssue;

function explain(
  i: ZodIssue,
  parent: YamlPath,
  raw: unknown,
  expected: (path: YamlPath) => string,
  hint: (path: YamlPath, key: string) => string,
): { message: string; path: YamlPath; at?: YamlPath } {
  const path = [...parent, ...(i.path as YamlPath)];
  switch (i.code) {
    case 'unrecognized_keys':
      return { message: i.keys.map((k) => `unknown property "${k}". ${hint(path, k)}`.trim()).join(' '), path, at: [...path, i.keys[0]] };
    case 'invalid_type':
      return { message: `expected ${i.expected}, got ${typeName(valueIn(raw, path))}`, path };
    case 'invalid_union': {
      if (i.discriminator && 'options' in i) return { message: `"${i.discriminator}" must be one of ${i.options?.join(', ')}`, path };
      // Several shapes are allowed here and none fits. Explain the one that came closest: the deepest problem wins, and
      // a wrong value says more than "this isn't even the right type".
      const score = (x: ZodIssue) => x.path.length * 10 + (x.code === 'invalid_type' ? 0 : 1);
      const closest = i.errors.flat().sort((a, b) => score(b) - score(a))[0];
      if (closest && score(closest) > 0) return explain(closest, path, raw, expected, hint);
      return { message: `expected ${expected(path)}`, path };
    }
    default:
      return { message: i.message, path };
  }
}

const valueIn = (raw: unknown, path: YamlPath): unknown => path.reduce<any>((v, key) => v?.[key], raw);
const typeName = (v: unknown) => (v === undefined ? 'nothing' : v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

export function formatPath(path: YamlPath): string {
  return path.reduce<string>((acc, p) => (typeof p === 'number' ? `${acc}[${p}]` : acc ? `${acc}.${p}` : p), '');
}

/** `line 12  tracks[0].objects[1].start: expected number, got string` */
export const describeIssue = (e: FormatIssue) => `line ${e.line ?? '?'}  ${e.path || '(root)'}: ${e.message}`;
