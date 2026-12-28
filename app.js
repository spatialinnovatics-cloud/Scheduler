import { DEFAULTS, MIN, londonTime, upcoming, toICS } from './plan.js';
const $ = id => document.getElementById(id);
const KEY = 'scheduler-settings';
let s = { ...DEFAULTS }, times = {}, alarm = null;
try {
  const saved = JSON.parse(localStorage.getItem(KEY)) || {};
  for (const k in DEFAULTS) if (Number.isFinite(saved[k])) s[k] = saved[k];
} catch { /* storage unavailable: use defaults */ }

const dur = m => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
const dayName = d => d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });

function render() {
  const nights = upcoming(new Date(), times, s, 14), n = nights[0];
  $('export').disabled = $('bedside').disabled = !n;
  $('rows').replaceChildren(...nights.map(x => {
    const tr = document.createElement('tr');
    for (const v of [dayName(x.wake), londonTime(x.isha), londonTime(x.bed), londonTime(x.fajr), londonTime(x.wake), dur(x.sleep)])
      tr.append(Object.assign(document.createElement('td'), { textContent: v }));
    return tr;
  }));
  if (!n) { $('note').textContent = 'No prayer times are stored for this date. The timetable needs updating.'; $('bed').textContent = $('wake').textContent = '--:--'; return; }
  $('bed').textContent = londonTime(n.bed); $('wake').textContent = londonTime(n.wake);
  $('isha').textContent = `Isha begins ${londonTime(n.isha)}`; $('fajr').textContent = `Fajr begins ${londonTime(n.fajr)}`;
  $('note').textContent = n.short ? `${dur(n.sleep)} of sleep, ${dur(n.short)} under your target. Plan to rest again after Fajr or nap later.` : `${dur(n.sleep)} of sleep.`;
}

for (const k in DEFAULTS) {
  $(k).value = s[k];
  $(k).addEventListener('change', e => {
    s[k] = Number(e.target.value);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* not saved */ }
    if (alarm && !alarm.ringing) alarm.at = upcoming(new Date(), times, s, 1)[0].wake;
    render(); showAlarm();
  });
}

$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([toICS(upcoming(new Date(), times, s, 30))], { type: 'text/calendar' }));
  Object.assign(document.createElement('a'), { href: url, download: 'sleep-wake.ics' }).click();
  setTimeout(() => URL.revokeObjectURL(url), MIN);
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
  $('status').textContent = !alarm ? '' : alarm.ringing ? 'Time to wake for Fajr' :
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
  if (alarm) { clearInterval(alarm.timer); alarm.lock?.release(); alarm.ctx.close(); alarm = null; showAlarm(); return; }
  const ctx = new AudioContext();
  alarm = { ctx, at: upcoming(new Date(), times, s, 1)[0].wake, ringing: false };
  beep(); // audible test, and unlocks sound on iPhone
  alarm.timer = setInterval(() => {
    if (Date.now() >= +alarm.at) { if (!alarm.ringing) { alarm.ringing = true; showAlarm(); } beep(); }
  }, 1000);
  showAlarm(); keepAwake();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); keepAwake(); } });

try {
  const r = await fetch('times.json'); if (!r.ok) throw 0; times = await r.json(); render();
} catch { $('note').textContent = 'Could not load the timetable. Reload to try again.'; }
setInterval(render, MIN);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
