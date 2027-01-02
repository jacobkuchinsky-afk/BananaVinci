# Contributing

Bug reports, ideas and pull requests are welcome. For a large change, open an issue first so nobody builds the same
thing twice.

## Set up

```bash
npm install
npm run dev
```

`npm run dev` restarts the server when you change its code. Changes to the editor itself show up in the browser at once.
Before you open a pull request, run:

```bash
npm run typecheck
npm test
```

The tests need ffmpeg. They work in a temporary folder and never touch your projects.

## Where to change what

| To change | Look in |
|---|---|
| A property of the `.banana` file | `src/format/schema.ts`, and describe it in `docs/BANANA_FORMAT.md` |
| An effect | `src/format/effects.ts`. One entry adds it to the file format, the Inspector and the renderer |
| A menu item or a keyboard shortcut | `src/ui/commands.ts`. Menus, shortcuts, tooltips and the shortcut list all read it |
| How something is drawn | `src/engine/compositor.ts`. The preview and the export both use it |
| What a timeline edit does | `src/format/timeline.ts` (what happens to the project), `src/state/actions.ts` (what a button does with the selection) |
| An Inspector section | `src/ui/Inspector/sections.tsx` |
| A server route | `server/routes/`, and `src/state/api.ts` for the browser's side |
| A message between server and browser | `src/shared/protocol.ts` |
| A command-line tool | `cli/`. The comment at the top of each file is its help text |
| A tool for AI agents | `mcp/tools/`. The tests in `tests/mcp/` start the real server |
| How an AI makes one kind of video | `styles/`, one Markdown file for each. [`docs/STYLES.md`](docs/STYLES.md) says what belongs in one |

[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains how these parts work together.

## Conventions

- `src/format/` runs in the browser, the server and the command line. It can't use the DOM or Node.js.
- Change the project only through `commit`, `editObjects` or `setLive` in `src/state/store.ts`. They make undo work.
- Importing a module never starts anything. If a module has to listen for something, export an `install…` function and
  call it in `src/install.ts`.
- On the server, throw an `Error` with a message for the user. The route turns it into `{ "error": "…" }`.
- Add a test for a bug you fix and for any new rule in `src/format/`.
- Comments say why. The code already says what.

## License

By contributing you agree that your work is published under the [Apache License 2.0](LICENSE).
