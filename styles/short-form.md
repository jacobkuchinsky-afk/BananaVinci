---
description: A vertical video under a minute with somebody talking, for YouTube, Instagram or TikTok. Devlogs, explainers, jokes. Not for trailers without a voice, see product-launch.
---

# Short form

[`docs/SHORT_FORM.md`](../docs/SHORT_FORM.md) has the limits, and where apps cover the picture. Read it too. This file is about making one
that people watch to the end.

## Numbers

| | |
|---|---|
| Picture | 1080 x 1920, 30 fps. Start with `new_project` and `short: true`, which brings the kit |
| Length | 25 to 45 s. Shorter when nothing is lost |
| First frame | already shows the subject, moving |
| Free area | x -480 to 360, y -760 to 490 |
| Captions | on, 1 to 3 words at a time, inside the free area |
| Something new to see | with every line |
| Sound effects | about three in the whole video |
| Loudness | `npm run master` on the finished export |

## Script

- **Open on the most surprising line or picture,** and explain it afterwards. No greeting, no title card, no logo.
- **Keep the person's own words.** Cut filler, false starts and pauses, and leave the jokes as they were said.
- **Propose what acts out each line** together with the script. A line with nothing to see gets shorter, or goes.
- **One joke, with a clean setup.** When it is sudden, don't add a line that prepares it.
- **End on the joke, or so that the last picture leads back to the first.** Never on "like and subscribe".

## Picture and movement

- **Show it instead of writing it.** When the voice says that something broke, break it. Words on screen are captions, and little else.
- **Each picture comes in on its word.** The transcript has the time of every word. Half a second late feels wrong.
- **One idea on screen at a time.** The speaker's picture or character leaves when something else comes, and returns in the gaps.
- **Pick one way for things to move, and use it in the whole video.** If one scene falls apart into blocks, the next one builds itself
  out of blocks.
- **An effect needs detail or it looks cheap.** A laser has a tip that travels, sparks where it hits, and an edge that cools. Two plain
  rectangles don't do it.
- **Stack things vertically:** the picture above, the captions below.
- No glow, no shaking unless something really crashes, and nothing that pulses while somebody talks.

## Sound

- The voice comes first. Music stays at 0.15 to 0.25 under it.
- **A sound effect marks a moment that matters.** When everything pops, no pop means anything. Entrances, captions and cuts are silent.

## Never

- Fake lag, stutters or fine dots over the whole frame. They look like a broken video.
- A wide video cropped to vertical. Build the scene again from the same media. (Cutting moments out of a recording is another kind of
  video: see [clips](clips.md).)

## Check before you show it

1. Is the subject there, and moving, in the frame at 0 s?
2. Look at one moment per line: does something act the line out, or is it only a clip with a caption?
3. Is anything that matters outside the free area, or under a caption?
4. Count the sound effects. More than three? Which ones would nobody miss?
5. Could any moment pass for a glitch: a flicker, one bare frame of background, a jump?
6. Does `check_project` say nothing about short form?
7. Tell the person what you couldn't judge, above all how the sound feels under the voice.
