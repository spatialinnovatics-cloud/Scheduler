// Fits events around protected sleep. Priority: sleep, morning routine, fixed, activity, study.
// Study time that gets displaced is moved into free weekday time in the same week.
import { MIN, addDays, londonInstant, londonTime, nightEnding } from './plan.js';
export const KINDS = { fixed: 0, activity: 1, study: 2 };
const MIN_PIECE = 15 * MIN, MIN_CATCHUP = 30 * MIN;
const CATCHUP_WINDOWS = [['06:00', '10:00'], ['20:00', '21:30']];
export const weekday = day => new Date(day + 'T00:00Z').getUTCDay();
export const mondayOf = day => addDays(day, -((weekday(day) + 6) % 7));
export const emptyPlan = () => ({ version: 1, start: null, events: [], phases: [], dayNotes: {}, notes: {} });

export const occursOn = (e, day, plan) => e.date ? e.date === day :
  e.days.includes(weekday(day)) && day >= (e.from || plan.start || '') && day <= (e.until || '9999') && !(e.except || []).includes(day);

export function cut([a, b], taken) {
  let free = [[a, b]];
  for (const [x, y] of taken) free = free.flatMap(([p, q]) => y <= p || x >= q ? [[p, q]] : [[p, Math.min(x, q)], [Math.max(y, p), q]].filter(([m, n]) => n > m));
  return free;
}

// Bed to final get-up, for the nights either side of `day`.
export const sleepAround = (day, times, s) => [nightEnding(day, times, s), nightEnding(addDays(day, 1), times, s)]
  .filter(Boolean).map(n => [+n.bed, +n.up]);

export function planWeek(monday, times, s, plan) {
  const days = [];
  let planned = 0, kept = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDays(monday, i), night = nightEnding(day, times, s);
    if (!night) { days.push({ day, night, blocks: [], taken: [] }); continue; }
    const taken = sleepAround(day, times, s), blocks = [];
    const add = (e, a, b, extra) => { taken.push([a, b]); blocks.push({ id: e.id, title: e.title, kind: e.kind, location: e.location, start: new Date(a), end: new Date(b), note: plan.notes?.[day]?.[e.id], ...extra }); };
    const today = plan.events.filter(e => occursOn(e, day, plan));
    for (const e of today.filter(e => e.kind === 'routine')) add(e, +night.up, +night.up + e.minutes * MIN);
    for (const e of today.filter(e => e.kind !== 'routine').sort((p, q) => KINDS[p.kind] - KINDS[q.kind] || p.start.localeCompare(q.start))) {
      const a = +londonInstant(day, e.start), b = +londonInstant(day, e.end);
      const pieces = cut([a, b], taken).filter(([x, y]) => y - x >= Math.min(MIN_PIECE, b - a));
      const left = pieces.reduce((t, [x, y]) => t + y - x, 0), was = left < b - a ? `${e.start} to ${e.end}` : null;
      if (e.kind === 'study') { planned += b - a; kept += left; }
      const tasks = plan.notes?.[day]?.[e.id];
      if (Array.isArray(tasks) && tasks.length) {
        taken.push(...pieces);
        for (const { task, start, end } of layTasks(pieces, tasks)) blocks.push({ id: e.id, event: e.title, title: task.title, note: task.note, kind: e.kind, location: e.location, start: new Date(start), end: new Date(end) });
      } else pieces.forEach(([x, y]) => add(e, x, y, { was }));
      if (!pieces.length) blocks.push({ id: e.id, title: e.title, kind: e.kind, start: new Date(a), end: new Date(a), was, dropped: true });
    }
    days.push({ day, night, blocks, taken });
  }
  let lost = planned - kept;
  for (const [from, to] of CATCHUP_WINDOWS) for (const d of days.slice(0, 4)) { // Monday to Thursday
    if (!d.night || d.day < (plan.start || '')) continue;
    for (const [a, b] of cut([+londonInstant(d.day, from), +londonInstant(d.day, to)], d.taken)) {
      const len = Math.min(b - a, lost);
      if (b - a < MIN_CATCHUP || len <= 0) continue;
      d.taken.push([a, a + len]); lost -= len;
      d.blocks.push({ title: 'Catch-up study', kind: 'study', catchUp: true, start: new Date(a), end: new Date(a + len) });
    }
  }
  for (const d of days) d.blocks.sort((p, q) => p.start - q.start);
  return { days, planned: planned / MIN, study: (planned - lost) / MIN };
}

