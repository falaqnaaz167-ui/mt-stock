/* MT STOCK – IndexedDB storage and every data-changing operation. */
(function (g) {
  'use strict';
  const C = g.Core;
  const NAME = 'mtstock', VERSION = 1;
  const STORES = ['entries', 'trash', 'notes', 'meta'];
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      if (!g.indexedDB) return rej(new Error('This browser does not support local database storage.'));
      const r = indexedDB.open(NAME, VERSION);
      /* Upgrades only ADD what is missing. Existing data is never dropped. */
      r.onupgradeneeded = () => {
        for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: s === 'meta' ? 'key' : 'id' });
      };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; r.result.onclose = () => { dbp = null; }; res(r.result); };
      r.onerror = () => { dbp = null; rej(r.error); };
      r.onblocked = () => rej(new Error('Close other MT STOCK tabs and reload.'));
    });
    return dbp;
  }

  /* One transaction: either every operation is saved or none is. */
  async function commit(ops) {
    const db = await open();
    return new Promise((res, rej) => {
      const names = [...new Set(ops.map(o => o[1]))];
      let t;
      try { t = db.transaction(names, 'readwrite', { durability: 'strict' }); } catch (e) { return rej(e); }
      t.oncomplete = () => res();
      t.onabort = () => rej(t.error || new Error('The save was cancelled by the browser.'));
      try {
        for (const [op, store, val] of ops) {
          const s = t.objectStore(store);
          if (op === 'put') s.put(val); else if (op === 'del') s.delete(val); else s.clear();
        }
      } catch (e) { try { t.abort(); } catch (_) {} rej(e); }
    });
  }

  async function readAll() {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(STORES, 'readonly'), out = {};
      for (const s of STORES) { const r = t.objectStore(s).getAll(); r.onsuccess = () => { out[s] = r.result; }; }
      t.oncomplete = () => {
        const meta = Object.fromEntries(out.meta.map(m => [m.key, m.value]));
        res({
          entries: out.entries, trash: out.trash, notes: out.notes, meta,
          qualities: (meta.qualities || C.defaultQualities()).slice().sort((a, b) => a.order - b.order),
          settings: Object.assign({ allowNegative: false }, meta.settings || {})
        });
      };
      t.onabort = () => rej(t.error);
    });
  }

  const locked = fn => (g.navigator && navigator.locks) ? navigator.locks.request('mtstock-write', fn) : fn();
  let queue = Promise.resolve();
  /* Re-reads fresh data, validates against it, then writes. Serialised across tabs. */
  function mutate(fn) {
    const run = () => locked(async () => {
      const state = await readAll();
      const { ops, result } = fn(state);
      if (ops.length) await commit(ops);
      return result;
    });
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }

  const uid = () => Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join('');
  const fail = msg => { const e = new Error(msg); e.userError = true; throw e; };

  function guard(state, qualities, entries, action) {
    if (state.settings.allowNegative) return;
    const n = C.findNegative(state.qualities, state.entries, qualities, entries);
    if (n) fail(`Cannot ${action}: ${n.quality.name} would have a negative balance of ${C.fmt(n.balance)}${n.date ? ' on ' + C.showDate(n.date) : ''}. Correct the quantities, or allow negative stock in Settings.`);
  }

  function cleanEntry(state, d) {
    if (!C.validDate(d.date)) fail('Choose a valid date.');
    if (d.date > C.localISO()) fail('The date cannot be in the future. Check the date (and your device clock).');
    if (!state.qualities.some(q => q.id === d.qualityId)) fail('Select a quality.');
    for (const v of [d.inQty, d.outQty]) if (!Number.isSafeInteger(v) || v < 0 || v > C.MAX_QTY) fail('Enter valid quantities.');
    if (d.inQty === 0 && d.outQty === 0) fail('Enter an IN or OUT quantity greater than zero.');
    return { date: d.date, qualityId: d.qualityId, inQty: d.inQty, outQty: d.outQty, remarks: String(d.remarks || '').trim() };
  }

  const saveEntry = (data, id, expectedUpdatedAt) => mutate(s => {
    const clean = cleanEntry(s, data), now = Date.now();
    let old = null;
    if (id) {
      old = s.entries.find(e => e.id === id);
      if (!old) fail('This entry no longer exists. It may have been deleted.');
      if (expectedUpdatedAt && old.updatedAt !== expectedUpdatedAt) fail('This entry was changed in another window. Open it again before editing.');
    }
    const entry = Object.assign({ id: old ? old.id : uid(), createdAt: old ? old.createdAt : now }, clean, { updatedAt: now });
    const next = s.entries.filter(e => e.id !== entry.id).concat(entry);
    guard(s, s.qualities, next, old ? 'save this change' : 'save this entry');
    return { ops: [['put', 'entries', entry]], result: entry };
  });

  const deleteEntry = id => mutate(s => {
    const e = s.entries.find(x => x.id === id);
    if (!e) fail('This entry has already been deleted.');
    guard(s, s.qualities, s.entries.filter(x => x.id !== id), 'delete this entry');
    const q = s.qualities.find(x => x.id === e.qualityId);
    const record = { id: e.id, entry: e, qualityName: q ? q.name : '', deletedAt: Date.now() };
    return { ops: [['put', 'trash', record], ['del', 'entries', id]], result: record };
  });

  const restoreEntry = id => mutate(s => {
    const r = s.trash.find(x => x.id === id);
    if (!r) fail('This record is no longer in Deleted Records.');
    if (s.entries.some(e => e.id === id)) fail('This entry is already active.');
    guard(s, s.qualities, s.entries.concat(r.entry), 'restore this entry');
    return { ops: [['put', 'entries', r.entry], ['del', 'trash', id]], result: r.entry };
  });

  const purge = id => mutate(() => ({ ops: [['del', 'trash', id]] }));

  const saveQuality = (id, name, startQty) => mutate(s => {
    const q = s.qualities.find(x => x.id === id);
    if (!q) fail('Quality not found.');
    name = String(name).trim();
    if (!name || name.length > 30) fail('The name must be 1 to 30 characters.');
    if (name !== q.name && s.qualities.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) fail('Another quality already uses that name.');
    if (!Number.isSafeInteger(startQty) || startQty < 0 || startQty > C.MAX_QTY) fail('Enter a valid starting stock.');
    const next = s.qualities.map(x => x.id === id ? Object.assign({}, x, { name, startQty }) : x);
    guard(s, next, s.entries, 'change the starting stock');
    return { ops: [['put', 'meta', { key: 'qualities', value: next }]] };
  });

  const setMeta = (key, value) => mutate(() => ({ ops: [['put', 'meta', { key, value }]] }));

  /* base = updatedAt the editor started from (null = new note). Never silently overwrites or revives. */
  const saveNote = (note, base) => mutate(s => {
    const old = s.notes.find(n => n.id === note.id);
    let n = note;
    if (base !== null && (!old || old.updatedAt !== base)) n = Object.assign({}, note, { id: uid(), title: (note.title || 'Untitled') + ' (recovered copy)' });
    return { ops: [['put', 'notes', n]], result: n };
  });
  const deleteNote = id => mutate(() => ({ ops: [['del', 'notes', id]] }));

  /* ---------- Backup and restore ---------- */
  function snapshot(s) {
    return { qualities: s.qualities, entries: s.entries, trash: s.trash, notes: s.notes, settings: s.settings };
  }
  function checksum(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
  async function makeBackup() {
    const data = snapshot(await readAll());
    return JSON.stringify({ app: 'MT STOCK', format: 1, exportedAt: new Date().toISOString(), checksum: checksum(JSON.stringify(data)), data });
  }

  /* Validates the whole file before anything is touched. Only known fields are kept. */
  function parseBackup(text) {
    let f;
    try { f = JSON.parse(text); } catch (_) { fail('This file is damaged or is not an MT STOCK backup.'); }
    if (!f || f.app !== 'MT STOCK' || !f.data) fail('This file is not an MT STOCK backup.');
    if (f.format !== 1) fail('This backup was made by a different version of MT STOCK and cannot be read.');
    if (f.checksum !== checksum(JSON.stringify(f.data))) fail('The backup file has been altered or is damaged (checksum mismatch).');
    const d = f.data, bad = what => fail('The backup contains invalid ' + what + '. Nothing was changed.');
    const str = v => typeof v === 'string', num = v => Number.isSafeInteger(v) && v >= 0;
    for (const k of ['qualities', 'entries', 'trash', 'notes']) if (!Array.isArray(d[k])) bad(k);
    const base = C.defaultQualities();
    if (d.qualities.length !== base.length) bad('quality list');
    const qualities = base.map(b => {
      const q = d.qualities.find(x => x && x.id === b.id);
      if (!q || !str(q.name) || !q.name.trim() || q.name.length > 30 || !num(q.startQty)) bad('quality list');
      return { id: b.id, name: q.name, order: b.order, startQty: q.startQty };
    });
    const ids = new Set(), qids = new Set(qualities.map(q => q.id));
    const entry = e => {
      if (!e || !str(e.id) || !e.id || ids.has(e.id) || !qids.has(e.qualityId) || !C.validDate(e.date) || !num(e.inQty) || !num(e.outQty) || e.inQty > C.MAX_QTY || e.outQty > C.MAX_QTY || !str(e.remarks)) bad('stock entries');
      ids.add(e.id);
      return { id: e.id, date: e.date, qualityId: e.qualityId, inQty: e.inQty, outQty: e.outQty, remarks: e.remarks, createdAt: +e.createdAt || 0, updatedAt: +e.updatedAt || 0 };
    };
    const entries = d.entries.map(entry);
    const trash = d.trash.map(r => { if (!r || !r.entry || r.id !== r.entry.id) bad('deleted records'); const e = entry(r.entry); return { id: e.id, entry: e, qualityName: String(r.qualityName || ''), deletedAt: +r.deletedAt || 0 }; });
    const nids = new Set();
    const notes = d.notes.map(n => {
      if (!n || !str(n.id) || nids.has(n.id) || !str(n.title) || !str(n.body)) bad('notes');
      nids.add(n.id);
      return { id: n.id, title: n.title, body: n.body, createdAt: +n.createdAt || 0, updatedAt: +n.updatedAt || 0 };
    });
    return { exportedAt: String(f.exportedAt || ''), data: { qualities, entries, trash, notes, settings: { allowNegative: !!(d.settings && d.settings.allowNegative) } } };
  }
  const replaceOps = d => [
    ['clear', 'entries'], ['clear', 'trash'], ['clear', 'notes'],
    ...d.entries.map(v => ['put', 'entries', v]), ...d.trash.map(v => ['put', 'trash', v]), ...d.notes.map(v => ['put', 'notes', v]),
    ['put', 'meta', { key: 'qualities', value: d.qualities }]
  ];
  /* Replaces data in one transaction and keeps a safety copy of what was there. */
  const restoreBackup = data => mutate(s => ({
    ops: replaceOps(data).concat([
      ['put', 'meta', { key: 'settings', value: data.settings }],
      ['put', 'meta', { key: 'safetyCopy', value: { at: Date.now(), data: snapshot(s) } }]
    ])
  }));
  const undoRestore = () => mutate(s => {
    const c = s.meta.safetyCopy;
    if (!c) fail('There is no earlier copy to go back to.');
    return { ops: replaceOps(c.data).concat([
      ['put', 'meta', { key: 'settings', value: c.data.settings }],
      ['put', 'meta', { key: 'safetyCopy', value: { at: Date.now(), data: snapshot(s) } }]
    ]) };
  });

  g.DB = { open, readAll, commit, uid, saveEntry, deleteEntry, restoreEntry, purge, saveQuality, setMeta, saveNote, deleteNote, makeBackup, parseBackup, restoreBackup, undoRestore };
})(window);
