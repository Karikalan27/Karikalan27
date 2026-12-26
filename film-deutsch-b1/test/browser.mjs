// Loads the real extension in Chromium against a stand-in for the Netflix player.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const ext = new URL('../extension', import.meta.url).pathname;
const ctx = await chromium.launchPersistentContext(mkdtempSync(`${tmpdir()}/fd-`), {
  channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 850 },
});
const errors = [];
ctx.on('page', (p) => { p.on('pageerror', (e) => errors.push(e.message)); });
await ctx.route('https://www.netflix.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body:
  '<video></video><div data-uia="video-title"><h4>Testfilm</h4></div><div class="player-timedtext"></div>' }));
const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const player = await ctx.newPage();
await player.goto('https://www.netflix.com/watch/123');
const show = async (html) => {
  await player.evaluate((h) => { document.querySelector('.player-timedtext').innerHTML = h && `<div class="player-timedtext-text-container"><span>${h}</span></div>`; }, html);
  await player.waitForTimeout(450);
};
for (const line of ['Ich habe meinen Schlüssel<br>verloren,', 'weil ich keine Zeit hatte.', '', 'weil ich keine Zeit hatte.', 'Ruf mich morgen an!']) await show(line);

const study = await ctx.newPage();
await study.goto(`chrome-extension://${new URL(worker.url()).host}/study.html`);
await study.waitForSelector('#notes h3');
assert.equal(await study.textContent('#title'), 'Testfilm');
const notes = await study.textContent('#notes');
assert.ok(notes.includes('Ich habe meinen Schlüssel verloren, weil ich keine Zeit hatte.'));
assert.ok(notes.includes('anrufen'));
assert.equal((await worker.evaluate(() => chrome.storage.local.get('film:123')))['film:123'].lines.length, 3);

await show('Das ist eine gute Idee.');
await study.waitForFunction(() => document.querySelector('#notes').textContent.includes('die Idee'));
// Still works if Netflix renames the inner subtitle box.
await player.evaluate(() => { document.querySelector('.player-timedtext').innerHTML = '<div><span>Wo ist der Koffer?</span></div>'; });
await study.waitForFunction(() => document.querySelector('#notes').textContent.includes('der Koffer'));
await study.uncheck('#capture');
await show('Diese Zeile bleibt draußen.');
await study.waitForTimeout(1300);
assert.ok(!(await study.textContent('#notes')).includes('draußen'));

await study.click('#cards');
await study.click('#card-show');
assert.ok((await study.textContent('#card-en')).length > 1);
await study.click('#card-known');
await study.click('#card-close');
const [file] = await Promise.all([study.waitForEvent('download'), study.click('#markdown')]);
assert.equal(file.suggestedFilename(), 'Testfilm B1.md');
study.on('dialog', (d) => d.accept());
await study.click('#delete');
await study.waitForSelector('#empty:not([hidden])');
await study.click('#sample');
await study.waitForSelector('#notes h3');
await study.click('#add');
await study.fill('#import-title', 'Mein Text');
await study.fill('#import-text', 'Ich warte auf den Zug.');
await study.click('#importer button.main');
await study.waitForFunction(() => document.querySelector('#title').textContent === 'Mein Text');
assert.ok((await study.textContent('#notes')).includes('warten auf + Akk.'));
if (process.argv[2]) {
  await study.selectOption('#films', { label: 'Practice scene' });
  await study.screenshot({ path: process.argv[2] });
}
assert.deepEqual(errors, []);
await ctx.close();
console.log('browser test passed');
