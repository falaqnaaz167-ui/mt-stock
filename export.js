/* Small self-contained Excel (.xlsx) and PDF writers. A report is {title, subtitle, head:[], rows:[[]], keep:n, group:n} */
(function (root) {
  const enc = new TextEncoder();
  const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  function zip(files) {
    const out = [], dir = []; let off = 0;
    const rec = parts => { const a = []; for (const [v, n] of parts) for (let i = 0; i < n; i++) a.push((v >>> (8 * i)) & 255); return new Uint8Array(a); };
    for (const [name, text] of files) {
      const nm = enc.encode(name), data = enc.encode(text), c = crc(data);
      const common = [[20, 2], [0, 2], [0, 2], [0, 2], [33, 2], [c, 4], [data.length, 4], [data.length, 4], [nm.length, 2], [0, 2]];
      const local = rec([[0x04034b50, 4], ...common]);
      out.push(local, nm, data);
      dir.push(rec([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [off, 4]]), nm);
      off += local.length + nm.length + data.length;
    }
    const size = dir.reduce((a, b) => a + b.length, 0);
    const end = rec([[0x06054b50, 4], [0, 4], [files.length, 2], [files.length, 2], [size, 4], [off, 4], [0, 2]]);
    const all = [...out, ...dir, end], res = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0; for (const b of all) { res.set(b, p); p += b.length; }
    return res;
  }
  const x = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  function xlsx(reports) {
    const used = new Set();
    const names = reports.map((r, i) => { let n = (r.sheet || r.title).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 28); if (used.has(n.toLowerCase())) n += ' ' + (i + 1); used.add(n.toLowerCase()); return n; });
    const sheets = reports.map(r => {
      const all = [[r.title], [r.subtitle || ''], r.head, ...r.rows];
      const body = all.map((row, ri) => `<row r="${ri + 1}">` + row.map((v, ci) => {
        const ref = colName(ci) + (ri + 1), st = ri === 0 || ri === 2 ? 1 : 0;
        return typeof v === 'number' ? `<c r="${ref}" s="2"><v>${v}</v></c>` : `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
      }).join('') + '</row>').join('');
      return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="3" topLeftCell="B4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="${Math.max(2, r.head.length)}" width="15" customWidth="1"/></cols><sheetData>${body}</sheetData></worksheet>`;
    });
    const H = '<?xml version="1.0" encoding="UTF-8"?>', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    return zip([
      ['[Content_Types].xml', `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${H}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${H}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.###"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s])
    ]);
  }

  /* Landscape A4. Wide tables are split into column sets; the first `keep` columns repeat. */
  function pdf(reports) {
    const W = 842, Ht = 595, M = 28, RH = 14, MAXC = 10, pages = [];
    const clean = v => String(v).replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&');
    for (const r of reports) {
      const keep = r.keep || 1, per = MAXC - keep, group = r.group || 1;
      const step = Math.max(1, Math.floor(per / group) * group);
      const cols = r.head.length, sets = [];
      for (let s = keep; s < cols; s += step) sets.push([...Array(keep).keys(), ...Array.from({ length: Math.min(step, cols - s) }, (_, i) => s + i)]);
      if (!sets.length) sets.push([...Array(cols).keys()]);
      const perPage = Math.floor((Ht - 2 * M - 60) / RH);
      for (const set of sets) for (let a = 0; a === 0 || a < r.rows.length; a += perPage) {
        const cw = (W - 2 * M) / Math.max(set.length, 4);
        let c = '';
        const text = (s, px, py, size, bold) => { c += `BT /F${bold ? 2 : 1} ${size} Tf ${px.toFixed(1)} ${py.toFixed(1)} Td (${clean(s)}) Tj ET\n`; };
        const line = y => { c += `0.75 G 0.5 w ${M} ${y} m ${M + cw * set.length} ${y} l S\n`; };
        text(r.title, M, Ht - M - 12, 13, true);
        text(r.subtitle || '', M, Ht - M - 27, 9);
        let y = Ht - M - 48;
        [r.head, ...r.rows.slice(a, a + perPage)].forEach((row, ri) => {
          set.forEach((ci, i) => {
            const v = row[ci], isNum = typeof v === 'number';
            let s = isNum ? v.toLocaleString('en-IN', { maximumFractionDigits: 3 }) : String(v === undefined ? '' : v);
            const size = Math.max(5, Math.min(8, (cw - 6) / (Math.max(1, s.length) * 0.56)));
            text(s, isNum ? M + cw * (i + 1) - 4 - s.length * size * 0.53 : M + cw * i + 3, y, size, ri === 0 || /^TOTAL/.test(row[0]));
          });
          line(y - 4); y -= RH;
        });
        pages.push(c);
      }
    }
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'], kids = [];
    pages.forEach((c, i) => {
      c += `BT /F1 8 Tf ${W - M - 60} 16 Td (Page ${i + 1} of ${pages.length}) Tj ET\n`;
      kids.push(`${objs.length + 1} 0 R`);
      objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${Ht}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objs.length + 2} 0 R >>`);
      objs.push(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
    });
    objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
    let s = '%PDF-1.4\n'; const offs = [];
    objs.forEach((o, i) => { offs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xr = s.length;
    s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`;
    return enc.encode(s);
  }
  const api = { xlsx, pdf };
  if (typeof module !== 'undefined') module.exports = api; else root.Exporter = api;
})(this);
