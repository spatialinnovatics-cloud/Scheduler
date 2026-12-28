import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { DEFAULTS, addDays, londonDate, londonTime, nightEnding } from '../plan.js';
import { planWeek, checkEvent, emptyPlan, mondayOf, readPlan, sleepAround, cut, layTasks } from '../schedule.js';
const T = JSON.parse(fs.readFileSync(new URL('../times.json', import.meta.url)));
const S = { ...DEFAULTS, wakeBy: 300, bedAt: 1320 };
const plan = { ...emptyPlan(), start: '2026-12-28', events: [
  { id: 'r', title: 'Routine', kind: 'routine', minutes: 60, days: [0, 1, 2, 3, 4, 5, 6] },
  { id: 'w', title: 'Job', kind: 'fixed', days: [1, 2, 3, 4], start: '10:00', end: '19:00' },
  { id: 'a', title: 'Morning study', kind: 'study', days: [5, 6], start: '06:00', end: '12:00' },
  { id: 'b', title: 'Late study', kind: 'study', days: [5, 6], start: '17:30', end: '22:30' },
  { id: 'g', title: 'Sport', kind: 'activity', days: [2, 6], start: '18:00', end: '21:45', from: '2027-03-01' }] };
const one = (start, end, more) => ({ id: 'x', title: 'X', kind: 'activity', date: '2026-12-30', start, end, ...more });
test('cut removes taken time', () => assert.deepEqual(cut([0, 10], [[2, 4], [8, 12]]), [[0, 2], [4, 8]]));
test('winter: 22:00 to 05:00, late study shortened and moved to the week', () => {
  const n = nightEnding('2027-01-02', T, S); assert.deepEqual([londonTime(n.bed), londonTime(n.up)], ['22:00', '05:00']);
  const w = planWeek('2026-12-28', T, S, plan); assert.equal(w.planned, 1320); assert.equal(w.study, 1320);
  assert.equal(londonTime(w.days[4].blocks.find(b => b.id === 'b').end), '22:00');
  const c = w.days[0].blocks.find(b => b.catchUp); assert.deepEqual([londonTime(c.start), londonTime(c.end)], ['06:00', '07:00']);
});
test('all year: 7 hours of sleep, nothing overlaps sleep or anything else', () => {
  for (let m = '2026-12-28'; m < '2027-12-27'; m = addDays(m, 7)) for (const d of planWeek(m, T, S, plan).days) {
    assert.ok(d.night.total >= 420, d.day);
    const all = [...sleepAround(d.day, T, S), ...d.blocks.filter(b => !b.dropped).map(b => [+b.start, +b.end])].sort((a, b) => a[0] - b[0]);
    all.reduce((p, q) => { assert.ok(q[0] >= p[1], d.day); return q; });
  }
});
test('new events cannot take sleep or fixed time', () => {
  const c = e => checkEvent(e, '2026-12-28', T, S, plan);
  assert.match(c(one('21:30', '22:30')).reason, /protected sleep, 22:00 to 05:00/); assert.match(c(one('09:00', '11:00')).reason, /overlaps Job/);
  assert.equal(c(one('20:00', '21:00')).ok, true); assert.equal(c(one('20:00', '19:00')).ok, false); assert.equal(c(one('20:00', '21:00', { date: '2029-01-01' })).ok, false);
  const weekly = c(one('05:30', '06:00', { date: undefined, days: [6] })); assert.ok(weekly.ok); assert.match(weekly.notice, /shortened on/);
});
test('single day can be removed from a weekly event', () => {
  const p = { ...plan, events: plan.events.map(e => e.id === 'a' ? { ...e, except: ['2027-01-01'] } : e) }, d = planWeek('2026-12-28', T, S, p).days;
  assert.ok(!d[4].blocks.some(b => b.id === 'a')); assert.ok(d[5].blocks.some(b => b.id === 'a'));
});
test('bad plan files are refused', () => { assert.throws(() => readPlan('{}')); assert.throws(() => readPlan('{"version":1,"events":[{"id":"a"}]}')); assert.equal(readPlan(JSON.stringify(plan)).events.length, 5); assert.equal(mondayOf('2027-01-03'), '2026-12-28'); });
test('tasks fill the event end to end, across gaps, with fixed lengths kept', () => {
  const M = 60000, out = layTasks([[0, 60 * M], [90 * M, 240 * M]], [{ title: 'a', min: 30 }, { title: 'b' }, { title: 'c' }]).map(x => [x.task.title, x.start / M, x.end / M]);
  assert.deepEqual(out, [['a', 0, 30], ['b', 30, 60], ['b', 90, 150], ['c', 150, 240]]);
});
test('built-in plan: every task all year is dated with a start before its end, without overlaps', () => {
  const p = readPlan(fs.readFileSync(new URL('../starter.json', import.meta.url), 'utf8')); let n = 0;
  for (let m = '2026-12-28'; m < '2027-12-27'; m = addDays(m, 7)) { const w = planWeek(m, T, p.settings, p); for (const d of w.days) {
    const b = d.blocks.filter(x => !x.dropped); let prev = 0;
    for (const x of b) { assert.ok(x.end - x.start >= 10 * 60000, d.day + x.title); assert.ok(+x.start >= prev, d.day + x.title); assert.equal(londonDate(x.start), d.day); prev = +x.end; n++; }
  } const mins = w.days.flatMap(d => d.blocks).filter(x => x.kind === 'study').reduce((t, x) => t + (x.end - x.start) / 60000, 0); assert.equal(mins, w.study, m); }
  assert.ok(n > 1000);
});
