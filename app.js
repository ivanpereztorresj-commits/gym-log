'use strict';
const KEY = 'gym-log-v1', DAY = 86400000;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const iso = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
const nice = v => +(+v).toFixed(1);

// exercises: {id, name, kind: 'strength'|'time', bw}
// entries:   {id, date, ex, sets, reps, kg, min, note, t}   kg = added kg for body-weight exercises
// weights:   {date, kg}
let state = { exercises: [], entries: [], weights: [], settings: { minPerSet: 2.5, strengthMet: 3.5 } };
try { state = Object.assign(state, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* start empty */ }
function store() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { alert('Could not save on this phone. Free some space, or leave private browsing.'); }
}
state.settings = Object.assign({ minPerSet: 2.5, strengthMet: 3.5 }, state.settings);
// older data: guess the activity of timed exercises from their names
for (const x of state.exercises) if (x.kind === 'time' && !x.act) x.act = guessAct(x.name);
function guessAct(n) { n = n.toLowerCase(); return /run|jog/.test(n) ? 'run' : /cycl|bike|spin/.test(n) ? 'cycle' : /row/.test(n) ? 'rowerg' : /roll|stretch|mobil|yoga/.test(n) ? 'mobility' : 'other'; }
let day = iso(Date.now());

/* ---------- calories: 2024 Adult Compendium of Physical Activities ---------- */
const MET = {                     // easy, moderate, hard (Compendium codes)
  run:      [7.8, 9.3, 11.0],     // 12029 4.3-4.8 mph, 12050 6-6.3 mph, 12070 7 mph
  cycle:    [4.3, 7.0, 9.0],      // 01015-01017 self-selected easy / moderate / vigorous pace
  rowerg:   [5.0, 7.3, 11.0],     // 02071 <100 W, 02070 general vigorous, 02073 150-199 W
  mobility: [2.3, 2.3, 2.3],      // 02101 stretching, mild
  other:    [3.5, 5.0, 7.5],      // 02034 / 02035 / 02040 circuit training light, moderate, vigorous
};
const EFF = { easy: 0, moderate: 1, hard: 2 };
function kcal(e) {                // extra calories above rest; null when no body weight is known
  const x = exById(e.ex), bw = bodyWeightOn(e.date);
  if (!bw) return null;
  const [met, h] = x.kind === 'strength' ? [state.settings.strengthMet, e.sets * state.settings.minPerSet / 60]
    : [MET[x.act || 'other'][EFF[e.effort || 'moderate']], e.min / 60];
  return (met - 1) * bw * h;
}
const exById = id => state.exercises.find(x => x.id === id);
function bodyWeightOn(date) {
  const past = state.weights.filter(w => w.date <= date).sort((a, b) => a.date < b.date ? 1 : -1)[0];
  return past ? past.kg : (state.weights.slice().sort((a, b) => a.date > b.date ? 1 : -1)[0] || {}).kg;
}
function totalKg(e) { const x = exById(e.ex); return x && x.bw ? (bodyWeightOn(e.date) || 0) + e.kg : e.kg; }
function describe(e) {
  const x = exById(e.ex);
  if (x.kind === 'time') return `${e.min} min${x.act !== 'mobility' ? ' · ' + (e.effort || 'moderate') : ''}`;
  return `${e.sets} × ${e.reps} × ${x.bw ? (e.kg ? `BW + ${nice(e.kg)}` : 'BW') : nice(e.kg)} kg`;
}

