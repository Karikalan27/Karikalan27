import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start } from './setup.mjs';

const { ctx, errors, studyUrl, get, worker } = await start({});
await worker.evaluate(() => chrome.storage.local.set({ known: { suchen: true } })); // data from version 1
const page = await ctx.newPage();
await page.goto(studyUrl);
await page.waitForSelector('#empty:not([hidden])');
assert.equal((await get('cards')).suchen.box, 3);
await page.click('#sample');
await page.waitForSelector('#notes h3');

// Words by hand
await page.click('#add-word');
await page.fill('#word-text', 'Quatsch');
await page.fill('#word-en', 'nonsense');
await page.click('#word-dialog button.main');
await page.waitForFunction(() => document.querySelector('#notes').textContent.includes('Quatsch: nonsense'));

// Review
await page.click('#cards');
for (const button of ['#card-known', '#card-again', '#card-known']) {
  await page.click('#card-show');
  assert.ok((await page.textContent('#card-en')).length > 1);
  await page.click(button);
}
await page.click('#card-close');
await page.click('[data-view=progress]');
await page.waitForFunction(() => document.querySelector('#facts').textContent.includes('67%'));
assert.ok(!(await page.inputValue('#cv')).includes('Exam result'));
await page.fill('#exam-result', 'B1, 85/100');
await page.press('#exam-result', 'Tab');
await page.waitForFunction(() => document.querySelector('#cv').value.includes('Exam result: B1, 85/100.'));

// AI tutor, against a fake service
let request, quizMode = 'ok';
await ctx.route('https://api.anthropic.com/**', (r) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
  if (r.request().headers()['x-api-key'] !== 'good') return r.fulfill({ status: 401, headers: cors, json: { error: { message: 'x' } } });
  if (r.request().url().includes('/models')) return r.fulfill({ headers: cors, json: { data: [{ id: 'small', display_name: 'Small' }, { id: 'test-opus', display_name: 'Big' }] } });
  request = r.request().postDataJSON();
  if (quizMode === 'refusal') return r.fulfill({ headers: cors, json: { stop_reason: 'refusal', content: [] } });
  const text = request.output_config ? JSON.stringify({ questions: [
    { question: 'Ich ___ den Schlüssel.', options: ['suche', 'sucht', 'suchst', 'gesucht'], answer: 'suche', explanation: 'First person.' },
    { question: 'broken', options: ['a', 'b'], answer: 'c', explanation: '' }] }) : 'An explanation.';
  return r.fulfill({ headers: cors, json: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] } });
});
await page.click('[data-view=tutor]');
await page.fill('#ai-key', 'bad');
await page.click('#ai-save');
await page.waitForFunction(() => document.querySelector('#ai-status').textContent.includes('not accepted'));
await page.fill('#ai-key', 'good');
await page.click('#ai-save');
await page.waitForFunction(() => !document.querySelector('#quiz').disabled);
await page.click('#quiz');
await page.waitForSelector('#quiz-area fieldset');
assert.equal(request.model, 'test-opus');
assert.equal(await page.locator('#quiz-area fieldset').count(), 1);
await page.check('#quiz-area input[value=suche]');
await page.click('#quiz-area button');
await page.waitForFunction(() => document.querySelector('#quiz-area').textContent.includes('1 of 1 right'));
await page.fill('#ai-text', 'Ich bin müde.');
await page.click('#ai-explain');
await page.waitForFunction(() => document.querySelector('#ai-answer').textContent === 'An explanation.');
quizMode = 'refusal';
await page.click('#ai-correct');
await page.waitForFunction(() => document.querySelector('#ai-status').textContent.includes('declined'));

// Backup leaves out the key and restores the notes
await page.click('[data-view=progress]');
const [backup] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
const path = await backup.path();
assert.ok(!('ai' in JSON.parse(readFileSync(path))));
page.on('dialog', (d) => d.accept());
await worker.evaluate(() => chrome.storage.local.remove('clips'));
await page.setInputFiles('#restore', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"clips":5}') });
await page.waitForFunction(() => document.querySelector('#progress-status').textContent.includes('not a FilmDeutsch'));
await page.setInputFiles('#restore', path);
await page.waitForFunction(() => document.querySelector('#progress-status').textContent.includes('restored'));
assert.equal((await get('clips')).length, 1);

// Download, text import, delete
await page.click('[data-view=notes]');
await page.click('#add');
await page.fill('#import-title', 'Mein Text');
await page.fill('#import-text', 'Ich warte auf den Zug.');
await page.click('#importer button.main');
await page.waitForFunction(() => document.querySelector('#title').textContent === 'Mein Text');
const [file] = await Promise.all([page.waitForEvent('download'), page.click('#markdown')]);
assert.equal(file.suggestedFilename(), 'Mein Text B1.md');
await page.click('#delete');
await page.waitForFunction(() => document.querySelector('#title').textContent === 'All my notes');

assert.deepEqual(errors, []);
await ctx.close();
console.log('study test passed');
