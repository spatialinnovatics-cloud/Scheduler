import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { parseElm, parseJamaah, readDay, validElm, validJamaah } from '../tools/update.mjs';
import { DEFAULTS, londonTime, nightEnding } from '../plan.js';
const row = (id, t) => `<tr id="${id}"><td class="prayer-start" data-time="1"><span>04.20</span></td>\n<td class="prayer-jamaah" data-time="2"><span>${t}</span></td></tr>`;
const page = (...t) => ['fajr', 'zuhr', 'asr', 'maghrib', 'isha'].map((id, i) => row(id, t[i])).join('');
const elm = parseElm('<td>28/12/2026</td><td>19</td><td>Rajab</td><td>1448</td><td>8:03</td><td>6:25</td><td>6:45</td><td>12:07</td><td>12:45</td><td>1:43</td><td>2:13</td><td>2:30</td><td>4:01</td><td>4:08</td><td>5:38</td><td>7:30</td>')['2026-12-28'];
test('reads beginning times', () => { assert.deepEqual(elm, { fajr: 385, sunrise: 483, zuhr: 727, asr: 823, maghrib: 961, isha: 1058 }); assert.ok(validElm(elm)); });
test('reads jamaah, not the placeholder start column', () => { const j = parseJamaah(page('07:15', '01:00', '02:45', '04:06', '07:45')); assert.deepEqual(j, [435, 780, 885, 966, 1185]); assert.ok(validJamaah(j, elm)); });
test('refuses missing, wrong or tampered times', () => {
  assert.equal(parseJamaah(page('07:15', '', '02:45', '04:06', '07:45')), null); assert.equal(parseJamaah(page('07:15', '<a href=x>1:00</a>', '02:45', '04:06', '07:45')), null);
  for (const bad of [['05:00', '01:00', '02:45', '04:06', '07:45'], ['07:15', '01:00', '02:45', '03:06', '07:45'], ['07:15', '01:00', '02:45', '04:06', '05:00']]) assert.ok(!validJamaah(parseJamaah(page(...bad)), elm));
});
test('sleep starts after jamaah and still totals 7 hours', () => {
  const t = { '2027-06-20': ['02:40', '22:43', ['03:30', '13:30', '18:45', '21:28', '23:00']], '2027-06-21': ['02:40', '22:42', ['03:30', '13:30', '18:45', '21:28', '23:00']] };
  const n = nightEnding('2027-06-21', t, { ...DEFAULTS, ishaBuffer: 15, restGap: 30 });
  assert.equal(londonTime(n.bed), '23:20'); assert.equal(londonTime(n.rest.start), '03:50'); assert.equal(n.total, 420);
});
test('stored jamaah data is well formed', () => { for (const [d, j] of Object.entries(JSON.parse(fs.readFileSync(new URL('../jamaah.json', import.meta.url))).days)) { assert.match(d, /^202\d-\d\d-\d\d$/); assert.equal(j.length, 5); assert.ok(j.every(x => /^\d\d:\d\d$/.test(x))); } });
test('refuses another year, and tells unpublished from wrong', () => {
  const good = page('07:15', '01:00', '02:45', '04:06', '07:45'), r = (selectedDate, wappingnooranimasjid) => readDay({ selectedDate, wappingnooranimasjid }, '2026-12-28', elm);
  assert.equal(r('12/28/2026', good).length, 5); assert.equal(r('12/28/2026', null), null);
  assert.throws(() => r('12/28/2025', good), /answer is for/); assert.throws(() => r('12/28/2026', '<table></table>'), /failed checks/);
});
test('expected times are labelled and cover 28 days with the published ones', async () => {
  const { jamaahList } = await import('../plan.js'), load = f => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url)));
  const T = load('times.json'), e = load('expected.json').days; assert.equal(Object.keys(e).length, 24);
  for (const d in e) { T[d][2] = e[d]; T[d][3] = true; const n = nightEnding(d, T, { ...DEFAULTS, wakeBy: 300, bedAt: 1320 }); assert.ok(n.total >= 420); assert.match(jamaahList(d, T)[0].title, /expected/); }
});
