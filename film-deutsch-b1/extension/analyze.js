import { NOUNS, VERBS, ADJECTIVES, PHRASES, VERB_PREPOSITIONS, BASIC } from './lexicon.js';

const words = (s) => s.match(/\p{L}+(?:['’-]\p{L}+)*/gu) || [];
const clauses = (s) => s.split(/[,.;:!?…–"„“»«]+/).map(words).filter((c) => c.length);
// Entries end at a ";" or newline that is followed by another "x = y" entry,
// so an English meaning may itself contain a semicolon.
const entries = (text) => text.trim().split(/;\s*(?=[^;=]+ = )|\n/).map((e) => e.trim()).filter(Boolean)
  .map((e) => { const i = e.indexOf(' = '); return [e.slice(0, i), e.slice(i + 3)]; });

/* ---------- dictionary lookup tables ---------- */

const nounForms = new Map();
const nounTails = [];
for (const [theme, list] of Object.entries(NOUNS)) {
  for (const [head, en] of entries(list)) {
    const [, article, sg, pl] = head.match(/^(\S+) ([^/]+)\/(.+)$/);
    const entry = { word: `${article} ${sg}`, plural: pl === '-' ? '' : pl, en, theme };
    const forms = [sg, `${sg}s`, `${sg}es`];
    if (pl !== '-') forms.push(pl, `${pl}n`);
    forms.forEach((f) => { if (!nounForms.has(f)) nounForms.set(f, entry); });
    if (sg.length >= 3) nounTails.push([sg.toLowerCase(), article], ...(pl === '-' ? [] : [[pl.toLowerCase(), article]]));
  }
}
nounTails.sort((a, b) => b[0].length - a[0].length);

function verbForms(inf, strong) {
  const stem = inf.replace(/e?n$/, '');
  const e = /([td]|[^aeiouäöülrhmn][mn])$/.test(stem) ? 'e' : '';
  const present = [inf, `${stem}e`, `${stem}${e}st`, `${stem}${e}t`];
  if (strong) {
    const [pres, past, part] = strong.split('/').map((x) => x.trim());
    const pasts = past.endsWith('e') ? [past, `${past}st`, `${past}n`] : [past, `${past}st`, `${past}en`];
    return { stem, finite: [...present, ...pres.split(','), ...pasts], part };
  }
  const noGe = /^(be|ver|er|ent|ge|zer|über|unter)/.test(inf) || inf.endsWith('ieren');
  return {
    stem,
    finite: [...present, stem, `${stem}${e}te`, `${stem}${e}test`, `${stem}${e}ten`, `${stem}${e}tet`],
    part: `${noGe ? '' : 'ge'}${stem}${e}t`,
  };
}

const verbLookup = new Map();
const separable = [];
const participles = new Set(['gewesen', 'gehabt', 'gemacht', 'gesagt', 'getan', 'gewusst', 'geworden', 'gekonnt', 'gewollt']);
const infinitives = new Set(['sein', 'haben', 'werden', 'machen', 'sagen', 'tun', 'wissen', 'können', 'müssen']);
for (const [head, rest] of entries(VERBS)) {
  const [en, strong] = rest.split('|').map((x) => x.trim());
  const [prefix, base] = head.includes('·') ? head.split('·') : ['', head];
  const f = verbForms(base, strong);
  const entry = { word: prefix + base, en, note: `${prefix ? `${prefix}|${base} · ` : ''}Partizip II: ${prefix}${f.part}` };
  infinitives.add(entry.word);
  participles.add(prefix + f.part);
  const joined = [...f.finite, f.part].map((x) => prefix + x);
  if (prefix) {
    joined.push(`${prefix}zu${base}`);
    separable.push({ prefix, forms: new Set([...f.finite, f.stem]), entry });
  }
  joined.forEach((x) => { if (prefix || !verbLookup.has(x)) verbLookup.set(x, entry); });
}

const adjLookup = new Map();
for (const [word, en] of entries(ADJECTIVES)) {
  const entry = { word, en };
  const stem = word === 'teuer' ? 'teur' : word.replace(/e$/, '');
  [word, ...['e', 'er', 'es', 'en', 'em'].map((x) => stem + x)].forEach((f) => {
    if (f === word || !adjLookup.has(f)) adjLookup.set(f, entry);
  });
}

const phraseList = entries(PHRASES).map(([de, en]) => ({
  word: de, en, re: new RegExp(`(?<!\\p{L})${de.replace(/ /g, '\\s+')}(?!\\p{L})`, 'iu'),
}));

/* ---------- text preparation ---------- */

const cleanLine = (s) => s
  .replace(/<[^>]+>|\{\\[^}]*\}/g, '')
  .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')   // sound descriptions such as [Musik]
  .replace(/[♪♫]/g, ' ');

/** Joins subtitle lines back into full sentences. */
export function toSentences(lines) {
  const out = [];
  let open = null;
  const close = () => {
    if (open && words(open.text).length) out.push(open);
    open = null;
  };
  // Automatic captions have no punctuation. Cut those into readable pieces instead.
  const unpunctuated = lines.length > 5 && lines.filter((l) => /[.!?…,]/.test(l.text)).length / lines.length < 0.2;
  for (const { t, text } of lines) {
    if (open && (t - open.last > 8 || (unpunctuated && words(open.text).length >= 12))) close();
    for (const row of cleanLine(text).split('\n')) {
      const newSpeaker = /^\s*[-–‐]\s*/.test(row);
      if (newSpeaker) close();
      const body = row.replace(/^\s*[-–‐]\s*/, '').replace(/\s+/g, ' ').trim();
      if (!body) continue;
      for (const piece of body.split(/(?<=[.!?…]["“»]?)\s+(?=["„«]?[\p{Lu}\d])/u)) {
        open = open ? { ...open, text: `${open.text} ${piece}`, last: t } : { t, last: t, text: piece };
        if (/[.!?…]["“»]?$/.test(piece)) close();
      }
    }
  }
  close();
  const seen = new Set();
  return out.map(({ t, text }) => ({ t, text }))
    .filter((s) => { const k = s.text.toLowerCase(); return !seen.has(k) && seen.add(k); });
}

export function looksGerman(sentences) {
  const all = sentences.flatMap((s) => words(s.text.toLowerCase()));
  const common = new Set('ich du er sie es wir der die das und nicht ist ein eine zu den mit was auf für dass hab habe bin'.split(' '));
  return all.length < 30 || all.filter((w) => common.has(w)).length / all.length > 0.12;
}

/* ---------- grammar ---------- */

const NOT_PARTICIPLE = new Set('gegen gern gerne genug gestern gesund gehen geben gelten gewinnen genießen geschehen geht gibt gehört gefällt gewinnt geheimnis genau gerade gleich'.split(' '));
const isParticiple = (w) => participles.has(w) || /^\p{L}{3,}iert$/u.test(w)
  || (/^(be|ver|er|ent|zer)\p{L}{3,}t$/u.test(w) && !adjLookup.has(w))
  || (/^(ab|an|auf|aus|ein|mit|vor|zu|weg|los|her|hin|nach|um|zurück|weiter)?ge\p{L}{2,}(t|en)$/u.test(w) && !NOT_PARTICIPLE.has(w) && !infinitives.has(w));
const isInfinitive = (w) => infinitives.has(w) || /^\p{Ll}{2,}(en|ern|eln)$/u.test(w);
const has = (c, re) => c.some((w) => re.test(w));
const HAVE_BE = /^(habe?|hast|hat|haben|habt|bin|bist|ist|sind|seid)$/;
const WERDEN = /^(werde|wirst|wird|werden|werdet)$/;

const SUB = 'weil|dass|obwohl|wenn|als|bevor|nachdem|damit|während|ob|sobald|falls|bis|seitdem|solange';
// Every test receives the sentence and its lower-cased clauses (last word = c.at(-1)).
const GRAMMAR = [
  ['Nebensätze (weil, dass, wenn …)', 'The verb goes to the end: …, weil ich keine Zeit habe.',
    (s) => new RegExp(`(^(${SUB})|,\\s+(und\\s+)?(weil|dass|obwohl|wenn|als|bevor|nachdem|damit|während|ob|sobald|falls|bis|seitdem|solange))\\s+(ich|du|er|sie|es|wir|ihr|man|der|die|das|mein|meine|dein|deine|sein|seine|ihre|unser|unsere|ein|eine|kein|keine|jemand|niemand|alle|alles|hier|dir|mir|dich|mich|uns|sich|so|etwas|nichts|\\p{Lu}\\p{L}+)\\s`, 'iu').test(s) && !/^(damit|bis|während)\s+(ist|war|das|dem|den)\s/i.test(s)],
  ['Relativsätze', 'Describes a noun: der Mann, der dort steht.',
    (s) => {
      const m = s.match(/\s\p{Lu}\p{L}+,\s+(?:(?:mit|von|in|auf|für|an|zu|bei|über)\s+)?(der|die|das|den|dem|deren|dessen|denen)\s+([^,.!?]+)/u);
      return Boolean(m) && words(m[2]).length >= 2 && /(t|en|st|te|war|bin|sah|kam|habe|hab|sind|ist|muss|kann|will)$/.test(words(m[2]).at(-1))
        && !/^(ist|sind|war|waren|hat|habe|haben|hatte|wird|kann|muss|will|soll|darf|bin)$/.test(words(m[2])[0]);
    }],
  ['Infinitiv mit zu / um … zu', 'Ich versuche, pünktlich zu sein. · …, um Deutsch zu lernen.',
    (s, cs) => cs.some((c) => (c.at(-2) === 'zu' && isInfinitive(c.at(-1)) && !BASIC.has(c.at(-1)))
      || (c.at(-2) === 'zu' && infinitives.has(c.at(-1)) && c.at(-1) !== 'sein') || (c.at(-2) === 'zu' && c.at(-1) === 'sein')
      || separable.some((v) => c.at(-1) === `${v.prefix}zu${v.entry.word.slice(v.prefix.length)}`))],
  ['Perfekt', 'haben/sein + Partizip II: Ich habe gewartet. Er ist gegangen.',
    (s, cs) => cs.some((c) => has(c, HAVE_BE) && c.slice(-2).some(isParticiple) && !c.includes('worden'))],
  ['Präteritum (war, hatte, konnte …)', 'Simple past, mostly with sein, haben and modal verbs.',
    (s, cs) => cs.some((c) => has(c, /^(war|warst|waren|wart|hatte|hattest|hatten|konnte|konntest|konnten|musste|musstest|mussten|wollte|wolltest|wollten|durfte|durften|wusste|wussten|wurde|wurden|gab|ging|kam|sagte|dachte|stand|fand)$/))],
  ['Konjunktiv II (würde, hätte, wäre, könnte …)', 'Politeness, wishes and unreal situations: Ich hätte gern … · Wenn ich Zeit hätte, …',
    (s, cs) => cs.some((c) => has(c, /^(würde|würdest|würden|würdet|hätte|hättest|hätten|wäre|wärst|wären|könnte|könntest|könnten|müsste|müsstest|müssten|dürfte|dürften|möchte|möchtest|möchten|wüsste|solltest|sollten)$/))],
  ['Passiv', 'werden + Partizip II: Das Auto wird repariert.',
    (s, cs) => cs.some((c) => has(c, /^(werde|wirst|wird|werden|wurde|wurden|worden)$/) && c.slice(-2).some((w) => isParticiple(w) && w !== 'geworden'))],
  ['Futur I', 'werden + Infinitiv: Ich werde dich anrufen.',
    (s, cs) => cs.some((c) => has(c.slice(0, -1), WERDEN) && isInfinitive(c.at(-1)) && !isParticiple(c.at(-1)) && !/^(werden|worden)$/.test(c.at(-1)))],
  ['Zweiteilige Konnektoren', 'entweder … oder · nicht nur … sondern auch · weder … noch · sowohl … als auch · zwar … aber · je … desto',
    (s) => /entweder\b.*\boder\b|nicht nur\b.*\bsondern\b|weder\b.*\bnoch\b|sowohl\b.*\bals auch\b|zwar\b.*\baber\b|\bje\b.*\bdesto\b/i.test(s)],
  ['deshalb, trotzdem, außerdem …', 'After these words the verb comes straight away: Deshalb bleibe ich hier.',
    (s, cs) => cs.some((c) => has(c, /^(deshalb|deswegen|darum|trotzdem|außerdem|sonst|jedoch|dennoch)$/))],
];

/* ---------- vocabulary ---------- */

const DIE = /(ung|heit|keit|schaft|tion|tät)$/, DAS = /(chen|lein|ment)$/, DER = /(ismus|ling)$/;
function guessNoun(w) {
  const singular = w.replace(/(ung|heit|keit|schaft|tion|tät)en$/, '$1');
  const byEnding = DIE.test(singular) ? 'die' : DAS.test(w) ? 'das' : DER.test(w) ? 'der' : '';
  if (byEnding) return { word: `${byEnding} ${singular}`, note: 'article worked out from the ending' };
  const tail = nounTails.find(([t]) => w.length > t.length + 2 && w.toLowerCase().endsWith(t));
  // The tail may be the plural, so show the article separately, not as "der Haustüren".
  return tail && { word: w, note: `compound noun, gender: ${tail[1]}` };
}

/** Turns captured subtitle lines into the sections of the study page. */
export function analyze(lines) {
  const sentences = toSentences(lines);
  const themes = new Map(Object.keys(NOUNS).map((t) => [t, new Map()]));
  const verbs = new Map(), adjectives = new Map(), moreNouns = new Map(), names = new Map(), moreWords = new Map();
  const phrases = new Map(), prepositions = new Map();
  const add = (map, entry, example) => {
    const item = map.get(entry.word) || { en: '', ...entry, count: 0, example };
    delete item.re;
    item.count++;
    map.set(entry.word, item);
  };

  for (const { text } of sentences) {
    phraseList.filter((p) => p.re.test(text)).forEach((p) => add(phrases, p, text));
    const found = new Set();
    // Split at und/oder too: in "Pass auf dich auf und sag …" the prefix ends its own part.
    for (const clause of clauses(text.replace(/\s(und|oder|aber|denn|sondern)\s/g, ', '))) {
      const last = clause.at(-1).toLowerCase();
      const split = separable.filter((v) => v.prefix === last);
      clause.forEach((w, i) => {
        const low = w.toLowerCase();
        // Capital letters say nothing at the start of a sentence or a quotation.
        const start = i === 0 && new RegExp(`(^|[.!?…:"„»«]\\s*)${w}`, 'u').test(text);
        const capital = w !== low;
        if (capital && nounForms.has(w) && !(start && (BASIC.has(low) || verbLookup.has(low)))) {
          const n = nounForms.get(w);
          if (!(BASIC.has(low) && i === 0)) return add(themes.get(n.theme), n, text);
        }
        if (!capital || start) {
          const sep = split.find((v) => i < clause.length - 1 && v.forms.has(low));
          const verb = sep?.entry || (!BASIC.has(low) && verbLookup.get(low));
          if (verb) { found.add(verb.word); return add(verbs, verb, text); }
        }
        if (BASIC.has(low) || low.length < 3) return;
        if (!capital || start) {
          const adj = adjLookup.get(low);
          if (adj) return add(adjectives, adj, text);
        }
        if (!capital) {
          if (!split.length || i !== clause.length - 1) add(moreWords, { word: low }, text);
          return;
        }
        const guess = guessNoun(w);
        if (guess) add(moreNouns, guess, text);
        else if (!start) add(names, { word: w }, text);
      });
      const low = clause.map((w) => w.toLowerCase());
      for (const [verb, prep, kase, en] of VERB_PREPOSITIONS) {
        // A clause-final preposition is a separable prefix ("Hör auf"), not an object.
        if (found.has(verb) && low.slice(0, -1).includes(prep)) add(prepositions, { word: `${verb} ${prep} + ${kase}`, en }, text);
      }
      found.clear();
    }
  }

  const grammar = GRAMMAR.map(([title, rule, test]) => ({
    title, rule,
    examples: sentences.filter(({ text }) => test(text, clauses(text).map((c) => c.map((w) => w.toLowerCase())))),
  })).filter((g) => g.examples.length);

  const list = (map) => [...map.values()].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'de'));
  return {
    sentences,
    german: looksGerman(sentences),
    vocabulary: [
      ...[...themes].map(([theme, map]) => ({ title: `Nomen: ${theme}`, items: list(map) })),
      { title: 'Verben', items: list(verbs) },
      { title: 'Adjektive & Adverbien', items: list(adjectives) },
      { title: 'Verben mit Präposition', items: list(prepositions) },
      { title: 'Redemittel & feste Ausdrücke', items: list(phrases) },
      { title: 'Weitere Nomen', items: list(moreNouns) },
      { title: 'Weitere Wörter', items: list(moreWords) },
      { title: 'Großgeschrieben: Nomen oder Namen', items: list(names) },
    ].filter((s) => s.items.length),
    grammar,
  };
}

/** Dictionary form, plural and meaning for a word the learner saved by hand. */
export function lookup(raw) {
  const text = raw.trim().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  const word = text.replace(/^(der|die|das|den|dem|ein|eine|einen)\s+(?=\S+$)/i, '');
  const low = word.toLowerCase();
  const noun = nounForms.get(word) || nounForms.get(low[0]?.toUpperCase() + low.slice(1));
  const other = verbLookup.get(low) || adjLookup.get(low);
  const phrase = phraseList.find((p) => p.word.toLowerCase() === low);
  const hit = (word !== low && noun) || other || noun || phrase || (word !== low && !/\s/.test(word) && guessNoun(word));
  const { re, ...entry } = hit || { word: text };
  return { en: '', ...entry };
}

/** Combines the notes of several films, videos and texts into one notebook. */
export function mergeNotes(notes) {
  const sections = new Map(), grammar = new Map();
  for (const { name, data } of notes) {
    for (const { title, items } of data.vocabulary) {
      const section = sections.get(title) || sections.set(title, new Map()).get(title);
      for (const item of items) {
        const old = section.get(item.word);
        section.set(item.word, old ? { ...old, count: old.count + item.count } : { ...item, from: name });
      }
    }
    for (const g of data.grammar) {
      const old = grammar.get(g.title);
      grammar.set(g.title, { ...g, examples: [...(old?.examples || []), ...g.examples] });
    }
  }
  const order = [...Object.keys(NOUNS).map((t) => `Nomen: ${t}`), 'Verben', 'Adjektive & Adverbien', 'Verben mit Präposition',
    'Redemittel & feste Ausdrücke', 'Weitere Nomen', 'Weitere Wörter', 'Großgeschrieben: Nomen oder Namen'];
  return {
    german: true,
    sentences: notes.flatMap((n) => n.data.sentences),
    vocabulary: order.filter((t) => sections.has(t)).map((title) => ({ title, items: [...sections.get(title).values()].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'de')) })),
    grammar: GRAMMAR.filter(([t]) => grammar.has(t)).map(([t]) => grammar.get(t)),
  };
}

/* ---------- import and export ---------- */

/** Reads .srt / .vtt files, or plain pasted text. */
export function parseSubtitles(raw) {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const stamp = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,]\d{1,3}\s*-->.*/;
  if (!stamp.test(text)) return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => ({ t: i, text: l }));
  return text.split(/\n\s*\n/).flatMap((block) => {
    const rows = block.split('\n');
    const at = rows.findIndex((r) => stamp.test(r));
    if (at < 0) return [];
    const [, h = 0, m, s] = rows[at].match(stamp);
    const body = rows.slice(at + 1).join('\n').trim();
    return body ? [{ t: h * 3600 + m * 60 + +s, text: body }] : [];
  });
}

export const clock = (t) => [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((n) => String(n).padStart(2, '0')).join(':');

export function toMarkdown(title, data, translations = {}) {
  const tr = (de, en) => en || translations[de] || '';
  const out = [`# ${title}: B1 study notes`, ''];
  out.push('## 1. Wortschatz', '');
  for (const s of data.vocabulary) {
    out.push(`### ${s.title}`, '');
    for (const i of s.items) {
      const en = tr(i.word, i.en);
      out.push(`- **${i.word}**${i.plural ? ` (Pl. ${i.plural})` : ''}${en ? `: ${en}` : ''}${i.note ? ` _(${i.note})_` : ''}`, ...(i.example ? [`  - ${i.example}`] : []));
    }
    out.push('');
  }
  out.push('## 2. Grammatik', '');
  for (const g of data.grammar) out.push(`### ${g.title}`, '', `_${g.rule}_`, '', ...g.examples.map((e) => `- ${e.text}`), '');
  out.push('## 3. Alle Sätze', '');
  for (const s of data.sentences) out.push(`- ${s.text}${translations[s.text] ? ` (${translations[s.text]})` : ''}`);
  return `${out.join('\n')}\n`;
}
