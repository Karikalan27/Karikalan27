import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, answer, buildDeck, progress, streak } from '../extension/srs.js';

const today = '2026-02-27';
test('right answers wait longer, a wrong answer starts again', () => {
  assert.deepEqual(answer(undefined, true, today), { box: 1, due: '2026-02-28' });
  assert.deepEqual(answer({ box: 1 }, true, today), { box: 2, due: '2026-03-02' });
  assert.deepEqual(answer({ box: 5 }, true, today), { box: 5, due: '2026-03-29' });
  assert.deepEqual(answer({ box: 4 }, false, today), { box: 0, due: today });
});
test('the deck holds due words first, then a limited number of new ones', () => {
  const items = ['a', 'b', 'c', 'd', 'a'].map((word) => ({ word }));
  const cards = { b: { box: 1, due: today }, c: { box: 2, due: '2026-03-05' } };
  assert.deepEqual(buildDeck(items, cards, today, 1).map((i) => i.word), ['b', 'a']);
});
test('streak and totals', () => {
  const log = { [today]: { reviews: 4, right: 3 }, [addDays(today, -1)]: { reviews: 4, right: 3 }, [addDays(today, -3)]: { reviews: 2, right: 2 } };
  assert.equal(streak(log, today), 2);
  assert.equal(streak(log, addDays(today, 1)), 2);
  assert.equal(streak(log, addDays(today, 2)), 0);
  assert.deepEqual(progress({ a: { box: 4 }, b: { box: 1 } }, log, today), { studied: 2, learned: 1, reviews: 10, accuracy: 80, activeDays: 3, streak: 2 });
});
