<p align="center"><img src="docs/images/logo.svg" width="84" alt=""></p>

<h1 align="center">BananaVinci</h1>

<p align="center"><b>A video editor where every project is one text file you can read.</b></p>

<p align="center">
  <a href="https://github.com/jacobkuchinsky-afk/BananaVinci/actions/workflows/ci.yml"><img src="https://github.com/jacobkuchinsky-afk/BananaVinci/actions/workflows/ci.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-blue" alt="License: Apache 2.0"></a>
  <img src="https://img.shields.io/badge/runs%20on-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-lightgrey" alt="Runs on Windows, macOS and Linux">
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-you-can-do-with-it">Features</a> ·
  <a href="docs/BANANA_FORMAT.md">File format</a> ·
  <a href="#use-it-with-an-ai-agent">AI agents</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

![A project file next to the editor. Each time the file is saved, the title in the video changes.](docs/images/live-edit.gif)

<p align="center"><i>Left: the project file. Right: the editor, which reloads the file each time it is saved.</i></p>

BananaVinci runs on your own computer and opens in your browser. You can edit on the timeline, in a text editor, or by
asking an AI agent. All three change the same file, so you can switch between them at any point.

Because a project is plain text, you can compare two versions in git, search it, or write it with a script.

## Install

You need [Node.js](https://nodejs.org) 22.12 or newer (20.19 also works), ffmpeg 5.1 or newer, and Chrome or Edge.

| System | Install ffmpeg with |
|---|---|
| Windows | `winget install Gyan.FFmpeg`, then open a new terminal |
| macOS | `brew install ffmpeg` |
| Debian, Ubuntu | `sudo apt install ffmpeg` |

```bash
git clone https://github.com/jacobkuchinsky-afk/BananaVinci.git
cd BananaVinci
npm install
npm start
```

Open http://localhost:5173. The first start opens the demo project from the pictures on this page.

If something doesn't work, run `npm run doctor`. It lists what is missing and how to install it.

<details>
<summary><b>Optional: transcripts, captions and background removal</b></summary>

<br>

These need Python 3.10 or newer. This command installs them into `.venv/` inside this folder:

```bash
npm run setup:python
```

They run on your computer, and nothing is uploaded. Each one downloads its model the first time you use it.

</details>

## What you can do with it

![The editor with the demo project open: media on the left, the picture in the middle, the settings of the selected title on the right, and the timeline below](docs/images/editor.webp)

Cut, trim and layer video, images, text, shapes and sound on a timeline with snapping, markers, groups and undo. Export
an MP4 that is drawn by the same code as the preview.

<table>
  <tr>
    <td width="50%" valign="top">
      <p><img src="docs/images/animation.webp" alt="The animation curve of a title that overshoots and settles"></p>
      <p><b>Animate anything.</b> Set keyframes with springs, bounces and your own curves. You can also press <b>Rec</b> and
      drag an object while the video plays, and it repeats your movement.</p>
    </td>
    <td width="50%" valign="top">
      <p><img src="docs/images/captions.webp" alt="Captions on the timeline, each one above the words it shows"></p>
      <p><b>Edit by what was said.</b> A transcript gives the time of every spoken word. One click turns it into captions
      that line up with the voice.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><img src="docs/images/teleprompter.webp" alt="A teleprompter with the next word underlined"></p>
      <p><b>Record your voice.</b> The teleprompter follows you as you speak. Each take is cleaned up, and the original
      recording is kept.</p>
    </td>
    <td width="50%" valign="top">
      <p><img src="docs/images/short-form.webp" alt="A vertical video with the areas that an app covers marked in red"></p>
      <p><b>Make short form content.</b> Vertical projects show where an app's buttons and title will cover your picture.</p>
    </td>
  </tr>
</table>

There is also an asset library that all your projects share, and effects, fades and support for your own fonts.

## The project file

This is the title from the demo. Times are in seconds, and positions are in pixels from the center of the picture.

```yaml
- id: hello
  type: text
  text: HELLO WORLD
  start: 0.67
  duration: 3.33
  size: 340
  color: "#7E2C22"
  transform:
    y:
      keyframes:
        - { t: 0, v: 560 }                # starts below, behind the dunes
        - { t: 0.8, v: 150, ease: back }  # rises, goes a little too far, and settles
```

You only write what differs from the defaults. If you make a mistake, the editor keeps showing the last version that
worked and names the line to fix.

[`docs/BANANA_FORMAT.md`](docs/BANANA_FORMAT.md) explains every property.
[`examples/demo/demo.banana`](examples/demo/demo.banana) is the whole demo.

## Use it with an AI agent

Open this folder in Claude Code, Codex, Cursor or a similar tool, keep the editor open next to it, and ask for an edit:

> In the demo, change the title to HELLO MARS and make it bounce when it lands.

The agent edits the file, and you see the result right away. [`AGENTS.md`](AGENTS.md) tells the agent how to work here.
`npm run check` tells it about its own mistakes. When it needs a picture or a sound that you don't have yet, it can ask
for it, and a box appears in the editor where you drop the file.

### Styles: tell it what kind of video you want

> Make a launch trailer for my app, in the product launch style.

A style is a Markdown file that tells the agent how one kind of video is made: its length, how it is written, what moves and
when, and what to check at the end. Five come with the editor: [short form](styles/short-form.md),
[clips](styles/clips.md) from a long recording, [long form](styles/long-form.md), [video essay](styles/video-essay.md) and
[product launch](styles/product-launch.md).

Make your own from videos you like: "Look at these two projects and make a style from them." The agent saves it in
`assets/styles/`, and every later chat can use it. [`docs/STYLES.md`](docs/STYLES.md) says what belongs in one.

### From any chat: the MCP server

With the MCP server, an AI can work on your videos from any folder, and the editor doesn't have to be open. It still edits
the project file as text. The server's tools do the rest: list your projects, check a file, show the finished picture at
any moment, transcribe, export, find or ask for media, read and make styles, and talk to BananaVinci3D.

For Claude Code, run this in the BananaVinci folder. It works in PowerShell, bash and zsh:

```bash
claude mcp add bananavinci --scope user -- "$(node -p process.execPath)" "$PWD/mcp/server.mjs"
```

Chats that are already open see the tools after a restart. Other programs take the same two full paths:

```json
{
  "mcpServers": {
    "bananavinci": {
      "command": "/full/path/to/node",
      "args": ["/full/path/to/BananaVinci/mcp/server.mjs"]
    }
  }
}
```

To draw pictures and export, the server uses your editor if it is running. Otherwise it starts one without a window, and
stops it after five minutes without work.

## 3D with BananaVinci3D

With BananaVinci3D on the same computer, right-click a clip and choose **Open in 3D** to put 3D things into it, or make a new
shot with **Insert → New 3D shot**. The render comes back to the same spot on the timeline. Your trim, speed and crop
stay, and the right-click menu brings back older versions or the original. There is nothing to set up, and without
BananaVinci3D those entries aren't there.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Start the editor |
| `npm run doctor` | Check that everything is installed |
| `npm run check -- <file.banana>` | Check a project file and print each problem with its line number |
| `npm run export -- <project>` | Export without opening the editor. `npm start` has to be running |
| `npm run transcribe -- <project>` | Find the time of every spoken word. `--captions` also adds captions |
| `npm run voice -- <in> <out.wav>` | Clean up a voice recording that you made elsewhere |
| `npm run master -- <video.mp4>` | Set a finished video to YouTube's loudness |
| `npm run asset -- help` | Search, add and request shared assets |
| `npm run 3d -- help` | Send a clip to BananaVinci3D, and take renders back |
| `npm run normalize -- <file.banana>` | Rewrite a project file with every property written out |

## Settings

Copy `.env.example` to `.env` to change these:

| Variable | Default | Meaning |
|---|---|---|
| `BANANA_WORKSPACE` | this folder | The folder that holds your `projects/` and `assets/` |
| `PORT` | `5173` | The editor's port |
| `BANANA_HOST` | `localhost` | `0.0.0.0` opens the editor to your whole network |
| `BANANA_3D` | found by itself | The folder of BananaVinci3D. `off` hides it |
| `BANANA_PYTHON` | `.venv` | The Python that has the optional tools |

> [!WARNING]
> The editor has no password. Anyone who can open it can read and change your projects, so use `BANANA_HOST=0.0.0.0` only
> on a network you trust.

## Contributing

Bug reports, ideas and pull requests are welcome. [`CONTRIBUTING.md`](CONTRIBUTING.md) gets you from a clone to a tested
change, and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) shows where everything is.

## License

[Apache License 2.0](LICENSE). You can use, change and sell BananaVinci. If you publish a fork or something built from its
code, keep the [`NOTICE`](NOTICE) file, which credits this project.

The videos you make are yours and need no credit.
