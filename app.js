import { DEFAULTS, JAMAAH_MINUTES, MIN, MIN_TARGET, WAKE_MINUTES, plus, addDays, jamaahList, londonDate, londonTime, upcoming, toICS } from './plan.js';
import { planWeek, checkEvent, emptyPlan, mondayOf, readPlan, weekday } from './schedule.js';
const $ = id => document.getElementById(id);
const KEY = 'scheduler-settings', PLAN_KEY = 'scheduler-plan';
let hasPlan = false, s = { ...DEFAULTS }, times = {}, alarm = null, plan = emptyPlan(), day = londonDate(new Date());
try { plan = readPlan(localStorage.getItem(PLAN_KEY)); hasPlan = true; } catch { /* no plan yet */ }
try {
  const saved = JSON.parse(localStorage.getItem(KEY)) || {};
  for (const k in DEFAULTS) if (Number.isFinite(saved[k])) s[k] = saved[k];
  s.target = Math.max(MIN_TARGET, s.target);
} catch { /* storage unavailable: use defaults */ }

const dur = m => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
const span = x => x.rest ? `${londonTime(x.rest.start)} to ${londonTime(x.up)}` : 'Not needed';
// The next wake-up still to come: the Fajr wake, or the end of the second sleep.
const nextWake = () => {
  const now = new Date(), n = upcoming(now, times, s, 1)[0];
  return n.wake > now ? { at: n.wake, label: 'Time to wake for Fajr' } : { at: n.up, label: 'Time to get up' };
};
const dayName = d => d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });

const put = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? '' });
const download = (text, type, name) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), MIN);
};

function savePlan(message) {
  $('eventStatus').textContent = put(PLAN_KEY, plan) ? message : 'This browser could not save your change. It will be lost when you close the app.';
  renderDay();
}

function renderDay() {
  $('dayTitle').textContent = `${day === londonDate(new Date()) ? 'Today, ' : ''}${dayName(new Date(day + 'T12:00Z'))}`;
  const week = plan.start && day >= plan.start ? `Week ${Math.floor((Date.parse(mondayOf(day)) - Date.parse(mondayOf(plan.start))) / (7 * 1440 * MIN)) + 1}` : '';
  $('phase').textContent = [week, plan.phases.findLast(p => p.from <= day)?.name].filter(Boolean).join(', ');
  $('dayNote').textContent = plan.dayNotes[day] || '';
  const w = planWeek(mondayOf(day), times, s, plan), d = w.days.find(x => x.day === day), next = w.days.find(x => x.day === addDays(day, 1))?.night
    || planWeek(addDays(mondayOf(day), 7), times, s, plan).days[0].night;
  const items = [...d.blocks], mark = (at, title, cls = 'mark', minutes = 0) => items.push({ start: at, end: minutes ? plus(at, minutes) : null, title, cls });
  if (d.night) {
    const n = d.night;
    if (londonDate(n.bed) === day) items.push({ start: n.bed, end: n.wake, title: 'Sleep', cls: 'sleep' });
    mark(n.wake, 'Wake up', 'mark', WAKE_MINUTES); mark(n.fajr, 'Fajr begins');
    jamaahList(day, times).forEach(j => mark(j.at, j.title, 'mark jamaah', JAMAAH_MINUTES));
    if (n.rest) { items.push({ start: n.rest.start, end: n.up, title: 'Second sleep', cls: 'sleep' }); mark(n.up, 'Get up', 'mark', WAKE_MINUTES); }
  }
  if (next) { mark(next.isha, 'Isha begins'); if (londonDate(next.bed) === day) items.push({ start: next.bed, end: next.wake, title: 'Sleep', cls: 'sleep' }); }
  $('blocks').replaceChildren(...items.sort((a, b) => a.start - b.start || !a.cls - !b.cls).map(b => {
    const li = el('li', b.cls || b.kind), body = el('div', 'body');
    const when = el('div', 'when'), late = b.end && londonDate(b.end) !== londonDate(b.start);
    when.append(el('span', '', dayName(b.start)), el('time', '', b.dropped ? 'No room' : londonTime(b.start) + (b.end ? ` to ${londonTime(b.end)}` : '')));
    if (late) when.append(el('span', '', `ends ${dayName(b.end)}`));
    li.append(when, body);
    body.append(el('b', '', b.title));
    for (const t of [b.event, b.location, b.note, b.was && `Changed from ${b.was} to fit`, b.catchUp && 'Moved here from later in the week']) if (t) body.append(el('small', '', t));
    if (b.id) { const x = el('button', 'alt del', 'Delete'); x.setAttribute('aria-label', `Delete ${b.event || b.title}`); x.onclick = () => askRemove(b.id); li.append(x); }
    return li;
  }));
  $('weekStudy').textContent = w.planned ? `Study this week: ${dur(w.study)} of ${dur(w.planned)} planned.${w.study < w.planned ? ' The rest does not fit without cutting sleep or other events.' : ''}` : '';
  if (d.night && !times[day][2] && day >= londonDate(new Date())) ($('dayNote').textContent = [plan.dayNotes[day], "Jama'ah times for this date are not published yet. The app checks for them every day."].filter(Boolean).join(' '));
  if (times[day]?.[3]) $('dayNote').textContent = [plan.dayNotes[day], "Jama'ah times for this date are expected, based on last January. Confirm them with the mosque."].filter(Boolean).join(' ');
  if (!d.night) $('dayNote').textContent = 'No prayer times are stored for this date.';
}

