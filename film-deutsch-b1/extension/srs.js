// Spaced repetition with Leitner boxes: each right answer moves a word up a box
// and makes the wait longer, a wrong answer sends it back to the start.
export const WAIT_DAYS = [0, 1, 3, 7, 14, 30];
export const LEARNED_BOX = 4;

export function dayKey(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}
export function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + days));
}

export function answer(card, right, today) {
  const box = right ? Math.min((card?.box || 0) + 1, WAIT_DAYS.length - 1) : 0;
  return { box, due: right ? addDays(today, WAIT_DAYS[box]) : today };
}

/** Words to review today: everything due first, then a few new ones. */
export function buildDeck(items, cards, today, newLimit = 15) {
  const unique = [...new Map(items.map((i) => [i.word, i])).values()];
  const due = unique.filter((i) => cards[i.word] && cards[i.word].due <= today);
  return [...due, ...unique.filter((i) => !cards[i.word]).slice(0, newLimit)];
}

export function streak(log, today) {
  let day = log[today]?.reviews ? today : addDays(today, -1);
  let n = 0;
  while (log[day]?.reviews) { n++; day = addDays(day, -1); }
  return n;
}

export function progress(cards, log, today) {
  const days = Object.values(log);
  const reviews = days.reduce((n, d) => n + (d.reviews || 0), 0);
  const right = days.reduce((n, d) => n + (d.right || 0), 0);
  return {
    studied: Object.keys(cards).length,
    learned: Object.values(cards).filter((c) => c.box >= LEARNED_BOX).length,
    reviews,
    accuracy: reviews ? Math.round((right / reviews) * 100) : 0,
    activeDays: days.filter((d) => d.reviews).length,
    streak: streak(log, today),
  };
}
