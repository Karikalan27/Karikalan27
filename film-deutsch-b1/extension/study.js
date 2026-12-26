import { analyze, mergeNotes, lookup, parseSubtitles, toMarkdown, clock } from './analyze.js';
import { answer, buildDeck, progress, dayKey } from './srs.js';
import { listModels, explain, correct, makeQuiz } from './tutor.js';
import { SAMPLE } from './sample.js';

const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
const ALL = 'all';
const SITES = { netflix: 'Netflix', youtube: 'YouTube' };
let state = {}, films = {}, current = ALL, data = null;
const cache = new Map();

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== '' && c != null && c !== false));
  return node;
}
const filmName = (f) => f.title || `Untitled video ${f.id}`;
const meaning = (item) => item.en || state.translations[item.word] || '';
const patch = async (key, change) => store.set({ [key]: { ...(await store.get(key))[key], ...change } });
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- data ---------- */

async function load() {
  const all = await store.get(null);
  if (all.known) { // words marked as known in version 1
    const cards = { ...all.cards };
    for (const word of Object.keys(all.known)) cards[word] ||= { box: 3, due: dayKey() };
    await store.set({ cards });
    await store.remove('known');
    all.cards = cards;
  }
  state = { translations: {}, clips: [], cards: {}, log: {}, exam: {}, ai: {}, quizzes: [], ...all };
  films = Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('film:')));
  $('capture').checked = !state.paused;
  if (current !== ALL && !films[current]) current = ALL;
  const order = Object.keys(films).sort((a, b) => films[b].created - films[a].created);
  $('films').replaceChildren(
    el('option', { value: ALL, textContent: 'All my notes', selected: current === ALL }),
    ...order.map((k) => el('option', { value: k, selected: k === current, textContent: `${filmName(films[k])}${SITES[films[k].source] ? ` (${SITES[films[k].source]})` : ''}` })));
  renderNotes();
  renderProgress();
  renderAi();
}

function notesFor(key) {
  const lines = films[key].lines;
  const hit = cache.get(key);
  // Lines are only ever added, so the count and last line show whether anything changed.
  const stamp = `${lines.length}|${lines.at(-1)?.text}`;
  if (hit?.stamp === stamp) return hit.data;
  const result = analyze(lines);
  cache.set(key, { stamp, data: result });
  return result;
}

const clipItems = () => state.clips.map((c) => ({ ...lookup(c.text), example: c.sentence, url: c.url, site: c.site, clip: c.id })).reverse();

function collectAll() {
  const merged = mergeNotes(Object.keys(films).map((k) => ({ name: filmName(films[k]), data: notesFor(k) })));
  const items = clipItems();
  if (items.length) merged.vocabulary.unshift({ title: 'Selbst gesammelt', items });
  return merged;
}

/* ---------- notes ---------- */

function wordEntry(i) {
  const en = meaning(i);
  return el('li', {},
    el('b', { lang: 'de', textContent: i.word }),
    i.plural && ` (Pl. ${i.plural})`,
    en && `: ${en}`,
    i.note && el('p', { textContent: i.note }),
    i.example && el('p', { lang: 'de', textContent: `„${i.example}“` }),
    i.from && el('p', { textContent: `from ${i.from}` }),
    i.site && el('p', {}, 'from ', /^https?:/.test(i.url) ? el('a', { href: i.url, target: '_blank', rel: 'noreferrer', textContent: i.site }) : i.site),
    !en && el('button', { className: 'small', textContent: 'Add meaning', onclick: () => {
      const text = prompt(`What does “${i.word}” mean?`)?.trim();
      if (text) patch('translations', { [i.word]: text });
    } }),
    i.clip && el('button', { className: 'small', textContent: 'Remove', onclick: async () => {
      const { clips = [] } = await store.get('clips');
      store.set({ clips: clips.filter((c) => c.id !== i.clip) });
    } }));
}

