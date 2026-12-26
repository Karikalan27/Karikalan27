import assert from 'node:assert/strict';
import { start } from './setup.mjs';

const { ctx, worker, errors, studyUrl, get } = await start({
  'www.netflix.com': '<video></video><div data-uia="video-title"><h4>Testfilm</h4></div><div class="player-timedtext"></div>',
  'www.youtube.com': '<title>(2) Deutsch lernen - YouTube</title><div class="html5-video-player"><video></video><div id="c"></div></div>',
  'www.reddit.com': '<p>Das ist mir egal. Meine <b id="w">Wohnungen</b> sind zu teuer! Noch ein Satz.</p>',
});
const wait = (p) => p.waitForTimeout(350);

// Netflix: joined, stored once, still works when the inner box is renamed.
const netflix = await ctx.newPage();
await netflix.goto('https://www.netflix.com/watch/123');
const show = async (html, cls = 'player-timedtext-text-container') => {
  await netflix.evaluate(([h, c]) => { document.querySelector('.player-timedtext').innerHTML = h && `<div class="${c}"><span>${h}</span></div>`; }, [html, cls]);
  await wait(netflix);
};
for (const line of ['Ich habe meinen Schlüssel<br>verloren,', 'weil ich keine Zeit hatte.', '', 'weil ich keine Zeit hatte.']) await show(line);
await show('Wo ist der Koffer?', 'renamed');
const film = await get('film:123');
assert.deepEqual(film.lines.map((l) => l.text), ['Ich habe meinen Schlüssel\nverloren,', 'weil ich keine Zeit hatte.', 'Wo ist der Koffer?']);
assert.equal(film.title, 'Testfilm');

// YouTube: growing automatic captions, adverts skipped, other languages ignored.
const youtube = await ctx.newPage();
const captions = async (...lines) => {
  await youtube.evaluate((ls) => { document.querySelector('#c').innerHTML = ls.map((l) => `<span class="caption-visual-line"><span class="ytp-caption-segment">${l}</span></span>`).join('<br>'); }, lines);
  await wait(youtube);
};
await youtube.goto('https://www.youtube.com/watch?v=abc');
await captions('ich');
await captions('ich gehe heute');
await captions('ich gehe heute mit meiner Schwester', 'und');
await captions('und wir kaufen eine neue Lampe für die Küche');
await captions('weil die alte Lampe nicht mehr geht');
await captions();
assert.deepEqual((await get('film:abc')).lines.map((l) => l.text), ['ich gehe heute mit meiner Schwester', 'und wir kaufen eine neue Lampe für die Küche', 'weil die alte Lampe nicht mehr geht']);
assert.equal((await get('film:abc')).title, 'Deutsch lernen');
await youtube.evaluate(() => document.querySelector('.html5-video-player').classList.add('ad-showing'));
await captions('das ist nur Werbung und nicht der Film');
await captions();
assert.equal((await get('film:abc')).lines.length, 3);
await youtube.goto('https://www.youtube.com/watch?v=english');
for (const l of ['today we will look at how this works in practice', 'and then I will show you some of the best examples', 'that people have sent to me over the last year', 'so please stay with me until the end']) await captions(l);
await captions();
assert.equal(await get('film:english'), undefined);

// Any page: the selection and its sentence are saved, once.
const reddit = await ctx.newPage();
await reddit.goto('https://www.reddit.com/r/German/');
const saveSelection = async () => {
  await reddit.evaluate(() => getSelection().selectAllChildren(document.querySelector('#w')));
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://www.reddit.com/*' });
    await saveFromTab(tab, 0, 'Wohnungen');
  });
};
await saveSelection();
assert.equal(await reddit.textContent('#filmdeutsch-toast'), 'Saved: Wohnungen');
await saveSelection();
assert.match(await reddit.textContent('#filmdeutsch-toast'), /^Already/);
const clips = await get('clips');
assert.equal(clips.length, 1);
assert.deepEqual([clips[0].sentence, clips[0].site], ['Meine Wohnungen sind zu teuer!', 'reddit.com']);

// Everything meets in one notebook. Pausing stops collection.
const study = await ctx.newPage();
await study.goto(studyUrl);
await study.waitForSelector('#notes h3');
const notes = await study.textContent('#notes');
for (const part of ['Selbst gesammelt', 'die Wohnung', 'reddit.com', 'der Koffer', 'from Testfilm', 'die Küche']) assert.ok(notes.includes(part), part);
await study.uncheck('#capture');
await show('Diese Zeile bleibt draußen.');
assert.equal((await get('film:123')).lines.length, 3);

assert.deepEqual(errors, []);
await ctx.close();
console.log('capture test passed');
