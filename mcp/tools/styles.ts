import type { McpServer } from '@modelcontextprotocol/server';
import path from 'node:path';
import * as z from 'zod/v4';
import { ADDS, READS, text } from '../answers';
import { createStyle, folders, listStyles, readStyle } from '../editorCode';

const howTo = path.join(folders.app, 'docs', 'STYLES.md');

export function registerStyleTools(server: McpServer) {
  server.registerTool(
    'list_styles',
    {
      title: 'List styles',
      description: 'The kinds of video that have a style, and when to use each. A style says how that kind of video is written, cut, animated and checked.',
      inputSchema: z.strictObject({}),
      annotations: READS,
    },
    () => {
      const styles = listStyles();
      return text([...styles.map((s) => `${s.name}: ${s.description}`), `${styles.length ? 'Read the one that fits with get_style before you plan the video.' : 'There are no styles yet.'} create_style makes a new one, and ${howTo} says how to write it.`].join('\n'));
    },
  );

  server.registerTool(
    'get_style',
    {
      title: 'Read a style',
      description: 'The whole guide for one kind of video. Read it before you write, plan or edit such a video, and follow it together with AGENTS.md. Where the two disagree, the style counts for this video.',
      inputSchema: z.strictObject({ name: z.string().min(1).describe('From list_styles, such as product-launch') }),
      annotations: READS,
    },
    ({ name }) => {
      const style = readStyle(name);
      const change = style.own
        ? 'When the person corrects something that is about this kind of video, write it into this file'
        : 'It came with the editor. To change it, call create_style with the same name and the whole changed text. That version is the person\'s own, and is used from then on';
      return text(`Style "${style.name}", ${style.file}\n${change}.\n\n${style.text}`);
    },
  );

  server.registerTool(
    'create_style',
    {
      title: 'Create a style',
      description: `Write down how a kind of video is made, so that every later chat makes it the same way. First read ${howTo}: it says how to find out what makes a style, and what belongs in it. A style that is there already is changed in its file, as text.`,
      inputSchema: z.strictObject({
        name: z.string().min(1).max(60).describe('The kind of video, such as game-trailer'),
        description: z.string().min(20).max(400).describe('When to use it, and when not, in one or two sentences. An AI chooses by this alone'),
        text: z.string().min(200).max(40_000).describe('The guide, in Markdown'),
      }),
      annotations: ADDS,
    },
    ({ name, description, text: body }) => {
      const { style, insteadOf } = createStyle(name, description, body);
      return text(`Made the style "${style.name}": ${style.file}${insteadOf ? `\nIt is used in place of ${insteadOf}` : ''}\nAny chat gets it with get_style. Put \`style: ${style.name}\` under \`project:\` in the videos that follow it.`);
    },
  );
}