/* ---------- day and routine ---------- */
function drawDay() {
  const today = iso(Date.now()), d = fromIso(day);
  $('#dayLabel').textContent = day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long' });
  $('#daySub').textContent = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  $('#nextDay').disabled = day >= today;
  const list = state.entries.filter(e => e.date === day).sort((a, b) => a.t - b.t);
  let vol = 0, mins = 0, cal = 0;
  for (const e of list) { const x = exById(e.ex); if (x.kind === 'time') mins += e.min; else vol += e.sets * e.reps * totalKg(e); cal += kcal(e) || 0; }
  const calText = !list.length ? '' : bodyWeightOn(day) ? ` · ≈${Math.round(cal / 10) * 10} kcal extra` : ' · log your weight for kcal';
  $('#dayTotals').textContent = list.length ? `${list.length} exercises${vol ? ` · ${Math.round(vol).toLocaleString('en-GB')} kg volume` : ''}${mins ? ` · ${mins} min` : ''}${calText}` : '';
  $('#routine').innerHTML = list.map(e => {
    const x = exById(e.ex), tot = x.bw && x.kind === 'strength' ? `<div class="muted small">${nice(totalKg(e))} kg total</div>` : '';
    return `<li class="entry" data-id="${e.id}" tabindex="0"><div><b>${esc(x.name)}</b>${e.note ? `<div class="muted small">${esc(e.note)}</div>` : ''}</div>
      <div class="what">${describe(e)}${tot}</div></li>`;
  }).join('') || '<li class="empty">Nothing yet for this day. Tap a past set below to add it.</li>';
  drawWeightForm();
}
$('#prevDay').onclick = () => { day = addDays(day, -1); drawAll(); };
$('#nextDay').onclick = () => { if (day < iso(Date.now())) { day = addDays(day, 1); drawAll(); } };
$('#routine').onclick = ev => { const li = ev.target.closest('li[data-id]'); if (li) openEntry({ entry: state.entries.find(e => e.id === li.dataset.id) }); };
$('#routine').onkeydown = ev => { if (ev.key === 'Enter') $('#routine').onclick(ev); };

/* ---------- library: one tap repeats a past set ---------- */
const comboKey = e => [e.ex, e.sets, e.reps, e.kg, e.min].join('|');
function drawLibrary() {
  const q = $('#search').value.trim().toLowerCase();
  const lastUse = {}, combos = {};
  for (const e of [...state.entries].sort((a, b) => (b.date + b.t) > (a.date + a.t) ? 1 : -1)) {
    lastUse[e.ex] = lastUse[e.ex] || e.date;
    const c = combos[e.ex] = combos[e.ex] || [];
    if (c.length < 4 && !c.some(o => comboKey(o) === comboKey(e))) c.push(e);
  }
  const exs = state.exercises.filter(x => !q || x.name.toLowerCase().includes(q))
    .sort((a, b) => (lastUse[b.id] || '').localeCompare(lastUse[a.id] || '') || a.name.localeCompare(b.name));
  $('#library').innerHTML = exs.map(x => {
    const last = lastUse[x.id] ? fromIso(lastUse[x.id]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'never';
    return `<li class="ex"><button class="name" data-hist="${x.id}">${esc(x.name)}<span class="last">last ${last}</span></button>
      <div class="combos">${(combos[x.id] || []).map(e => `<button data-repeat="${e.id}">${describe(e)}</button>`).join('')}
      <button class="plus" data-custom="${x.id}" aria-label="Add ${esc(x.name)} with other numbers">＋</button></div></li>`;
  }).join('') || `<li class="empty">${q ? 'No exercise matches. Use + New exercise.' : 'No exercises yet. Use + New exercise.'}</li>`;
}
$('#search').oninput = drawLibrary;
$('#library').onclick = ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.repeat) {
    const src = state.entries.find(e => e.id === b.dataset.repeat);
    const e = { ...src, id: uid(), date: day, t: Date.now(), note: '' };
    state.entries.push(e); store(); drawAll();
    toast(`Added ${exById(e.ex).name}, ${describe(e)}`, () => { state.entries = state.entries.filter(x => x.id !== e.id); store(); drawAll(); });
  } else if (b.dataset.custom) openEntry({ ex: b.dataset.custom });
  else if (b.dataset.hist) openHistory(b.dataset.hist);
};

