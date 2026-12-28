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

// Weeks are planned once per redraw and shared by every view.
const weeks = new Map();
const weekOf = d => { const m = mondayOf(d); if (!weeks.has(m)) weeks.set(m, planWeek(m, times, s, plan)); return weeks.get(m); };
const nightOf = d => weekOf(d).days.find(x => x.day === d).night;
const weekLabel = d => [plan.start && d >= plan.start ? `Week ${Math.floor((Date.parse(mondayOf(d)) - Date.parse(mondayOf(plan.start))) / (7 * 1440 * MIN)) + 1}` : '', plan.phases.findLast(p => p.from <= d)?.name].filter(Boolean).join(', ');

// Everything that starts on a day, in order: events, sleep, prayers and wake-ups.
function itemsFor(day) {
  const n = nightOf(day), next = nightOf(addDays(day, 1)), items = weekOf(day).days.find(x => x.day === day).blocks.map(b => ({ ...b, cat: b.kind === 'routine' ? 'activity' : b.kind }));
  const mark = (at, title, cls = 'mark', minutes = 0, cat = '') => items.push({ start: at, end: minutes ? plus(at, minutes) : null, title, cls, cat });
  const sleep = (start, end, title) => items.push({ start, end, title, cls: 'sleep', cat: 'sleep' });
  if (n) {
    if (londonDate(n.bed) === day) sleep(n.bed, n.wake, 'Sleep');
    mark(n.wake, 'Wake up', 'mark', WAKE_MINUTES); mark(n.fajr, 'Fajr begins');
    jamaahList(day, times).forEach(j => mark(j.at, j.title, 'mark jamaah', JAMAAH_MINUTES, 'prayer'));
    if (n.rest) { sleep(n.rest.start, n.up, 'Second sleep'); mark(n.up, 'Get up', 'mark', WAKE_MINUTES); }
  }
  if (next) { mark(next.isha, 'Isha begins'); if (londonDate(next.bed) === day) sleep(next.bed, next.wake, 'Sleep'); }
  return items.sort((a, b) => a.start - b.start || !a.cls - !b.cls);
}

function renderDay() { weeks.clear(); drawDay(); drawDash(); drawWeek(); drawPrayers(); }

