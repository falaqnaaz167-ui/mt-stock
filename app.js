/* MT STOCK – user interface */
(function () {
  'use strict';
  const C = Core, F = C.fmt;
  let S = null, L = null;           // data + ledger
  const ui = { regMonth: null, stockSearch: '', entrySearch: '', entryLimit: 50, tab: 'daily', date: C.localISO(), month: C.localISO().slice(0, 7), year: +C.localISO().slice(0, 4), repQ: '', qFrom: '', qTo: '', qSearch: '', trashSearch: '', noteSearch: '', lastDate: null };
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('mtstock') : null;
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mq = window.matchMedia('(max-width: 800px), (max-height: 500px) and (pointer: coarse)');

  const ICON = {
    home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', stock: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16', add: 'M12 5v14M5 12h14',
    reports: 'M4 20V10M10 20V4M16 20v-7M3 20h18', notes: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', back: 'M15 5l-7 7 7 7'
  };
  const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;

  /* ---------- helpers ---------- */
  const qById = id => S.qualities.find(q => q.id === id);
  /* The list contains "Bc" twice: a small list-position tag tells identical names apart. */
  const dupTag = q => S.qualities.filter(x => x.name === q.name).length > 1 ? '#' + q.order : '';
  const qLabel = q => q.name + (dupTag(q) ? ' ' + dupTag(q) : '');
  const qHtml = q => esc(q.name) + (dupTag(q) ? ` <span class="tag" title="Position ${q.order} in the quality list">${dupTag(q)}</span>` : '');
  const num = v => v ? F(v) : '<span class="dash">–</span>';
  const bal = v => `<span class="${v < 0 ? 'neg' : ''}">${F(v)}</span>`;
  const qOptions = (sel, first) => `<option value="">${first}</option>` + S.qualities.map(q => `<option value="${q.id}"${q.id === sel ? ' selected' : ''}>${esc(qLabel(q))}</option>`).join('');
  const stamp = t => { if (!t) return '–'; const d = new Date(t); return C.showDate(C.localISO(d)) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  const monthName = m => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const hasStock = qid => L.get(qid).rows.length > 0 || L.get(qid).start !== 0;
  const fileStamp = () => { const d = new Date(); return C.localISO(d) + '_' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0'); };

  /* ---------- feedback ---------- */
  let toastTimer;
  function toast(msg, action, fn, ms) {
    const t = $('#toast');
    t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="btn small light" id="toastBtn">${esc(action)}</button>` : ''}<button class="x" aria-label="Dismiss">×</button>`;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms || (action ? 20000 : 4000));
    $('.x', t).onclick = () => { t.hidden = true; };
    if (action) $('#toastBtn').onclick = () => { t.hidden = true; fn(); };
  }
  function dialog({ title, body = '', ok = 'OK', cancel = 'Cancel', danger = false, validate }) {
    return new Promise(res => {
      const d = document.createElement('dialog');
      d.innerHTML = `<form method="dialog" novalidate><h2>${esc(title)}</h2><div class="dbody">${body}</div><p class="error" role="alert"></p><div class="actions">${cancel ? `<button type="button" class="btn light" data-c>${esc(cancel)}</button>` : ''}<button type="submit" class="btn ${danger ? 'danger' : ''}">${esc(ok)}</button></div></form>`;
      document.body.appendChild(d);
      const done = v => { d.close(); d.remove(); res(v); };
      $('form', d).onsubmit = async e => {
        e.preventDefault();
        if (!validate) return done(true);
        try { const v = await validate(d); done(v === undefined ? true : v); } catch (err) { $('.error', d).textContent = err.message; }
      };
      if (cancel) $('[data-c]', d).onclick = () => done(false);
      d.addEventListener('cancel', e => { e.preventDefault(); done(false); });
      d.showModal();
      if (danger && cancel) $('[data-c]', d).focus();
    });
  }
  const alertBox = (title, msg) => dialog({ title, body: `<p>${esc(msg)}</p>`, cancel: null });
  function showError(e) {
    if (!(e && e.userError)) console.error(e);
    if (e && e.userError) return alertBox('Not saved', e.message);
    const full = e && e.name === 'QuotaExceededError';
    return alertBox('Storage error', (full ? 'The device storage is full. Free some space and try again.' : 'The data could not be read or saved: ' + (e && e.message || e)) + ' Your last change was NOT saved.');
  }

  async function reload() { S = await DB.readAll(); L = C.ledger(S.qualities, S.entries); }
  async function changed() { await reload(); if (channel) channel.postMessage('changed'); }

  /* ---------- actions ---------- */
  async function removeEntry(id) {
    const e = S.entries.find(x => x.id === id); if (!e) return;
    const yes = await dialog({ title: 'Delete this entry?', ok: 'Delete', danger: true, body: `${entryFacts(e, qLabel(qById(e.qualityId)))}<p>It will move to Deleted Records and balances will be recalculated.</p>` });
    if (!yes) return;
    try {
      await DB.deleteEntry(id); await changed(); render();
      toast('Entry deleted.', 'Undo', () => restore(id, 'Deletion undone. Entry restored.'));
    } catch (err) { showError(err); }
  }
  async function restore(id, msg) {
    try { await DB.restoreEntry(id); await changed(); render(); toast(msg || 'Entry restored.'); }
    catch (err) { showError(err); }
  }
  const entryFacts = (e, name) => `<dl class="facts"><dt>Date</dt><dd>${C.showDate(e.date)}</dd><dt>Quality</dt><dd>${esc(name)}</dd><dt>IN</dt><dd>${F(e.inQty)}</dd><dt>OUT</dt><dd>${F(e.outQty)}</dd><dt>Remarks</dt><dd class="pre">${esc(e.remarks) || '–'}</dd></dl>`;

  function exportSheets(kind, sheets, base) {
    try {
      Exporter.download(kind === 'xlsx' ? Exporter.xlsx(sheets) : Exporter.pdf(sheets), `${base}.${kind}`);
      const odd = kind === 'pdf' && sheets.some(s => /[^\x20-\x7E\xA0-\xFF–—]/.test(JSON.stringify([s.title, s.subtitle, s.head, s.rows]).replace(/\\[nrt]/g, ' ')));
      toast(odd ? 'PDF created. Some non-English characters show as "?" in PDF; use Excel to keep them.' : `${kind === 'xlsx' ? 'Excel' : 'PDF'} file created.`, null, null, odd ? 9000 : 4000);
    } catch (err) { alertBox('Export failed', err.message); }
  }

  /* ---------- Home ---------- */
  function pageHome() {
    const today = C.localISO(), m = today.slice(0, 7), y = today.slice(0, 4);
    const sum = (from, to) => C.totals(S.qualities.map(q => C.period(L, q.id, from, to)));
    const d = sum(today, today), mo = sum(m + '-01', m + '-31'), yr = sum(y + '-01-01', y + '-12-31');
    const available = S.qualities.reduce((t, q) => t + C.balanceAt(L, q.id), 0);
    const active = S.qualities.filter(q => C.balanceAt(L, q.id) !== 0).length;
    const card = (label, value, sub, cls = '') => `<div class="card stat ${cls}"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
    const last = S.meta.lastBackup, dirty = Math.max(0, ...S.entries.map(e => e.updatedAt), ...S.notes.map(n => n.updatedAt), ...S.trash.map(t => t.deletedAt));
    const remind = dirty && (!last || (dirty > last && Date.now() - last > 7 * 864e5));
    return `<div class="pagehead"><div><h1>Dashboard</h1><p class="muted">${C.showDate(today)}</p></div><a class="btn" href="#add">${icon('add')} Add Entry</a></div>
    ${remind ? `<div class="notice">${last ? 'Your last backup was ' + stamp(last) + '.' : 'You have not made a backup yet.'} <a href="#settings">Back up now</a></div>` : ''}
    <div class="grid stats">
      ${card('Total available stock', bal(available), 'All qualities, now', 'main')}
      ${card('Active qualities', active, `with stock on hand, of ${S.qualities.length}`)}
      ${card("Today's IN", F(d.in), C.showDate(today))}${card("Today's OUT", F(d.out), C.showDate(today))}
      ${card('Monthly IN', F(mo.in), monthName(m))}${card('Monthly OUT', F(mo.out), monthName(m))}
      ${card('Annual IN', F(yr.in), 'Year ' + y)}${card('Annual OUT', F(yr.out), 'Year ' + y)}
    </div>`;
  }

  /* ---------- Master register (desktop) and quality cards (mobile) ---------- */
  function registerData(filter) {
    const dates = [...new Set(S.entries.map(e => e.date))].sort();
    const shown = dates.filter(d => !filter || d.startsWith(filter));
    const maps = S.qualities.map(q => { const l = L.get(q.id); return { q, l, i: 0, bal: l.start, seen: l.start !== 0 }; });
    const rows = []; let k = 0;
    for (const date of dates) {
      const cells = maps.map(m => {
        let r = null;
        if (m.l.rows[m.i] && m.l.rows[m.i].date === date) { r = m.l.rows[m.i++]; m.bal = r.closing; m.seen = true; }
        return { q: m.q, in: r ? r.in : 0, out: r ? r.out : 0, bal: m.seen ? m.bal : null, moved: !!r };
      });
      if (date === shown[k]) { rows.push({ date, cells }); k++; }
    }
    return { dates, rows };
  }
  function regFilter() {
    const dates = [...new Set(S.entries.map(e => e.date))].sort();
    const months = [...new Set(dates.map(d => d.slice(0, 7)))], years = [...new Set(dates.map(d => d.slice(0, 4)))];
    let f = ui.regMonth;
    if (f === null) f = dates.length > 200 ? years[years.length - 1] : '';
    if (f && !months.includes(f) && !years.includes(f)) f = '';
    return { f, months, years };
  }
  function pageStock() {
    if (mq.matches) return pageCards();
    const { f, months, years } = regFilter();
    const { rows, dates } = registerData(f);
    const head = `<tr><th class="datecol" rowspan="2">Date</th>${S.qualities.map(q => `<th colspan="3" class="qhead" data-qcol="${q.id}"><a href="#quality/${q.id}" title="Open ${esc(qLabel(q))} details">${qHtml(q)}</a></th>`).join('')}</tr>
      <tr>${S.qualities.map(() => '<th class="sub qs">IN</th><th class="sub">OUT</th><th class="sub">BALANCE</th>').join('')}</tr>`;
    const body = rows.map(r => `<tr><th class="datecol" scope="row">${C.showDate(r.date)}</th>${r.cells.map(c => {
      const open = c.moved ? ` data-day="${r.date}|${c.q.id}" tabindex="0"` : '';
      return `<td class="qs"${open}>${num(c.in)}</td><td${open}>${num(c.out)}</td><td class="balcell${c.moved ? '' : ' carried'}">${c.bal === null ? '<span class="dash">–</span>' : bal(c.bal)}</td>`;
    }).join('')}</tr>`).join('');
    return `<div class="pagehead"><div><h1>Master Stock Register</h1><p class="muted">Rows are dates, columns are qualities. Click an IN or OUT figure to view, edit or delete its entries.</p></div></div>
    <div class="toolbar">
      <a class="btn" href="#add">${icon('add')} Add date / entry</a>
      <label>Show <select id="regMonth"><option value="">All dates</option>${years.slice().reverse().map(y => `<option value="${y}"${y === f ? ' selected' : ''}>Year ${y}</option>`).join('')}${months.slice().reverse().map(m => `<option value="${m}"${m === f ? ' selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>
      <label>Go to quality <select id="regJump">${qOptions('', 'Select…')}</select></label>
      <span class="spacer"></span>
      <button class="btn light" data-regx="xlsx">Excel</button><button class="btn light" data-regx="pdf">PDF</button>
      <a class="btn light" href="#trash">${icon('trash')} Deleted Records (${S.trash.length})</a>
    </div>
    ${rows.length ? `<div class="register" id="register"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>
    <p class="muted small-text">Lighter balances are carried forward from an earlier date. Monthly and annual totals are on the <a href="#reports">Stock Summary &amp; Totals</a> page.</p>`
      : `<div class="register empty-reg"><table><thead>${head}</thead></table></div><div class="empty">${dates.length ? 'No dates in this period.' : 'No stock entries yet. Use “Add date / entry” to begin. If you already have stock on hand, first set each quality’s starting stock in <a href="#settings">Settings</a>.'}</div>`}`;
  }
  function bindStock() {
    if (mq.matches) {
      const s = $('#cardSearch');
      s.oninput = () => { ui.stockSearch = s.value; $('#cards').innerHTML = cardsHtml(); };
      return;
    }
    $('#regMonth').onchange = e => { ui.regMonth = e.target.value; render(); };
    $('#regJump').onchange = e => {
      const th = $(`[data-qcol="${e.target.value}"]`), box = $('.register');
      if (th) box.scrollLeft = th.offsetLeft - $('.datecol', box).offsetWidth;
    };
    $$('[data-regx]').forEach(b => b.onclick = () => exportRegister(b.dataset.regx));
    const box = $('#register');
    if (box) {
      box.scrollTop = box.scrollHeight;   // newest dates in view
      const act = e => { const td = e.target.closest('[data-day]'); if (td) dayDialog(...td.dataset.day.split('|')); };
      box.onclick = act; box.onkeydown = e => { if (e.key === 'Enter') act(e); };
    }
  }
  function exportRegister(kind) {
    const { f } = regFilter(), { rows } = registerData(f);
    if (!rows.length) return alertBox('Nothing to export', 'There are no dates in this view.');
    const per = kind === 'pdf' ? 6 : S.qualities.length, sheets = [];
    for (let s = 0; s < S.qualities.length; s += per) {
      const qs = S.qualities.slice(s, s + per);
      sheets.push({
        name: 'Stock Register', title: 'Master Stock Register', subtitle: `${f ? (f.length === 4 ? 'Year ' + f : monthName(f)) : 'All dates'}  |  Created ${stamp(Date.now())}`,
        head: [['Date', ...qs.flatMap(q => [qLabel(q), '', ''])], ['', ...qs.flatMap(() => ['IN', 'OUT', 'BALANCE'])]],
        merges: [[0, 0, 1, 0], ...qs.map((_, i) => [0, 1 + i * 3, 0, 3 + i * 3])],
        rows: rows.map(r => [C.showDate(r.date), ...r.cells.slice(s, s + per).flatMap(c => [c.in ? { n: c.in } : '-', c.out ? { n: c.out } : '-', c.bal === null ? '-' : { n: c.bal }])]),
        widths: [12, ...qs.flatMap(() => [11, 11, 12])]
      });
    }
    exportSheets(kind, sheets, `MT-STOCK_register_${f || 'all'}_${fileStamp()}`);
  }
  function dayDialog(date, qid) {
    const q = qById(qid), list = S.entries.filter(e => e.date === date && e.qualityId === qid).sort((a, b) => a.createdAt - b.createdAt);
    const d = L.get(qid).rows.find(r => r.date === date);
    const p = dialog({ title: `${qLabel(q)} – ${C.showDate(date)}`, ok: 'Close', cancel: null, body: `<p>Opening ${F(d.opening)} + IN ${F(d.in)} − OUT ${F(d.out)} = <b>Balance ${F(d.closing)}</b></p><ul class="entries">${list.map(e => entryRow(e, false)).join('')}</ul>` });
    const dlg = $$('dialog').pop();
    dlg.addEventListener('click', e => { if (e.target.closest('[data-edit],[data-del]')) $('form', dlg).requestSubmit(); }, true);
    return p;
  }
  function entryRow(e, withQuality = true, withDate = false) {
    return `<li><div class="einfo">${withDate ? `<b>${C.showDate(e.date)}</b> ` : ''}${withQuality ? `<a href="#quality/${e.qualityId}" class="qname">${qHtml(qById(e.qualityId))}</a>` : ''}<span class="io">IN <b>${F(e.inQty)}</b></span><span class="io">OUT <b>${F(e.outQty)}</b></span>${e.remarks ? `<div class="remarks">${esc(e.remarks)}</div>` : ''}</div>
      <div class="eact"><button class="btn small light" data-edit="${e.id}">${icon('edit')} Edit</button><button class="btn small danger-light" data-del="${e.id}">${icon('trash')} Delete</button></div></li>`;
  }
  function cardsHtml() {
    const t = ui.stockSearch.trim().toLowerCase();
    const list = S.qualities.filter(q => qLabel(q).toLowerCase().includes(t));
    return list.map(q => {
      const p = C.period(L, q.id, '0000-00-00', '9999-99-99');
      return `<a class="card qcard" href="#quality/${q.id}"><h3>${qHtml(q)}</h3><div class="trio"><div><span>IN</span><b>${F(p.in)}</b></div><div><span>OUT</span><b>${F(p.out)}</b></div><div class="b"><span>BALANCE</span><b>${bal(p.closing)}</b></div></div></a>`;
    }).join('') || '<div class="empty">No quality matches your search.</div>';
  }
  function pageCards() {
    return `<div class="pagehead"><div><h1>Stock</h1><p class="muted">Tap a quality to see its history. IN and OUT are all-time totals.</p></div></div>
    <input type="search" id="cardSearch" placeholder="Search quality…" aria-label="Search quality" value="${esc(ui.stockSearch)}">
    <div class="rowbtns"><a class="btn light" href="#trash">${icon('trash')} Deleted Records (${S.trash.length})</a></div>
    <div class="grid cards" id="cards">${cardsHtml()}</div>`;
  }

  /* ---------- Entry form ---------- */
  let editing = null;
  function pageAdd(params) {
    const id = params.get('id');
    editing = id ? S.entries.find(e => e.id === id) || null : null;
    const e = editing, today = C.localISO();
    const val = v => v ? C.plain(v) : '';
    return `<div class="pagehead"><div><h1>${e ? 'Edit Entry' : 'Add Stock Entry'}</h1></div></div>
    <div class="split"><form class="card form" id="entryForm" novalidate autocomplete="off">
      <label>Date<input type="date" id="fDate" min="2000-01-01" max="${today}" value="${e ? e.date : esc(ui.lastDate || today)}" required></label>
      <label>Quality<select id="fQ">${qOptions(e ? e.qualityId : params.get('q') || '', 'Select quality…')}</select></label>
      <div class="two"><label>IN quantity<input type="text" inputmode="decimal" id="fIn" placeholder="0" value="${e ? val(e.inQty) : ''}"></label>
      <label>OUT quantity<input type="text" inputmode="decimal" id="fOut" placeholder="0" value="${e ? val(e.outQty) : ''}"></label></div>
      <div class="preview" id="preview" aria-live="polite"></div>
      <label>Remarks (optional)<textarea id="fRem" rows="2">${e ? esc(e.remarks) : ''}</textarea></label>
      <p class="error" id="formError" role="alert"></p>
      <div class="actions"><button class="btn big" type="submit">${e ? 'Save changes' : 'Save entry'}</button>${e ? '<button type="button" class="btn light big" id="cancelEdit">Cancel</button>' : ''}</div>
    </form>
    <section class="card"><h2>Entries</h2><input type="search" id="entrySearch" placeholder="Search quality, date (DD-MM-YYYY), quantity or remarks" aria-label="Search entries" value="${esc(ui.entrySearch)}"><div id="entryList">${entryListHtml()}</div></section></div>`;
  }
  function entryListHtml() {
    const words = ui.entrySearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = S.entries.filter(e => {
      const hay = [qLabel(qById(e.qualityId)), C.showDate(e.date), C.plain(e.inQty), C.plain(e.outQty), F(e.inQty), F(e.outQty), e.remarks].join(' ').toLowerCase();
      return words.every(w => hay.includes(w));
    }).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    if (!list.length) return `<div class="empty">${S.entries.length ? 'No entries match.' : 'No entries yet.'}</div>`;
    return `<p class="muted small-text">${list.length} entr${list.length === 1 ? 'y' : 'ies'}</p><ul class="entries">${list.slice(0, ui.entryLimit).map(e => entryRow(e, true, true)).join('')}</ul>${list.length > ui.entryLimit ? '<button class="btn light" id="more">Show more</button>' : ''}`;
  }
  function readForm() {
    return { date: $('#fDate').value, qualityId: $('#fQ').value, inQty: C.parseQty($('#fIn').value), outQty: C.parseQty($('#fOut').value), remarks: $('#fRem').value };
  }
  function updatePreview() {
    const box = $('#preview'); if (!box) return;
    const d = readForm();
    $('#fIn').classList.toggle('invalid', d.inQty === null); $('#fOut').classList.toggle('invalid', d.outQty === null);
    if (!d.qualityId) { box.innerHTML = 'Select a quality to see its balance.'; return; }
    const q = qById(d.qualityId), current = C.balanceAt(L, q.id);
    let html = `<div>Current balance of <b>${qHtml(q)}</b>: <b class="bignum">${bal(current)}</b></div>`;
    if (d.inQty === null || d.outQty === null) html += '<div class="error">Use numbers only (up to 9 digits and 3 decimals, no commas or minus sign).</div>';
    else if (C.validDate(d.date)) {
      const rest = S.entries.filter(e => !editing || e.id !== editing.id);
      const next = rest.concat({ qualityId: q.id, date: d.date, inQty: d.inQty, outQty: d.outQty });
      const NL = C.ledger(S.qualities, next);
      const p = C.period(NL, q.id, d.date, d.date);
      html += `<div class="calc">On ${C.showDate(d.date)} after saving:<br>Opening ${F(p.opening)} + IN ${F(p.in)} − OUT ${F(p.out)} = <b>${bal(p.closing)}</b></div><div>New current balance: <b>${bal(C.balanceAt(NL, q.id))}</b></div>`;
      const n = C.findNegative(S.qualities, S.entries, S.qualities, next);
      if (n) html += `<div class="warn">${esc(qLabel(n.quality))} would be ${F(n.balance)} on ${C.showDate(n.date)}. ${S.settings.allowNegative ? 'Negative stock is currently allowed.' : 'This cannot be saved.'}</div>`;
    }
    box.innerHTML = html;
  }
  function bindAdd() {
    const form = $('#entryForm');
    form.oninput = updatePreview; form.onchange = updatePreview;
    updatePreview();
    let saving = false;
    form.onsubmit = async ev => {
      ev.preventDefault();
      if (saving) return;
      const d = readForm(), err = $('#formError'); err.textContent = '';
      if (d.inQty === null || d.outQty === null) { err.textContent = 'Correct the highlighted quantity.'; return; }
      saving = true;
      try {
        await DB.saveEntry(d, editing && editing.id, editing && editing.updatedAt);
        await changed();
        const label = qLabel(qById(d.qualityId));
        if (editing) { editing = null; toast('Changes saved. Balances recalculated.'); goBack('#add'); }
        else {
          ui.lastDate = d.date === C.localISO() ? null : d.date;
          for (const s of ['#fIn', '#fOut', '#fRem', '#fQ']) $(s).value = '';
          updatePreview(); $('#entryList').innerHTML = entryListHtml();
          toast(`Saved ${label} on ${C.showDate(d.date)}. Balance now ${F(C.balanceAt(L, d.qualityId))}.`);
        }
      } catch (e) { if (e.userError) err.textContent = e.message; else showError(e); }
      finally { saving = false; }
    };
    if ($('#cancelEdit')) $('#cancelEdit').onclick = () => goBack('#add');
    const s = $('#entrySearch');
    s.oninput = () => { ui.entrySearch = s.value; ui.entryLimit = 50; $('#entryList').innerHTML = entryListHtml(); };
    $('#entryList').addEventListener('click', e => { if (e.target.id === 'more') { ui.entryLimit += 100; $('#entryList').innerHTML = entryListHtml(); } });
  }

  /* ---------- Quality detail ---------- */
  function qualityHistory(qid) {
    const words = ui.qSearch.trim().toLowerCase();
    const rows = L.get(qid).rows.filter(r => (!ui.qFrom || r.date >= ui.qFrom) && (!ui.qTo || r.date <= ui.qTo)).slice().reverse();
    let out = '';
    if (ui.qFrom || ui.qTo) {
      const p = C.period(L, qid, ui.qFrom || '0000-00-00', ui.qTo || '9999-99-99');
      out += `<div class="notice">Selected period: Opening ${F(p.opening)} · IN ${F(p.in)} · OUT ${F(p.out)} · Closing ${F(p.closing)}</div>`;
    }
    let any = false;
    for (const r of rows) {
      const list = S.entries.filter(e => e.qualityId === qid && e.date === r.date && (!words || [C.showDate(e.date), C.plain(e.inQty), C.plain(e.outQty), F(e.inQty), F(e.outQty), e.remarks].join(' ').toLowerCase().includes(words))).sort((a, b) => a.createdAt - b.createdAt);
      if (!list.length) continue;
      any = true;
      out += `<div class="day"><div class="dayhead"><b>${C.showDate(r.date)}</b><span>Opening ${F(r.opening)}</span><span>IN ${F(r.in)}</span><span>OUT ${F(r.out)}</span><span class="b">Balance ${bal(r.closing)}</span></div><ul class="entries">${list.map(e => entryRow(e, false)).join('')}</ul></div>`;
    }
    return out + (any ? '' : '<div class="empty">No entries found.</div>');
  }
  function pageQuality(params, qid) {
    const q = qById(qid);
    if (!q) return '<div class="empty">Quality not found.</div>';
    const p = C.period(L, qid, '0000-00-00', '9999-99-99');
    const tile = (l, v, c = '') => `<div class="card stat ${c}"><div class="label">${l}</div><div class="value">${v}</div></div>`;
    return `<div class="pagehead"><div><a href="#stock" class="backlink">${icon('back')} Stock</a><h1>${qHtml(q)}</h1></div><div class="rowbtns"><a class="btn" href="#add?q=${q.id}">${icon('add')} Add Entry</a><button class="btn light" id="rename">Rename</button></div></div>
    <div class="grid three">${tile('Total IN', F(p.in))}${tile('Total OUT', F(p.out))}${tile('Available balance', bal(p.closing), 'main')}</div>
    ${p.opening ? `<p class="muted">Includes starting stock of ${F(p.opening)}: ${F(p.opening)} + ${F(p.in)} − ${F(p.out)} = ${F(p.closing)}</p>` : ''}
    <section class="card"><h2>Date-wise history</h2>
    <div class="filters"><label>From<input type="date" id="qFrom" value="${ui.qFrom}"></label><label>To<input type="date" id="qTo" value="${ui.qTo}"></label><label class="grow">Search<input type="search" id="qSearch" placeholder="Remarks, quantity or date" value="${esc(ui.qSearch)}"></label><button class="btn light" id="qClear">Clear</button></div>
    <div id="qHistory">${qualityHistory(qid)}</div></section>`;
  }
  function bindQuality(params, qid) {
    if (!qById(qid)) return;
    const upd = () => { ui.qFrom = $('#qFrom').value; ui.qTo = $('#qTo').value; ui.qSearch = $('#qSearch').value; $('#qHistory').innerHTML = qualityHistory(qid); };
    for (const s of ['#qFrom', '#qTo', '#qSearch']) $(s).oninput = upd;
    $('#qClear').onclick = () => { ui.qFrom = ui.qTo = ui.qSearch = ''; render(); };
    $('#rename').onclick = () => editQuality(qid);
  }
  async function editQuality(qid) {
    const q = qById(qid);
    const ok = await dialog({
      title: 'Edit quality ' + qLabel(q), ok: 'Save',
      body: `<label>Name<input id="qName" maxlength="30" value="${esc(q.name)}"></label><label>Starting stock (held before your first entry)<input id="qStart" inputmode="decimal" value="${q.startQty ? C.plain(q.startQty) : ''}" placeholder="0"></label><p class="muted small-text">Starting stock is added to the opening balance. It is not counted as IN. Renaming keeps all history.</p>`,
      validate: async d => {
        const start = C.parseQty($('#qStart', d).value);
        if (start === null) throw new Error('Enter a valid starting stock.');
        await DB.saveQuality(qid, $('#qName', d).value, start);
      }
    });
    if (ok) { await changed(); render(); toast('Quality saved.'); }
  }

  /* ---------- Stock Summary & Totals ---------- */
  function reportData() {
    let from, to, title, label;
    if (ui.tab === 'daily') { from = to = ui.date; title = 'Daily Summary'; label = C.showDate(ui.date); }
    else if (ui.tab === 'monthly') { const [y, m] = ui.month.split('-').map(Number); from = ui.month + '-01'; to = ui.month + '-' + String(C.lastDay(y, m)).padStart(2, '0'); title = 'Monthly Summary'; label = monthName(ui.month); }
    else { from = ui.year + '-01-01'; to = ui.year + '-12-31'; title = 'Annual Summary'; label = 'Year ' + ui.year; }
    const qs = S.qualities.filter(q => !ui.repQ || q.id === ui.repQ);
    const rows = qs.map(q => Object.assign({ q }, C.period(L, q.id, from, to)));
    return { title, label, rows, total: C.totals(rows), available: qs.reduce((t, q) => t + C.balanceAt(L, q.id), 0) };
  }
  const closingName = () => ui.tab === 'annual' ? (ui.year >= +C.localISO().slice(0, 4) ? 'Balance to date' : 'Year-end balance') : 'Closing balance';
  function reportBody() {
    const r = reportData(), word = { daily: 'Daily', monthly: 'Monthly', annual: 'Annual' }[ui.tab], cn = closingName();
    const tile = (l, v, c = '') => `<div class="card stat ${c}"><div class="label">${l}</div><div class="value">${v}</div></div>`;
    const tr = (name, x, cls = '') => `<tr class="${cls}"><th scope="row">${name}</th><td data-l="Opening">${F(x.opening)}</td><td data-l="IN">${F(x.in)}</td><td data-l="OUT">${F(x.out)}</td><td data-l="${cn}" class="balcell">${bal(x.closing)}</td></tr>`;
    return `<h2>${r.title} – ${r.label}</h2>
    <div class="grid stats">${tile(word + ' IN total', F(r.total.in))}${tile(word + ' OUT total', F(r.total.out))}${tile(cn, bal(r.total.closing), 'main')}${ui.tab === 'annual' ? tile('Overall available stock (now)', bal(r.available)) : ''}</div>
    <div class="tablewrap"><table class="rtable"><thead><tr><th>Quality</th><th>Opening</th><th>IN</th><th>OUT</th><th>${cn}</th></tr></thead>
    <tbody>${r.rows.map(x => tr(`<a href="#quality/${x.q.id}">${qHtml(x.q)}</a>`, x, x.in || x.out || x.opening || x.closing ? '' : 'zero')).join('')}${ui.repQ ? '' : tr('Overall total', r.total, 'total')}</tbody></table></div>
    <p class="muted small-text">Opening balance carries forward all earlier movements. Closing = Opening + IN − OUT.</p>`;
  }
  function pageReports() {
    const thisYear = +C.localISO().slice(0, 4);
    const ys = S.entries.map(e => +e.date.slice(0, 4)).concat(thisYear, ui.year);
    const years = []; for (let y = Math.max(...ys); y >= Math.min(...ys); y--) years.push(y);
    const picker = ui.tab === 'daily' ? `<label>Date<input type="date" id="rDate" value="${ui.date}"></label>`
      : ui.tab === 'monthly' ? `<label>Month<select id="rMon">${Array.from({ length: 12 }, (_, i) => `<option value="${String(i + 1).padStart(2, '0')}"${i + 1 === +ui.month.slice(5) ? ' selected' : ''}>${new Date(2000, i, 1).toLocaleDateString('en-GB', { month: 'long' })}</option>`).join('')}</select></label><label>Year<select id="rMonYear">${[...new Set(years.concat(+ui.month.slice(0, 4)))].sort((a, b) => b - a).map(y => `<option${y === +ui.month.slice(0, 4) ? ' selected' : ''}>${y}</option>`).join('')}</select></label>`
      : `<label>Year<select id="rYear">${years.map(y => `<option${y === ui.year ? ' selected' : ''}>${y}</option>`).join('')}</select></label>`;
    return `<div class="pagehead"><div><h1>Stock Summary &amp; Totals</h1></div></div>
    <div class="tabs" role="tablist">${['daily', 'monthly', 'annual'].map(t => `<button role="tab" aria-selected="${ui.tab === t}" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
    <div class="filters">${picker}<label>Quality<select id="rQ">${qOptions(ui.repQ, 'All qualities')}</select></label><span class="spacer"></span><button class="btn" data-repx="xlsx">Export Excel</button><button class="btn" data-repx="pdf">Export PDF</button></div>
    <div id="report">${reportBody()}</div>`;
  }
  function bindReports() {
    $$('[data-tab]').forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; render(); });
    const upd = () => { $('#report').innerHTML = reportBody(); };
    if ($('#rDate')) $('#rDate').onchange = e => { if (C.validDate(e.target.value)) { ui.date = e.target.value; upd(); } };
    if ($('#rMon')) $('#rMon').onchange = $('#rMonYear').onchange = () => { ui.month = $('#rMonYear').value + '-' + $('#rMon').value; upd(); };
    if ($('#rYear')) $('#rYear').onchange = e => { ui.year = +e.target.value; upd(); };
    $('#rQ').onchange = e => { ui.repQ = e.target.value; upd(); };
    $$('[data-repx]').forEach(b => b.onclick = () => {
      const r = reportData(), cn = closingName(), line = (n, x) => [n, { n: x.opening }, { n: x.in }, { n: x.out }, { n: x.closing }];
      exportSheets(b.dataset.repx, [{
        name: r.title, title: r.title + ' - ' + r.label, subtitle: `${ui.repQ ? 'Quality: ' + qLabel(qById(ui.repQ)) : 'All qualities'}  |  Created ${stamp(Date.now())}${ui.tab === 'annual' ? '  |  Overall available stock now: ' + F(r.available) : ''}`,
        head: [['Quality', 'Opening', 'IN', 'OUT', cn]], rows: r.rows.map(x => line(qLabel(x.q), x)).concat(ui.repQ ? [] : [line('Overall total', r.total)]), boldLast: !ui.repQ, widths: [22, 18, 18, 18, 20]
      }], `MT-STOCK_${ui.tab}_${ui.tab === 'daily' ? ui.date : ui.tab === 'monthly' ? ui.month : ui.year}_${fileStamp()}`);
    });
  }

  /* ---------- Deleted records ---------- */
  function trashList() {
    const t = ui.trashSearch.trim().toLowerCase();
    const list = S.trash.filter(r => { const e = r.entry, q = qById(e.qualityId); return !t || [qLabel(q), C.showDate(e.date), C.plain(e.inQty), C.plain(e.outQty), e.remarks].join(' ').toLowerCase().includes(t); }).sort((a, b) => b.deletedAt - a.deletedAt);
    if (!list.length) return `<div class="empty">${S.trash.length ? 'No deleted records match.' : 'No deleted records.'}</div>`;
    return list.map(r => `<article class="card deleted">${entryFacts(r.entry, qLabel(qById(r.entry.qualityId)))}<p class="muted small-text">Deleted on ${stamp(r.deletedAt)}${r.qualityName && r.qualityName !== qById(r.entry.qualityId).name ? ` · quality was then named “${esc(r.qualityName)}”` : ''}</p><div class="rowbtns"><button class="btn" data-restore="${r.id}">Restore</button><button class="btn danger-light" data-purge="${r.id}">Delete permanently</button></div></article>`).join('');
  }
  function pageTrash() {
    return `<div class="pagehead"><div><a href="#stock" class="backlink">${icon('back')} Stock</a><h1>Deleted Records</h1><p class="muted">These do not count in any balance or report unless restored.</p></div></div>
    <input type="search" id="trashSearch" placeholder="Search deleted records" aria-label="Search deleted records" value="${esc(ui.trashSearch)}"><div class="grid trashgrid" id="trashList">${trashList()}</div>`;
  }
  function bindTrash() {
    $('#trashSearch').oninput = e => { ui.trashSearch = e.target.value; $('#trashList').innerHTML = trashList(); };
    $('#trashList').onclick = async ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.restore) restore(b.dataset.restore);
      if (b.dataset.purge) {
        const r = S.trash.find(x => x.id === b.dataset.purge);
        if (r && await dialog({ title: 'Delete permanently?', ok: 'Delete permanently', danger: true, body: `${entryFacts(r.entry, qLabel(qById(r.entry.qualityId)))}<p><b>This cannot be undone.</b></p>` })) {
          try { await DB.purge(r.id); await changed(); render(); toast('Record permanently deleted.'); } catch (e) { showError(e); }
        }
      }
    };
  }

  /* ---------- Notes ---------- */
  let draft = null, base = null, noteTimer = null, noteDirty = false, saveChain = Promise.resolve();
  const noteTitle = n => n.title.trim() || 'Untitled note';
  function noteListHtml(activeId) {
    const t = ui.noteSearch.trim().toLowerCase();
    const list = S.notes.filter(n => !t || (n.title + '\n' + n.body).toLowerCase().includes(t)).sort((a, b) => b.updatedAt - a.updatedAt);
    if (!list.length) return `<div class="empty">${S.notes.length ? 'No notes match.' : 'No notes yet.'}</div>`;
    return list.map(n => `<a href="#notes/${n.id}" class="noteitem${n.id === activeId ? ' active' : ''}"><b>${esc(noteTitle(n))}</b><span>${esc(n.body.slice(0, 90))}</span><small>Created ${stamp(n.createdAt)}<br>Edited ${stamp(n.updatedAt)}</small></a>`).join('');
  }
  function pageNotes(params, id) {
    const n = id ? S.notes.find(x => x.id === id) : null;
    draft = n ? Object.assign({}, n) : null; base = n ? n.updatedAt : null; noteDirty = false;
    return `<div class="pagehead"><div><h1>My Notes</h1></div><button class="btn" id="newNote">${icon('add')} New note</button></div>
    <div class="notes ${n ? 'open' : ''}"><aside><input type="search" id="noteSearch" placeholder="Search notes" aria-label="Search notes" value="${esc(ui.noteSearch)}"><div id="noteList">${noteListHtml(id)}</div></aside>
    ${n ? `<section class="card editor"><a href="#notes" class="backlink onlymobile">${icon('back')} All notes</a>
      <input id="nTitle" class="ntitle" placeholder="Note title" aria-label="Note title" value="${esc(n.title)}">
      <p class="muted small-text">Created ${stamp(n.createdAt)} · Last edited <span id="nEdited">${stamp(n.updatedAt)}</span> · <span id="nStatus">Saved</span></p>
      <div class="rowbtns"><button class="btn small light" data-fmt="# ">Heading</button><button class="btn small light" data-fmt="• ">• Bullet</button><button class="btn small light" id="nPreview">Preview</button><span class="spacer"></span><button class="btn small danger-light" id="nDelete">${icon('trash')} Delete</button></div>
      <textarea id="nBody" placeholder="Write here… Start a line with # for a heading or • for a bullet." aria-label="Note text">${esc(n.body)}</textarea>
      <div id="nView" class="noteview" hidden></div></section>` : '<section class="card editor placeholder"><p class="muted">Select a note, or create a new one. Notes save automatically.</p></section>'}</div>`;
  }
  function noteView(text) {
    let html = '', list = false;
    for (const line of text.split('\n')) {
      const b = /^\s*(?:•|-|\*)\s+(.*)/.exec(line), h = /^#{1,3}\s+(.*)/.exec(line);
      if (b) { if (!list) { html += '<ul>'; list = true; } html += `<li>${esc(b[1])}</li>`; continue; }
      if (list) { html += '</ul>'; list = false; }
      html += h ? `<h3>${esc(h[1])}</h3>` : line.trim() ? `<p>${esc(line)}</p>` : '<br>';
    }
    return html + (list ? '</ul>' : '');
  }
  function flushNote() {
    clearTimeout(noteTimer);
    if (!noteDirty || !draft) return saveChain;
    const target = draft; noteDirty = false;
    saveChain = saveChain.then(async () => {
      try {
        const sent = Object.assign({}, target, { updatedAt: Date.now() });
        const saved = await DB.saveNote(sent, target === draft ? base : target.updatedAt);
        await changed();
        target.updatedAt = saved.updatedAt;
        if (saved.id !== target.id) { target.id = saved.id; target.title = saved.title; toast('This note changed elsewhere, so your text was saved as a separate copy.', null, null, 8000); if (target === draft) { base = saved.updatedAt; location.replace('#notes/' + saved.id); } return; }
        if (target === draft) {
          base = saved.updatedAt;
          if ($('#nStatus')) { $('#nStatus').textContent = noteDirty ? 'Saving…' : 'Saved'; $('#nStatus').className = ''; $('#nEdited').textContent = stamp(saved.updatedAt); $('#noteList').innerHTML = noteListHtml(saved.id); }
        }
      } catch (e) {
        if (target === draft) noteDirty = true;
        if ($('#nStatus')) { $('#nStatus').textContent = 'NOT SAVED'; $('#nStatus').className = 'neg'; }
        showError(e);
      }
    });
    return saveChain;
  }
  const touchNote = () => {
    draft.title = $('#nTitle').value; draft.body = $('#nBody').value; noteDirty = true;
    $('#nStatus').textContent = 'Saving…';
    clearTimeout(noteTimer); noteTimer = setTimeout(flushNote, 300);
  };
  function bindNotes(params, id) {
    $('#newNote').onclick = async () => {
      await flushNote();
      const now = Date.now(), n = { id: DB.uid(), title: '', body: '', createdAt: now, updatedAt: now };
      try { await DB.saveNote(n, null); await changed(); ui.noteSearch = ''; location.hash = '#notes/' + n.id; } catch (e) { showError(e); }
    };
    $('#noteSearch').oninput = e => { ui.noteSearch = e.target.value; $('#noteList').innerHTML = noteListHtml(draft && draft.id); };
    if (!draft) return;
    const body = $('#nBody');
    $('#nTitle').oninput = touchNote; body.oninput = touchNote;
    body.onkeydown = e => {   // Enter continues a bullet list
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || body.selectionStart !== body.selectionEnd) return;
      const at = body.selectionStart, start = body.value.lastIndexOf('\n', at - 1) + 1, m = /^(\s*(?:•|-) )(.*)$/.exec(body.value.slice(start, at));
      if (!m) return;
      e.preventDefault();
      if (!m[2]) body.setRangeText('', start, at, 'end'); else body.setRangeText('\n' + m[1], at, at, 'end');
      touchNote();
    };
    $$('[data-fmt]').forEach(b => b.onclick = () => {
      if (body.hidden) $('#nPreview').click();
      const at = body.selectionStart, start = body.value.lastIndexOf('\n', at - 1) + 1;
      body.setRangeText(b.dataset.fmt, start, start, 'preserve');
      const pos = at + b.dataset.fmt.length; body.focus(); body.setSelectionRange(pos, pos); touchNote();
    });
    $('#nPreview').onclick = () => {
      const show = $('#nView').hidden;
      $('#nView').hidden = !show; body.hidden = show; $('#nView').innerHTML = noteView(body.value);
      $('#nPreview').textContent = show ? 'Edit text' : 'Preview';
    };
    $('#nDelete').onclick = async () => {
      if (!await dialog({ title: 'Delete this note?', ok: 'Delete', danger: true, body: `<p>“${esc(noteTitle(draft))}” will be deleted.</p>` })) return;
      await flushNote();
      const gone = Object.assign({}, draft);
      try {
        await DB.deleteNote(gone.id); draft = null; noteDirty = false; await changed(); location.hash = '#notes';
        toast('Note deleted.', 'Undo', async () => { try { await DB.saveNote(gone, null); await changed(); render(); } catch (e) { showError(e); } });
      } catch (e) { showError(e); }
    };
  }

  /* ---------- Settings, backup, lock ---------- */
  function pinHash(pin, salt) { /* screen lock only – this is not encryption */
    let h = 2166136261;
    for (let r = 0; r < 2000; r++) for (const ch of salt + pin + r) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }
  const checkPin = v => S.meta.lock && pinHash(v, S.meta.lock.salt) === S.meta.lock.hash;
  function askPin(title) {
    if (!S.meta.lock) return Promise.resolve(true);
    return dialog({ title, ok: 'Confirm', body: '<label>Administrator PIN<input type="password" id="pin" inputmode="numeric" autocomplete="off"></label>', validate: d => { if (!checkPin($('#pin', d).value)) throw new Error('Wrong PIN.'); } });
  }
  function pageSettings() {
    const c = S.meta.safetyCopy;
    return `<div class="pagehead"><div><h1>Backup &amp; Settings</h1></div></div>
    <div class="grid settings">
    <section class="card"><h2>Backup</h2><p>One file with all stock entries, deleted records, quality names, starting stock and notes. Keep copies <b>off this device</b> as well (pen drive, email or cloud drive).</p>
      <p class="muted">Last backup created: ${S.meta.lastBackup ? stamp(S.meta.lastBackup) : 'never'}</p><button class="btn" id="doBackup">Export backup file</button></section>
    <section class="card"><h2>Restore</h2><p>Load a backup file. It <b>replaces</b> the data now on this device. You will be asked to confirm.</p>
      <input type="file" id="restoreFile" accept=".json,application/json" hidden><button class="btn" id="doRestore">Import backup file…</button>
      ${c ? `<p class="muted">A safety copy of the data as it was before the last restore (${stamp(c.at)}) is kept on this device.</p><button class="btn light" id="undoRestore">Go back to safety copy</button>` : ''}</section>
    <section class="card"><h2>Storage on this device</h2><p>Records: ${S.entries.length} active, ${S.trash.length} deleted, ${S.notes.length} notes.</p><p id="storageInfo" class="muted">Checking…</p><p id="offlineInfo" class="muted"></p></section>
    <section class="card"><h2>Administrator</h2>
      <label class="switch"><input type="checkbox" id="allowNeg"${S.settings.allowNegative ? ' checked' : ''}> <span>Allow negative stock</span></label>
      <p class="muted small-text">Off by default. Balances are checked at the end of each day.</p>
      <div class="rowbtns"><button class="btn light" id="setPin">${S.meta.lock ? 'Change PIN' : 'Set administrator PIN'}</button>${S.meta.lock ? '<button class="btn light" id="removePin">Remove PIN</button>' : ''}</div>
      <p class="muted small-text">The PIN protects sign-in after Logout and the negative-stock setting. It is a screen lock and does not encrypt data or backup files.</p></section>
    </div>
    <section class="card"><h2>Qualities</h2><p class="muted">Rename a quality or set the stock held before your first entry. “Bc” appears twice in your list; both are kept separately, tagged #12 and #25 by list position, until you rename them.</p>
      <ul class="qlist">${S.qualities.map(q => `<li><span><b>${qHtml(q)}</b><small>Starting stock ${F(q.startQty)}</small></span><button class="btn small light" data-q="${q.id}">Edit</button></li>`).join('')}</ul></section>`;
  }
  function bindSettings() {
    $('#doBackup').onclick = async () => {
      try {
        const text = await DB.makeBackup();
        DB.parseBackup(text); // verify it can be read back
        Exporter.download(new Blob([text], { type: 'application/json' }), `MT-STOCK_backup_${fileStamp()}.json`);
        await DB.setMeta('lastBackup', Date.now()); await changed(); render();
        toast('Backup file created. Check that it is in your Downloads folder.', null, null, 8000);
      } catch (e) { alertBox('Backup failed', e.message || String(e)); }
    };
    const file = $('#restoreFile');
    $('#doRestore').onclick = () => { file.value = ''; file.click(); };
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      file.value = ''; // so the same file can be chosen again
      try {
        const b = DB.parseBackup(await f.text()), d = b.data;
        if (!await askPin('Restore backup')) return;
        const row = (l, a, n) => `<tr><th>${l}</th><td>${a}</td><td>${n}</td></tr>`;
        const when = new Date(b.exportedAt);
        const ok = await dialog({ title: 'Replace current data?', ok: 'Replace my data', danger: true, body: `<p>Backup made: ${isNaN(when) ? 'unknown' : stamp(when.getTime())}</p><table class="compare"><tr><th></th><th>On this device now</th><th>In backup</th></tr>${row('Stock entries', S.entries.length, d.entries.length)}${row('Deleted records', S.trash.length, d.trash.length)}${row('Notes', S.notes.length, d.notes.length)}</table><p>Data now on this device will be replaced. A safety copy is kept so you can go back.</p>` });
        if (!ok) return;
        await DB.restoreBackup(d); await changed(); render(); toast('Backup restored successfully.');
      } catch (e) { if (e.userError) alertBox('Restore failed', e.message); else showError(e); }
    };
    if ($('#undoRestore')) $('#undoRestore').onclick = async () => {
      if (!await askPin('Go back to safety copy')) return;
      if (!await dialog({ title: 'Go back to the safety copy?', ok: 'Go back', danger: true, body: '<p>Current data will be replaced by the safety copy. The current data becomes the new safety copy.</p>' })) return;
      try { await DB.undoRestore(); await changed(); render(); toast('Safety copy restored.'); } catch (e) { showError(e); }
    };
    $('#allowNeg').onchange = async e => {
      const on = e.target.checked;
      if (!await askPin('Change negative stock setting') || (on && !await dialog({ title: 'Allow negative stock?', ok: 'Allow', body: '<p>OUT entries larger than the available stock will be accepted.</p>' }))) { render(); return; }
      try { await DB.setMeta('settings', Object.assign({}, S.settings, { allowNegative: on })); await changed(); render(); toast(on ? 'Negative stock allowed.' : 'Negative stock blocked.'); } catch (err) { showError(err); }
    };
    $('#setPin').onclick = async () => {
      if (!await askPin('Enter your current PIN')) return;
      const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), n => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('');
      const ok = await dialog({
        title: 'Set administrator PIN', ok: 'Save PIN',
        body: `<label>New PIN (4–8 digits)<input type="password" id="p1" inputmode="numeric" autocomplete="off"></label><label>Repeat PIN<input type="password" id="p2" inputmode="numeric" autocomplete="off"></label><p>Recovery code (write it down; needed if you forget the PIN):<br><b class="code">${code}</b></p>`,
        validate: async d => {
          const a = $('#p1', d).value;
          if (!/^\d{4,8}$/.test(a)) throw new Error('Use 4 to 8 digits.');
          if (a !== $('#p2', d).value) throw new Error('The PINs do not match.');
          const salt = DB.uid();
          await DB.setMeta('lock', { salt, hash: pinHash(a, salt), recovery: pinHash(code, salt) });
        }
      });
      if (ok) { await changed(); render(); toast('PIN saved.'); }
    };
    if ($('#removePin')) $('#removePin').onclick = async () => { if (await askPin('Remove PIN')) { await DB.setMeta('lock', null); await changed(); render(); toast('PIN removed.'); } };
    $$('[data-q]').forEach(b => b.onclick = () => editQuality(b.dataset.q));
    (async () => {
      let text = 'Data is saved in this browser on this device. Clearing browser or site data will erase it, so keep backups.';
      try {
        if (navigator.storage && navigator.storage.persisted) text += (await navigator.storage.persisted()) ? ' The browser has granted protected (persistent) storage.' : ' The browser has not granted protected storage, so it could remove data if the device runs very low on space.';
        if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); text += ` Space used: ${(e.usage / 1048576).toFixed(1)} MB.`; }
      } catch (_) {}
      if ($('#storageInfo')) $('#storageInfo').textContent = text;
      if ($('#offlineInfo')) $('#offlineInfo').textContent = location.protocol === 'file:' ? 'Running from a file on this device: no internet is needed. Keep opening the same file, in the same browser, from the same place.' : (navigator.serviceWorker && navigator.serviceWorker.controller) ? 'Offline ready: the app files are stored on this device.' : 'Offline files are not stored yet. Open the app once over HTTPS (or localhost) and reload.';
    })();
  }

  function showLock() {
    $('#app').hidden = true; $('#view').innerHTML = ''; $('#toast').hidden = true;
    $$('dialog').forEach(d => d.remove());
    const box = $('#lock'); box.hidden = false;
    box.innerHTML = `<form class="card" autocomplete="off"><div class="avatar big-av">MT</div><h1>MT STOCK</h1><p>You are signed out.<br><b>Mohammed Taqi</b></p>${S.meta.lock ? '<label>PIN<input type="password" id="lockPin" inputmode="numeric"></label>' : ''}<p class="error" role="alert"></p><button class="btn big">Sign in</button>${S.meta.lock ? '<button type="button" class="linkbtn" id="forgot">Forgot PIN?</button>' : ''}</form>`;
    const enter = async () => { await DB.setMeta('signedOut', false); await changed(); box.hidden = true; $('#app').hidden = false; render(); };
    $('form', box).onsubmit = async e => {
      e.preventDefault();
      if (S.meta.lock && !checkPin($('#lockPin').value)) { $('.error', box).textContent = 'Wrong PIN.'; return; }
      enter().catch(showError);
    };
    if ($('#forgot')) $('#forgot').onclick = async () => {
      const ok = await dialog({ title: 'Recover access', ok: 'Remove PIN', body: '<label>Recovery code<input id="rc" autocomplete="off"></label>', validate: async d => { if (pinHash($('#rc', d).value.trim().toUpperCase(), S.meta.lock.salt) !== S.meta.lock.recovery) throw new Error('Wrong recovery code.'); await DB.setMeta('lock', null); } });
      if (ok) enter().catch(showError);
    };
  }

  /* ---------- router ---------- */
  const PAGES = { home: [pageHome], stock: [pageStock, bindStock], add: [pageAdd, bindAdd], quality: [pageQuality, bindQuality], reports: [pageReports, bindReports], notes: [pageNotes, bindNotes], trash: [pageTrash, bindTrash], settings: [pageSettings, bindSettings] };
  let navDepth = 0, lastQuality = null;
  const goBack = fallback => { if (navDepth > 0) history.back(); else location.hash = fallback; };
  function parseHash() {
    const [path, query] = location.hash.slice(1).split('?'), [name, arg] = path.split('/');
    return { name: PAGES[name] ? name : 'home', arg, params: new URLSearchParams(query || '') };
  }
  function render() {
    if (!S || S.meta.signedOut) return;
    const { name, arg, params } = parseHash();
    if (name === 'quality' && arg !== lastQuality) { ui.qFrom = ui.qTo = ui.qSearch = ''; lastQuality = arg; }
    const view = $('#view'), fresh = view.cloneNode(false);   // drops old listeners
    view.replaceWith(fresh);
    fresh.innerHTML = PAGES[name][0](params, arg);
    fresh.className = name === 'stock' && !mq.matches ? 'wide' : '';
    if (PAGES[name][1]) PAGES[name][1](params, arg);
    const navName = name === 'quality' ? 'stock' : name;
    $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === navName));
    $('#menu').hidden = true;
    document.title = 'MT STOCK';
  }

  document.addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) location.hash = '#add?id=' + ed.dataset.edit;
    else if (del) setTimeout(() => removeEntry(del.dataset.del), 0);
    if (!e.target.closest('#menu') && !e.target.closest('#avatar')) $('#menu').hidden = true;
    if (e.target.closest('#menu a')) $('#menu').hidden = true;
    if (e.target.closest('a[href^="#"]')) $$('dialog').forEach(d => d.remove());
  });

  async function start() {
    $$('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));
    try { await DB.open(); await reload(); }
    catch (e) {
      $('#view').innerHTML = `<div class="notice bad"><h2>Storage is not available</h2><p>${esc(e && e.message || e)}</p><p>MT STOCK cannot save data here. Do not use private/incognito mode, check that site storage is allowed and the device has free space, then reload. No data has been erased.</p></div>`;
      return;
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    $('#avatar').onclick = () => { $('#menu').hidden = !$('#menu').hidden; };
    $('#logout').onclick = async () => { $('#menu').hidden = true; await flushNote(); try { await DB.setMeta('signedOut', true); await changed(); showLock(); } catch (e) { showError(e); } };
    window.addEventListener('hashchange', async e => {
      navDepth++;
      await flushNote(); $$('dialog').forEach(d => d.remove());
      render(); window.scrollTo(0, 0);
    });
    mq.addEventListener('change', () => { if (['stock'].includes(parseHash().name)) render(); });
    if (channel) channel.onmessage = async () => {
      try {
        const wasOut = S.meta.signedOut; await reload();
        if (S.meta.signedOut) return showLock();
        if (wasOut) { $('#lock').hidden = true; $('#app').hidden = false; return render(); }
        const n = parseHash().name;
        if (n === 'add') { updatePreview(); if ($('#entryList')) $('#entryList').innerHTML = entryListHtml(); }
        else if (n === 'notes') { if (!noteDirty) render(); }
        else render();
      } catch (e) { showError(e); }
    };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNote(); else if (parseHash().name === 'home') render(); });
    window.addEventListener('pagehide', flushNote);
    window.addEventListener('beforeunload', e => { if (noteDirty) { flushNote(); e.preventDefault(); e.returnValue = ''; } });
    if (S.meta.signedOut) showLock(); else render();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.MT_STANDALONE) {
      navigator.serviceWorker.register('sw.js').then(reg => {
        const offer = w => toast('An app update is ready. Your data is kept.', 'Update now', async () => { await flushNote(); navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); w.postMessage('activate'); }, 60000);
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
      }).catch(() => toast('Offline caching could not be set up. The app still saves data locally.', null, null, 8000));
    }
  }
  start();
})();
