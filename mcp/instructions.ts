import path from 'node:path';
import { find3d, folders, listStyles } from './editorCode';

/** What an AI reads before it uses any tool. Some programs cut off everything after 2,000 characters. */
export function instructions(): string {
  const home3d = find3d();
  return `Before your first call, read the whole guide, from the first line to the last: ${path.join(folders.app, 'AGENTS.md')}
It says how to edit here. This text is only a summary of it.

BananaVinci is a video editor in which every project is one text file, ${path.join(folders.projects, '<name>', '<name>.banana')}. You edit a video
by editing that file as text. No tool here adds, moves or changes clips, titles or keyframes. The tools do what text editing can't: find
things, check the file, show you the picture, run slow work.

The loop:
1. list_projects gives the path. timeline shows what is where, and which words are spoken when.
2. Edit the file. Times are seconds, x and y are pixels from the center, later tracks are in front.
3. check_project after every edit. It names the line and the fix.
4. look at the moments you changed, and judge the picture. Fix it and look again.
5. export, then job until it is done.
An open editor shows every save at once. None of the tools need it to be open.

Styles: each kind of video has a guide of its own: ${some(listStyles().map((style) => style.name))}. Read the one that fits with
get_style before you plan a video, and name it in the file with \`style:\`. create_style makes a new one.

Media: find_asset first. If nothing fits, request_asset asks the person. bring_in takes a file you have.
${
  home3d
    ? `
3D: BananaVinci3D is on this computer too. Cutting, captions, music, voice and flat graphics are done here. Anything with depth or real
light, or that stands in a filmed room, is done there. Switch by yourself, without asking: open_in_3d or new_3d_shot, then the
bananavinci3d tools and the guide that the answer names. Its clip renders come back onto the timeline by themselves.`
    : ''
}`.trim();
}

/** As many as fit in a line or two: the text above has to stay short. */
function some(names: string[]): string {
  let shown = names.length;
  while (names.slice(0, shown).join(', ').length > 180) shown--;
  return `${names.slice(0, shown).join(', ') || 'none yet'}${shown < names.length ? `, and ${names.length - shown} more in list_styles` : ''}`;
}
