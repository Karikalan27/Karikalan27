# FilmDeutsch B1

**Learn German for the B1 exam from the films, videos and posts you already enjoy.**

A Chrome extension that collects German subtitles from Netflix and YouTube, plus
any word you save from a web page, and turns them into one study notebook sorted
by B1 vocabulary and grammar topics.

![The notebook, with words saved from web pages at the top](docs/notes.png)

## Why I built it

I am learning German for the B1 exam, and I learn best by watching videos.
Stopping every minute to write down a word spoiled the film, and my notes ended
up spread over several places. So I built this, with AI assistance, to take the
notes for me and to keep everything I meet in one place.

## What it does

| Step | Feature |
| --- | --- |
| **Watch** | Saves German subtitles from Netflix and YouTube while they are on screen |
| **Save** | Select a word on any page, such as Reddit or Instagram, right-click, and it joins the notebook with its sentence and link |
| **Sort** | Nouns by theme with article and plural, verbs in the infinitive, verbs with prepositions, fixed phrases, and ten B1 grammar topics |
| **Review** | Flashcards with spaced repetition: words you know come back later, words you miss come back sooner |
| **Practise** | Optional AI tutor: B1 quizzes from your own words, text explanations, writing feedback |
| **Track** | Words learned, accuracy, daily streak and exam countdown |

![Reviewing a word with its original sentence](docs/review.png)

## Install

You need Chrome on a computer.

1. Download this folder.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin **FilmDeutsch B1** from the puzzle-piece menu.
5. Reload any Netflix or YouTube tab that was already open.

To update, replace the files in the same folder and click the reload arrow on
`chrome://extensions`. Your notes stay as long as the folder stays in the same place.

## Use

- **Netflix and YouTube:** switch on German subtitles and watch. The number on
  the icon counts saved lines. YouTube videos are kept only if the captions are German.
- **Any page:** select a word, then right-click and choose **Save to my German
  notes**, or press `Alt+Shift+G`.
- **Phone apps:** extensions don't run there. Use **Add a word** later on the computer.
- **AI tutor:** needs your own Claude API key, which is billed by use. Everything else is free.

## How it works

```
Netflix / YouTube ── capture.js ──┐
                                  ├─ chrome.storage ── analyze.js ── study.js (notebook)
Any web page ─────── background.js┘                                   ├─ srs.js   (review)
                                                                      └─ tutor.js (Claude API)
```

- **`capture.js`** reads only the subtitle text shown on the page. Automatic
  YouTube captions grow word by word, so a line is saved once it leaves the screen.
- **`background.js`** saves selected text. It uses `activeTab`, so it can read a
  page only at the moment you ask it to.
- **`analyze.js`** rebuilds sentences from subtitle fragments, then finds
  dictionary forms, including split verbs (*Ich **rufe** dich **an*** → *anrufen*),
  and detects grammar with rules. No AI or network is needed.
- **`srs.js`** schedules reviews after 1, 3, 7, 14 and 30 days.
- **`tutor.js`** asks for structured JSON and drops any quiz question whose
  answer is not among its options.

It is plain JavaScript on Manifest V3, with no dependencies and no build step.

## Tests

```bash
npm test
```

```bash
npm run test:browser
```

The browser tests need Playwright. They load the real extension in Chromium
against stand-in pages and a fake AI service, not the live sites.

## Limits

- Sorting uses rules and a built-in word list, so some entries land in the wrong
  place. Words the list doesn't know go under "Weitere" (more).
- If Netflix or YouTube changes its player, capture may need an update in `capture.js`.
- Text inside images can't be selected, so it can't be saved.

## Privacy and copyright

Notes stay in your browser. Only the AI tutor sends anything out, and only the
text or words you use with it. Subtitles are copyrighted: keep your notes for
your own study and don't publish them.
