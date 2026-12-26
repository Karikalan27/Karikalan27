import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, lookup, mergeNotes, parseSubtitles, toSentences, toMarkdown } from '../extension/analyze.js';
import { SAMPLE } from '../extension/sample.js';

const data = analyze(parseSubtitles(SAMPLE));
const section = (d, title) => d.vocabulary.find((s) => s.title.startsWith(title))?.items.map((i) => i.word) || [];
const grammar = (d, title) => d.grammar.find((g) => g.title.startsWith(title))?.examples.map((e) => e.text) || [];
const one = (text) => analyze([{ t: 0, text }]);

test('sentences split over several subtitles are joined', () => {
  assert.deepEqual(toSentences([{ t: 1, text: 'Ich glaube,' }, { t: 3, text: 'dass er\nkommt.' }, { t: 5, text: '- Ja.\n- Nein!' }, { t: 7, text: '[Musik]' }]).map((s) => s.text),
    ['Ich glaube, dass er kommt.', 'Ja.', 'Nein!']);
});

test('srt and vtt files are read', () => {
  assert.deepEqual(parseSubtitles('1\r\n00:01:02,500 --> 00:01:04,000\r\nHallo.\r\n\r\n2\r\n01:00:00,000 --> 01:00:02,000\r\nWer da?'), [{ t: 62, text: 'Hallo.' }, { t: 3600, text: 'Wer da?' }]);
  assert.deepEqual(parseSubtitles('WEBVTT\n\n00:05.000 --> 00:06.000\nHallo.'), [{ t: 5, text: 'Hallo.' }]);
});

test('nouns get article, plural and theme', () => {
  assert.ok(section(data, 'Nomen: Wohnen').includes('der Schlüssel'));
  assert.equal(data.vocabulary.flatMap((s) => s.items).find((i) => i.word === 'die Wohnung').plural, 'Wohnungen');
  assert.deepEqual(section(one('Das ist eine tolle Überzeugung.'), 'Weitere Nomen'), ['die Überzeugung']);
  assert.equal(analyze([{ t: 0, text: 'Wo ist die Haustür?' }]).vocabulary[0].items[0].note, 'compound noun, gender: die');
});

test('verbs are listed in the infinitive, separable verbs included', () => {
  const verbs = section(data, 'Verben');
  for (const v of ['verlieren', 'finden', 'sprechen', 'anrufen', 'anfangen', 'bewerben', 'freuen', 'aufpassen']) assert.ok(verbs.includes(v), v);
  assert.ok(!verbs.includes('rufen'));
  assert.ok(section(one('Er hat mich gestern angerufen.'), 'Verben').includes('anrufen'));
});

test('grammar sections find the right sentences and skip the wrong ones', () => {
  const expect = {
    Nebensätze: 'dass ich zu spät komme', Relativsätze: 'der neben mir sitzt', 'Infinitiv mit zu': 'einen Fehler zu machen', Perfekt: 'überall gesucht',
    Präteritum: 'konnte ihn nicht', Konjunktiv: 'mehr Zeit hätte', Passiv: 'renoviert', Futur: 'bestimmt schaffen', Zweiteilige: 'Entweder', deshalb: 'deshalb kenne',
  };
  for (const [title, part] of Object.entries(expect)) assert.ok(grammar(data, title).some((t) => t.includes(part)), title);
  assert.deepEqual(grammar(data, 'Futur'), ['Du wirst das Gespräch bestimmt schaffen.']);
  assert.deepEqual(grammar(data, 'Passiv'), ['Das Büro wird gerade renoviert, trotzdem arbeiten alle weiter.']);
  assert.deepEqual(grammar(data, 'Relativsätze'), ['Der Kollege, der neben mir sitzt, hat mir von der Firma erzählt.']);
  assert.deepEqual(grammar(one('Ich gehe nach Hause.'), 'Perfekt'), []);
  assert.deepEqual(grammar(one('Ich gehe zu den anderen.'), 'Infinitiv'), []);
});

test('phrases and verb + preposition pairs', () => {
  assert.ok(section(data, 'Redemittel').includes('sag mir Bescheid'));
  assert.ok(section(data, 'Verben mit').includes('freuen auf + Akk.'));
  assert.deepEqual(section(one('Hör auf!'), 'Verben mit'), []);
});

test('every dictionary entry has a meaning', () => {
  for (const s of data.vocabulary) for (const i of s.items) if (!/^(Weitere|Groß)/.test(s.title)) assert.ok(i.en, i.word);
});

test('a wrong subtitle language is noticed', () => {
  const english = 'I think that we should go home now because it is late and my mother will be waiting for us. She said that she would call the police if we did not come back before ten.';
  assert.equal(one(english).german, false);
  assert.equal(data.german, true);
});

test('notes export as headings and bullets', () => {
  const md = toMarkdown('Test', data);
  assert.match(md, /^# Test/);
  assert.match(md, /### Verben\n\n- \*\*/);
});

test('automatic captions without punctuation are cut into readable pieces', () => {
  const lines = Array.from({ length: 12 }, (_, i) => ({ t: i * 3, text: 'ich gehe heute mit meinem Bruder' }));
  assert.ok(toSentences(lines.map((l, i) => ({ ...l, text: `${l.text} ${'abcdefghijkl'[i]}` }))).every((s) => s.text.split(' ').length <= 20));
});

test('saved words are looked up in their dictionary form', () => {
  assert.equal(lookup('Wohnungen').word, 'die Wohnung');
  assert.equal(lookup('die Wohnung,').word, 'die Wohnung');
  assert.equal(lookup('verloren').word, 'verlieren');
  assert.equal(lookup('Keine Ahnung').en, 'no idea');
  assert.deepEqual(lookup('Quatsch'), { en: '', word: 'Quatsch' });
  assert.equal(lookup('...').word, '');
});

test('several sources become one notebook', () => {
  const merged = mergeNotes([{ name: 'A', data: one('Wo ist der Schlüssel?') }, { name: 'B', data: one('Der Schlüssel ist weg, weil ich ihn verloren habe.') }]);
  const key = merged.vocabulary.flatMap((s) => s.items).find((i) => i.word === 'der Schlüssel');
  assert.deepEqual([key.count, key.from], [2, 'A']);
  assert.equal(merged.sentences.length, 2);
  assert.ok(grammar(merged, 'Nebensätze').length);
});
