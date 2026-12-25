// Escribe un Excel (.xlsx) sin nada instalado. Cada columna dice de qué tipo es:
// las fechas van como fechas, los importes como números, y lo que no se sabe queda vacío, no a cero.
const bytes = (t) => new TextEncoder().encode(t);
const TABLA = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLA[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

// Un zip sin comprimir. piezas: [nombre, texto]
function zip(piezas) {
  const trozos = [], indice = []; let en = 0;
  const cab = (largo, pon) => { const b = new Uint8Array(largo), v = new DataView(b.buffer); pon((p, n) => v.setUint16(p, n, true), (p, n) => v.setUint32(p, n, true)); return b; };
  for (const [nombre, texto] of piezas) {
    const n = bytes(nombre), d = bytes(texto), c = crc(d), comun = (p, d16, d32) => { d16(p, 20); d16(p + 2, 0x0800); d16(p + 8, 0x21); d32(p + 10, c); d32(p + 14, d.length); d32(p + 18, d.length); d16(p + 22, n.length); };
    trozos.push(cab(30, (d16, d32) => { d32(0, 0x04034b50); comun(4, d16, d32); }), n, d);
    const desde = en; indice.push(cab(46, (d16, d32) => { d32(0, 0x02014b50); d16(4, 20); comun(6, d16, d32); d32(42, desde); }), n);
    en += 30 + n.length + d.length;
  }
  const largo = indice.reduce((s, x) => s + x.length, 0);
  trozos.push(...indice, cab(22, (d16, d32) => { d32(0, 0x06054b50); d16(8, piezas.length); d16(10, piezas.length); d32(12, largo); d32(16, en); }));
  const todo = new Uint8Array(en + largo + 22); let p = 0;
  for (const t of trozos) { todo.set(t, p); p += t.length; }
  return todo;
}

const limpio = (t) => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').slice(0, 32000).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letra = (i) => (i >= 26 ? letra(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
// AAAA-MM-DD[THH:MM] -> el número con el que Excel guarda las fechas.
export const numeroDeFecha = (t) => { const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(t); return m && (Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)) - Date.UTC(1899, 11, 30)) / 864e5; };
const ESTILO = { texto: 2, euros: 3, dia: 4, momento: 5 }, ANCHO = { euros: 14, dia: 12, momento: 17 };

// Un texto va siempre como texto, también si empieza por «=»: nunca se convierte en una fórmula.
function celda(ref, tipo, v, estilo = ESTILO[tipo]) {
  if (v == null || v === '') return '';
  const n = tipo === 'euros' ? (Number.isInteger(v) ? (v / 100).toFixed(2) : null) : tipo === 'dia' ? numeroDeFecha(String(v).slice(0, 10)) : tipo === 'momento' ? numeroDeFecha(v) : null;
  return n != null ? `<c r="${ref}" s="${estilo}"><v>${n}</v></c>` : `<c r="${ref}" s="${tipo === 'texto' ? estilo : 2}" t="inlineStr"><is><t xml:space="preserve">${limpio(v)}</t></is></c>`;
}
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';

function hojaXml({ columnas, filas }, primera) {
  const cols = columnas.split('|').map((c) => { const [titulo, tipo = 'texto'] = c.split(':'); return { titulo, tipo }; }), fin = letra(cols.length - 1);
  const ancho = (c, i) => Math.max(c.titulo.length + 5, ANCHO[c.tipo] ?? Math.min(60, 2 + filas.reduce((m, f) => Math.max(m, String(f[i] ?? '').length), 0)));
  const fila = (n, xs) => `<row r="${n}">${xs.join('')}</row>`;
  return `${X}<worksheet xmlns="${M}"><sheetViews><sheetView${primera ? ' tabSelected="1"' : ''} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${
    cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${ancho(c, i)}" customWidth="1"/>`).join('')}</cols><sheetData>${
    fila(1, cols.map((c, i) => celda(`${letra(i)}1`, 'texto', c.titulo, 1)))}${filas.map((f, k) => fila(k + 2, cols.map((c, i) => celda(`${letra(i)}${k + 2}`, c.tipo, f[i])))).join('')}</sheetData><autoFilter ref="A1:${fin}${filas.length + 1}"/></worksheet>`;
}

// hojas: { nombre, columnas: 'Día:dia|Turno|Importe:euros', filas: [[...]] }. cuando: fecha ISO.
export function libro(hojas, cuando) {
  const XF = (n, mas = '') => `<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"${mas}/></xf>`;
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${P}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['docProps/core.xml', `${X}<cp:coreProperties xmlns:cp="${P}/metadata/core-properties" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dcterms:created xsi:type="dcterms:W3CDTF">${cuando.slice(0, 19)}Z</dcterms:created></cp:coreProperties>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${hojas.map((h, i) => `<sheet name="${limpio(h.nombre.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${M}"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4A25A8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>${XF(0, ' wrapText="1"')}${XF(164)}${XF(165)}${XF(166)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h, i === 0)]),
  ]);
}
