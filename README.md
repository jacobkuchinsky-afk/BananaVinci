# BananaVinci

A video editor that runs in your browser and saves every project as one readable text file. Edit on the timeline, edit
the file in a text editor, or let an AI agent edit it. The open editor reloads the file as soon as it changes.

![The editor: media pool, viewer, inspector and timeline](docs/screenshot.png)

A project looks like this:

```yaml
tracks:
  - id: V1
    kind: video
    objects:
      - { type: video, source: beach, start: 0, duration: 5 }
  - id: V2
    kind: video
    objects:
      - type: text
        text: HELLO
        start: 1
        duration: 3
        transform:
          scale: { keyframes: [ { t: 0, v: 0 }, { t: 0.4, v: 1, ease: back } ] }
```

## Install

You need [Node.js](https://nodejs.org) 22.12 or newer (20.19 also works) and ffmpeg 5.1 or newer.

| | Install ffmpeg with |
|---|---|
| Windows | `winget install Gyan.FFmpeg`, then open a new terminal |
| macOS | `brew install ffmpeg` |
| Debian, Ubuntu | `sudo apt install ffmpeg` |

Then run:

```bash
git clone https://github.com/jacobkuchinsky-afk/BananaVinci-OpenSource.git
cd BananaVinci-OpenSource
npm install
npm start
```

Open http://localhost:5173 in Chrome or Edge. The first start copies a demo project into `projects/` and opens it.
If something is missing, `npm run doctor` says what and how to install it.

### Optional: speech tools and background removal

Transcripts, captions, the teleprompter that follows your voice, and background removal need Python 3.10 or newer:

```bash
npm run setup:python
```

It installs into `.venv/` in this folder. Everything runs on your computer. Each tool downloads its model the first time
you use it.

## What it does

- **Timeline:** video and audio tracks, trim, blade, slip, ripple delete, snapping, markers, groups, undo.
- **Animation:** keyframes with springs, bounces and custom curves. Or press **Rec** and drag an object while the video
  plays, and it repeats your movement.
- **Text, shapes, images, video, audio and your own fonts**, with crops, fades and effects.
- **Voice-over:** record while the video plays. Takes are cleaned up automatically, and the untouched recording is kept.
- **Transcripts:** the time of every spoken word, and captions made from them.
- **Script and teleprompter:** write the script as a small text file and read it off the screen. It follows your voice.
- **Asset library:** images, sounds and clips that every project can use.
- **Asset requests:** an agent asks for a picture, you drop it in the box, and the agent carries on.
- **YouTube Shorts:** vertical projects, big captions, and an overlay that shows where YouTube's buttons cover the video.
- **Export** to H.264 MP4, drawn by the same code as the preview.

## Use it with an AI agent

Open this folder in Claude Code, Codex, Cursor or a similar tool and ask for an edit. [`AGENTS.md`](AGENTS.md) tells the
agent how to work here, and [`docs/BANANA_FORMAT.md`](docs/BANANA_FORMAT.md) lists every property of the file.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Start the editor |
| `npm run doctor` | Check that Node.js, ffmpeg and the optional tools are installed |
| `npm run check -- <file.banana>` | Check a project file and print each problem with its line number |
| `npm run normalize -- <file.banana>` | Rewrite a project file with every property written out |
| `npm run transcribe -- <project>` | Find the time of every spoken word (`--captions` also adds captions) |
| `npm run export -- <project>` | Export without opening the editor (needs Chrome or Edge, and `npm start` running) |
| `npm run voice -- <in> <out.wav>` | Clean up a voice recording made elsewhere |
| `npm run master -- <video.mp4>` | Set a finished video to YouTube's loudness |
| `npm run asset -- help` | Search, add and request shared assets |

## Settings

Copy `.env.example` to `.env` to change these:

| Variable | Default | Meaning |
|---|---|---|
| `BANANA_WORKSPACE` | this folder | The folder that holds your `projects/` and `assets/` |
| `PORT` | `5173` | The editor's port |
| `BANANA_HOST` | `localhost` | `0.0.0.0` opens the editor to your whole network |
| `BANANA_PYTHON` | `.venv` | The Python that has the optional tools |

Anyone who can open the editor can read and change your projects, and there is no password. Only use
`BANANA_HOST=0.0.0.0` on a network you trust.

## Contribute

Start with [`CONTRIBUTING.md`](CONTRIBUTING.md). [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) shows where everything is.

## License

[Apache License 2.0](LICENSE). You can use, change and sell it. If you publish a fork or a product built on it, keep the
[`NOTICE`](NOTICE) file, which credits this project. Videos you make with BananaVinci are yours and need no credit.
