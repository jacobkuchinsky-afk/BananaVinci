# How BananaVinci is built

BananaVinci is a local server and a page in your browser. The server owns the files and runs ffmpeg. The browser draws
the video, plays it and holds the edit you are working on.

```mermaid
flowchart LR
  file[(name.banana)]
  subgraph server [server/]
    projects[projects.ts]
    job[export/job.ts]
  end
  subgraph browser [src/]
    store[state/store.ts]
    ui[ui/]
    compositor[engine/compositor.ts]
  end
  file <-->|read, write, watch| projects
  projects <-->|/api and /ws| store
  store --> ui
  ui -->|commit| store
  store --> compositor
  compositor -->|frames over /ws| job
  job -->|ffmpeg| mp4[(MP4)]
```

## The folders

| Folder | What is in it | May import |
|---|---|---|
| `src/format/` | The project format: schema, reading, writing, timeline edits, keyframes. Pure functions, no DOM and no Node.js | nothing else here |
| `src/shared/` | The types of everything that travels between server and browser | `format` |
| `src/state/` | The open project, undo, selection, saving, and calls to the server | `format`, `shared` |
| `src/engine/` | Drawing, playback, recording and the browser's half of the export | `format`, `shared`, `state` |
| `src/ui/` | React panels | everything in `src/` |
| `server/` | Files, media import, ffmpeg, speech-to-text | `src/format`, `src/shared` |
| `cli/` | The `npm run …` tools | `server`, `src/format`, and types from anywhere |
| `mcp/` | The MCP server. Its tools only call what the folders above do, all of it through `mcp/editorCode.ts` | `server`, `src/format` |
| `python/` | Three small helpers for faster-whisper and rembg | |
| `styles/` | Guides for AI agents, one for each kind of video. `server/styles.ts` finds them, together with the person's own | |

## The project is one value

`src/format/schema.ts` describes a project with [zod](https://zod.dev), and the TypeScript types come from it. A project
is plain data: no classes, no ids that only exist in memory. `parseProject(text)` returns either a project or a list of
errors with line numbers. `serializeProject(project)` writes it back in a fixed order, so diffs stay small.

The store never changes a project in place. `commit(draft => …)` makes a new one with
[immer](https://immerjs.github.io/immer/), and the old one becomes the undo step. Undo swaps the project back.

```ts
commit((draft) => moveObjects(draft, selection, 2.5));             // one undo step
editObjects(selection, (o) => (o.enabled = false));                // the same for some objects
setLive(before, (draft) => moveObjects(draft, [id], seconds));     // while dragging, then endLive(before)
```

## One edit, from click to file

1. A button runs a command from `src/ui/commands.ts`.
2. The command calls a function in `src/state/actions.ts`, which reads the selection and the playhead.
3. That function commits an edit from `src/format/timeline.ts`.
4. The store has a new project, so React and the viewer draw again.
5. `src/state/sync.ts` saves the file about a second later.

When something else changes the file, the server's watcher sends the new text over `/ws`. The store loads it as an edit
that you can undo. If you have unsaved changes the editor asks which version to keep. If the file has errors, the editor
lists them and keeps the last good version, and it doesn't save over the broken file.

## Drawing and playback

`renderFrame(ctx, project, t, sources)` draws one frame. The viewer calls it while you edit, and the export calls it for
every frame. That is why an export looks like the preview.

`src/engine/playback.ts` keeps the clock and starts, stops and seeks a `<video>` or `<audio>` element for each clip.
`src/engine/mediaCache.ts` creates those elements and frees them when another project opens.

## Export

1. The browser asks the server for copies of the videos in which every frame is a keyframe, because seeking a normal
   video for each frame is slow (`server/export/proxies.ts`). They are kept in `media/.export-proxies/`, and you can
   delete them.
2. The browser draws each frame. It encodes H.264 on the graphics card when it can, and sends raw pixels when it can't
   (`src/engine/export/frameEncoder.ts`).
3. The server pipes the frames into ffmpeg and adds the sound with one filter graph (`server/export/audioGraph.ts`).

The browser waits for the server before it sends more, so memory use stays flat. A browser stops decoding video in a
hidden tab, so the export pauses until the tab is visible again.

## The link with BananaVinci3D

`server/programs.ts` finds the other program: each one leaves a note in `~/.bananavinci/programs/` when it starts, and the folders
next to this one are searched, too. `server/scene3d.ts` makes the scenes and takes the renders back, for both the server and
`npm run 3d`. It edits the project file in place, so comments stay. BananaVinci3D calls `npm run 3d -- bring … --json` when a
render is done, so the command's arguments and its JSON are an interface between the two. `src/format/scene3d.ts` works out
which version a clip can show without losing its place.

## Safety

The server can read and write files, so `server/guard.ts` refuses requests from other web pages and for unknown host
names. Project names are reduced to letters, digits and dashes before they become paths. The server listens on
`localhost` only, unless you set `BANANA_HOST`.
