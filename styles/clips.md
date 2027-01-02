---
description: Vertical clips of 15 to 60 seconds cut out of one long recording - a podcast, interview, stream, talk or long video. Not for a short that is written and recorded as one, see short-form.
---

# Clips

The speech is there already. The work is finding the moments that stand on their own, and taking away everything around them. So nothing is
written here, and words on screen are captions, one title and a name. [`docs/SHORT_FORM.md`](../docs/SHORT_FORM.md) has the limits, and where
apps cover the picture.

## Numbers

| | |
|---|---|
| Picture | 1080 x 1920, in the frame rate of the recording |
| Length | as short as the thought allows, mostly 15 to 60 s. A story may take 90 |
| First frame | the face is there, large. No empty room, no title card |
| First word | within 0.2 s, and it belongs to the first line |
| A pause | 0.15 to 0.3 s. Cut longer ones, except before a punchline |
| Title | 3 to 7 words, at the top |
| Captions | always, 1 to 3 words at a time |
| The end | 0.3 to 0.5 s after the last word |
| How many | 3 to 6 good ones from an hour. Fewer is fine |

## Finding the moments

1. Put the whole recording into a project of its own, 16:9, and `transcribe` it. **Read all of it** (`<name>.srt` is the shortest form)
   before you choose. The best line is often an hour in.
2. Write 8 to 15 moments into `clips.md` next to the project: from, to, first line, last line, and what makes somebody watch. Good ones are
   a strong opinion with its reason, a mistake that somebody admits, a number that surprises, a disagreement, a story with a turn, a how-to.
3. Throw out each one that fails one of these:
   - **Alone:** somebody who has seen nothing else understands it. Look for "he", "that" and "like I said" in the first lines.
   - **First line:** it claims something, asks something, or starts in the middle of a story. Read only that line. Do you want more?
   - **Ending:** something is settled, turned around or funny at the end. A clip that only stops isn't one.
   - **One idea.** Two ideas are two clips.
4. **Show the person the list,** the best first, before you build more than one. They know what must stay private.

## Cutting the speech

- **Start on the line, not on the way to it.** "So, yeah, I think what's interesting is" goes. **End on the payoff.**
- **Take out** filler words, false starts, repeated words and detours. A piece begins where its first word begins. A cut 0.1 s too early
  leaves half of the word before it.
- **Keep breaths and a few hesitations.** Somebody who never breathes sounds like a machine.
- **When it starts slowly, the best line may come first,** as a teaser of up to 5 s. Then it plays again in its place.

**Don't change what somebody said.** The clip travels without the recording.

- Never cut a "not", an "if", a "but", "I think" or "I used to". Never put an answer behind another question, or a laugh behind another line.
  Never join sentences from different parts of the recording into one thought.
- Read the words of the finished clip next to the whole passage. Would the speaker say "yes, that's what I meant"? If you aren't sure, make
  the clip longer.
- If the recording isn't the person's own, ask whether they may use it.

## Framing

A 16:9 picture doesn't fit into 9:16. `look` at ten moments of the recording first, and choose for each shot:

| What is in the shot | What to do |
|---|---|
| One person | fill the height, with the person in the middle |
| Two people, far apart | cut to whoever talks, on the first word. For a quick exchange, one above the other |
| A screen, a game, a slide | the picture at full width at the top, the captions below it, and the speaker under that if there is one |

- **The arithmetic,** always with `fit: none`. To show the point (`px`, `py`) of a 1920 x 1080 picture at the place (`X`, `Y`) of the canvas:
  `x = X + (960 - px) * scale` and `y = Y + (540 - py) * scale`. One person who fills the height is `scale: 1.78`, `X = 0`, `y = 0`.
- **One above the other:** the same piece twice, on two tracks, `scale: 1.2`, `X = 0`, `Y` -480 and 480, each with a `crop` of 900 x 800 pixels
  around its person: `left: px - 450`, `right: 1470 - px`, `top: py - 400`, `bottom: 680 - py`, none below 0. The lower face belongs into the
  upper part of its half, because apps cover the rest.
- **Jump cuts need a change:** pieces of the same shot alternate between `scale: 1.78` and `2`, so that the cut looks meant. Work out `x` and
  `y` again for each scale, with the eyes as the point, or the face jumps aside. Above 2, a 1080p picture gets soft.
- The listener, or 2 to 4 s of what they talk about, hides a cut, too. No sliding from one person to the other.

## Captions, title, sound

- **Captions come after the last cut:** `npm run transcribe -- <name> --captions`. Running it again replaces them, with everything you changed.
- **Read every word.** Names, products and numbers are where speech-to-text goes wrong.
- **They must not cover a face.** They sit a little below the middle. If that is a face, give all of them another `y` (down to 430 is free).
  One above the other: on the line between the two, `y: 0`.
- **The title says what somebody needs to know who has seen nothing else,** and holds back the ending: "Why he turned down the money", not "He
  regrets it". It stays for the whole clip, or 4 s if it would cover a face later. The clip keeps what it promises.
- A new speaker gets their name once, small, for 2 to 3 s.
- Two microphones are often not equally loud: set `volume` on one person's pieces. No music, unless the person wants it.

## How to build it

1. **One project per clip,** with `new_project` and `short: true`. Cut the passage out of the recording with 2 s to spare on each side:

   ```bash
   ffmpeg -ss 754 -to 812 -i recording.mp4 -c:v libx264 -crf 16 -preset fast -c:a aac -b:a 256k passage.mp4
   ```

2. `bring_in` the passage and `transcribe` it. Take the cuts from its words.
3. **Sound and picture are separate pieces of the same file.** The sound is on an audio track, with short fades so that no cut clicks. The
   pictures are all `muted: true` and have no fades, because those flash black.

   ```yaml
   - { id: pic-1, type: video, source: passage, start: 0, in: 3.8, duration: 1.96, muted: true, fit: none, transform: { x: -822, scale: 1.78 } }
   - { id: say-1, type: audio, source: passage, start: 0, in: 3.8, duration: 7.3, fadeIn: 0.02, fadeOut: 0.02 }
   ```

   While somebody is seen talking, `start - in` is the same for both, or the lips are off.
4. `timeline` lists what is spoken now. It shows words that a cut left over.
5. Title, captions, `check_project`, `look`, `export`, `npm run master`. Write into `clips.md` which are done.

## Never

- A blurred copy of the picture above and below it, gameplay under the talking, a progress bar, "wait for it", an outro.

## Check before you show it

1. Read the first line alone. Do you want the second?
2. Read all the words of the clip next to the passage. Does it still mean the same?
3. Look at the first frame, and at one moment in each piece: face in the middle, eyes above, captions below?
4. Look at the frame before and after each cut: does the picture change enough to look meant?
5. Is every name and number in the captions right?
6. Is anything outside the free area, or does the title cover a face?
7. Tell the person what you couldn't hear: loudness between speakers, echo, clicks.