function renderNotes() {
  const film = films[current];
  const nothing = !Object.keys(films).length && !state.clips.length;
  $('empty').hidden = !nothing;
  $('film').hidden = nothing;
  for (const id of ['cards', 'translate', 'markdown', 'print']) $(id).hidden = nothing;
  $('rename').hidden = $('delete').hidden = !film;
  data = film ? notesFor(current) : collectAll();
  $('title').textContent = film ? filmName(film) : 'All my notes';
  const count = data.vocabulary.reduce((n, s) => n + s.items.length, 0);
  $('summary').textContent = `${count} words and phrases from ${data.sentences.length} sentences. Word types and grammar are sorted automatically, so check anything that looks odd.`;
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
    state.translations[s.text] && el('span', { className: 'soft', textContent: ` ${state.translations[s.text]}` }));

  if (data.vocabulary.length) heading('1. Wortschatz');
  for (const s of data.vocabulary) section(s.title, s.items.length, el('ul', { className: 'words' }, ...s.items.map(wordEntry)));
  if (data.grammar.length) heading('2. Grammatik');
  for (const g of data.grammar) {
    const shown = film ? g.examples : g.examples.slice(0, 12);
    section(g.title, g.examples.length, el('p', { className: 'soft', textContent: g.rule }), el('ul', { className: 'sentences' }, ...shown.map(sentence)),
      shown.length < g.examples.length && el('p', { className: 'soft', textContent: `Showing 12 of ${g.examples.length}. Open a single film to see all of its examples.` }));
  }
  if (film) {
    heading('3. Alle Sätze');
    // Ten-minute blocks keep a whole film readable.
    const blocks = new Map();
    for (const s of data.sentences) {
      const start = Math.floor(s.t / 600) * 600;
      blocks.set(start, [...(blocks.get(start) || []), s]);
    }
    for (const [start, list] of blocks) section(`${clock(start)} – ${clock(start + 600)}`, list.length, el('ul', { className: 'sentences' }, ...list.map(sentence)));
  }
  $('toc').replaceChildren(...toc);
  $('notes').replaceChildren(...body);
}

async function addFilm(title, lines) {
  const id = `eigen-${Date.now()}`;
  current = `film:${id}`;
  await store.set({ [current]: { id, title, source: 'text', lines, created: Date.now() } });
}

$('films').onchange = (e) => { current = e.target.value; $('status').textContent = ''; renderNotes(); };
$('capture').onchange = (e) => store.set({ paused: !e.target.checked });
$('sample').onclick = () => addFilm('Practice scene', parseSubtitles(SAMPLE));
$('print').onclick = () => window.print();
$('rename').onclick = () => {
  const key = current;
  const title = prompt('Name', filmName(films[key]))?.trim();
  if (title) patch(key, { title });
};
$('delete').onclick = () => {
  if (confirm(`Delete all notes for “${filmName(films[current])}”? This can’t be undone.`)) store.remove(current);
};
$('markdown').onclick = () => {
  const name = films[current] ? filmName(films[current]) : 'All my notes';
  download(`${name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'film'} B1.md`, toMarkdown(name, data, state.translations), 'text/markdown');
};

for (const button of document.querySelectorAll('[data-view]')) {
  button.onclick = () => {
    for (const b of document.querySelectorAll('[data-view]')) {
      b.setAttribute('aria-pressed', b === button);
      $(`view-${b.dataset.view}`).hidden = b !== button;
    }
    scrollTo(0, 0);
  };
}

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
      ...(films[current] ? data.sentences.map((s) => s.text) : []),
    ])].filter((t) => !state.translations[t]);
    let done = {};
    const keep = async () => { await patch('translations', done); done = {}; };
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

/* ---------- adding by hand ---------- */

function onSave(dialog, save) {
  $(dialog).onclose = async () => {
    if ($(dialog).returnValue === 'save') await save();
    $(dialog).returnValue = '';
    $(dialog).querySelector('form').reset();
  };
}
$('add').onclick = () => $('importer').showModal();
$('import-file').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  $('import-text').value = await file.text();
  $('import-title').value ||= file.name.replace(/\.\w+$/, '');
};
onSave('importer', () => addFilm($('import-title').value.trim() || 'My text', parseSubtitles($('import-text').value)));

$('add-word').onclick = () => $('word-dialog').showModal();
onSave('word-dialog', async () => {
  const text = $('word-text').value.trim(), en = $('word-en').value.trim(), sentence = $('word-sentence').value.trim();
  if (!text) return;
  current = ALL;
  if (en) await patch('translations', { [lookup(text).word]: en });
  const { clips = [] } = await store.get('clips');
  if (!clips.some((c) => c.text.toLowerCase() === text.toLowerCase())) {
    await store.set({ clips: [...clips, { id: crypto.randomUUID(), text, sentence, url: '', site: '', added: Date.now() }] });
  } else $('status').textContent = `“${text}” is already in your notes.`;
});

/* ---------- review ---------- */

