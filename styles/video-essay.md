---
description: A 16:9 video that argues one point over found material - archive film, photos, documents, screenshots, stock clips and short excerpts from the internet. For history, media, technology or culture topics. Not for explainers with their own animations, see long-form.
---

# Video essay

The rules marked *guess* are starting points. Replace them in your own version when the first video tells you better.

## What is different from AGENTS.md

- **You look for the pictures and clips yourself.** Ask the person with `request_asset` only for what nobody else can have: their own
  photos, recordings, screens.
- **Words on screen are fine when they are evidence:** a name, a date, a place, a quote with its source, a marked line in a document.

## Numbers

| | |
|---|---|
| Picture | 1920 x 1080, 30 fps |
| Length | as long as the argument, usually 5 to 15 minutes *(guess)* |
| A new picture | with each sentence or clause, 2 to 5 s each *(guess)* |
| One excerpt from somebody's film or video | under 10 s, and only as much as the point needs *(guess)* |
| Full screen | pictures at least 1280 px wide. Smaller ones go on a card |
| Source line | 24 to 28 px, in the same corner each time |

## Script

- **One claim,** written down in one sentence before anything else. Everything that doesn't serve it goes out.
- **Each part follows from the last with "but" or "therefore".** If only "and then" fits between two parts, the order is wrong or one of
  them is filler. (Tony Zhou, *F for Fake: How to Structure a Video Essay*.)
- **Start with a thing:** one picture, one object, one day. The big idea comes after it.
- **Write words and pictures together** in `<name>.script.yaml`. `say` is the sentence, and `show` is the exact thing to find:
  `1984 Macintosh advert, the hammer throw`, not `old computer`. A sentence with nothing to show gets rewritten.
- **The voice is finished first.** Cut the pictures to it, and not the other way round.

## Finding material

**Look for the real thing before you look for stock:** this person, this street, this page, this year. A handshake in an office says
nothing. Search with names, places and years, and in the language of the place.

| Where | What you may do | Watch out for |
|---|---|---|
| [Wikimedia Commons](https://commons.wikimedia.org) | see each file's license; most need a credit | the license is per file |
| [Internet Archive](https://archive.org/details/prelinger), Prelinger films | much is public domain | not everything is. Read the rights on the item's page |
| [Library of Congress, Free to Use](https://www.loc.gov/free-to-use/) | free to use | mostly pictures |
| [NASA](https://images.nasa.gov) | generally free to use | not people's faces or the logo as an endorsement |
| [Pexels](https://www.pexels.com/license/) and similar | free, no credit needed | generic. Don't put recognizable people in a bad light |
| Press kits, a company's own page | made for this | use them as they are |
| Screenshots of articles, papers, posts | short quotes that you talk about | show the name and the date. Leave private people out |
| Film, TV, games, other people's videos | only an excerpt that the essay **talks about**, from a copy you may use | see below |

**Other people's work.** What speaks for fair use: you say something new about it, you take little, and nobody would watch your video in
place of theirs. Courts decide it case by case. Naming the owner doesn't make it allowed, and Content ID can claim the video anyway
([YouTube on fair use](https://support.google.com/youtube/answer/9783148)). So never use such a clip as decoration, and tell the
person which ones are in the video.

**Before you download,** send the person one list: what, from where, license, size. Then get them all at once.

**Keep `projects/<name>/sources.md`** from the first file on. What isn't in it can't be in the video. The credits for the description
come from it.

```markdown
| file | what it shows | who made it, when | license | link | at |
|---|---|---|---|---|---|
| media/hammer.jpg | the hammer throw | name, 1984 | CC BY 4.0 | https://… | 0:12 |
```

## Making it one video

Found pictures come in every size, age and color. What you do to all of them is the look of the essay. Decide it once:

- **One grade for everything:** an `adjustment` object on top of the picture tracks, such as saturation 0.8 and contrast 1.05. Words
  and source lines go above it.
- **One background color** behind everything that isn't full screen, and one kind of card: the same border, the same shadow, the same size.
- **One typeface,** two sizes, one accent color that is only used for marking.
- **No watermark, no black bars, no browser window around a picture** unless the website is the subject.

## Movement

- **Move toward the thing you talk about.** A slow push, `scale` 1 to 1.06 over the whole shot, or a slow slide across a wide picture.
  If there is nothing to move toward, keep the picture still and make it shorter.
- **Documents:** wide enough to see what it is, then close to the line, then mark the line on the word. A `shape` in the accent color at
  0.35 opacity is enough.
- **Compare side by side,** at the same size, for as long as the voice compares them.
- **Let a clip breathe once or twice.** The voice stops, its own sound comes up, and something happens in it. Otherwise clips are silent.
- **Cut at the end of a thought,** and let an important picture stay longer than the others.
- No glitch effects, no fake film scratches, no flash between pictures.

## Never

- A picture with a watermark, and music from somebody's unofficial upload.
- A picture that isn't what the words say it is: another year, another place, another person. If it only stands for it, write
  "reenactment" or "illustration" on it.
- A generated picture, shown as if it were real.
- The same stock clip twice.

## Check before you show it

1. Turn the sound off and look at one moment every 4 s. Can you follow the argument from the pictures?
2. Say what each picture proves. "It's about computers" isn't an answer.
3. Is each file in `media/` in `sources.md`, with a license and a link that opens?
4. Is each date, name and quote on screen the same as in its source?
5. Put six moments from different sources next to each other. Do they look like one video?
6. Zoom in on every found picture once: watermarks, blocky edges, a wrong crop?
7. Which excerpts of other people's work are in it, and how long is each? Tell the person.
