---
description: A 15 to 20 second trailer that announces a product, a release, its docs or a roadmap on social media or a website. One continuous take, silent by default. Not for tutorials or anything with a narrator.
---

# Product launch

A launch trailer shows one thing being true. It isn't a demo with captions.

## What is different from AGENTS.md

There is no voice, so nothing is timed to words. Write the times of the beats down first, and time everything to them.

## Numbers

| | |
|---|---|
| Picture | 1920 x 1080, 30 fps |
| Length | 15 to 20 s |
| Name or main claim | readable by 1 s, and stays about 2 s |
| Words in the whole video | 20 to 50, labels and link included |
| One line | 8 words at most. Supporting lines have 2 to 4 |
| Time to read | 1.5 s at least for a short line, 2 to 3 s for the proof |
| End card | the last 2.5 to 3 s, standing still |
| Sound | none. Many people see it muted, so the picture has to do everything |

## Before you build: one object

Find **one object that can become everything the video has to say**, and write its path down as a sentence. Say the product is a small
file format. One block is a file. It stands next to the 67 blocks that the old format needs. Then it turns into the logo.

If you can't write that sentence, the idea isn't ready. Show the person three ideas, one sentence each, before you build one.

Ask for what you need: the logo, the colors, the font, the numbers with their sources, and the link. Look at a few recent launches
in the same field, too, so that yours doesn't repeat them.

## Beats

| Seconds | What happens |
|---|---|
| 0 to 2.5 | The object is already moving. The name or the claim rises |
| 2.5 to 7 | The real thing at work: its real output, its real pages, its real interface |
| 7 to 14 | One proof: one number next to another, drawn to scale |
| last 2.5 to 3 | The logo, the name, and one short line such as the link |

## Writing

- **Statements, no adjectives.** "1/67 the size." says more than "incredibly small".
- **Every number is real, and you can open its source.** A comparison has a small source line with the test, the date, and who ran it.
- **Sizes are drawn to scale.** 1/67 is 1 block next to 67.
- **Only what is being launched.** Cut a good fact that is about something else.
- **The link is short,** and it opens the exact page that is finished.

## Picture and movement

- **One continuous take.** The view travels from beat to beat, and the object carries over. No hard cuts, no wipes, no fades to another
  scene.
- **One background color, one accent, white.** The accent is always the product. What it is compared with is a pale tint of the
  background.
- **One typeface in two weights:** bold for the main line, medium below it, with tight letter spacing.
- **Words come in one after another,** about 0.1 s apart, fast first and then slow (`easeOut`, 0.4 to 0.6 s).
- **Once something has landed, it stands still.** Only the view keeps drifting a little, so the picture never freezes.
- **Depth:** real light, soft shadows, motion blur. No glow.

## Sound, if the person wants it

One sound for each moment that matters, and each fits the thing that makes it: a solid block thuds, loose pieces click. No stock whoosh
on every movement.

## Where the pieces are

- **With depth:** BananaVinci3D (see AGENTS.md) renders the take and puts it on the timeline. A scene in three.js, saved frame by frame,
  works as well.
- **Flat:** shapes and text here, inside one `group` per beat. Move and scale the groups together to make the view travel.
- **Claims that may change** stay text objects on top of the take, so that the person can edit them.

## Check before you show it

1. Can you read the name or the claim in the frame at 1 s?
2. Cover the words: does the object alone still tell what happens?
3. Is every number on screen in a source you opened today, and does the source line name it?
4. Is every line up long enough to read it twice?
5. Is there any cut, wipe, glow, or second accent color? Take it out.
6. Is each beat about the thing that is launched?
7. Does the link on the end card open a finished page?