const MIN_TASK = 10 * MIN, STEP = 5 * MIN;
// Lays an event's tasks end to end across the time it was given, so each has its own start and end.
export function layTasks(pieces, tasks) {
  const free = pieces.reduce((t, [a, b]) => t + b - a, 0), fixed = tasks.reduce((t, k) => t + (k.min || 0) * MIN, 0), flexible = tasks.filter(k => !k.min).length;
  const share = flexible ? Math.max(0, Math.floor((free - fixed) / flexible / STEP) * STEP) : 0, out = [];
  const queue = pieces.map(p => [...p]);
  tasks.forEach((task, i) => {
    let need = i === tasks.length - 1 ? Infinity : task.min ? task.min * MIN : share;
    while (need >= MIN_TASK && queue.length) {
      const [a, b] = queue[0], end = b - a - need < MIN_TASK ? b : a + need;
      out.push({ task, start: a, end });
      need -= end - a;
      if (end === b) queue.shift(); else queue[0][0] = end;
    }
  });
  return out;
}

const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/, iso = /^\d{4}-\d\d-\d\d$/;
export function validEvent(e) {
  if (!e || typeof e.title !== 'string' || !e.title.trim() || typeof e.id !== 'string') return false;
  if (e.date ? !iso.test(e.date) : !Array.isArray(e.days) || !e.days.length || !e.days.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) return false;
  if ([e.from, e.until].some(d => d && !iso.test(d)) || (e.except && !Array.isArray(e.except))) return false;
  if (e.kind === 'routine') return Number.isInteger(e.minutes) && e.minutes > 0 && e.minutes <= 240;
  return Object.hasOwn(KINDS, e.kind) && hhmm.test(e.start) && hhmm.test(e.end) && e.start < e.end;
}

// Refuses an event that can never fit; reports the dates a repeating one will be shortened.
export function checkEvent(e, today, times, s, plan) {
  if (!validEvent(e)) return { ok: false, reason: 'Add a title, and an end time later than the start time.' };
  const last = Object.keys(times).sort().at(-1), fixed = plan.events.filter(f => f.kind === 'fixed' && f.id !== e.id);
  let total = 0, clashes = 0, reason = '';
  for (let day = e.date || [today, e.from || today].sort()[1]; day <= last && (!e.date || day === e.date); day = addDays(day, 1)) {
    if (!occursOn(e, day, plan)) continue;
    total++;
    const a = +londonInstant(day, e.start), b = +londonInstant(day, e.end), hits = ([x, y]) => x < b && y > a;
    const sleep = sleepAround(day, times, s).find(hits);
    const f = fixed.find(f => occursOn(f, day, plan) && hits([+londonInstant(day, f.start), +londonInstant(day, f.end)]));
    if (!sleep && !f) continue;
    clashes++;
    reason ||= sleep ? `This overlaps your protected sleep, ${londonTime(new Date(sleep[0]))} to ${londonTime(new Date(sleep[1]))}.` : `This overlaps ${f.title}, ${f.start} to ${f.end}.`;
  }
  if (!total) return { ok: false, reason: `There are no dates for this event before the timetable ends on ${last}.` };
  if (clashes === total) return { ok: false, reason: `${reason} Choose another time.` };
  return { ok: true, notice: clashes ? `Added. It will be shortened on ${clashes} of ${total} dates to protect sleep or fixed events.` : 'Added.' };
}

export function readPlan(text) {
  const p = JSON.parse(text);
  if (p?.version !== 1 || !Array.isArray(p.events) || !p.events.every(validEvent)) throw new Error('not a Scheduler plan');
  return { ...emptyPlan(), ...p };
}
