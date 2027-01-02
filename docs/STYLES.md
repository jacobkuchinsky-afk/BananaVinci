# Styles

A style is a Markdown file that tells an AI how to make one kind of video. The AI reads it next to
[`AGENTS.md`](../AGENTS.md): that one holds for every video, and the style for this kind. Where they disagree, the style counts.

The ones that come with the editor are in [`styles/`](../styles). Yours are in `assets/styles/`, which git leaves alone. A style of
yours with the same name as one in `styles/` is used in its place, so you can change those without getting in the way of updates.

## Using one

1. `list_styles` shows their names and when to use each. `get_style` gives you the whole text.
2. Write its name into the project file, so that the next chat knows it too. `new_project` does that when you give it a `style`.

   ```yaml
   project:
     name: My Trailer
     style: product-launch
   ```

3. Go through the checks at the end of the style before you show the video.

Without the MCP server, open the file yourself. The line `description:` at its top says when to use it.

## Making one

Call `create_style` with a name, a description and the text, or save a file by hand. Every chat has it from then on.

**Start from videos, not from adjectives.** Ask the person for two or three videos that are right and, if there is one, for a try that
was wrong. The wrong one tells you the most: what do the others have that it lacks?

1. Make a sheet of each video, two pictures a second, and look at it. For a project of this editor, `look` does the same.

   ```bash
   ffmpeg -i video.mp4 -vf "fps=2,scale=384:-2,tile=5x8" -frames:v 1 sheet.png
   ```

2. Count. How long is it? When can you read the first words? How many words are there in all? How long does a picture stay? How
   many cuts are there? This lists them:

   ```bash
   ffmpeg -i video.mp4 -vf "select='gt(scene,0.3)',showinfo" -an -f null -
   ```

3. Write down what the person said about them, word for word. "Way too many sounds" is worth more than "balanced sound design".
4. Write the file, make one video with it, and put every correction into the file.

### What belongs in it

```markdown
---
description: When to use it, and when not. An AI chooses by this line alone.
---

# Name

## Look at these first
Projects or videos that are right, and one that was wrong, with the reason.

## What is different from AGENTS.md
Rules there that don't hold here.

## Numbers
Size, length, words on screen, how long a picture stays, how many sounds.

## Script
Where the words come from, how it starts, how it ends.

## Beats
What is on the screen at which second.

## Picture and movement, Sound
The rules, each with its reason or the person's own words.

## Never
What was tried and rejected.

## Where the pieces are
Scripts, fonts, colors and files to use again.

## Check before you show it
Five to eight questions that can be answered by looking at the frames.
```

Leave out the parts that have nothing to say.

### What to leave out

- **Words that no frame can fail:** clean, modern, cinematic, engaging. Write what you would see: "one background color, one accent,
  white".
- **What holds for every video.** It is in `AGENTS.md` already.
- **How the tools work,** and the story of one project.
- **Guesses that look like rules.** Mark a guess as one, so that the next chat knows it can go.

A style of 60 to 120 lines gets followed. A longer one gets skimmed.
