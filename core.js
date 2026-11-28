/* Stock calculations. Quantities are stored as whole thousandths to avoid rounding drift. */
(function (root) {
  const NAMES = ['Ms','Ca','L2','Bk','Kt','P','Xx','Ld','Pvc','Ap','Ap2','Bc','Nylon','Ridal','Buttal','Lt','Rc','Oc','Gb','Aa','Aw','Ma','Ly','202','Bc','Mc','Bt','Sl'];
  // IDs are by position, so the two "Bc" qualities never share data and can be renamed safely.
  const QUALITIES = NAMES.map((name, n) => ({ id: 'q' + (n + 1), name, label: name === 'Bc' ? (n === 11 ? 'Bc (12)' : 'Bc (25)') : name }));
  const SCALE = 1000, MAX = 999999999999;

  function parseQty(text) {
    const s = String(text).replace(/,/g, '').trim();
    if (s === '') return 0;
    if (!/^(\d+(\.\d{0,3})?|\.\d{1,3})$/.test(s)) return null;
    const v = Math.round(Number(s) * SCALE);
    return v <= MAX ? v : null;
  }
  const num = v => v / SCALE;
  const fmt = v => num(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });

  function isDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }

  const zero = () => Object.fromEntries(QUALITIES.map(q => [q.id, 0]));

  /* Every date in order, with each quality's running balance. */
  function ledger(state) {
    const bal = zero();
    for (const q of QUALITIES) bal[q.id] = state.opening[q.id] || 0;
    return Object.keys(state.entries).sort().map(date => {
      const row = { date, cells: {} };
      for (const q of QUALITIES) {
        const e = state.entries[date][q.id] || {};
        const i = e.i || 0, o = e.o || 0, opening = bal[q.id];
        bal[q.id] = opening + i - o;
        row.cells[q.id] = { opening, i, o, bal: bal[q.id] };
      }
      return row;
    });
  }

  /* Totals for dates from..to inclusive ('' = no limit). */
  function summary(state, from, to) {
    const per = {};
    for (const q of QUALITIES) per[q.id] = { opening: state.opening[q.id] || 0, i: 0, o: 0, closing: 0 };
    for (const [date, day] of Object.entries(state.entries)) {
      if (to && date > to) continue;
      for (const q of QUALITIES) {
        const e = day[q.id]; if (!e) continue;
        const p = per[q.id];
        if (from && date < from) p.opening += (e.i || 0) - (e.o || 0);
        else { p.i += e.i || 0; p.o += e.o || 0; }
      }
    }
    const all = { opening: 0, i: 0, o: 0, closing: 0 };
    for (const q of QUALITIES) {
      const p = per[q.id];
      p.closing = p.opening + p.i - p.o;
      for (const k in all) all[k] += p[k];
    }
    return { per, all };
  }

  const emptyState = () => ({ version: 1, opening: {}, entries: {}, notes: [], pin: '', lastBackup: '' });

  /* Validate a backup before it may replace live data. */
  function checkBackup(d) {
    const obj = x => x && typeof x === 'object' && !Array.isArray(x);
    const qty = v => v === undefined || (Number.isInteger(v) && v >= 0 && v <= MAX);
    const ids = new Set(QUALITIES.map(q => q.id));
    if (!obj(d) || d.version !== 1 || !obj(d.opening) || !obj(d.entries) || !Array.isArray(d.notes)) throw new Error('This is not a stock backup file.');
    for (const [k, v] of Object.entries(d.opening)) if (!ids.has(k) || !qty(v)) throw new Error('Invalid opening stock in backup.');
    for (const [date, day] of Object.entries(d.entries)) {
      if (!isDate(date) || !obj(day)) throw new Error('Invalid date in backup.');
      for (const [k, v] of Object.entries(day)) if (!ids.has(k) || !obj(v) || !qty(v.i) || !qty(v.o) || (v.r !== undefined && typeof v.r !== 'string')) throw new Error('Invalid quantity on ' + date);
    }
    for (const n of d.notes) if (!obj(n) || typeof n.id !== 'string' || typeof n.title !== 'string' || typeof n.html !== 'string' || !Number.isFinite(n.modified)) throw new Error('Invalid note in backup.');
    return { version: 1, opening: d.opening, entries: d.entries, notes: d.notes, pin: typeof d.pin === 'string' ? d.pin : '', lastBackup: typeof d.lastBackup === 'string' ? d.lastBackup : '' };
  }

  /* One entry = one quality on one date. mode: 'add' (add to what is there) or 'replace'. from = original date when editing. */
  function saveEntry(state, { date, q, i, o, r, mode, from }) {
    if (!isDate(date)) throw new Error('Choose a valid date.');
    if (!QUALITIES.some(x => x.id === q)) throw new Error('Select a quality.');
    if (i === null || o === null) throw new Error('Enter positive numbers with up to 3 decimals.');
    const old = state.entries[date] && state.entries[date][q];
    if (from && from !== date && hasData(old)) throw new Error('This quality already has an entry on the new date. Edit that entry instead.');
    const adding = mode === 'add' && old;
    const cell = { i: (adding ? old.i || 0 : 0) + i, o: (adding ? old.o || 0 : 0) + o };
    const note = (adding ? [old.r, r] : [r]).map(v => (v || '').trim()).filter(Boolean).join('; ');
    if (note) cell.r = note;
    if (cell.i > MAX || cell.o > MAX) throw new Error('The number is too large.');
    if (from && from !== date) deleteEntry(state, from, q);
    (state.entries[date] || (state.entries[date] = {}))[q] = cell;
  }
  const hasData = c => !!(c && (c.i || c.o || c.r));
  function deleteEntry(state, date, q) {
    const day = state.entries[date]; if (!day) return;
    delete day[q];
    if (!Object.keys(day).length) delete state.entries[date];
  }

  const api = { saveEntry, deleteEntry, hasData, QUALITIES, parseQty, num, fmt, isDate, ledger, summary, emptyState, checkBackup };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
