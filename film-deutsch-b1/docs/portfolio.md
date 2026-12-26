# Using this project in a CV

Only claim what is true on the day you send it. The **Progress** page writes a
version of this text from your real numbers, and adds your exam result once you
have entered it.

## CV entry

**FilmDeutsch B1**: Chrome extension for learning German from video
*JavaScript, Chrome Manifest V3, Claude API, Playwright*

- Turns German subtitles from Netflix and YouTube, and words saved on any web
  page, into one notebook sorted by B1 vocabulary and grammar topics.
- Rebuilds sentences from subtitle fragments and finds dictionary forms with
  rules, including separable verbs, without a server.
- Includes spaced-repetition review and an AI tutor that writes quizzes from the
  learner's own words.
- Developed with AI assistance and used for my own B1 preparation.

## Be ready to explain

- **Your part and the AI's part.** You had the idea, set the requirements and use
  it yourself. AI wrote much of the code. Say so, and read the code until you can
  explain each file.
- **Why subtitles and not screen recording?** Streaming video is copy-protected
  and records as black. The subtitle text is already on the page.
- **How is *Ich rufe dich an* recognised as *anrufen*?** See `separable` in
  `extension/analyze.js`.
- **Why does the extension ask for so few permissions?** See `activeTab` in the README.
- **What would you improve?** Pick something you noticed while using it.
