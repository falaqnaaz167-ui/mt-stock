/* MT STOCK – Excel (.xlsx) and PDF writers. No libraries, works offline.
   A "sheet" is { name, title, subtitle, head:[[cell..]..], merges:[[r1,c1,r2,c2]] (head-relative), rows:[[..]], boldLast, widths } */
(function (g) {
  'use strict';
  const enc = new TextEncoder();
  const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

  function zip(files) {
    const parts = [], central = []; let offset = 0;
    const rec = (len, fields) => { const b = new Uint8Array(len), v = new DataView(b.buffer); for (const [o, s, x] of fields) s === 2 ? v.setUint16(o, x, true) : v.setUint32(o, x, true); return b; };
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text), c = crc32(d);
      const local = rec(30, [[0,4,0x04034b50],[4,2,20],[6,2,0x800],[12,2,0x21],[14,4,c],[18,4,d.length],[22,4,d.length],[26,2,n.length]]);
      central.push(rec(46, [[0,4,0x02014b50],[4,2,20],[6,2,20],[8,2,0x800],[14,2,0x21],[16,4,c],[20,4,d.length],[24,4,d.length],[28,2,n.length],[42,4,offset]]), n);
      parts.push(local, n, d); offset += 30 + n.length + d.length;
    }
    const size = central.reduce((s, b) => s + b.length, 0);
    return parts.concat(central, rec(22, [[0,4,0x06054b50],[8,2,files.length],[10,2,files.length],[12,4,size],[16,4,offset]]));
  }

  const xml = s => String(s).replace(/[^\t\n\r\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
  const col = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  /* cell: string | number | {n:thousandths} | null */
  function sheetXml(sh) {
    const cols = sh.head[sh.head.length - 1].length, top = 3;
    const cell = (v, r, c, style) => {
      const ref = col(c) + r;
      if (v && typeof v === 'object') return `<c r="${ref}" s="${style === 3 ? 4 : 2}"><v>${g.Core.plain(v.n)}</v></c>`;
      if (typeof v === 'number') return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(v == null ? '' : v)}</t></is></c>`;
    };
    let rows = `<row r="1">${cell(sh.title, 1, 0, 5)}</row><row r="2">${cell(sh.subtitle, 2, 0, 0)}</row>`;
    let r = top;
    for (const h of sh.head) { rows += `<row r="${r}">${h.map((v, c) => cell(v, r, c, 1)).join('')}</row>`; r++; }
    sh.rows.forEach((row, i) => { const bold = sh.boldLast && i === sh.rows.length - 1; rows += `<row r="${r}">${row.map((v, c) => cell(v, r, c, bold ? 3 : 0)).join('')}</row>`; r++; });
    const merges = (sh.merges || []).map(([a, b, c, d]) => `<mergeCell ref="${col(b)}${a + top}:${col(d)}${c + top}"/>`);
    const widths = Array.from({ length: cols }, (_, i) => `<col min="${i+1}" max="${i+1}" width="${(sh.widths && sh.widths[i]) || (i ? 13 : 14)}" customWidth="1"/>`).join('');
    const frozen = top - 1 + sh.head.length;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="${frozen}" topLeftCell="B${frozen+1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${rows}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}<pageSetup orientation="landscape" paperSize="9"/></worksheet>`;
  }

  function xlsx(sheets) {
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    const styles = `${H}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.###;-#,##0.###;0"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF4A2F1D"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF6B4730"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFE3CF"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFC9B293"/></left><right style="thin"><color rgb="FFC9B293"/></right><top style="thin"><color rgb="FFC9B293"/></top><bottom style="thin"><color rgb="FFC9B293"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf borderId="1" applyBorder="1"/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="164" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="164" fontId="2" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/><xf fontId="3" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const names = sheets.map((s, i) => xml((s.name || 'Sheet' + (i + 1)).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31)));
    const files = [
      ['[Content_Types].xml', `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${CT}.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${H}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i+1}" Type="${R}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', styles],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i+1}.xml`, sheetXml(s)])
    ];
    return new Blob(zip(files), { type: CT + '.sheet' });
  }

  /* ---------- PDF (A4 landscape, built-in Helvetica) ---------- */
  const W = 842, Ht = 595, M = 28;
  const latin = s => String(s == null ? '' : s).replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  const esc = s => latin(s).replace(/[\\()]/g, '\\$&');
  const HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const width = (s, size, bold) => [...s].reduce((t, ch) => t + (HELV[ch.charCodeAt(0) - 32] || 556), 0) * size / 1000 * (bold ? 1.07 : 1);

  function pdf(sheets) {
    const pages = [];
    for (const sh of sheets) {
      const n = sh.head[sh.head.length - 1].length;
      const weights = Array.from({ length: n }, (_, i) => (sh.widths && sh.widths[i]) || (i ? 13 : 14));
      const sum = weights.reduce((a, b) => a + b, 0);
      const usable = Math.min(W - 2 * M, sum * 8.5);
      const cw = weights.map(w => w / sum * usable);
      const x = cw.reduce((a, w) => a.concat(a[a.length - 1] + w), [M]);
      const size = n > 16 ? 6.5 : 8.5, rh = size + 7;
      let ops, y;
      const text = (s, tx, ty, sz, bold, color) => { ops.push(`BT /F${bold ? 2 : 1} ${sz} Tf ${color} rg ${tx.toFixed(2)} ${ty.toFixed(2)} Td (${esc(s)}) Tj ET`); };
      const box = (c1, c2, top, h, fill) => { const w = x[c2 + 1] - x[c1]; if (fill) ops.push(`${fill} rg ${x[c1].toFixed(2)} ${(top - h).toFixed(2)} ${w.toFixed(2)} ${h} re f`); ops.push(`0.72 0.62 0.49 RG 0.5 w ${x[c1].toFixed(2)} ${(top - h).toFixed(2)} ${w.toFixed(2)} ${h} re S`); };
      const put = (v, c1, c2, top, h, bold, color) => {
        const isNum = (v && typeof v === 'object') || typeof v === 'number' || v === '-';
        let s = latin(v && typeof v === 'object' ? g.Core.fmt(v.n) : v == null ? '' : v);
        const room = x[c2 + 1] - x[c1] - 6; let sz = size;
        if (isNum) while (width(s, sz, bold) > room && sz > 4) sz -= 0.25; /* never cut a number */
        else if (width(s, sz, bold) > room) { while (s && width(s + '...', sz, bold) > room) s = s.slice(0, -1); s += '...'; }
        const w = width(s, sz, bold);
        const tx = isNum ? x[c2 + 1] - 3 - w : c2 > c1 ? x[c1] + (x[c2 + 1] - x[c1] - w) / 2 : x[c1] + 3;
        text(s, tx, top - h + (h - sz) / 2 + 1, sz, bold, color);
      };
      const start = () => {
        ops = []; pages.push(ops);
        text('MT STOCK - ' + sh.title, M, Ht - M - 8, 14, true, '0.29 0.18 0.11');
        text(sh.subtitle || '', M, Ht - M - 23, 8.5, false, '0.25 0.2 0.17');
        y = Ht - M - 34;
        sh.head.forEach((row, r) => {
          for (let c = 0; c < n; c++) {
            const m = (sh.merges || []).find(([a, b, cc, d]) => r >= a && r <= cc && c >= b && c <= d);
            if (m && (r !== m[0] || c !== m[1])) continue;
            const c2 = m ? m[3] : c, h = m ? rh * (m[2] - m[0] + 1) : rh;
            box(c, c2, y - r * rh, h, '0.42 0.28 0.19');
            put(row[c], c, c2, y - r * rh, h, true, '1 1 1');
          }
        });
        y -= rh * sh.head.length;
      };
      start();
      sh.rows.forEach((row, i) => {
        if (y - rh < M + 12) start();
        const bold = sh.boldLast && i === sh.rows.length - 1;
        row.forEach((v, c) => { box(c, c, y, rh, bold ? '0.94 0.89 0.81' : null); put(v, c, c, y, rh, bold, '0.15 0.11 0.08'); });
        y -= rh;
      });
    }
    pages.forEach((p, i) => p.push(`BT /F1 7.5 Tf 0.35 0.3 0.25 rg ${W - M - 60} ${M - 12} Td (Page ${i + 1} of ${pages.length}) Tj ET`));
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
    const kids = [];
    for (const p of pages) {
      const body = p.join('\n'), id = objs.length + 1;
      kids.push(`${id} 0 R`);
      objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${Ht}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id + 1} 0 R >>`);
      objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n'; const off = [];
    objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new Blob([Uint8Array.from(out, c => c.charCodeAt(0) & 255)], { type: 'application/pdf' });
  }

  function download(blob, filename) {
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  g.Exporter = { xlsx, pdf, download };
})(window);