function drawDay() {
  $('dayTitle').textContent = `${day === londonDate(new Date()) ? 'Today, ' : ''}${dayName(new Date(day + 'T12:00Z'))}`;
  $('phase').textContent = weekLabel(day);
  $('dayNote').textContent = plan.dayNotes[day] || '';
  const w = weekOf(day), night = nightOf(day);
  $('blocks').replaceChildren(...itemsFor(day).map(b => {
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
  if (night && !times[day][2] && day >= londonDate(new Date())) ($('dayNote').textContent = [plan.dayNotes[day], "Jama'ah times for this date are not published yet. The app checks for them every day."].filter(Boolean).join(' '));
  if (times[day]?.[3]) $('dayNote').textContent = [plan.dayNotes[day], "Jama'ah times for this date are expected, based on last January. Confirm them with the mosque."].filter(Boolean).join(' ');
  if (!night) $('dayNote').textContent = 'No prayer times are stored for this date.';
}

let removing = null;
const CATS = { fixed: 'Work and fixed', activity: 'Activities', study: 'Study', prayer: "Jama'ah", sleep: 'Sleep' };
const range = b => `${londonTime(b.start)}${b.end ? ` to ${londonTime(b.end)}` : ''}`;
const fill = (id, share, label) => { $(id).firstElementChild.style.width = `${Math.min(100, Math.max(0, share * 100))}%`; $(id).setAttribute('aria-label', label); };
const localMinutes = d => { const [h, m] = londonTime(d).split(':').map(Number); return h * 60 + m; };

// Coloured spans for one day, including sleep carried over from the night before.
function spansFor(d) {
  const carried = itemsFor(addDays(d, -1)).filter(b => b.end && b.cat && londonDate(b.end) === d).map(b => ({ ...b, from: 0, to: localMinutes(b.end) }));
  return [...carried, ...itemsFor(d).filter(b => b.end && b.cat && !b.dropped).map(b => ({ ...b, from: localMinutes(b.start), to: londonDate(b.end) === d ? localMinutes(b.end) : 1440 }))].filter(b => b.to > b.from);
}
function showTip(target, b) {
  const tip = $('tip'), r = target.getBoundingClientRect();
  tip.replaceChildren(el('strong', '', range(b)), el('span', '', b.title), el('small', '', [dayName(b.start), b.location].filter(Boolean).join(', ')));
  tip.hidden = false;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 8 > 8 ? r.top - tip.offsetHeight - 8 : Math.min(innerHeight - tip.offsetHeight - 8, r.bottom + 8)}px`;
}
const hideTip = () => { $('tip').hidden = true; };
function spanButton(b, d) {
  const x = el('button', `span ${b.cat}`);
  x.setAttribute('aria-label', `${dayName(b.start)}, ${range(b)}, ${b.title}`);
  x.onpointerenter = x.onfocus = () => showTip(x, b); x.onpointerleave = x.onblur = hideTip;
  x.onclick = () => { hideTip(); day = d; $('eDate').value = d; drawDay(); location.hash = 'schedule'; };
  return x;
}

function drawDash() {
  const now = new Date(), today = londonDate(now);
  if (!times[today]) return;
  $('dashDate').textContent = [now.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), weekLabel(today)].filter(Boolean).join('. ');
  const all = [-1, 0, 1].flatMap(n => itemsFor(addDays(today, n))).filter(b => b.end && !b.dropped);
  const live = all.filter(b => b.start <= now && b.end > now), current = live.find(b => b.cat === 'prayer') || live.find(b => b.cat) || live[0];
  const soon = all.filter(b => b.start > now);
  $('nowTitle').textContent = current?.title || 'Free time';
  $('nowTime').textContent = current ? `${range(current)}, ${dur(Math.ceil((current.end - now) / MIN))} left` : soon[0] ? `Until ${londonTime(soon[0].start)}` : '';
  $('nowMeter').hidden = !current;
  if (current) fill('nowMeter', (now - current.start) / (current.end - current.start), `${Math.round((now - current.start) / (current.end - current.start) * 100)}% of the time has passed`);
  $('nowNext').textContent = soon[0] ? `Next: ${soon[0].title}, ${range(soon[0])}` : '';
  const jam = [0, 1].flatMap(n => jamaahList(addDays(today, n), times)).find(j => j.at > now);
  $('jamTitle').textContent = jam ? jam.title : 'Not published yet';
  $('jamTime').textContent = jam ? `${dayName(jam.at)}, ${londonTime(jam.at)}, in ${dur(Math.ceil((jam.at - now) / MIN))}` : '';
  const w = weekOf(today);
  $('studyFit').textContent = dur(w.study);
  fill('studyMeter', w.planned ? w.study / w.planned : 0, `${dur(w.study)} of ${dur(w.planned)} planned study fits this week`);
  $('studyNote').textContent = !w.planned ? 'No study planned' : w.study < w.planned ? `${dur(w.planned - w.study)} of your ${dur(w.planned)} plan does not fit` : `All of your ${dur(w.planned)} plan fits`;
  $('track').replaceChildren(...spansFor(today).map(b => { const x = spanButton(b, today); x.style.left = `${b.from / 14.4}%`; x.style.width = `${(b.to - b.from) / 14.4}%`; return x; }), Object.assign(el('i', 'nowline'), { style: `left:${localMinutes(now) / 14.4}%` }));
  $('soon').replaceChildren(...soon.slice(0, 6).map(b => { const li = el('li', `row ${b.cat}`), when = el('div', 'when'); when.append(el('span', '', dayName(b.start)), el('time', '', range(b))); li.append(when, el('b', '', b.title)); return li; }));
}

let week = mondayOf(day);
function drawWeek() {
  const now = new Date(), today = londonDate(now), w = weekOf(week), days = w.days.map(x => x.day);
  $('weekTitle').textContent = `${dayName(new Date(days[0] + 'T12:00Z'))} to ${dayName(new Date(days[6] + 'T12:00Z'))}`;
  $('weekPhase').textContent = weekLabel(week);
  const axis = el('div', 'axis'); for (let h = 0; h <= 24; h += 3) axis.append(Object.assign(el('span', '', String(h).padStart(2, '0')), { style: `top:${h / .24}%` }));
  $('grid').replaceChildren(axis, ...days.map(d => {
    const col = el('div', `col${d === today ? ' is-today' : ''}`), body = el('div', 'colbody'), name = new Date(d + 'T12:00Z');
    if (times[d]) for (const b of spansFor(d)) {
      const x = spanButton(b, d); x.style.top = `${b.from / 14.4}%`; x.style.height = `${(b.to - b.from) / 14.4}%`;
      if (b.to - b.from >= 60 && b.cat !== 'prayer') x.append(el('span', b.to - b.from < 90 ? 'one' : '', b.title)); body.append(x);
    }
    if (d === today) body.append(Object.assign(el('i', 'nowline'), { style: `top:${localMinutes(now) / 14.4}%` }));
    const head = el('div', 'colhead');
    head.append(el('span', '', name.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })), el('span', '', name.getUTCDate()));
    col.append(head, body);
    return col;
  }));
  const sum = Object.fromEntries(Object.keys(CATS).map(k => [k, 0]));
  for (const x of w.days) { sum.sleep += x.night?.total || 0; if (times[x.day]) for (const b of itemsFor(x.day)) if (b.end && b.cat && b.cat !== 'sleep' && !b.dropped) sum[b.cat] += (b.end - b.start) / MIN; }
  const top = Math.max(...Object.values(sum), 1);
  $('totals').replaceChildren(...Object.entries(sum).filter(([, m]) => m).sort((a, b) => b[1] - a[1]).map(([k, m]) => { const row = el('div', 'bar'), dd = el('dd'), i = el('i', k); i.style.width = `${m / top * 100}%`; dd.append(i); row.append(el('dt', '', CATS[k]), dd, el('dd', 'value', dur(Math.round(m)))); return row; }));
}
const goWeek = n => { week = addDays(week, n * 7); drawWeek(); };
$('weekPrev').onclick = () => goWeek(-1); $('weekNext').onclick = () => goWeek(1);

function drawPrayers() {
  const today = londonDate(new Date());
  $('jamRows').replaceChildren(...Array.from({ length: 14 }, (_, i) => addDays(today, i)).filter(d => times[d]).map(d => {
    const tr = el('tr'), list = jamaahList(d, times), cells = list.length ? list.map(j => j.title.startsWith('Jumu') ? 'Confirm' : londonTime(j.at)) : Array(5).fill('');
    for (const v of [dayName(new Date(d + 'T12:00Z')), ...cells, !list.length ? 'Not published' : times[d][3] ? 'Expected' : 'Published']) tr.append(el('td', '', v));
    return tr;
  }));
}
for (const id of ['legend1', 'legend2']) $(id).append(...Object.entries(CATS).map(([k, n]) => { const li = el('li'); li.append(el('i', k), n); return li; }));

// Side navigation: a drawer on phones, a collapsible column on wide screens.
const VIEWS = ['today', 'week', 'schedule', 'prayers', 'alarms', 'settings'], wide = matchMedia('(min-width: 800px)');
function drawer(open) {
  document.body.classList.toggle('open', open);
  $('scrim').hidden = !open; $('main').inert = open; $('menu').setAttribute('aria-expanded', open);
  if (open) $('side').querySelector('[aria-current]')?.focus();
}
function showView(focus) {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'today';
  for (const x of VIEWS) $(`view-${x}`).hidden = x !== v;
  for (const a of $('side').querySelectorAll('a')) a.hash === `#${v}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  drawer(false); hideTip();
  if (focus) { scrollTo(0, 0); $(`h-${v}`).focus({ preventScroll: true }); }
}
function collapse(on) {
  document.body.classList.toggle('slim', on); put('scheduler-slim', on);
  $('collapse').setAttribute('aria-expanded', !on); $('collapse').setAttribute('aria-label', on ? 'Expand menu' : 'Collapse menu');
}
$('menu').onclick = () => drawer(true);
$('scrim').onclick = () => { drawer(false); $('menu').focus(); };
$('side').onclick = e => { if (e.target.closest('a[aria-current]')) drawer(false); };
$('collapse').onclick = () => wide.matches ? collapse(!document.body.classList.contains('slim')) : (drawer(false), $('menu').focus());
addEventListener('keydown', e => { if (e.key === 'Escape') { hideTip(); if (document.body.classList.contains('open')) { drawer(false); $('menu').focus(); } } });
addEventListener('scroll', hideTip, { passive: true });
wide.addEventListener('change', () => drawer(false));
addEventListener('hashchange', () => showView(true));
try { collapse(localStorage.getItem('scheduler-slim') === 'true'); } catch { /* keep open */ }
showView(false);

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
    if (Date.now() >= +alarm.at) { if (!alarm.ringing) { alarm.ringing = true; location.hash = 'alarms'; showAlarm(); } beep(); }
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
setInterval(() => { render(); drawDash(); }, MIN);
setInterval(refresh, 60 * MIN);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
