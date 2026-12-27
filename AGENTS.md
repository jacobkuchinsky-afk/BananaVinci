# Instructions for AI agents

BananaVinci is a video editor. Each project is one YAML file, `projects/<name>/<name>.banana`. To edit a video, edit that
file. If the person has the editor open, it reloads the file when you save it.

- [`docs/BANANA_FORMAT.md`](docs/BANANA_FORMAT.md): every property, with defaults, units and recipes. Read it before your
  first edit.
- [`docs/SHORT_FORM.md`](docs/SHORT_FORM.md): read it before you make a vertical video.
- [`docs/SCRIPTS.md`](docs/SCRIPTS.md): the script file and the teleprompter.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): read them before you change the
  editor's own code.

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

## Changing the editor

Run `npm run typecheck` and `npm test` before you say that a change works.