/* ---------- entry dialog ---------- */
let editing = null;
function lastOf(exId) { return state.entries.filter(e => e.ex === exId).sort((a, b) => (b.date + b.t) > (a.date + a.t) ? 1 : -1)[0]; }
function setKindFields() {
  const x = exById($('#eEx').value), strength = x.kind === 'strength';
  $('#strengthFields').hidden = !strength; $('#timeField').hidden = strength;
  for (const id of ['#eSets', '#eReps', '#eKg']) $(id).required = strength;
  $('#eMin').required = !strength;
  $('#eEffort').closest('label').hidden = strength || x.act === 'mobility';
  $('#kgLabel').textContent = x.bw ? 'Added kg' : 'Weight (kg)';
  const bw = bodyWeightOn(editing.entry ? editing.entry.date : day);
  $('#bwNote').textContent = x.bw && strength ? (bw ? `Your body weight (${nice(bw)} kg) is added, so 10 here means ${nice(bw + 10)} kg in total.` : 'Log your body weight above so it can be added.') : '';
}
function openEntry({ entry, ex }) {
  editing = { entry };
  const exId = entry ? entry.ex : ex, src = entry || lastOf(exId) || {};
  $('#eTitle').textContent = entry ? 'Edit' : 'Add to ' + ($('#dayLabel').textContent === 'Today' ? 'today' : $('#daySub').textContent);
  $('#eEx').innerHTML = state.exercises.slice().sort((a, b) => a.name.localeCompare(b.name))
    .map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
  $('#eEx').value = exId;
  $('#eSets').value = src.sets ?? 3; $('#eReps').value = src.reps ?? 8; $('#eKg').value = src.kg ?? '';
  $('#eMin').value = src.min ?? ''; $('#eEffort').value = src.effort || 'moderate'; $('#eNote').value = entry ? entry.note || '' : '';
  $('#eDel').style.visibility = entry ? 'visible' : 'hidden';
  setKindFields(); $('#entry').showModal();
}
$('#eEx').onchange = setKindFields;
$('#eCancel').onclick = () => $('#entry').close();
$('#eDel').onclick = () => {
  const gone = editing.entry;
  state.entries = state.entries.filter(e => e.id !== gone.id); store(); $('#entry').close(); drawAll();
  toast('Deleted', () => { state.entries.push(gone); store(); drawAll(); });
};
$('#entryForm').onsubmit = () => {
  const x = exById($('#eEx').value), old = editing.entry;
  const e = { id: old ? old.id : uid(), date: old ? old.date : day, t: old ? old.t : Date.now(), ex: x.id, note: $('#eNote').value.trim() };
  if (x.kind === 'strength') Object.assign(e, { sets: +$('#eSets').value, reps: +$('#eReps').value, kg: +$('#eKg').value || 0 });
  else { e.min = +$('#eMin').value; e.effort = $('#eEffort').value; }
  state.entries = state.entries.filter(o => o.id !== e.id).concat(e); store(); drawAll();
};

/* ---------- exercise dialog ---------- */
let editingEx = null;
function openExercise(x) {
  editingEx = x || null;
  $('#xTitle').textContent = x ? 'Edit exercise' : 'New exercise';
  $('#xName').value = x ? x.name : $('#search').value.trim();
  $('#xKind').value = x ? x.kind : 'strength'; $('#xBw').checked = x ? !!x.bw : false;
  $('#xAct').value = x && x.act ? x.act : guessAct($('#xName').value); kindRows();
  $('#xSave').textContent = x ? 'Save' : 'Next';
  $('#xDel').style.visibility = x ? 'visible' : 'hidden';
  $('#exDialog').showModal();
}
$('#newEx').onclick = () => openExercise();
$('#xCancel').onclick = () => $('#exDialog').close();
function kindRows() { const t = $('#xKind').value === 'time'; $('#xBwRow').hidden = t; $('#xActRow').hidden = !t; if (t) $('#xBw').checked = false; }
$('#xKind').onchange = kindRows;
$('#xName').oninput = () => { if (!editingEx) $('#xAct').value = guessAct($('#xName').value); };
$('#exForm').onsubmit = ev => {
  const name = $('#xName').value.trim().replace(/\s+/g, ' ');
  const clash = state.exercises.find(x => x.name.toLowerCase() === name.toLowerCase() && x !== editingEx);
  if (clash) { ev.preventDefault(); alert(`You already have "${clash.name}".`); return; }
  const kind = $('#xKind').value, bw = kind === 'strength' && $('#xBw').checked, act = kind === 'time' ? $('#xAct').value : undefined;
  if (editingEx) { Object.assign(editingEx, { name, kind, bw, act }); store(); drawAll(); return; }
  const x = { id: uid(), name, kind, bw, act };
  state.exercises.push(x); store(); $('#search').value = ''; drawAll();
  setTimeout(() => openEntry({ ex: x.id }), 0);
};
$('#xDel').onclick = () => {
  const n = state.entries.filter(e => e.ex === editingEx.id).length;
  if (!confirm(n ? `Delete "${editingEx.name}" and its ${n} logged entries?` : `Delete "${editingEx.name}"?`)) return;
  state.exercises = state.exercises.filter(x => x !== editingEx);
  state.entries = state.entries.filter(e => e.ex !== editingEx.id);
  store(); $('#exDialog').close(); drawAll();
};

