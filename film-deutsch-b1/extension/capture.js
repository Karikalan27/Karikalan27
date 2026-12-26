// Reads the subtitle text Netflix already displays on the page. It does not
// touch the video, the audio or any protected stream.
(() => {
  const POLL_MS = 200;
  let lastText = '';
  let queue = Promise.resolve();

  const filmId = () => location.pathname.match(/\/watch\/(\d+)/)?.[1];

  function visibleSubtitle() {
    const boxes = document.querySelectorAll('.player-timedtext-text-container');
    return [...(boxes.length ? boxes : document.querySelectorAll('.player-timedtext'))]
      .map((el) => el.innerText.trim())
      .filter(Boolean)
      .join('\n');
  }

  function filmTitle() {
    const el = document.querySelector('[data-uia="video-title"]');
    if (!el) return '';
    // Series show "Name", "E3", "Episode title" as separate child elements.
    const parts = [...el.children].map((c) => c.textContent.trim()).filter(Boolean);
    return parts.length ? parts.join(' · ') : el.textContent.trim();
  }

  async function save(id, line, title) {
    const key = `film:${id}`;
    const stored = await chrome.storage.local.get([key, 'paused']);
    if (stored.paused) return;
    const film = stored[key] || { id, title: '', lines: [], created: Date.now() };
    if (!film.title && title) film.title = title;
    // Rewinding shows the same line again at the same moment: keep one copy.
    const seen = film.lines.some((l) => l.text === line.text && Math.abs(l.t - line.t) < 4);
    if (!seen) {
      film.lines.push(line);
      film.lines.sort((a, b) => a.t - b.t);
    }
    await chrome.storage.local.set({ [key]: film });
    chrome.runtime.sendMessage({ type: 'count', count: film.lines.length }).catch(() => {});
  }

  const timer = setInterval(() => {
    // After the extension is reloaded this old copy can no longer save.
    if (!chrome.runtime?.id) return clearInterval(timer);
    const id = filmId();
    const text = id ? visibleSubtitle() : '';
    if (text === lastText) return;
    lastText = text;
    if (!text) return;
    const line = { t: Math.round(document.querySelector('video')?.currentTime || 0), text };
    const title = filmTitle();
    // One save at a time, so quick subtitles cannot overwrite each other.
    queue = queue.then(() => save(id, line, title)).catch((e) => console.warn('FilmDeutsch:', e));
  }, POLL_MS);
})();
