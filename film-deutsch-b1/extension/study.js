import { analyze, parseSubtitles, toMarkdown, clock } from './analyze.js';
import { SAMPLE } from './sample.js';

const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
let films = {}, current = null, data = null, translations = {}, known = {};

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== '' && c != null && c !== false));
  return node;
}
const filmName = (f) => f.title || `Netflix film ${f.id}`;
const meaning = (item) => item.en || translations[item.word] || '';

async function load() {
  const all = await store.get(null);
  films = Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('film:')));
  translations = all.translations || {};
  known = all.known || {};
  $('capture').checked = !all.paused;
  const order = Object.keys(films).sort((a, b) => films[b].created - films[a].created);
  if (!films[current]) current = order[0] || null;
  $('films').replaceChildren(...order.map((k) => el('option', { value: k, textContent: filmName(films[k]), selected: k === current })));
  $('films').hidden = !order.length;
  render();
}

function render() {
  const film = films[current];
  $('empty').hidden = Boolean(film);
  $('film').hidden = !film;
  $('toc').replaceChildren();
  if (!film) return;
  data = analyze(film.lines);
  $('title').textContent = filmName(film);
  const count = data.vocabulary.reduce((n, s) => n + s.items.length, 0);
  $('summary').textContent = `${data.sentences.length} sentences and ${count} words and phrases. Word types and grammar are sorted automatically, so check anything that looks odd.`;
  $('warning').hidden = data.german;

  const toc = [], body = [];
  let n = 0;
  const heading = (text) => { body.push(el('h2', { textContent: text })); toc.push(el('b', { textContent: text })); };
  const section = (title, size, ...content) => {
    const id = `s${n++}`;
    body.push(el('section', { id }, el('h3', { textContent: title }), ...content));
    toc.push(el('a', { href: `#${id}` }, title, el('span', { textContent: size })));
  };
  const sentence = (s) => el('li', {},
    el('span', { lang: 'de', textContent: s.text }),
    translations[s.text] && el('span', { className: 'soft', textContent: ` ${translations[s.text]}` }));

  heading('1. Wortschatz');
  for (const s of data.vocabulary) {
    section(s.title, s.items.length, el('ul', { className: 'words' }, ...s.items.map((i) => el('li', {},
      el('b', { lang: 'de', textContent: i.word }),
      i.plural && ` (Pl. ${i.plural})`,
      meaning(i) ? `: ${meaning(i)}` : '',
      i.note && el('p', { textContent: i.note }),
      el('p', { lang: 'de', textContent: `„${i.example}“` })))));
  }
  heading('2. Grammatik');
  for (const g of data.grammar) {
    section(g.title, g.examples.length, el('p', { className: 'soft', textContent: g.rule }), el('ul', { className: 'sentences' }, ...g.examples.map(sentence)));
  }
  heading('3. Alle Sätze');
  // Ten-minute blocks keep a whole film readable.
  const blocks = new Map();
  for (const s of data.sentences) {
    const start = Math.floor(s.t / 600) * 600;
    blocks.set(start, [...(blocks.get(start) || []), s]);
  }
  for (const [start, list] of blocks) section(`${clock(start)} – ${clock(start + 600)}`, list.length, el('ul', { className: 'sentences' }, ...list.map(sentence)));
  $('toc').replaceChildren(...toc);
  $('notes').replaceChildren(...body);
}

async function addFilm(title, lines) {
  const id = `eigen-${Date.now()}`;
  current = `film:${id}`;
  await store.set({ [current]: { id, title, lines, created: Date.now() } });
}

