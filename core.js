/* MT STOCK – calculation engine. Pure functions, no DOM, no storage.
   Quantities are whole numbers of thousandths, so decimals never drift. */
(function (g) {
  'use strict';
  const SCALE = 1000;
  const MAX_QTY = 999999999999; // 999,999,999.999
  const NAMES = ['Ms','Ca','L2','Bk','Kt','P','Xx','Ld','Pvc','Ap','Ap2','Bc','Nylon','Ridal','Buttal','Lt','Rc','Oc','Gb','Aa','Aw','Ma','Ly','202','Bc','Mc','Bt','Sl'];
  const defaultQualities = () => NAMES.map((name, i) => ({ id: 'q' + String(i + 1).padStart(2, '0'), name, order: i + 1, startQty: 0 }));

  /* "" -> 0; invalid -> null */
  function parseQty(text) {
    const s = String(text == null ? '' : text).trim();
    if (s === '') return 0;
    const m = /^(\d{1,9})(?:\.(\d{1,3}))?$|^\.(\d{1,3})$/.exec(s);
    if (!m) return null;
    return Number(m[1] || 0) * SCALE + Number(((m[2] || m[3] || '') + '000').slice(0, 3));
  }
  const grouper = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  function fmt(v) {
    const a = Math.abs(v), frac = a % SCALE;
    let s = grouper.format((a - frac) / SCALE);
    if (frac) s += '.' + String(frac).padStart(3, '0').replace(/0+$/, '');
    return (v < 0 ? '-' : '') + s;
  }
  const plain = v => { const a = Math.abs(v), f = a % SCALE; return (v < 0 ? '-' : '') + (a - f) / SCALE + (f ? '.' + String(f).padStart(3, '0').replace(/0+$/, '') : ''); };

  const pad = n => String(n).padStart(2, '0');
  const localISO = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const showDate = iso => iso.slice(8, 10) + '-' + iso.slice(5, 7) + '-' + iso.slice(0, 4);
  function validDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
    return y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  }
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  /* per quality: Map(date -> {in,out}) */
  function movements(entries) {
    const byQ = new Map();
    for (const e of entries) {
      if (!byQ.has(e.qualityId)) byQ.set(e.qualityId, new Map());
      const days = byQ.get(e.qualityId);
      const d = days.get(e.date) || { in: 0, out: 0 };
      d.in += e.inQty; d.out += e.outQty;
      days.set(e.date, d);
    }
    return byQ;
  }
  /* per quality: ordered daily rows {date,opening,in,out,closing}. Independent running balance each. */
  function ledger(qualities, entries) {
    const mv = movements(entries), out = new Map();
    for (const q of qualities) {
      const days = mv.get(q.id) || new Map();
      let bal = q.startQty || 0;
      const rows = [...days.keys()].sort().map(date => {
        const d = days.get(date), opening = bal;
        bal = opening + d.in - d.out;
        return { date, opening, in: d.in, out: d.out, closing: bal };
      });
      out.set(q.id, { start: q.startQty || 0, rows });
    }
    return out;
  }
  /* closing balance at end of `date` (omit date for all entries) */
  function balanceAt(L, qid, date) {
    const l = L.get(qid); let bal = l.start;
    for (const r of l.rows) { if (date && r.date > date) break; bal = r.closing; }
    return bal;
  }
  /* opening carried forward from everything before `from`, plus movements inside [from,to] */
  function period(L, qid, from, to) {
    const l = L.get(qid); let opening = l.start, i = 0, o = 0, count = 0;
    for (const r of l.rows) {
      if (r.date < from) opening = r.closing;
      else if (r.date <= to) { i += r.in; o += r.out; count++; }
    }
    return { opening, in: i, out: o, closing: opening + i - o, days: count };
  }
  const totals = list => list.reduce((t, r) => ({ opening: t.opening + r.opening, in: t.in + r.in, out: t.out + r.out, closing: t.closing + r.closing }), { opening: 0, in: 0, out: 0, closing: 0 });

  /* First date where a change would push a balance below zero (or further below).
     Balances are checked at the close of each day. */
  function findNegative(qBefore, eBefore, qAfter, eAfter) {
    const A = ledger(qBefore, eBefore), B = ledger(qAfter, eAfter);
    for (const q of qAfter) {
      const a = A.get(q.id), b = B.get(q.id);
      if (b.start < 0 && b.start < a.start) return { quality: q, date: null, balance: b.start };
      const dates = [...new Set(a.rows.concat(b.rows).map(r => r.date))].sort();
      let i = 0, j = 0, x = a.start, y = b.start;
      for (const date of dates) {
        if (a.rows[i] && a.rows[i].date === date) x = a.rows[i++].closing;
        if (b.rows[j] && b.rows[j].date === date) y = b.rows[j++].closing;
        if (y < 0 && y < x) return { quality: q, date, balance: y };
      }
    }
    return null;
  }

  g.Core = { SCALE, MAX_QTY, NAMES, defaultQualities, parseQty, fmt, plain, localISO, showDate, validDate, lastDay, ledger, balanceAt, period, totals, findNegative };
})(typeof window !== 'undefined' ? window : globalThis);