let removing = null;
function askRemove(id) {
  removing = plan.events.find(e => e.id === id);
  $('removeTitle').textContent = `Delete ${removing.title}?`;
  $('removeAll').hidden = !!removing.date;
  $('removeOne').textContent = removing.date ? 'Delete' : 'Delete just this day';
  $('remover').showModal();
}
$('removeCancel').onclick = () => $('remover').close();
$('removeAll').onclick = () => { plan.events = plan.events.filter(e => e !== removing); $('remover').close(); savePlan(`${removing.title} deleted from every week.`); };
$('removeOne').onclick = () => {
  if (removing.date) plan.events = plan.events.filter(e => e !== removing);
  else removing.except = [...(removing.except || []), day];
  $('remover').close(); savePlan(`${removing.title} deleted for ${dayName(new Date(day + 'T12:00Z'))}.`);
};
const go = n => { day = addDays(day, n); $('eDate').value = day; renderDay(); };
$('prev').onclick = () => go(-1); $('next').onclick = () => go(1);
$('eDate').value = day;
$('form').onsubmit = ev => {
  ev.preventDefault();
  const date = $('eDate').value, e = { id: `e${Date.now()}`, title: $('eTitle').value.trim(), kind: $('eKind').value, start: $('eStart').value, end: $('eEnd').value };
  if ($('ePlace').value.trim()) e.location = $('ePlace').value.trim();
  Object.assign(e, $('eRepeat').value ? { days: [weekday(date)], from: date } : { date });
  const r = checkEvent(e, londonDate(new Date()), times, s, plan);
  if (!r.ok) { $('eventStatus').textContent = `Not added. ${r.reason}`; return; }
  plan.events.push(e); day = date; $('form').reset(); $('eDate').value = day; $('adder').open = false; savePlan(r.notice);
};
$('save').onclick = () => download(JSON.stringify({ ...plan, settings: s }), 'application/json', 'my-schedule.json');
function usePlan({ settings, ...p }) {
  plan = p;
  for (const k in DEFAULTS) if (Number.isFinite(settings?.[k])) s[k] = settings[k];
  s.target = Math.max(MIN_TARGET, s.target);
  for (const k in DEFAULTS) $(k).value = s[k];
  return put(PLAN_KEY, plan) && put(KEY, s);
}
$('load').onchange = async ev => {
  const file = ev.target.files[0]; if (!file) return;
  try {
    const p = readPlan(await file.text());
    if (plan.events.length && !confirm('Replace the events you have now with this plan?')) return;
    $('planStatus').textContent = usePlan(p) ? `Plan loaded with ${plan.events.length} events.` : 'Plan loaded, but this browser could not save it.';
    if (alarm && !alarm.ringing) Object.assign(alarm, nextWake());
    render(); renderDay(); showAlarm();
  } catch { $('planStatus').textContent = 'That file is not a Scheduler plan. Nothing was changed.'; }
  finally { ev.target.value = ''; }
};

function render() {
  const nights = upcoming(new Date(), times, s, 14), n = nights[0];
  $('export').disabled = $('bedside').disabled = !n;
  $('rows').replaceChildren(...nights.map(x => {
    const tr = document.createElement('tr');
    for (const v of [dayName(x.wake), londonTime(x.isha), londonTime(x.bed), londonTime(x.fajr), londonTime(x.wake), span(x), dur(x.total)])
      tr.append(Object.assign(document.createElement('td'), { textContent: v }));
    return tr;
  }));
  if (!n) { $('note').textContent = 'No prayer times are stored for this date. The timetable needs updating.'; $('bed').textContent = $('wake').textContent = '--:--'; return; }
  $('bed').textContent = londonTime(n.bed); $('wake').textContent = londonTime(n.wake);
  $('isha').textContent = `Isha begins ${londonTime(n.isha)}`; $('fajr').textContent = `Fajr begins ${londonTime(n.fajr)}`;
  $('note').textContent = n.rest ? `Short night: ${dur(n.sleep)} before Fajr. Sleep again ${span(n)} for ${dur(n.total)} in total.` : `${dur(n.total)} of sleep.`;
}

for (const k in DEFAULTS) {
  $(k).value = s[k];
  $(k).addEventListener('change', e => {
    s[k] = Number(e.target.value);
    put(KEY, s);
    if (alarm && !alarm.ringing) Object.assign(alarm, nextWake());
    render(); renderDay(); showAlarm();
  });
}

