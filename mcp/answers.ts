// How the tools talk: short text, in seconds and full paths, with long lists cut.
import type { CallToolResult } from '@modelcontextprotocol/server';

export const text = (answer: string): CallToolResult => ({ content: [{ type: 'text', text: answer }] });
export const facts = (answer: Record<string, unknown>): CallToolResult => text(JSON.stringify(answer));

/** 12.5 rather than 12.500000001 */
export const s = (seconds: number) => String(Number(seconds.toFixed(3)));

export const shorten = (value: string, max: number) => {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/** One part of a list, and how to get the next. */
export function part<T>(list: T[], skip: number, max: number): { shown: T[]; rest: string } {
  const shown = list.slice(skip, skip + max);
  const left = list.length - skip - shown.length;
  return { shown, rest: left > 0 ? `\n${left} more: call this again with skip: ${skip + shown.length}` : '' };
}

export const READS = { readOnlyHint: true, openWorldHint: false };
/** Adds something, and changes or removes nothing that is there. */
export const ADDS = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