let deck = [];
function showCard() {
  const card = deck[0];
  $('card-count').textContent = card ? `${deck.length} left` : '';
  $('card-word').textContent = card ? card.word : 'Done for today. Come back tomorrow.';
  $('card-en').textContent = card ? meaning(card) + (card.plural ? ` (Pl. ${card.plural})` : '') : '';
  $('card-example').textContent = card?.example || '';
  $('card-back').hidden = $('card-known').hidden = $('card-again').hidden = true;
  $('card-show').hidden = !card;
}
const answerable = () => data.vocabulary.flatMap((s) => s.items).filter(meaning);
$('cards').onclick = () => {
  deck = buildDeck(answerable(), state.cards, dayKey());
  showCard();
  $('trainer').showModal();
};
$('card-show').onclick = () => {
  $('card-show').hidden = true;
  $('card-back').hidden = $('card-known').hidden = $('card-again').hidden = false;
};
async function grade(right) {
  const card = deck.shift();
  const today = dayKey();
  const day = state.log[today] || { reviews: 0, right: 0 };
  // A word that was wrong comes back later in the same session.
  if (!right) deck.push(card);
  state.cards = { ...state.cards, [card.word]: answer(state.cards[card.word], right, today) };
  state.log = { ...state.log, [today]: { reviews: day.reviews + 1, right: day.right + (right ? 1 : 0) } };
  showCard();
  await store.set({ cards: state.cards, log: state.log });
}
$('card-known').onclick = () => grade(true);
$('card-again').onclick = () => grade(false);
$('card-close').onclick = () => $('trainer').close();

/* ---------- progress ---------- */

function renderProgress() {
  const p = progress(state.cards, state.log, dayKey());
  const bySource = (s) => Object.values(films).filter((f) => f.source === s || (s === 'netflix' && !f.source)).length;
  const right = state.quizzes.reduce((n, q) => n + q.score, 0), asked = state.quizzes.reduce((n, q) => n + q.total, 0);
  const facts = [
    ['Netflix films and episodes', bySource('netflix')], ['YouTube videos', bySource('youtube')], ['Words saved from web pages or by hand', state.clips.length],
    ['Words studied', p.studied], ['Words learned (right four times in a row)', p.learned], ['Answers given', p.reviews], ['Answers right', `${p.accuracy}%`],
    ['Days in a row', p.streak], ...(asked ? [['AI quiz questions right', `${right} of ${asked}`]] : []),
  ];
  $('facts').replaceChildren(...facts.map(([k, v]) => el('tr', {}, el('th', { scope: 'row', textContent: k }), el('td', { textContent: v }))));
  const days = state.exam.date ? Math.round((Date.parse(state.exam.date) - Date.parse(dayKey())) / 864e5) : -1;
  $('countdown').textContent = days > 0 ? `${days} ${days === 1 ? 'day' : 'days'} until your exam.` : days === 0 && state.exam.date ? 'Your exam is today. Viel Glück!' : '';
  if (document.activeElement !== $('exam-date')) $('exam-date').value = state.exam.date || '';
  if (document.activeElement !== $('exam-result')) $('exam-result').value = state.exam.result || '';
  $('cv').value = [
    'FilmDeutsch B1: Chrome extension for learning German from video (JavaScript, Manifest V3, Claude API)',
    '- Turns German subtitles from Netflix and YouTube, and words saved on any web page, into one notebook sorted by B1 vocabulary and grammar topics.',
    '- Includes spaced-repetition review and an optional AI tutor for quizzes and writing feedback. Developed with AI assistance.',
    p.reviews && `- Used it for my own B1 preparation: ${p.studied} words studied, ${p.reviews} answers over ${p.activeDays} ${p.activeDays === 1 ? 'day' : 'days'}, ${p.accuracy}% right.`,
    state.exam.result && `- Exam result: ${state.exam.result}.`,
  ].filter(Boolean).join('\n');
}
$('exam-date').onchange = (e) => patch('exam', { date: e.target.value });
$('exam-result').onchange = (e) => patch('exam', { result: e.target.value.trim() });
$('copy-cv').onclick = async () => {
  await navigator.clipboard.writeText($('cv').value);
  $('progress-status').textContent = 'Copied.';
};
$('backup').onclick = async () => {
  const { ai, ...rest } = await store.get(null); // the API key never leaves the browser
  download(`FilmDeutsch backup ${dayKey()}.json`, JSON.stringify(rest), 'application/json');
};
$('restore').onchange = async (e) => {
  const say = (t) => { $('progress-status').textContent = t; };
  try {
    const saved = JSON.parse(await e.target.files[0].text());
    const shapes = { clips: Array.isArray, quizzes: Array.isArray, paused: () => true };
    const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
    const good = Object.entries(saved).filter(([k, v]) => (shapes[k] ? shapes[k](v)
      : k.startsWith('film:') ? Array.isArray(v?.lines) : ['cards', 'log', 'exam', 'translations'].includes(k) && isObject(v)));
    if (!good.length) throw new Error('empty');
    if (!confirm('Restore this backup? Saved words, progress and films that are also in the backup are replaced by the backup’s version.')) return;
    await store.set(Object.fromEntries(good));
    say('Backup restored.');
  } catch {
    say('That file is not a FilmDeutsch backup.');
  } finally {
    e.target.value = '';
  }
};