$('export').onclick = () => {
  const now = new Date(), end = +now + 30 * 1440 * MIN, blocks = [];
  for (let m = mondayOf(londonDate(now)); Date.parse(m) < end; m = addDays(m, 7))
    blocks.push(...planWeek(m, times, s, plan).days.flatMap(d => d.blocks).filter(b => !b.dropped && b.end > now && +b.start < end));
  const jamaah = [];
  for (let d = londonDate(now); Date.parse(d) < end; d = addDays(d, 1))
    jamaah.push(...jamaahList(d, times).filter(j => j.at > now));
  download(toICS(upcoming(now, times, s, 30), now, blocks, jamaah), 'text/calendar', 'schedule.ics');
};

// Bedside alarm: works only while this page stays open and the screen stays on.
async function keepAwake() {
  if (!alarm || document.hidden) return;
  try { alarm.lock = await navigator.wakeLock.request('screen'); alarm.awake = true; }
  catch { if (alarm) alarm.awake = false; }
  showAlarm();
}
function showAlarm() {
  $('bedside').textContent = alarm ? (alarm.ringing ? 'Stop alarm' : 'Cancel bedside alarm') : 'Start bedside alarm';
  $('status').textContent = !alarm ? '' : alarm.ringing ? alarm.label :
    `Set for ${londonTime(alarm.at)}. Keep this page open and the phone charging.` + (alarm.awake ? '' : ' This browser cannot keep the screen on, so turn off auto-lock.');
}
function beep() {
  const { ctx } = alarm, t = ctx.currentTime;
  ctx.resume();
  for (const i of [0, .25, .5]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = .6; o.connect(g).connect(ctx.destination); o.start(t + i); o.stop(t + i + .15);
  }
}
$('bedside').onclick = () => {
  if (alarm?.ringing && upcoming(new Date(), times, s, 1)[0]?.wake <= new Date()) {
    Object.assign(alarm, nextWake(), { ringing: false }); showAlarm(); return; // carry on to the second wake
  }
  if (alarm) { clearInterval(alarm.timer); alarm.lock?.release(); alarm.ctx.close(); alarm = null; showAlarm(); return; }
  const ctx = new AudioContext();
  alarm = { ctx, ...nextWake(), ringing: false };
  beep(); // audible test, and unlocks sound on iPhone
  alarm.timer = setInterval(() => {
    if (Date.now() >= +alarm.at) { if (!alarm.ringing) { alarm.ringing = true; showAlarm(); } beep(); }
  }, 1000);
  showAlarm(); keepAwake();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); keepAwake(); refresh(); } });

// Latest data comes straight from the repository, where it is refreshed daily; the copy in the app is the fallback.
const LIVE = 'https://raw.githubusercontent.com/spatialinnovatics-cloud/Scheduler/main/';
let checked = '';
const expected = await fetch('expected.json').then(r => r.json()).then(e => e.days).catch(() => ({}));
async function loadTimes(base) {
  const [begins, jamaah] = await Promise.all(['times.json', 'jamaah.json'].map(async f => { const r = await fetch(base + f); if (!r.ok) throw new Error(f); return r.json(); }));
  const today = londonDate(new Date());
  if (!begins[today] || !jamaah.days || jamaah.checked < checked) throw new Error('not newer');
  for (const d in jamaah.days) if (begins[d]) begins[d][2] = jamaah.days[d];
  for (const d in expected) if (begins[d] && !begins[d][2]) begins[d].push(expected[d], true);
  times = begins; checked = jamaah.checked;
  const age = (Date.now() - Date.parse(checked)) / (1440 * MIN);
  $('checked').textContent = `Prayer times last checked ${dayName(new Date(checked))} at ${londonTime(new Date(checked))}.` + (age > 3 ? " That is over 3 days ago, so confirm jama'ah times with the mosque." : '');
}
async function refresh() {
  try { await loadTimes(LIVE); } catch { return; } // offline or unavailable: keep what we have
  if (alarm && !alarm.ringing) Object.assign(alarm, nextWake());
  render(); renderDay(); showAlarm();
}
try {
  await loadTimes('');
  try {
    const starter = readPlan(await (await fetch('starter.json')).text());
    if (!hasPlan) usePlan(starter);
    else if (plan.start === starter.start && (plan.notesRevision || 1) < starter.notesRevision) { // newer task times; your events stay as they are
      Object.assign(plan, { notes: starter.notes, notesRevision: starter.notesRevision }); put(PLAN_KEY, plan);
    }
  } catch { /* carry on with what is saved */ }
  render(); renderDay();
} catch { $('note').textContent = 'Could not load the timetable. Reload to try again.'; }
refresh();
setInterval(render, MIN);
setInterval(refresh, 60 * MIN);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
