# Instructions for AI agents

BananaVinci is a video editor. Each project is one YAML file, `projects/<name>/<name>.banana`. To edit a video, edit that
file. If the person has the editor open, it reloads the file when you save it.

- [`docs/BANANA_FORMAT.md`](docs/BANANA_FORMAT.md): every property, with defaults, units and recipes. Read it before your
  first edit.
- [`styles/`](styles): one guide for each kind of video. Read the one that fits before you plan anything, see below.
- [`docs/SHORT_FORM.md`](docs/SHORT_FORM.md): read it before you make a vertical video.
- [`docs/SCRIPTS.md`](docs/SCRIPTS.md): the script file and the teleprompter.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): read them before you change the
  editor's own code.

## Styles: one guide for each kind of video

This file holds for every video. A style says how one kind is written, cut, animated and checked. Where the two disagree, the
style counts.

| Style | For |
|---|---|
| [`short-form`](styles/short-form.md) | vertical videos under a minute with somebody talking |
| [`clips`](styles/clips.md) | vertical clips cut out of one long recording |
| [`long-form`](styles/long-form.md) | explainers of several minutes |
| [`video-essay`](styles/video-essay.md) | one point argued over found pictures and clips |
| [`product-launch`](styles/product-launch.md) | silent trailers of 15 to 20 seconds |

- The person's own styles are in `assets/styles/`. One with the same name as a style above is used in its place. `list_styles`
  shows them all.
- The project file names its style: `style: video-essay` under `project:`. If a project has none, take the one that fits and
  write it there. If you aren't sure, ask.
- When the person corrects something that is about this kind of video, write it into their own version of the style, so that
  the next chat knows it.
- If nothing fits, offer to make a new one. [`docs/STYLES.md`](docs/STYLES.md) explains how.

## The `bananavinci` tools

This editor has an MCP server. If you have its tools, use them in place of the commands in this file. They do the same work,
and they don't need the editor to be open. **You still edit the project file as text**: no tool adds, moves or changes
clips, titles or keyframes.

| Tool | In place of |
|---|---|
| `list_projects`, `new_project` | looking through `projects/`. Start every short with `new_project`, which adds the kit files |
| `list_styles`, `get_style`, `create_style` | reading and writing the files in `styles/` and `assets/styles/` |
| `timeline` | reading a long project file to find what is where, and which words are spoken when |
| `check_project` | `npm run check`. Call it after every edit |
| `look` | exporting a draft and taking frames from it. It draws exactly what the export draws |
| `transcribe`, `export`, `job` | `npm run transcribe` and `npm run export`. They answer at once, and `job` waits for the result |
| `find_asset`, `use_asset`, `request_asset`, `bring_in` | `npm run asset`, and copying files into `media/` |
| `shots_3d`, `open_in_3d`, `new_3d_shot`, `show_version` | `npm run 3d` |

The loop is: edit the file, `check_project`, `look`, and again until the picture is right.

## Editing a video

1. Read the project file again before every change. The person may have edited it since you last looked.
2. Times are seconds. `x` and `y` are pixels from the center of the canvas, and `+y` is down. Later video tracks draw on
   top of earlier ones.
3. Leave out what you don't need. Missing properties get defaults, and missing ids are generated. Unknown property names
   are errors.
4. After every edit, run `npm run check -- projects/<name>/<name>.banana` and fix what it reports.
5. Write why an object is there in its `note:`. The editor drops YAML comments when it saves.

**Edit by what is said.** Run `npm run transcribe -- <name>`, then read `<name>.transcript.yaml`. It has the timeline
time of every word, and it is updated after every change to the project. Start a picture on the word it belongs to.

**Motion recorded with Rec** is a performance (`motion:` in the file). Shift it if you have to move it. Don't simplify it
or turn it into keyframes unless you are asked to.

**Look at your work.** Export a draft with `npm run export -- <name> --scale 0.5 --from 3 --to 6`, take frames from it with
ffmpeg, and look at them. Say what you didn't check, such as how the timing feels with sound.

## Getting pictures and sounds

1. Search the shared library: `npm run asset -- list <words>`.
2. Add a match to the project's `library:` as `- { id: boom, asset: explosion-sfx }`, then run the check. It copies the
   file and fills in the rest.
3. If the library doesn't have it, ask the person: `npm run asset -- request <name> --description "…" --project <name>`.
   The request appears in the editor as a box to drop a file in.
4. Run `npm run asset -- wait` in the background. It ends when the requests are filled, and prints the lines to add.

## 3D things: BananaVinci3D

BananaVinci3D is the counterpart of this editor: 3D scenes, 3D things inside filmed video, fire, smoke, water, physics. It is
a program of its own and may not be installed. `npm run 3d` says where it is. If it isn't there, say so and carry on here.

| Do it here | Do it there |
|---|---|
| cutting, captions, titles, music, voice, zooms, flat graphics | anything with depth, real light, shadows, or that stands in a filmed room |

Switch by yourself when a job needs the other one. You don't have to ask.

1. `npm run 3d -- open <project> <clip id>` makes a scene in `projects/<project>/3d/` around what a clip shows. For a shot
   without a video: `npm run 3d -- new <project> <name> --at 12 --seconds 5`, with `--transparent` to lay it over other clips.
2. Read the `AGENTS.md` of BananaVinci3D, which `npm run 3d` names, and work on the scene with its `bananavinci3d` tools. Give
   them the scene's full path, which step 1 printed.
3. `render_clip` there puts the result on the timeline here by itself: a rough version first, then the final one.
4. Check it here: `npm run check`, then export a draft and look at it together with the cuts and the sound around it.

`npm run 3d -- list <project>` shows all shots and their versions, `-- use` goes back to another one, and `-- bring` takes
in any other picture or video. `scene3d:` in the project file is written by these commands:
[`docs/BANANA_FORMAT.md`](docs/BANANA_FORMAT.md#3d-shots).

## Changing the editor

Run `npm run typecheck` and `npm test` before you say that a change works.
