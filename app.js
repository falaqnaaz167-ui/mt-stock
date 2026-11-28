(function () {
const { QUALITIES: Q, parseQty, num, fmt, isDate, ledger, summary, emptyState, checkBackup, saveEntry, deleteEntry, hasData } = Core;
const $ = s => document.querySelector(s), view = $('#view');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dmy = d => d.split('-').reverse().join('/');
const monthEnd = m => `${m}-${pad(new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate())}`;
let state, db;
const ui = { regMonth: today().slice(0, 7), regAll: false, regFind: '', day: today(), month: today().slice(0, 7), year: +today().slice(0, 4), hq: '', hfrom: '', hto: '', note: null, noteOpen: false, nfind: '', sfind: '', ssel: '', entryDate: today(), entryQ: '', flash: '', qfrom: '', qto: '', qfind: '', stockView: 'table' };
try { if (localStorage.getItem('mt-view') === 'cards') ui.stockView = 'cards'; } catch (e) { }
const viewSwitch = on => wide.matches ? '' : `<div class="tabs">${[['table', 'Master Table'], ['cards', 'Quality Cards']].map(([k, t]) => `<button data-view="${k}" class="${k === on ? 'on' : ''}" aria-pressed="${k === on}">${t}</button>`).join('')}</div>`;
const wide = window.matchMedia('(min-width: 1000px)');
const remarkOf = (d, q) => ((state.entries[d] || {})[q] || {}).r || '';

/* ---------- database (IndexedDB) ---------- */
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function openDb() {
  const r = indexedDB.open('mt-stock', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('data');
  db = await req(r);
  const saved = await req(db.transaction('data').objectStore('data').get('state'));
  state = saved || emptyState();
}
function status(msg) { $('#status').textContent = msg || ''; }
function save() {
  const fail = e => status('NOT SAVED: ' + ((e && e.message) || 'storage error') + '. Export a backup now.');
  return new Promise(done => {
    try {
      const t = db.transaction('data', 'readwrite');
      t.objectStore('data').put(state, 'state');
      t.oncomplete = () => done(true);
      t.onabort = () => { fail(t.error); done(false); };
    } catch (e) { fail(e); done(false); }
  });
}

/* ---------- files ---------- */
async function deliver(bytes, name, type) {
  const file = new File([bytes], name, { type });
  if (/iPhone|iPad/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
let current = () => [], currentName = 'report';
const exportBar = () => '<button data-act="xlsx">Export Excel</button><button data-act="pdf">Export PDF</button>';

/* ---------- report builders (used for screen and export) ---------- */
function periodReport(title, from, to, subtitle) {
  const s = summary(state, from, to);
  const rows = Q.map(q => { const p = s.per[q.id]; return [q.label, num(p.opening), num(p.i), num(p.o), num(p.closing)]; });
  rows.push(['TOTAL', num(s.all.opening), num(s.all.i), num(s.all.o), num(s.all.closing)]);
  return { title, subtitle, head: ['Quality', 'Opening', 'IN', 'OUT', 'Remaining'], rows };
}
function registerReport(from, to, title) {
  const rows = ledger(state).filter(r => (!from || r.date >= from) && (!to || r.date <= to));
  const s = summary(state, from, to);
  const head = ['Date'], first = ['Opening'], last = ['TOTAL'], body = rows.map(r => [dmy(r.date)]);
  for (const q of Q) {
    head.push(q.label + ' IN', q.label + ' OUT', q.label + ' BAL');
    first.push('', '', num(s.per[q.id].opening));
    rows.forEach((r, n) => { const c = r.cells[q.id]; body[n].push(num(c.i), num(c.o), num(c.bal)); });
    last.push(num(s.per[q.id].i), num(s.per[q.id].o), num(s.per[q.id].closing));
  }
  head.push('ALL IN', 'ALL OUT', 'ALL BAL'); first.push('', '', num(s.all.opening));
  let bal = s.all.opening;
  rows.forEach((r, n) => { let i = 0, o = 0; for (const q of Q) { i += r.cells[q.id].i; o += r.cells[q.id].o; } bal += i - o; body[n].push(num(i), num(o), num(bal)); });
  last.push(num(s.all.i), num(s.all.o), num(s.all.closing));
  return { title, sheet: 'Stock register', subtitle: 'Mohammed Taqi Stock Management System', head, rows: [first, ...body, last], group: 3 };
}
function movementReport(qid, from, to) {
  const rows = [];
  for (const r of ledger(state)) {
    if ((from && r.date < from) || (to && r.date > to)) continue;
    for (const q of Q) { const c = r.cells[q.id]; const rem = remarkOf(r.date, q.id); if ((!qid || q.id === qid) && (c.i || c.o || rem)) rows.push([dmy(r.date), q.label, num(c.opening), num(c.i), num(c.o), num(c.bal), rem]); }
  }
  return { title: qid ? 'History: ' + Q.find(q => q.id === qid).label : 'Stock movement history', sheet: 'History', subtitle: `${from ? dmy(from) : 'Beginning'} to ${to ? dmy(to) : 'latest'}`, head: ['Date', 'Quality', 'Opening', 'IN', 'OUT', 'Balance', 'Remarks'], rows, keep: 2 };
}
function tableHtml(r) {
  const cls = i => ['Opening', 'Remarks'].includes(r.head[i]) ? 'opt' : '';
  const cell = (v, i) => typeof v === 'number' ? `<td class="${cls(i)} ${v < 0 ? 'neg' : ''}">${v.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</td>` : `<td class="${cls(i)}">${esc(v)}</td>`;
  return `<div class="wrap report"><table><thead><tr>${r.head.map((h, i) => `<th class="${cls(i)}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${r.rows.map(row => `<tr class="${row[0] === 'TOTAL' ? 'total' : ''}">${row.map(cell).join('')}</tr>`).join('') || `<tr><td colspan="${r.head.length}">No entries for this selection.</td></tr>`}</tbody></table></div>`;
}

/* ---------- master register ---------- */
const range = () => ui.regAll ? ['', ''] : [ui.regMonth + '-01', monthEnd(ui.regMonth)];
const shownQ = () => { const f = ui.regFind.trim().toLowerCase(); return f ? Q.filter(q => q.label.toLowerCase().includes(f)) : Q; };
function register() {
  if (!wide.matches && ui.stockView === 'cards') return stockCards();
  const main = '<button class="primary" data-act="add">+ ADD NEW DATE</button><button class="primary" data-act="totals">CALCULATE ALL TOTALS</button>';
  const tools = `<label>Month <input type="month" id="rm" value="${ui.regMonth}"></label><label><input type="checkbox" id="ra" ${ui.regAll ? 'checked' : ''}> All history</label>
  <input id="rf" placeholder="Search quality" value="${esc(ui.regFind)}"><button data-act="opening">Opening stock</button>${exportBar()}`;
  view.innerHTML = `<h1>Stock Register</h1>${viewSwitch('table')}` + (wide.matches
    ? `<div class="bar">${main}${tools}</div><div id="grid"></div>`
    : `<div class="two mainbtns">${main}</div><div id="grid"></div><details><summary>Month, search, opening stock and export</summary><div class="bar">${tools}</div></details>`) + '<div id="totals" class="cards" style="margin-top:12px"></div>';
  $('#rm').onchange = e => { if (e.target.value) { ui.regMonth = e.target.value; ui.regAll = false; register(); } };
  $('#ra').onchange = e => { ui.regAll = e.target.checked; register(); };
  $('#rf').oninput = e => { ui.regFind = e.target.value; grid(); };
  currentName = 'stock-register-' + (ui.regAll ? 'complete' : ui.regMonth);
  current = () => [registerReport(...range(), 'Stock Register - ' + (ui.regAll ? 'Complete history' : ui.regMonth))];
  grid();
}
function grid() {
  const [from, to] = range(), qs = shownQ();
  const rows = ledger(state).filter(r => (!from || r.date >= from) && (!to || r.date <= to));
  const inp = (d, q, k, v) => `<td class="e"><input inputmode="decimal" autocomplete="off" aria-label="${esc(q.label)} ${k === 'i' ? 'IN' : 'OUT'} ${dmy(d)}" data-d="${d}" data-q="${q.id}" data-k="${k}" title="${esc(remarkOf(d, q.id))}" value="${v ? num(v) : ''}"></td>`;
  $('#grid').innerHTML = `<div class="wrap"><table id="master"><thead><tr><th rowspan="2">Date</th>${qs.map(q => `<th colspan="3" class="g"><span class="qn">${q.label}</span></th>`).join('')}<th colspan="3">GRAND TOTAL (all 28)</th></tr>
  <tr>${qs.map(() => '<th>IN</th><th>OUT</th><th class="g">BALANCE</th>').join('')}<th>IN</th><th>OUT</th><th>BALANCE</th></tr></thead><tbody>
  <tr class="opening"><td>Opening</td>${qs.map(q => `<td></td><td></td><td class="g" id="op-${q.id}"></td>`).join('')}<td></td><td></td><td id="op-all"></td></tr>
  ${rows.map(r => `<tr><td>${wide.matches ? `<input type="date" value="${r.date}" data-date="${r.date}" aria-label="Entry date">` : `<span class="d">${dmy(r.date).slice(0, 6) + r.date.slice(2, 4)}</span>`}<button class="danger" data-del="${r.date}" aria-label="Delete ${dmy(r.date)}">✕</button></td>${qs.map(q => inp(r.date, q, 'i', r.cells[q.id].i) + inp(r.date, q, 'o', r.cells[q.id].o) + `<td class="bal g" id="b-${r.date}-${q.id}"></td>`).join('')}<td id="ai-${r.date}"></td><td id="ao-${r.date}"></td><td class="bal" id="ab-${r.date}"></td></tr>`).join('')}
  </tbody><tfoot><tr><td>TOTAL</td>${qs.map(q => `<td id="ti-${q.id}"></td><td id="to-${q.id}"></td><td class="g" id="tb-${q.id}"></td>`).join('')}<td id="ti-all"></td><td id="to-all"></td><td id="tb-all"></td></tr></tfoot></table></div>
  ${rows.length ? '' : '<p>No dates in this period. Press ADD NEW DATE to start.</p>'}`;
  refresh();
}
/* Updates computed cells only, so typing focus is never lost. */
function refresh() {
  const [from, to] = range(), s = summary(state, from, to);
  const put = (id, v) => { const el = document.getElementById(id); if (el) { el.textContent = fmt(v); el.classList.toggle('neg', v < 0); } };
  let running = s.all.opening;
  for (const r of ledger(state)) {
    if ((from && r.date < from) || (to && r.date > to)) continue;
    let i = 0, o = 0;
    for (const q of Q) { const c = r.cells[q.id]; i += c.i; o += c.o; put(`b-${r.date}-${q.id}`, c.bal); }
    running += i - o; put('ai-' + r.date, i); put('ao-' + r.date, o); put('ab-' + r.date, running);
  }
  for (const q of Q) { const p = s.per[q.id]; put('op-' + q.id, p.opening); put('ti-' + q.id, p.i); put('to-' + q.id, p.o); put('tb-' + q.id, p.closing); }
  put('op-all', s.all.opening); put('ti-all', s.all.i); put('to-all', s.all.o); put('tb-all', s.all.closing);
  $('#totals').innerHTML = card('Total IN (shown period)', s.all.i) + card('Total OUT (shown period)', s.all.o) + card('Remaining stock (end of period)', s.all.closing);
  const neg = new Set(); for (const r of ledger(state)) for (const q of Q) if (r.cells[q.id].bal < 0) neg.add(q.label);
  status(neg.size ? 'Check entries: balance goes below zero for ' + [...neg].join(', ') + '.' : '');
}
const card = (t, v) => `<div class="card">${t}<b class="${v < 0 ? 'neg' : ''}${fmt(v).length > 10 ? ' long' : ''}">${fmt(v)}</b></div>`;

view.addEventListener('input', e => {
  const t = e.target; if (!t.dataset.q || !t.dataset.k) return;
  const v = parseQty(t.value);
  t.classList.toggle('bad', v === null);
  if (v === null) { status('Not saved: enter a positive number with up to 3 decimals.'); return; }
  const day = state.entries[t.dataset.d], cell = day[t.dataset.q] || (day[t.dataset.q] = {});
  cell[t.dataset.k] = v; save(); refresh();
});
view.addEventListener('focusout', e => { const t = e.target; if (t.classList && t.classList.contains('bad')) { const v = (state.entries[t.dataset.d][t.dataset.q] || {})[t.dataset.k]; t.value = v ? num(v) : ''; t.classList.remove('bad'); refresh(); } });
view.addEventListener('keydown', e => {
  const t = e.target; if (!t.dataset.k) return;
  const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], Enter: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]; if (!move) return;
  if (e.key === 'ArrowLeft' && !(t.selectionStart === 0 && t.selectionEnd === 0) && !(t.selectionStart === 0 && t.selectionEnd === t.value.length)) return;
  if (e.key === 'ArrowRight' && t.selectionEnd !== t.value.length) return;
  e.preventDefault();
  const grid = [...document.querySelectorAll('#master tbody tr')].map(tr => [...tr.querySelectorAll('input[data-k]')]).filter(a => a.length);
  const y = grid.findIndex(a => a.includes(t)), x = grid[y].indexOf(t), n = grid[y + move[0]] && grid[y + move[0]][x + move[1]];
  if (n) { n.focus(); n.select(); }
});
view.addEventListener('change', e => {
  const t = e.target, old = t.dataset.date; if (!old || t.value === old) return;
  if (!isDate(t.value)) { t.value = old; return; }
  if (state.entries[t.value]) { alert(dmy(t.value) + ' already has a row. Edit that row instead.'); t.value = old; return; }
  if (!confirm(`Move entry from ${dmy(old)} to ${dmy(t.value)}? Balances will be recalculated.`)) { t.value = old; return; }
  state.entries[t.value] = state.entries[old]; delete state.entries[old]; save();
  ui.regMonth = t.value.slice(0, 7); register();
});
function addDate() {
  dialog('Add new date', `<input type="date" name="d" value="${today()}" required>`, f => {
    const d = f.get('d'); if (!isDate(d)) return 'Choose a valid date.';
    if (!state.entries[d]) { state.entries[d] = {}; save(); }
    ui.regMonth = d.slice(0, 7); ui.regFind = ''; register();
    const el = document.querySelector(`input[data-d="${d}"]`); if (el) { el.scrollIntoView({ block: 'center', inline: 'nearest' }); el.focus(); }
  });
}
function openingStock() {
  dialog('Opening stock (before your first entry)', `<div style="max-height:50vh;overflow:auto">${Q.map(q => `<label style="display:flex;justify-content:space-between;gap:12px;margin:5px 0">${q.label}<input name="${q.id}" inputmode="decimal" value="${state.opening[q.id] ? num(state.opening[q.id]) : ''}" style="width:150px"></label>`).join('')}</div>`, f => {
    const o = {};
    for (const q of Q) { const v = parseQty(f.get(q.id)); if (v === null) return 'Invalid number for ' + q.label; o[q.id] = v; }
    state.opening = o; save(); register();
  });
}
function dialog(title, body, onOk) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><h2 style="margin-top:0">${title}</h2>${body}<p class="neg" role="alert"></p><div class="bar"><button class="primary" value="ok">Save</button><button type="button">Cancel</button></div></form>`;
  document.body.append(d);
  d.querySelector('button[type=button]').onclick = () => d.close();
  d.querySelector('form').onsubmit = e => { e.preventDefault(); const err = onOk(new FormData(e.target)); if (err) d.querySelector('[role=alert]').textContent = err; else d.close(); };
  d.onclose = () => d.remove();
  d.showModal();
}

/* ---------- dashboard & reports ---------- */
function home() {
  const t = today(), m = t.slice(0, 7), y = t.slice(0, 4);
  const d = summary(state, t, t).all, mo = summary(state, m + '-01', monthEnd(m)).all, yr = summary(state, y + '-01-01', y + '-12-31').all;
  view.innerHTML = `<p class="hello">${dmy(t)}</p><h1>Overview</h1><div class="cards four">${card('Total Available Stock', summary(state, '', '').all.closing)}${card("Today's Stock IN", d.i)}${card("Today's Stock OUT", d.o)}<div class="card">Total Stock Qualities<b>${Q.length}</b></div></div>
  <div class="quick"><a class="btn primary" href="#entry">＋ Quick Add Stock</a><a class="btn" href="#register">▦ View Stock</a><a class="btn" href="#reports">▤ Reports</a><a class="btn" href="#notes">✎ My Notes</a></div>
  <details><summary>Monthly and annual totals</summary><div class="cards">${card('Monthly Total IN', mo.i)}${card('Monthly Total OUT', mo.o)}${card('Annual Total IN', yr.i)}${card('Annual Total OUT', yr.o)}</div></details>`;
}

/* ---------- phone / tablet: one card per quality ---------- */
function movements(qid) {
  return ledger(state).filter(r => hasData((state.entries[r.date] || {})[qid])).map(r => ({ date: r.date, ...r.cells[qid], r: remarkOf(r.date, qid) }));
}
function stockCards() {
  view.innerHTML = `<h1>Stock Register</h1>${viewSwitch('cards')}<div class="finder"><input id="sfind" type="search" placeholder="Search quality" value="${esc(ui.sfind)}" aria-label="Search quality"><select id="ssel" aria-label="Quality selector"><option value="">All 28 qualities</option>${Q.map(q => `<option value="${q.id}" ${ui.ssel === q.id ? 'selected' : ''}>${q.label}</option>`).join('')}</select></div><div id="qcards" class="qcards"></div>
  <details><summary>More: opening stock and full register export</summary><div class="bar"><button data-act="opening">Opening stock</button><button data-act="xlsx">Export Excel</button><button data-act="pdf">Export PDF</button></div></details>`;
  const draw = () => {
    const all = summary(state, '', '').per, f = ui.sfind.trim().toLowerCase();
    $('#qcards').innerHTML = Q.filter(q => (!ui.ssel || q.id === ui.ssel) && q.label.toLowerCase().includes(f)).map(q => {
      const l = movements(q.id).pop(), bal = all[q.id].closing;
      return `<article class="qcard"><a class="qhead" href="#q/${q.id}"><h2>${q.label}</h2><span>${l ? 'Last entry ' + dmy(l.date) : 'No entries yet'} ›</span></a>
      <dl><div><dt>IN</dt><dd>${fmt(l ? l.i : 0)}</dd></div><div><dt>OUT</dt><dd>${fmt(l ? l.o : 0)}</dd></div><div><dt>BALANCE</dt><dd class="${bal < 0 ? 'neg' : ''}">${fmt(bal)}</dd></div></dl>
      <div class="two"><a class="btn" href="#q/${q.id}">View History</a><a class="btn primary" href="#entry/${q.id}">Add Entry</a></div></article>`;
    }).join('') || '<p>No quality matches your search.</p>';
  };
  $('#sfind').oninput = e => { ui.sfind = e.target.value; ui.ssel = ''; $('#ssel').value = ''; draw(); };
  $('#ssel').onchange = e => { ui.ssel = e.target.value; ui.sfind = ''; $('#sfind').value = ''; draw(); };
  currentName = 'stock-register-complete'; current = () => [registerReport('', '', 'Stock Register - Complete history')];
  draw();
}

/* ---------- quick entry (new and edit) ---------- */
function entryPage(qid, editDate) {
  const editing = !!(editDate && Q.some(q => q.id === qid) && hasData((state.entries[editDate] || {})[qid]));
  const old = editing ? state.entries[editDate][qid] : {};
  const selQ = Q.some(q => q.id === qid) ? qid : ui.entryQ, date = editing ? editDate : ui.entryDate;
  const val = v => v ? num(v) : '';
  view.innerHTML = `<form id="qe" class="form" novalidate><h1>${editing ? 'Edit Entry' : 'Quick Entry'}</h1>
  <label>Date<input type="date" id="ed" value="${date}" required></label>
  <label>Quality<select id="eq" ${editing ? 'disabled' : ''}><option value="">Select quality</option>${Q.map(q => `<option value="${q.id}" ${selQ === q.id ? 'selected' : ''}>${q.label}</option>`).join('')}</select></label>
  <div id="exists" class="notice" hidden><p id="exmsg"></p><label class="radio"><input type="radio" name="mode" value="add" checked> Add these amounts to it</label><label class="radio"><input type="radio" name="mode" value="replace"> Replace it with these amounts</label></div>
  <div class="two"><label>Stock IN<input id="ei" inputmode="decimal" autocomplete="off" placeholder="0" value="${val(old.i)}"></label><label>Stock OUT<input id="eo" inputmode="decimal" autocomplete="off" placeholder="0" value="${val(old.o)}"></label></div>
  <div class="balance"><div>Current Balance<b id="cur">—</b></div><div>After saving<b id="after">—</b></div></div>
  <label>Remarks (optional)<textarea id="er" rows="2" maxlength="500">${esc(old.r || '')}</textarea></label>
  <p id="eerr" class="err" role="alert"></p><div id="flash" class="ok" role="status">${esc(ui.flash)}</div>
  <button class="primary big">SAVE ENTRY</button>${editing ? `<a class="btn big" href="#q/${qid}">Cancel</a>` : ''}</form>`;
  ui.flash = '';
  const read = () => ({ date: $('#ed').value, q: $('#eq').value, i: parseQty($('#ei').value), o: parseQty($('#eo').value), r: $('#er').value, mode: editing ? 'replace' : document.querySelector('[name=mode]:checked').value, from: editing ? editDate : undefined });
  const trial = v => { const copy = { ...state, entries: JSON.parse(JSON.stringify(state.entries)) }; saveEntry(copy, v); return copy; };
  const lowest = (s, q) => Math.min(0, ...ledger(s).map(r => r.cells[q].bal));
  const preview = () => {
    const v = read(), there = !editing && v.q && hasData((state.entries[v.date] || {})[v.q]);
    $('#exists').hidden = !there;
    if (there) { const c = state.entries[v.date][v.q]; $('#exmsg').textContent = `Already saved for this date: IN ${fmt(c.i || 0)}, OUT ${fmt(c.o || 0)}.`; }
    $('#cur').textContent = v.q ? fmt(summary(state, '', '').per[v.q].closing) : '—';
    let after = '—';
    try { if (v.q) { const n = summary(trial(v), '', '').per[v.q].closing; after = fmt(n); $('#after').classList.toggle('neg', n < 0); } } catch (e) { }
    $('#after').textContent = after;
  };
  $('#qe').oninput = $('#qe').onchange = () => { $('#eerr').textContent = ''; $('#flash').textContent = ''; preview(); };
  $('#qe').onsubmit = e => {
    e.preventDefault();
    const v = read();
    try {
      if (!editing && !$('#ei').value.trim() && !$('#eo').value.trim() && !v.r.trim()) throw new Error('Enter Stock IN or Stock OUT.');
      if (editing && !v.i && !v.o && !v.r.trim()) throw new Error('To remove this entry, use Delete in the quality history.');
      const next = trial(v);
      if (lowest(next, v.q) < lowest(state, v.q) && !confirm('This makes the balance go below zero on one or more dates. Save anyway?')) return;
      state.entries = next.entries;
    } catch (err) { $('#eerr').textContent = err.message; return; }
    const label = Q.find(q => q.id === v.q).label, msg = `✓ Saved: ${label}, ${dmy(v.date)}. Balance now ${fmt(summary(state, '', '').per[v.q].closing)}.`;
    save().then(ok => {
      if (!ok) return;
      ui.entryDate = v.date; ui.entryQ = v.q; ui.flash = msg;
      if (editing) location.hash = '#q/' + v.q; else { entryPage(v.q); $('#flash').scrollIntoView({ block: 'center' }); }
    });
  };
  preview();
}

/* ---------- one quality ---------- */
function qualityPage(qid) {
  const q = Q.find(x => x.id === qid); if (!q) return stockCards();
  const p = summary(state, '', '').per[qid];
  view.innerHTML = `<a href="#register" class="back">‹ Stock Register</a><h1>${q.label} Stock</h1><div class="ok" role="status">${esc(ui.flash)}</div>
  <div class="cards three">${card('TOTAL IN', p.i)}${card('TOTAL OUT', p.o)}${card('AVAILABLE BALANCE', p.closing)}</div><p class="muted">Opening stock: ${fmt(p.opening)}</p>
  <a class="btn primary big" href="#entry/${qid}">＋ Add Entry</a><h2>Movement history</h2>
  <div class="finder"><input id="qfind" type="search" placeholder="Search date or remarks" value="${esc(ui.qfind)}" aria-label="Search history"></div>
  <div class="two"><label class="field">From<input type="date" id="qf" value="${ui.qfrom}"></label><label class="field">To<input type="date" id="qt" value="${ui.qto}"></label></div><button data-act="qclear">Clear filters</button><div id="qlist"></div><div class="bar" style="margin-top:12px">${exportBar()}</div>`;
  ui.flash = '';
  const draw = () => {
    const f = ui.qfind.trim().toLowerCase();
    const rows = movements(qid).filter(m => (!ui.qfrom || m.date >= ui.qfrom) && (!ui.qto || m.date <= ui.qto) && (dmy(m.date) + ' ' + m.r).toLowerCase().includes(f));
    $('#qlist').innerHTML = rows.length ? `<table class="hist"><thead><tr><th>Date</th><th>IN</th><th>OUT</th><th>Balance</th></tr></thead>${rows.map(m => `<tbody><tr><td>${dmy(m.date)}</td><td>${fmt(m.i)}</td><td>${fmt(m.o)}</td><td class="bal ${m.bal < 0 ? 'neg' : ''}">${fmt(m.bal)}</td></tr><tr class="acts"><td colspan="4"><span>${esc(m.r)}</span><a class="btn" href="#entry/${qid}/${m.date}">Edit</a><button class="danger" data-rm="${m.date}" data-rmq="${qid}">Delete</button></td></tr></tbody>`).join('')}</table>` : '<p>No entries for this selection.</p>';
    current = () => { const r = movementReport(qid, ui.qfrom, ui.qto); if (f) { const keep = new Set(rows.map(m => dmy(m.date))); r.rows = r.rows.filter(x => keep.has(x[0])); } return [r]; };
    currentName = 'history-' + q.label.replace(/\W+/g, '-');
  };
  $('#qfind').oninput = e => { ui.qfind = e.target.value; draw(); };
  $('#qf').onchange = $('#qt').onchange = () => { ui.qfrom = $('#qf').value; ui.qto = $('#qt').value; draw(); };
  draw();
}

/* ---------- reports ---------- */
const tabs = on => `<div class="tabs">${[['daily', 'Daily'], ['monthly', 'Monthly'], ['annual', 'Annual']].map(([k, t]) => `<a href="#${k}" class="${k === on ? 'on' : ''}">${t} Report</a>`).join('')}</div>`;
function reports() {
  view.innerHTML = `<h1>Reports</h1><div class="menu"><a href="#daily"><b>DAILY REPORT</b>IN, OUT and quality-wise balance ›</a><a href="#monthly"><b>MONTHLY REPORT</b>Monthly movement and remaining balance ›</a><a href="#annual"><b>ANNUAL REPORT</b>Annual summary and previous years ›</a><a href="#history"><b>SEARCH &amp; HISTORY</b>All movements by quality or date ›</a></div>`;
}

function daily() {
  const d = ui.day, a = periodReport('Daily Report ' + dmy(d), d, d, 'Quality-wise stock on ' + dmy(d));
  const mv = movementReport('', d, d); mv.title = 'Movements ' + dmy(d); mv.sheet = 'Movements';
  const dt = summary(state, d, d).all;
  view.innerHTML = `<h1>Daily Report</h1>${tabs('daily')}<div class="cards two-up">${card('Total IN', dt.i)}${card('Total OUT', dt.o)}</div><div class="bar"><label>Date <input type="date" id="pick" value="${d}"></label>${exportBar()}</div><h2>Quality-wise balance</h2>${tableHtml(a)}<h2>Movements on this date</h2>${tableHtml(mv)}`;
  $('#pick').onchange = e => { if (isDate(e.target.value)) { ui.day = e.target.value; daily(); } };
  current = () => [a, mv]; currentName = 'daily-' + d;
}
function monthly() {
  const m = ui.month, a = periodReport('Monthly Report ' + m, m + '-01', monthEnd(m), 'Remaining = stock at end of ' + m);
  const mv = movementReport('', m + '-01', monthEnd(m)); mv.title = 'Date-wise movement ' + m; mv.sheet = 'Date-wise';
  view.innerHTML = `<h1>Monthly Report</h1>${tabs('monthly')}<div class="bar"><label>Month <input type="month" id="pick" value="${m}"></label>${exportBar()}</div>${tableHtml(a)}<h2>Date-wise movement</h2>${tableHtml(mv)}`;
  $('#pick').onchange = e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { ui.month = e.target.value; monthly(); } };
  current = () => [a, mv]; currentName = 'monthly-' + m;
}
function years() {
  const s = new Set([+today().slice(0, 4), ui.year]);
  const ds = Object.keys(state.entries).sort();
  if (ds.length) for (let y = +ds[0].slice(0, 4); y <= +ds[ds.length - 1].slice(0, 4); y++) s.add(y);
  const min = Math.min(...s) - 1; s.add(min);
  return [...s].sort((a, b) => b - a);
}
function annual() {
  const y = ui.year, from = y + '-01-01', to = y + '-12-31';
  const a = periodReport('Annual Report ' + y, from, to, `Remaining = stock at end of ${y} (to date for the current year, including any entries dated in ${y})`);
  const hist = { title: 'Year-by-year history', sheet: 'Year history', subtitle: 'All qualities', head: ['Year', 'Opening', 'IN', 'OUT', 'Remaining'], rows: years().filter(v => Object.keys(state.entries).some(d => d.startsWith(v + '-'))).map(v => { const s = summary(state, v + '-01-01', v + '-12-31').all; return [String(v), num(s.opening), num(s.i), num(s.o), num(s.closing)]; }) };
  const months = { title: 'Month-by-month ' + y, sheet: 'Months', subtitle: 'All qualities', head: ['Month', 'Opening', 'IN', 'OUT', 'Remaining'], rows: Array.from({ length: 12 }, (_, n) => { const m = `${y}-${pad(n + 1)}`, s = summary(state, m + '-01', monthEnd(m)).all; return [m, num(s.opening), num(s.i), num(s.o), num(s.closing)]; }) };
  view.innerHTML = `<h1>Annual Summary</h1>${tabs('annual')}<div class="bar"><label>Year <select id="pick">${years().map(v => `<option ${v === y ? 'selected' : ''}>${v}</option>`).join('')}</select></label>${exportBar()}<button data-act="stx">Complete statement (Excel)</button><button data-act="stp">Complete statement (PDF)</button></div>
  <div class="cards">${(() => { const s = summary(state, from, to).all; return card('Annual IN', s.i) + card('Annual OUT', s.o) + card('Remaining stock', s.closing) + card('Available now (all entries)', summary(state, '', '').all.closing); })()}</div><h2>Quality-wise, ${y}</h2>${tableHtml(a)}<h2>Month by month</h2>${tableHtml(months)}<h2>Year history</h2>${tableHtml(hist)}`;
  $('#pick').onchange = e => { ui.year = +e.target.value; annual(); };
  current = () => [a]; currentName = 'annual-' + y;
  annual.statement = () => [a, months, registerReport(from, to, 'Stock Register ' + y), hist];
}
function historyPage() {
  view.innerHTML = `<h1>Search & History</h1><div class="bar"><label>Quality <select id="hq"><option value="">All qualities</option>${Q.map(q => `<option value="${q.id}" ${ui.hq === q.id ? 'selected' : ''}>${q.label}</option>`).join('')}</select></label>
  <label>From <input type="date" id="hf" value="${ui.hfrom}"></label><label>To <input type="date" id="ht" value="${ui.hto}"></label><label>Month <input type="month" id="hm"></label><label>Year <select id="hy"><option value="">—</option>${years().map(v => `<option>${v}</option>`).join('')}</select></label><button data-act="clear">Show all</button>${exportBar()}</div><p>For a single date, set From and To to the same day.</p><div id="hres"></div>`;
  const show = () => { const r = movementReport(ui.hq, ui.hfrom, ui.hto); $('#hres').innerHTML = tableHtml(r); current = () => [r]; currentName = 'history'; };
  const dates = (a, b) => { ui.hfrom = a; ui.hto = b; $('#hf').value = a; $('#ht').value = b; show(); };
  $('#hq').onchange = e => { ui.hq = e.target.value; show(); };
  $('#hf').onchange = $('#ht').onchange = () => dates($('#hf').value, $('#ht').value);
  $('#hm').onchange = e => { const m = e.target.value; if (m) dates(m + '-01', monthEnd(m)); };
  $('#hy').onchange = e => { const y = e.target.value; if (y) dates(y + '-01-01', y + '-12-31'); };
  show();
}

/* ---------- notes ---------- */
const ALLOWED = ['H2', 'H3', 'P', 'DIV', 'BR', 'UL', 'OL', 'LI', 'B', 'STRONG', 'I', 'EM'];
function cleanHtml(html) {
  const src = new DOMParser().parseFromString(html, 'text/html').body;
  const walk = node => [...node.childNodes].map(n => {
    if (n.nodeType === 3) return esc(n.textContent);
    if (n.nodeType !== 1 || ['SCRIPT', 'STYLE'].includes(n.tagName)) return '';
    if (!ALLOWED.includes(n.tagName)) return walk(n);
    const tag = n.tagName.toLowerCase(); return tag === 'br' ? '<br>' : `<${tag}>${walk(n)}</${tag}>`;
  }).join('');
  return walk(src);
}
const plain = h => new DOMParser().parseFromString(h.replace(/</g, ' <'), 'text/html').body.textContent;
function notes() {
  if (!state.notes.some(n => n.id === ui.note)) ui.note = state.notes.length ? [...state.notes].sort((a, b) => b.modified - a.modified)[0].id : null;
  const n = state.notes.find(x => x.id === ui.note);
  view.innerHTML = `<h1>My Notes</h1><div class="notes ${ui.noteOpen && n ? 'open' : ''}"><aside id="notelist"><button class="primary" data-act="newnote">+ New note</button><input id="nfind" placeholder="Search notes" value="${esc(ui.nfind)}" style="margin-top:8px"><div id="nitems"></div></aside>
  <section>${n ? `<button class="back mobile-only" data-act="notelist">‹ All notes</button><input id="ntitle" value="${esc(n.title)}" aria-label="Note name" placeholder="Note name"><div class="bar" style="margin:8px 0" id="tools"><button data-fmt="h2">Heading</button><button data-fmt="p">Paragraph</button><button data-fmt="ul">• Bullets</button><button class="danger" data-act="delnote">Delete note</button></div><div id="editor" contenteditable="true" aria-label="Note text">${cleanHtml(n.html)}</div><p id="nmod"></p>` : '<p>No notes yet. Press New note.</p>'}</section></div>`;
  const list = () => {
    const f = ui.nfind.toLowerCase();
    $('#nitems').innerHTML = [...state.notes].sort((a, b) => b.modified - a.modified).filter(x => (x.title + ' ' + plain(x.html)).toLowerCase().includes(f)).map(x => `<button data-note="${esc(x.id)}" class="${x.id === ui.note ? 'on' : ''}">${esc(x.title || 'Untitled')}<small>${new Date(x.modified).toLocaleString('en-IN')}</small></button>`).join('');
    if (n) $('#nmod').textContent = 'Last modified: ' + new Date(n.modified).toLocaleString('en-IN') + ' (saved automatically)';
  };
  $('#nfind').oninput = e => { ui.nfind = e.target.value; list(); };
  if (n) {
    const touch = () => { n.title = $('#ntitle').value; n.html = cleanHtml($('#editor').innerHTML); n.modified = Date.now(); save(); list(); };
    $('#ntitle').oninput = $('#editor').oninput = touch;
    $('#editor').onpaste = e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); };
    $('#tools').onpointerdown = e => { if (e.target.dataset.fmt) e.preventDefault(); };
    $('#tools').onclick = e => { const f = e.target.dataset.fmt; if (!f) return; $('#editor').focus(); if (f === 'ul') document.execCommand('insertUnorderedList'); else document.execCommand('formatBlock', false, f); touch(); };
  }
  list();
}

/* ---------- backup ---------- */
function backup() {
  view.innerHTML = `<h1>Backup & Restore</h1><p>Your data is stored only on this device, in this browser. It is not copied between your iPhone and laptop. <b>Save a backup regularly</b> and keep it somewhere safe, such as the Files app, email or your drive.</p><p>Last backup: <b>${state.lastBackup ? new Date(state.lastBackup).toLocaleString('en-IN') : 'never'}</b></p>
  <div class="bar"><button class="primary" data-act="backup">Download backup</button></div><h2>Restore</h2><p>Restoring replaces all stock and notes on this device. To move data between devices, back up on one and restore on the other.</p><input type="file" id="restore" accept=".json,application/json">`;
  $('#restore').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const next = checkBackup(JSON.parse(await file.text()));
      if (prompt(`This backup has ${Object.keys(next.entries).length} dates and ${next.notes.length} notes. It will REPLACE everything on this device (now ${Object.keys(state.entries).length} dates). Type RESTORE to continue.`) !== 'RESTORE') return;
      next.pin = state.pin; state = next; save(); alert('Backup restored.'); backup();
    } catch (err) { alert('Restore failed, nothing was changed. ' + err.message); }
    finally { e.target.value = ''; }
  };
}

/* ---------- PIN screen lock ---------- */
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mt:' + s)))].map(b => b.toString(16).padStart(2, '0')).join('');
function lock() { $('#lock').hidden = false; document.querySelectorAll('header,nav,main,#status').forEach(e => e.style.visibility = 'hidden'); $('#lockpin').value = ''; $('#lockmsg').textContent = ''; }
$('#lock form').onsubmit = async e => {
  e.preventDefault();
  if (await hash($('#lockpin').value) !== state.pin) { $('#lockmsg').textContent = 'Wrong PIN.'; return; }
  $('#lock').hidden = true; document.querySelectorAll('header,nav,main,#status').forEach(el => el.style.visibility = '');
};
function setPin() {
  if (!window.crypto || !crypto.subtle) { alert('PIN works only on the https web address.'); return; }
  dialog('Set PIN', '<input type="password" name="a" inputmode="numeric" placeholder="New PIN (4 or more digits)"><br><br><input type="password" name="b" inputmode="numeric" placeholder="Repeat PIN"><p>Write it down. A forgotten PIN cannot be recovered inside the app.</p>', f => {
    const a = f.get('a'); if (!/^\d{4,}$/.test(a)) return 'Use at least 4 digits.'; if (a !== f.get('b')) return 'PINs do not match.';
    hash(a).then(h => { state.pin = h; save(); });
  });
}

/* ---------- actions & routing ---------- */
const XL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const actions = {
  add: addDate, opening: openingStock,
  totals: () => { refresh(); $('#totals').scrollIntoView({ behavior: 'smooth' }); const w = $('#grid .wrap'); w.scrollTop = w.scrollHeight; },
  xlsx: () => deliver(Exporter.xlsx(current()), currentName + '.xlsx', XL),
  pdf: () => deliver(Exporter.pdf(current()), currentName + '.pdf', 'application/pdf'),
  stx: () => deliver(Exporter.xlsx(annual.statement()), `statement-${ui.year}.xlsx`, XL),
  stp: () => deliver(Exporter.pdf(annual.statement()), `statement-${ui.year}.pdf`, 'application/pdf'),
  notelist: () => { ui.noteOpen = false; notes(); },
  qclear: () => { ui.qfrom = ui.qto = ui.qfind = ''; qualityPage(location.hash.split('/')[1]); },
  clear: () => { ui.hq = ui.hfrom = ui.hto = ''; historyPage(); },
  newnote: () => { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); state.notes.push({ id, title: 'New note', html: '<p><br></p>', modified: Date.now() }); ui.note = id; ui.noteOpen = true; ui.nfind = ''; save(); notes(); $('#ntitle').select(); },
  delnote: () => { const n = state.notes.find(x => x.id === ui.note); if (n && confirm(`Delete note "${n.title}" permanently?`)) { state.notes = state.notes.filter(x => x !== n); ui.noteOpen = false; save(); notes(); } },
  backup: async () => {
    const copy = { ...state, pin: '', lastBackup: new Date().toISOString() };
    if (await deliver(new TextEncoder().encode(JSON.stringify(copy)), `mt-stock-backup-${today()}.json`, 'application/json')) { state.lastBackup = copy.lastBackup; save(); backup(); }
  },
  pin: setPin,
  logout: () => { if (!state.pin) { alert('Set a PIN first, then Log out will lock the app.'); setPin(); } else lock(); }
};
document.addEventListener('click', e => {
  if (e.target.id === 'avatar') { $('#menu').hidden = !$('#menu').hidden; return; }
  $('#menu').hidden = true;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.act) actions[b.dataset.act]();
  if (b.dataset.view) { ui.stockView = b.dataset.view; try { localStorage.setItem('mt-view', ui.stockView); } catch (err) { } register(); }
  if (b.dataset.note) { ui.note = b.dataset.note; ui.noteOpen = true; notes(); }
  if (b.dataset.rm) {
    const d = b.dataset.rm, q = b.dataset.rmq, label = Q.find(x => x.id === q).label;
    if (confirm(`Delete the ${label} entry for ${dmy(d)}? Later balances will be recalculated. Other qualities are not affected.`)) { deleteEntry(state, d, q); save(); qualityPage(q); }
  }
  if (b.dataset.del) {
    const d = b.dataset.del;
    if (prompt(`Delete all entries for ${dmy(d)}? Later balances will change. Type DELETE to confirm.`) === 'DELETE') { delete state.entries[d]; save(); grid(); }
  }
});
const pages = { home, register, entry: entryPage, q: qualityPage, reports, daily, monthly, annual, history: historyPage, notes, backup };
const section = { home: 'home', register: 'register', q: 'register', entry: 'entry', reports: 'reports', daily: 'reports', monthly: 'reports', annual: 'reports', history: 'reports', notes: 'notes' };
let lastQ = '';
function route() {
  let [k, a, d] = location.hash.slice(1).split('/');
  if (k === 'dashboard') k = 'home';
  if (!pages[k]) k = 'home';
  if (k === 'q' && a !== lastQ) { lastQ = a; ui.qfrom = ui.qto = ui.qfind = ''; }
  if (k === 'notes') ui.noteOpen = false;
  document.querySelectorAll('nav a').forEach(el => { const on = el.hash === '#' + section[k]; el.classList.toggle('on', on); if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
  status(''); pages[k](a, d); window.scrollTo(0, 0);
}
wide.addEventListener('change', () => { if (location.hash === '#register') route(); });
openDb().then(() => {
  window.addEventListener('hashchange', route); route();
  if (state.pin) lock();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => status('Offline mode could not be enabled.'));
}).catch(e => status('Could not open the database: ' + (e && e.message) + '. Do not use Private Browsing.'));
})();
