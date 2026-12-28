// Pure scheduling logic. All times are London wall-clock times, converted to exact instants.
export const MIN = 60000;
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const parts = d => Object.fromEntries(fmt.formatToParts(d).map(p => [p.type, p.value]));
export const londonDate = d => { const p = parts(d); return `${p.year}-${p.month}-${p.day}`; };
export const londonTime = d => { const p = parts(d); return `${p.hour}:${p.minute}`; };
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00Z') + n * 1440 * MIN).toISOString().slice(0, 10);

export function londonInstant(day, time) {
  const utc = new Date(`${day}T${time}:00Z`);
  const summer = new Date(+utc - 60 * MIN); // London is UTC+0 or UTC+1
  return londonDate(summer) === day && londonTime(summer) === time ? summer : utc;
}

export const DEFAULTS = { wakeOffset: 0, ishaBuffer: 45, target: 420, restGap: 45, wakeBy: 0, bedAt: 0 }; // wakeBy and bedAt: minutes after midnight, 0 = off
export const MIN_TARGET = 420; // never plan less than 7 hours
export const PRAYERS = ['Fajr', 'Zuhr', 'Asr', 'Maghrib', 'Isha'];
export const AFTER_JAMAAH = 20; // minutes to pray and get home before sleeping
const MIN_REST = 20, EARLY_BED = 15;
export const clock = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// Jamaah instants for one day, or null when none are stored. times[day] is [Fajr, Isha, jamaah?, expected?].
export const jamaahOn = (day, times) => times[day]?.[2]?.map(t => londonInstant(day, t)) || null;
// What to show for each jamaah. Friday's Zuhr is Jumu'ah, whose listed times disagree, so it is a prompt and not a time.
export const jamaahList = (day, times) => (jamaahOn(day, times) || []).map((at, i) => {
  const friday = i === 1 && new Date(day + 'T00:00Z').getUTCDay() === 5;
  return { day, prayer: PRAYERS[i], at: friday ? londonInstant(day, '12:00') : at, title: friday ? "Jumu'ah today, confirm the time with the mosque" : `${PRAYERS[i]} jama'ah${times[day][3] ? ', expected' : ''}` };
});
const after = at => at ? +at + AFTER_JAMAAH * MIN : 0;

// The night that ends on the morning of `day`: last night's Isha, this morning's Fajr.
export function nightEnding(day, times, s = DEFAULTS) {
  const target = Math.max(MIN_TARGET, s.target);
  const before = times[addDays(day, -1)], morning = times[day];
  if (!before || !morning) return null;
  const isha = londonInstant(addDays(day, -1), before[1]);
  const fajr = londonInstant(day, morning[0]);
  const wake = new Date(Math.min(+fajr + s.wakeOffset * MIN, s.wakeBy ? +londonInstant(day, clock(s.wakeBy)) : Infinity));
  let ideal = +wake - target * MIN;
  if (s.bedAt) { // keep the usual bedtime, unless going up to 15 minutes early avoids a second sleep
    const usual = +londonInstant(addDays(day, -1), clock(s.bedAt));
    if (usual - ideal > EARLY_BED * MIN) ideal = usual;
  }
  const bed = new Date(Math.max(+isha + s.ishaBuffer * MIN, after(jamaahOn(addDays(day, -1), times)?.[4]), ideal));
  const sleep = Math.round((wake - bed) / MIN);
  const short = target - sleep;
  if (short <= 0) return { day, isha, fajr, bed, wake, sleep, rest: null, up: wake, total: sleep };
  // Short night: make up the rest with a second sleep once Fajr has been prayed.
  const start = new Date(Math.max(Math.max(+wake, +fajr) + s.restGap * MIN, after(jamaahOn(day, times)?.[0])));
  const length = Math.max(short, MIN_REST);
  const up = new Date(+start + length * MIN);
  return { day, isha, fajr, bed, wake, sleep, rest: { start, length }, up, total: sleep + length };
}

export function upcoming(now, times, s, count) {
  const out = [];
  for (let day = londonDate(now); out.length < count; day = addDays(day, 1)) {
    const n = nightEnding(day, times, s);
    if (!n) break;
    if (n.up > now) out.push(n);
  }
  return out;
}

export const JAMAAH_MINUTES = 15, WAKE_MINUTES = 5;
const JAMAAH_ALERT = 15;
const esc = t => String(t).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');

export const plus = (at, minutes) => new Date(+at + minutes * MIN);

export function toICS(nights, now = new Date(), blocks = [], jamaah = []) {
  const z = d => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Scheduler//Fajr Isha//EN', 'X-WR-CALNAME:Sleep and wake'];
  const event = (kind, n, at, end, title, note, alert = 0) => lines.push('BEGIN:VEVENT', `UID:${kind}-${n.day}@scheduler`,
    `DTSTAMP:${z(now)}`, `SEQUENCE:${Math.floor(now / 1000) - 1767225600}`, `DTSTART:${z(at)}`, `DTEND:${z(end)}`,
    `SUMMARY:${title}`, `DESCRIPTION:${note}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, `TRIGGER:-PT${alert}M`, 'END:VALARM', 'END:VEVENT');
  for (const n of nights) {
    event('sleep', n, n.bed, n.wake, 'Sleep', `Isha began ${londonTime(n.isha)}`);
    event('wake', n, n.wake, plus(n.wake, WAKE_MINUTES), 'Wake up', `Fajr begins ${londonTime(n.fajr)}`);
    if (n.rest) {
      event('rest', n, n.rest.start, n.up, 'Second sleep', 'Second sleep to reach your target');
      event('up', n, n.up, plus(n.up, WAKE_MINUTES), 'Get up', 'Sleep target reached');
    }
  }
  for (const { day, prayer, at, title } of jamaah) event(`jamaah-${prayer}`, { day }, at, plus(at, JAMAAH_MINUTES), title, 'Wapping Noorani Masjid', JAMAAH_ALERT);
  blocks.forEach((b, i) => lines.push('BEGIN:VEVENT', `UID:block-${i}-${z(b.start)}@scheduler`, `DTSTAMP:${z(now)}`, `DTSTART:${z(b.start)}`, `DTEND:${z(b.end)}`,
    `SUMMARY:${esc(b.title)}`, ...(b.location ? [`LOCATION:${esc(b.location)}`] : []), ...(b.note ? [`DESCRIPTION:${esc(b.note)}`] : []), 'END:VEVENT'));
  return [...lines, 'END:VCALENDAR', ''].map(l => l.replace(/(.{70})(?=.)/gu, '$1\r\n ')).join('\r\n');
}