$('films').onchange = (e) => { current = e.target.value; $('status').textContent = ''; render(); };
$('capture').onchange = (e) => store.set({ paused: !e.target.checked });
$('sample').onclick = () => addFilm('Practice scene', parseSubtitles(SAMPLE));
$('print').onclick = () => window.print();
$('rename').onclick = async () => {
  const key = current;
  const title = prompt('Film name', filmName(films[key]))?.trim();
  if (!title) return;
  const fresh = (await store.get(key))[key];
  if (fresh) await store.set({ [key]: { ...fresh, title } });
};
$('delete').onclick = () => {
  if (confirm(`Delete all notes for “${filmName(films[current])}”? This can’t be undone.`)) store.remove(current);
};
$('markdown').onclick = () => {
  const name = filmName(films[current]);
  const url = URL.createObjectURL(new Blob([toMarkdown(name, data, translations)], { type: 'text/markdown' }));
  el('a', { href: url, download: `${name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'film'} B1.md` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/* ---------- translation: Chrome's own on-device translator ---------- */

$('translate').onclick = async () => {
  const say = (t) => { $('status').textContent = t; };
  if (!('Translator' in self)) return say('This browser has no built-in translator. Update to a recent desktop version of Chrome to use this button.');
  $('translate').disabled = true;
  try {
    say('Getting the German–English translator ready. The first time, Chrome has to download it.');
    const translator = await Translator.create({
      sourceLanguage: 'de', targetLanguage: 'en',
      monitor: (m) => m.addEventListener('downloadprogress', (e) => say(`Downloading the translator: ${Math.round(e.loaded * 100)}%`)),
    });
    const todo = [...new Set([
      ...data.vocabulary.flatMap((s) => s.items.filter((i) => !i.en).map((i) => i.word)),
      ...data.sentences.map((s) => s.text),
    ])].filter((t) => !translations[t]);
    const done = {};
    const keep = async () => store.set({ translations: { ...(await store.get('translations')).translations, ...done } });
    for (const [i, text] of todo.entries()) {
      done[text] = await translator.translate(text);
      if (i % 25 === 0) { say(`Translating ${i + 1} of ${todo.length}`); await keep(); }
    }
    await keep();
    say('Translations added. They are machine translations, so treat them as a guide.');
  } catch (e) {
    say(`Translation stopped: ${e.message}`);
  } finally {
    $('translate').disabled = false;
  }
};

/* ---------- import ---------- */

$('add').onclick = () => $('importer').showModal();
$('import-file').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  $('import-text').value = await file.text();
  $('import-title').value ||= file.name.replace(/\.\w+$/, '');
};
$('importer').onclose = async () => {
  if ($('importer').returnValue === 'save') await addFilm($('import-title').value.trim() || 'My text', parseSubtitles($('import-text').value));
  $('importer').returnValue = '';
  $('importer').querySelector('form').reset();
};

/* ---------- flashcards ---------- */

let deck = [];
function showCard() {
  const card = deck[0];
  $('card-count').textContent = card ? `${deck.length} left` : '';
  $('card-word').textContent = card ? card.word : 'All done for this film.';
  $('card-en').textContent = card ? meaning(card) + (card.plural ? ` (Pl. ${card.plural})` : '') : '';
  $('card-example').textContent = card ? card.example : '';
  $('card-back').hidden = $('card-known').hidden = $('card-again').hidden = true;
  $('card-show').hidden = !card;
}
$('cards').onclick = () => {
  deck = data.vocabulary.flatMap((s) => s.items).filter((i) => meaning(i) && !known[i.word]);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  showCard();
  $('trainer').showModal();
};
$('card-show').onclick = () => {
  $('card-show').hidden = true;
  $('card-back').hidden = $('card-known').hidden = $('card-again').hidden = false;
};
$('card-known').onclick = () => { known[deck.shift().word] = true; store.set({ known }); showCard(); };
$('card-again').onclick = () => { deck.push(deck.shift()); showCard(); };
$('card-close').onclick = () => $('trainer').close();

// Refresh while the film plays, but at most once every second.
let pending;
chrome.storage.onChanged.addListener(() => { clearTimeout(pending); pending = setTimeout(load, pending && !$('film').hidden ? 1000 : 0); });
load();