/* ---------- charts ---------- */
const fmtDay = s => fromIso(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function lineChart(svg, readEl, pts, opts) {
  // pts: [{x: ms, y, avg?}] ; draws dots for y and a line for avg (or y)
  const W = svg.clientWidth || 320, H = 130, L = 34, R = 8, T = 8, B = 18;
  if (!pts.length) { svg.setAttribute('viewBox', `0 0 ${W} 40`); svg.innerHTML = `<text x="${W / 2}" y="24" text-anchor="middle">No data yet</text>`; readEl.textContent = ''; return; }
  const xs = pts.map(p => p.x), ys = pts.flatMap(p => [p.y, p.avg ?? p.y]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x1 - x0 < 3 * DAY) { x0 -= 2 * DAY; x1 += 2 * DAY; }
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = Math.max(0.5, (y1 - y0) * 0.15); y0 -= pad; y1 += pad;
  const raw = (y1 - y0) / 3, p10 = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * p10).find(v => v >= raw);
  y0 = Math.floor(y0 / step) * step; y1 = Math.ceil(y1 / step) * step;
  const X = v => L + (v - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  let s = '';
  for (let v = y0; v <= y1 + step / 2; v += step) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${+v.toFixed(1)}</text>`;
  const n = Math.min(4, Math.max(2, Math.round((W - L) / 90)));
  for (let i = 0; i < n; i++) { const t = x0 + (x1 - x0) * (i + .5) / n; s += `<text x="${X(t)}" y="${H - 5}" text-anchor="middle">${fmtDay(iso(t))}</text>`; }
  const key = pts.some(p => p.avg != null) ? 'avg' : 'y';
  s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p[key]).toFixed(1)).join('')}" fill="none" stroke="var(--avg)" stroke-width="2"/>`;
  s += pts.map(p => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${key === 'avg' ? 3 : 4}" fill="${key === 'avg' ? 'var(--pt)' : 'var(--avg)'}" stroke="var(--card)" stroke-width="1.5"/>`).join('');
  s += `<line class="cross" y1="${T}" y2="${H - B}" stroke="var(--ink)" opacity=".5" visibility="hidden"/>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = s;
  readEl.textContent = opts.read(pts[pts.length - 1]);
  svg.onpointerdown = svg.onpointermove = e => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width;
    const p = pts.reduce((a, b) => Math.abs(X(b.x) - px) < Math.abs(X(a.x) - px) ? b : a);
    const c = svg.querySelector('.cross'); c.setAttribute('x1', X(p.x)); c.setAttribute('x2', X(p.x)); c.setAttribute('visibility', 'visible');
    readEl.textContent = opts.read(p);
  };
}

/* ---------- body weight ---------- */
let wRange = 30;
function drawWeightForm() {
  const w = state.weights.find(x => x.date === day);
  $('#wInput').value = w ? w.kg : ''; $('#wSave').textContent = w ? 'Update' : 'Save';
  $('#wDel').hidden = !w;
}
function drawWeight() {
  const all = state.weights.slice().sort((a, b) => a.date > b.date ? 1 : -1);
  const pts = all.map(w => {
    const win = all.filter(o => o.date <= w.date && o.date > addDays(w.date, -7));
    return { x: fromIso(w.date).getTime(), y: w.kg, avg: win.reduce((s, o) => s + o.kg, 0) / win.length, date: w.date };
  });
  const from = wRange ? fromIso(addDays(iso(Date.now()), -wRange)).getTime() : -Infinity;
  lineChart($('#wChart'), $('#wRead'), pts.filter(p => p.x >= from), { read: p => `${fmtDay(p.date)} · ${nice(p.y)} kg · 7-day avg ${nice(p.avg)}` });
  const last = pts[pts.length - 1], wk = pts.filter(p => last && p.x <= last.x - 7 * DAY).pop();
  $('#wTrend').textContent = last && wk ? `${last.avg - wk.avg >= 0 ? '+' : ''}${nice(last.avg - wk.avg)} kg vs a week before (7-day avg)` : '';
}
$('#wForm').onsubmit = ev => {
  ev.preventDefault();
  const kg = +$('#wInput').value; if (!(kg >= 30 && kg <= 250)) return;
  state.weights = state.weights.filter(w => w.date !== day).concat({ date: day, kg }); store(); drawAll();
};
$('#wDel').onclick = () => {
  const gone = state.weights.find(w => w.date === day);
  state.weights = state.weights.filter(w => w.date !== day); store(); drawAll();
  toast('Weight deleted', () => { state.weights.push(gone); store(); drawAll(); });
};
document.querySelector('#weightCard .seg').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  wRange = +b.dataset.w; document.querySelectorAll('#weightCard .seg button').forEach(x => x.classList.toggle('on', x === b)); drawWeight();
};

/* ---------- exercise history ---------- */
let histEx = null;
function openHistory(id) {
  const x = histEx = exById(id);
  const list = state.entries.filter(e => e.ex === id).sort((a, b) => (b.date + b.t) > (a.date + a.t) ? 1 : -1);
  $('#hTitle').textContent = x.name;
  if (x.kind === 'strength') {
    const best = list.reduce((m, e) => totalKg(e) > (m ? totalKg(m) : -1) ? e : m, null);
    $('#hBest').textContent = best ? `Best: ${nice(totalKg(best))} kg (${describe(best)}), ${fmtDay(best.date)}` : 'Not logged yet.';
  } else $('#hBest').textContent = list.length ? `Longest: ${Math.max(...list.map(e => e.min))} min` : 'Not logged yet.';
  $('#hList').innerHTML = list.map(e => `<li><span>${fmtDay(e.date)}</span><span>${describe(e)}</span></li>`).join('');
  $('#history').showModal();
  // best weight per day (time: minutes per day)
  const byDay = {};
  for (const e of list) { const v = x.kind === 'strength' ? totalKg(e) : e.min; byDay[e.date] = Math.max(byDay[e.date] || 0, v); }
  $('#hChartLabel').textContent = x.kind === 'strength' ? 'Heaviest set per day (kg)' : 'Minutes per day';
  const pts = Object.keys(byDay).sort().map(d => ({ x: fromIso(d).getTime(), y: byDay[d], date: d }));
  lineChart($('#hChart'), $('#hRead'), pts, { read: p => `${fmtDay(p.date)} · ${nice(p.y)}${x.kind === 'strength' ? ' kg' : ' min'}` });
}
$('#hClose').onclick = () => $('#history').close();
$('#hEdit').onclick = () => { $('#history').close(); openExercise(histEx); };

/* ---------- toast with undo ---------- */
let undoFn = null, toastTimer = 0;
function toast(text, undo) {
  $('#toastText').textContent = text; undoFn = undo; $('#undo').hidden = !undo; $('#toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; undoFn = null; }, 5000);
}
$('#undo').onclick = () => { if (undoFn) undoFn(); undoFn = null; $('#toast').hidden = true; };

/* ---------- backup ---------- */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$('#openSettings').onclick = () => {
  $('#sMinSet').value = state.settings.minPerSet; $('#sStrEff').value = String(state.settings.strengthMet); $('#settings').showModal();
};
$('#setForm').onsubmit = () => { state.settings = { minPerSet: +$('#sMinSet').value, strengthMet: +$('#sStrEff').value }; store(); drawAll(); };
$('#export').onclick = () => download(`gym-log-backup-${iso(Date.now())}.json`, JSON.stringify(state, null, 1), 'application/json');
$('#csv').onclick = () => {
  const q = v => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const rows = [['Date', 'Exercise', 'Sets', 'Reps', 'Weight (kg)', 'Distance (km)', 'Time (min)', 'Type', 'Notes']];
  for (const e of state.entries.slice().sort((a, b) => (a.date + a.t) > (b.date + b.t) ? 1 : -1)) {
    const x = exById(e.ex), str = x.kind === 'strength';
    const note = [x.bw && str ? `Body weight ${nice(bodyWeightOn(e.date) || 0)} kg + ${nice(e.kg)} kg added.` : '', e.note || ''].filter(Boolean).join(' ');
    rows.push([e.date, x.name, str ? e.sets : '', str ? e.reps : '', str ? nice(totalKg(e)) : '', '', str ? '' : e.min, str ? 'Strength' : '', note]);
  }
  download(`gym-log-${iso(Date.now())}.csv`, rows.map(r => r.map(v => q(String(v))).join(',')).join('\n'), 'text/csv');
};
const isNum = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const isId = s => typeof s === 'string' && /^[\w-]{1,40}$/.test(s);
$('#import').onchange = async ev => {
  const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    const exs = d.exercises.filter(x => isId(x.id) && typeof x.name === 'string' && x.name.length <= 60 && ['strength', 'time'].includes(x.kind))
      .map(x => ({ id: x.id, name: x.name.trim(), kind: x.kind, bw: !!x.bw && x.kind === 'strength',
        act: x.kind === 'time' ? (Object.hasOwn(MET, x.act) ? x.act : guessAct(x.name)) : undefined }));
    const known = new Map(state.exercises.map(x => [x.id, x]));
    const byName = new Map(state.exercises.map(x => [x.name.toLowerCase(), x]));
    const remap = {};
    for (const x of exs) {
      const same = known.get(x.id) || byName.get(x.name.toLowerCase());
      if (same) remap[x.id] = same.id; else { state.exercises.push(x); known.set(x.id, x); byName.set(x.name.toLowerCase(), x); remap[x.id] = x.id; }
    }
    const ents = d.entries.filter(e => isId(e.id) && isDate(e.date) && remap[e.ex] && isNum(e.t, 0, 1e14)
      && (typeof e.note === 'string' ? e.note.length <= 200 : e.note == null)
      && ((isNum(e.sets, 1, 50) && isNum(e.reps, 1, 200) && isNum(e.kg, 0, 1000)) || isNum(e.min, 1, 600)));
    const have = new Set(state.entries.map(e => e.id)); let added = 0;
    for (const e of ents) if (!have.has(e.id)) {
      const x = exById(remap[e.ex]);
      const clean = { id: e.id, date: e.date, t: e.t, ex: x.id, note: e.note || '' };
      if (x.kind === 'strength' && e.sets) Object.assign(clean, { sets: e.sets, reps: e.reps, kg: e.kg });
      else if (x.kind === 'time' && e.min) { clean.min = e.min; clean.effort = Object.hasOwn(EFF, e.effort) ? e.effort : 'moderate'; } else continue;
      state.entries.push(clean); added++;
    }
    let w = 0;
    for (const x of d.weights || []) if (isDate(x.date) && isNum(x.kg, 30, 250) && !state.weights.some(o => o.date === x.date)) { state.weights.push({ date: x.date, kg: x.kg }); w++; }
    store(); $('#settings').close(); drawAll();
    alert(`Loaded ${added} entries and ${w} weights.`);
  } catch (e) { alert('That file is not a backup from this app.'); }
};

/* ---------- start ---------- */
function drawAll() { drawDay(); drawLibrary(); drawWeight(); }
drawAll();
addEventListener('resize', drawWeight);
document.addEventListener('visibilitychange', () => { if (!document.hidden && day > iso(Date.now())) { day = iso(Date.now()); drawAll(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
