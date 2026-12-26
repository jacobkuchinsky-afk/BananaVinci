# Making YouTube Shorts

What is different about a vertical video, and what BananaVinci does for you. The facts about YouTube were checked in
December 2026. **Official** means YouTube said it. **Measured** means other people measured it.

## The format

| | | |
|---|---|---|
| Canvas | 1080 × 1920, 30 fps | official |
| Length | up to 180 seconds. A 16:9 video is never a Short, however short it is | [official](https://support.google.com/youtube/answer/15424877) |
| Music | a Short over 60 seconds with an active Content ID claim is blocked worldwide | [official](https://support.google.com/youtube/answer/15424877) |
| Loudness | YouTube turns louder videos down to about −14 LUFS | [measured](https://productionadvice.co.uk/youtube-loudness/) |

## Where YouTube covers the picture

YouTube publishes no safe area for Shorts. Three tool makers measured one, and they agree within about 50 pixels.
`src/format/shorts.ts` uses the largest of their values:

| Part of the 1080 × 1920 picture | Covered by |
|---|---|
| top 200 px | search and menu |
| right 180 px, from 600 to 1450 px down | like, dislike, comment, share, remix |
| bottom 470 px | channel name, subscribe button, title, sound |

In the coordinates of a `.banana` file, the free area is **x −480 to 360 and y −760 to 490**. Its center is (−60, −135),
which is left of the middle because the buttons are on the right.

The **Shorts UI** button above the viewer shows the covered parts. They never appear in the export.

## What BananaVinci does

- **New Project > Short** makes a vertical project. An agent can do the same while the editor runs:

  ```bash
  curl -X POST -H "content-type: application/json" -d '{"name":"My short","format":"short"}' localhost:5173/api/projects
  ```

- **Captions** in a vertical project are large, show 1 to 3 words at a time, and stay inside the free area.
- **`npm run check`** warns when a vertical project is too long, isn't 9:16, is smaller than 1080 × 1920, or shows
  nothing in its first frame.
- **Export** says whether the part you export counts as a Short.
- **`npm run master -- <video.mp4>`** sets the finished video to −14 LUFS.

## The Shorts kit

Put the images and sounds that you use in every Short in `assets/shorts-kit/`. Subfolders work too. Each new Short starts
with a copy of all of them in its media pool, named after their files: `red-arrow.png` becomes `red-arrow`. The folder
doesn't exist until you make it. Projects that you already have don't change.

## Advice

- **Start in the action.** The first frame should already show the subject. Leave out logos and greetings.
- **Start each picture on the word it belongs to.** The transcript has the time of every word.
- **Stack things vertically.** The picture is narrow, so put the subject above and the captions below it.
- **Keep captions on.** Many people watch without sound.
- **Cut every pause and filler word.** Shorter is better when nothing is lost.
- **Rebuild a scene from a long video.** Cropping 16:9 to 9:16 throws away two thirds of the picture. Use the same
  media in a new Short, and give the voice clip the same `in` and `duration`.

## Sources for the covered areas

- https://faceless.so/tools/youtube-shorts-safe-zone
- https://www.socialync.io/tools/safe-zones/youtube-shorts
