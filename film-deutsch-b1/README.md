# FilmDeutsch B1

A Chrome extension that collects the German subtitles shown while you watch
Netflix and sorts them into study notes for the B1 exam.

## Install

1. Download this folder to your computer (unzip it if needed).
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `extension` folder.
5. Pin **FilmDeutsch B1** from the puzzle-piece menu.

Use a computer. Phones, tablets and TV apps can't run it.

## Use

1. Reload any Netflix tab that was already open, then start the film.
2. In the player, choose **German subtitles**.
3. Watch. The number on the extension icon counts the saved lines.
4. Click the icon to open your notes. They update while the film plays.

Only subtitles that appear on screen are saved, so skipped scenes are missing.

## What the notes contain

- **Wortschatz**: nouns by theme with article and plural, verbs in the
  infinitive with Partizip II, adjectives, verbs with prepositions, fixed
  expressions. Every word has its sentence from the film.
- **Grammatik**: film sentences grouped by B1 topic (Nebensätze, Relativsätze,
  Perfekt, Konjunktiv II, Passiv and more).
- **Alle Sätze**: every sentence, in ten-minute blocks.
- Flashcards, English translations, download as Markdown, print or save as PDF.

You can also add an `.srt` or `.vtt` file, or paste text.

## Limits

- Sorting is done by rules and a built-in word list, so some words or sentences
  will land in the wrong place. Words the list doesn't know go under "Weitere".
- Translations use Chrome's built-in translator, which needs a recent desktop
  Chrome and a one-time download.
- If Netflix changes its player, capture may stop. The place to fix is
  `.player-timedtext-text-container` in `extension/capture.js`.
- It reads subtitle text only, never video or audio. Everything stays in your
  browser. Film dialogue is copyrighted, so keep the notes for your own study.

## Development

```bash
npm test
```

```bash
npm run test:browser
```

The browser test needs Playwright. It uses a stand-in page, not Netflix itself.
To teach the app more words, edit `extension/lexicon.js`.
