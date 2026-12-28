// Refreshes times.json (East London Mosque beginning times) and jamaah.json (Wapping Noorani Masjid).
// Nothing is saved unless it passes the checks below; on failure the previous data stays in place.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const ELM = 'https://www.eastlondonmosque.org.uk/prayer-times';
const THM = 'https://www.towerhamletsmosques.co.uk/wp-content/themes/squared/masajid-files/request.php?showJumma=true';
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const pm = t => { const m = mins(t); return m < 11 * 60 ? m + 720 : m; };
const plus = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

// Columns: sunrise, Fajr, jamaah, Zuhr, jamaah, Asr 1, Asr 2, jamaah, Maghrib, jamaah, Isha, jamaah
export function parseElm(html) {
  const out = {}, text = html.replace(/<[^>]+>/g, ' ');
  const cells = text.split(/\b(\d\d)\/(\d\d)\/(20\d\d)\b/);
  for (let i = 1; i < cells.length; i += 4) {
    const t = cells[i + 3].match(/\b\d{1,2}:\d\d\b/g) || [];
    if (t.length < 12) continue;
    out[`${cells[i + 2]}-${cells[i + 1]}-${cells[i]}`] = { fajr: mins(t[1]), sunrise: mins(t[0]), zuhr: pm(t[3]), asr: pm(t[5]), maghrib: pm(t[8]), isha: pm(t[10]) };
  }
  return out;
}
export const validElm = b => b.fajr >= 120 && b.fajr < b.sunrise && b.sunrise < b.zuhr && b.zuhr < b.asr && b.asr < b.maghrib && b.maghrib < b.isha && b.isha < 1410;

// The site's "Start" column holds placeholder values, so only the jamaah cells are read.
export function parseJamaah(html) {
  const cell = id => html.split(`<tr id="${id}"`)[1]?.split('</tr>')[0].match(new RegExp(`class="prayer-jamaah"[^>]*>\\s*<span[^>]*>\\s*(\\d{1,2}:\\d\\d)\\s*</span>`))?.[1];
  const t = ['fajr', 'zuhr', 'asr', 'maghrib', 'isha'].map(cell);
  return t.every(Boolean) ? t.map((x, i) => i ? pm(x) : mins(x)) : null;
}
// Each jamaah must fall inside that prayer's own time.
export const validJamaah = (j, b) => !!j && !!b && j[0] >= b.fajr && j[0] < b.sunrise && j[1] >= b.zuhr && j[1] < b.asr + 90
  && j[2] >= b.asr && j[2] < b.maghrib && j[3] >= b.maghrib && j[3] <= b.maghrib + 30 && j[4] >= b.isha && j[4] < 1435;

// The site keeps no year in its requests and can answer with last year's times, so its own date stamp must match.
// Returns minutes for the five jamaah, null when nothing is published, and throws when the answer cannot be trusted.
export function readDay(reply, day, begins) {
  const [y, m, d] = day.split('-').map(Number);
  if (reply.selectedDate !== `${m}/${d}/${y}`) throw new Error(`answer is for ${reply.selectedDate}`);
  if (!reply.wappingnooranimasjid) return null;
  const j = parseJamaah(reply.wappingnooranimasjid);
  if (!validJamaah(j, begins)) throw new Error(`times failed checks ${j?.map(hhmm)}`);
  return j;
}

const get = async (url, init) => {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.text();
};

async function main(ahead) {
  const root = new URL('../', import.meta.url), today = new Date().toISOString().slice(0, 10), problems = [];
  const read = f => { try { return JSON.parse(fs.readFileSync(new URL(f, root))); } catch { return null; } };
  const elm = parseElm(await get(ELM)), rows = Object.entries(elm).filter(([, b]) => validElm(b)).sort();
  if (rows.length < 365 || rows.length !== Object.keys(elm).length || !elm[today]) throw new Error('East London Mosque timetable failed its checks');
  const times = { ...read('times.json') };
  for (const [d, b] of rows) if (d >= '2026-12-01') times[d] = [hhmm(b.fajr), hhmm(b.isha)];
  fs.writeFileSync(new URL('times.json', root), '{\n' + Object.keys(times).sort().map(d => `"${d}":${JSON.stringify(times[d])}`).join(',\n') + '\n}\n');

  const old = read('jamaah.json')?.days || {}, days = {};
  let fresh = 0, asked = 0, empty = 0;
  for (let i = 0; i <= ahead; i++) {
    const d = plus(today, i);
    if (d.slice(0, 4) !== today.slice(0, 4) || empty >= 5) break; // next year, or nothing published further ahead
    if (i > 7 && old[d]) { days[d] = old[d]; continue; } // the coming week is rechecked daily
    if (asked++) await new Promise(r => setTimeout(r, 10000)); // the site's requested crawl delay
    try {
      const body = new URLSearchParams({ selectedMonth: MONTHS[+d.slice(5, 7) - 1], selectedDay: String(+d.slice(8)) });
      const j = readDay(JSON.parse(await get(THM, { method: 'POST', body })), d, elm[d]);
      if (j) { days[d] = j.map(hhmm); fresh++; empty = 0; } else empty++;
    } catch (e) { problems.push(`${d}: ${e.message}`); if (problems.length > 3 && !fresh) break; }
  }
  if (problems.length) console.log(`Skipped:\n${problems.join('\n')}`);
  if (problems.length && problems.length === asked) throw new Error('No jamaah times could be checked');
  fs.writeFileSync(new URL('jamaah.json', root), JSON.stringify({ checked: new Date().toISOString(), days }, null, 1) + '\n');
  console.log(`${rows.length} East London Mosque days, ${Object.keys(days).length} jamaah days (${fresh} fresh, ${empty} not published)`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(Number(process.argv[2] || 31));