/* ---------- AI tutor ---------- */

function renderAi() {
  const { key, models = [], model } = state.ai;
  $('ai-model').replaceChildren(...models.map((m) => el('option', { value: m.id, textContent: m.name, selected: m.id === model })));
  $('ai-model-label').hidden = !models.length;
  for (const id of ['quiz', 'ai-explain', 'ai-correct']) $(id).disabled = !key;
  $('ai-remove').hidden = !key;
  if (!key) $('ai-setup').open = true;
}
async function withAi(message, work) {
  const buttons = ['quiz', 'ai-explain', 'ai-correct', 'ai-save'];
  buttons.forEach((id) => { $(id).disabled = true; });
  $('ai-status').textContent = message;
  try {
    await work();
    $('ai-status').textContent = '';
  } catch (e) {
    $('ai-status').textContent = e instanceof TypeError ? 'The AI service could not be reached. Check your internet connection.' : e.message;
  } finally {
    $('ai-save').disabled = false;
    renderAi();
  }
}
$('ai-save').onclick = () => withAi('Checking the key', async () => {
  const key = $('ai-key').value.trim();
  if (!key) throw new Error('Paste your API key first.');
  const models = await listModels(key);
  // The service lists its newest models first.
  const model = (models.find((m) => /opus/.test(m.id)) || models[0]).id;
  await store.set({ ai: { key, models, model } });
  state.ai = { key, models, model };
  $('ai-key').value = '';
  $('ai-setup').open = false;
});
$('ai-remove').onclick = () => store.remove('ai');
$('ai-model').onchange = (e) => patch('ai', { model: e.target.value });

const textTask = (task, message) => () => withAi(message, async () => {
  const text = $('ai-text').value.trim();
  if (!text) throw new Error('Paste or write a German text first.');
  $('ai-answer').textContent = await task(state.ai, text);
});
$('ai-explain').onclick = textTask(explain, 'Reading your text');
$('ai-correct').onclick = textTask(correct, 'Correcting your text');

$('quiz').onclick = () => withAi('Writing your quiz', async () => {
  const pool = [...new Map(collectAll().vocabulary.filter((s) => !/^Groß/.test(s.title)).flatMap((s) => s.items).map((i) => [i.word, i])).values()];
  if (pool.length < 5) throw new Error('Save at least five words first, then come back for a quiz.');
  // Practise the words that are least well known, in random order.
  const box = (i) => state.cards[i.word]?.box || 0;
  const words = pool.map((i) => ({ i, r: box(i) + Math.random() * 2 })).sort((a, b) => a.r - b.r).slice(0, 12).map((x) => x.i);
  const questions = await makeQuiz(state.ai, words);
  const result = el('p', { role: 'status' });
  const form = el('form', {}, ...questions.map((q, n) => el('fieldset', {},
    el('legend', { lang: 'de', textContent: `${n + 1}. ${q.question}` }),
    ...q.options.map((o) => el('label', { lang: 'de' }, el('input', { type: 'radio', name: `q${n}`, value: o, required: true }), ` ${o}`)),
    el('p', { className: 'soft', hidden: true, textContent: `Answer: ${q.answer}. ${q.explanation}` }))),
  el('button', { className: 'main', textContent: 'Check answers' }), result);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const given = new FormData(form);
    const score = questions.filter((q, n) => given.get(`q${n}`) === q.answer).length;
    form.querySelectorAll('.soft').forEach((p) => { p.hidden = false; });
    form.querySelectorAll('input, button').forEach((i) => { i.disabled = true; });
    result.textContent = `${score} of ${questions.length} right.`;
    const { quizzes = [] } = await store.get('quizzes');
    await store.set({ quizzes: [...quizzes, { date: dayKey(), score, total: questions.length }] });
  };
  $('quiz-area').replaceChildren(form);
});

// Refresh while a film plays, but not on every single line.
let pending;
chrome.storage.onChanged.addListener(() => { clearTimeout(pending); pending = setTimeout(load, 300); });
load();
