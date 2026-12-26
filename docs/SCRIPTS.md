# Scripts and the teleprompter

A script says what you will say and what is on screen meanwhile. It is a text file next to the project:
`projects/<name>/<name>.script.yaml`. The editor's **Script** tab shows it and reloads it when it changes.

```yaml
title: Why cats knock things over
beats:
  - heading: Hook                 # optional: starts a part of the video
    say: Your cat knows exactly what it's doing.
    show: A paw pushes a glass off the table on "exactly".
  - say: And it's looking you in the eye the whole time.
    show: Slow zoom on the cat's face.
```

| Property | Meaning |
|---|---|
| `title` | The title, shown above the script |
| `beats` | The lines, in order |
| `say` | What you read aloud |
| `show` | What the viewer sees. Put the word that triggers it in quotes |
| `heading` | Starts a new part of the video |

Unknown properties are errors, and the tab shows them. Keep each beat to one breath, about 6 to 20 words, because the
teleprompter highlights one beat at a time.

## Record with it

1. Open the **Script** tab.
2. Select **Record take**. The script appears over the viewer, and recording starts after the countdown.
3. Read. The script follows your voice, also when you skip or repeat a line.
4. Press Space to stop. The take is on the timeline, where the playhead was when you started.

**Rehearse** follows your voice without recording. Click a line to jump to it.

Following your voice needs the optional Python tools (`npm run setup:python`). Without them you can still read the script
and click to the next line.
