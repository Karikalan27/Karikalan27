// Reads the subtitle text the player already displays on the page. It does not
// touch the video, the audio or any protected stream.
(() => {
  const POLL_MS = 200;
  const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.innerText.trim()).filter(Boolean);

  const netflix = {
    source: 'netflix',
    id: () => location.pathname.match(/\/watch\/(\d+)/)?.[1],
    lines() {
      const lines = texts('.player-timedtext-text-container');
      return lines.length ? lines : texts('.player-timedtext');
    },
    title() {
      const el = document.querySelector('[data-uia="video-title"]');
      if (!el) return '';
      // Series show "Name", "E3", "Episode title" as separate child elements.
      const parts = [...el.children].map((c) => c.textContent.trim()).filter(Boolean);
      return parts.length ? parts.join(' · ') : el.textContent.trim();
    },
  };

  const youtube = {
    source: 'youtube',
    id: () => (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null),
    lines() {
      if (document.querySelector('.html5-video-player.ad-showing')) return [];
      const lines = texts('.caption-visual-line');
      return lines.length ? lines : texts('.ytp-caption-segment');
    },
    title: () => document.title.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, ''),
  };

  const site = location.hostname.endsWith('youtube.com') ? youtube : netflix;

  // People watch YouTube in many languages, so only keep videos with German captions.
  const COMMON = new Set('ich du er sie es wir ihr der die das und nicht ist ein eine zu den mit was auf für dass hab habe bin von im auch wie'.split(' '));
  const checked = { id: null, german: site === netflix, waiting: [] };
  function germanLines(id, line) {
    if (site === netflix) return [line];
    if (checked.id !== id) Object.assign(checked, { id, german: false, waiting: [] });
    if (checked.german) return [line];
    checked.waiting.push(line);
    const words = checked.waiting.flatMap((l) => l.text.toLowerCase().match(/\p{L}+/gu) || []);
    if (words.length < 20) return [];
    const ready = checked.waiting;
    checked.waiting = [];
    checked.german = words.filter((w) => COMMON.has(w)).length / words.length > 0.15;
    return checked.german ? ready : [];
  }

  async function save(id, lines, title, url) {
    const key = `film:${id}`;
    const stored = await chrome.storage.local.get([key, 'paused']);
    if (stored.paused) return;
    const film = stored[key] || { id, title: '', source: site.source, url, lines: [], created: Date.now() };
    if (!film.title && title) film.title = title;
    for (const line of lines) {
      // Rewinding shows the same line again at the same moment: keep one copy.
      if (!film.lines.some((l) => l.text === line.text && Math.abs(l.t - line.t) < 4)) film.lines.push(line);
    }
    film.lines.sort((a, b) => a.t - b.t);
    await chrome.storage.local.set({ [key]: film });
    chrome.runtime.sendMessage({ type: 'count', count: film.lines.length }).catch(() => {});
  }

  let queue = Promise.resolve();
  function commit(id, line, title) {
    const lines = germanLines(id, line);
    if (!lines.length) return;
    const url = site === youtube ? `https://www.youtube.com/watch?v=${id}` : `https://www.netflix.com/watch/${id}`;
    // One save at a time, so quick subtitles cannot overwrite each other.
    queue = queue.then(() => save(id, lines, title, url)).catch((e) => console.warn('FilmDeutsch:', e));
  }

  let shownId = null;
  let shown = []; // lines on screen at the last check: { t, text }
  let title = '';
  const timer = setInterval(() => {
    // After the extension is reloaded this old copy can no longer save.
    if (!chrome.runtime?.id) return clearInterval(timer);
    const id = site.id() || null;
    const sameVideo = id === shownId;
    const now = id ? site.lines() : [];
    const t = Math.round(document.querySelector('video')?.currentTime || 0);
    // Automatic YouTube captions grow word by word, so a line that got longer is
    // still the same line. It is saved once it has left the screen.
    const next = now.map((text) => {
      const before = sameVideo && shown.find((l) => text.startsWith(l.text));
      return { t: before ? before.t : t, text };
    });
    if (site === youtube) {
      for (const old of shown) {
        if (!sameVideo || !now.some((text) => text.startsWith(old.text))) commit(shownId, old, title);
      }
    } else {
      for (const line of next) if (!sameVideo || !shown.some((l) => l.text === line.text)) commit(id, line, site.title());
    }
    if (id) title = site.title();
    shownId = id;
    shown = next;
  }, POLL_MS);
})();
