import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { nightEnding, londonTime, londonInstant, upcoming, toICS, addDays, DEFAULTS } from '../plan.js';
const T = JSON.parse(fs.readFileSync(new URL('../times.json', import.meta.url)));
const at = n => [londonTime(n.bed), londonTime(n.wake), n.sleep, n.rest];
test('winter needs one 7 hour sleep', () => assert.deepEqual(at(nightEnding('2026-12-29', T)), ['23:26', '06:26', 420, null]));
test('summer is limited by Isha', () => { const n = nightEnding('2027-06-21', T); assert.equal(londonTime(n.wake), '02:40'); assert.equal(+n.bed - +n.isha, 45 * 60000); assert.equal(londonTime(n.rest.start), '03:25'); assert.equal(n.total, 420); assert.equal(+n.up - +n.rest.start, (420 - n.sleep) * 60000); });
test('clock change nights keep real duration', () => { for (const [d, mins] of [['2027-03-28', 420], ['2027-10-31', 420]]) { const n = nightEnding(d, T); assert.equal(londonTime(n.fajr), T[d][0]); assert.equal(n.wake - n.bed, n.sleep * 60000); assert.equal(n.sleep, mins); } });
test('GMT and BST instants', () => { assert.equal(londonInstant('2027-01-01', '06:26').toISOString(), '2027-01-01T06:26:00.000Z'); assert.equal(londonInstant('2027-06-21', '02:40').toISOString(), '2027-06-21T01:40:00.000Z'); });
test('no gaps, every stored night is sane', () => { for (let d = '2026-12-02'; d <= '2027-12-31'; d = addDays(d, 1)) { const n = nightEnding(d, T, { ...DEFAULTS, wakeOffset: -60, ishaBuffer: 90 }); assert.ok(n && n.sleep > 0, d); } });
test('rolls over after waking and stops at data end', () => { assert.equal(upcoming(new Date('2026-12-28T06:25:00Z'), T, DEFAULTS, 1)[0].day, '2026-12-29'); assert.equal(upcoming(new Date('2027-12-30T12:00:00Z'), T, DEFAULTS, 14).length, 1); });
test('calendar', () => { const c = toICS(upcoming(new Date('2026-12-28T12:00:00Z'), T, DEFAULTS, 30)); assert.equal(c.match(/BEGIN:VALARM/g).length, 60); assert.match(c, /DTSTART:20261229T062600Z/); });
test('every night of every setting totals at least 7 hours, finishing before Zuhr', () => {
  for (let d = '2026-12-02'; d <= '2027-12-30'; d = addDays(d, 1))
    for (const wakeOffset of [-60, 0, 30]) for (const ishaBuffer of [15, 45, 90]) for (const target of [300, 420, 570]) for (const restGap of [30, 90]) {
      const n = nightEnding(d, T, { wakeOffset, ishaBuffer, target, restGap });
      const slept = (n.wake - n.bed + (n.rest ? n.up - n.rest.start : 0)) / 60000;
      assert.equal(slept, n.total); assert.ok(slept >= Math.max(420, target), d);
      if (n.rest) assert.ok(n.rest.start > n.fajr && londonTime(n.up) < '13:00', d);
    }
});
test('short night adds second sleep to calendar and stays current until its end', () => {
  const n = upcoming(new Date('2027-06-21T03:00:00Z'), T, DEFAULTS, 1); assert.equal(n[0].day, '2027-06-21');
  assert.equal(toICS(n).match(/BEGIN:VALARM/g).length, 4);
});
test('calendar text is escaped and folded', () => {
  const c = toICS([], new Date(0), [{ start: new Date(0), end: new Date(1), title: 'a, b; c', note: 'x'.repeat(100) }]);
  assert.ok(c.includes('SUMMARY:a\\, b\\; c')); assert.ok(c.split('\r\n').every(l => l.length <= 75));
});
