// Abre los archivos por dentro sin nada instalado: Excel, PDF de Strator y CSV. Salen filas de textos.
const texto1252 = (b) => new TextDecoder('windows-1252').decode(b); // una letra por byte: las posiciones coinciden
const texto8 = (b) => new TextDecoder().decode(b);

async function inflar(bytes, modo) {
  const lector = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(modo)).getReader(), trozos = [];
  try {
    for (let r = await lector.read(); !r.done; r = await lector.read()) trozos.push(r.value);
  } catch (e) { if (!trozos.length) throw e; } // sobra algo al final: vale lo ya leído
  return new Uint8Array(await new Blob(trozos).arrayBuffer());
}

export const empieza = (bytes, letras) => texto1252(bytes.subarray(0, letras.length)) === letras;

// ---- Excel: un zip con hojas en XML
function indiceZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), piezas = new Map();
  let fin = bytes.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin -= 1;
  if (fin < 0) throw new Error('zip sin índice');
  let p = v.getUint32(fin + 16, true);
  for (let i = v.getUint16(fin + 10, true); i > 0; i -= 1) {
    const nombre = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), nota = v.getUint16(p + 32, true);
    piezas.set(texto8(bytes.subarray(p + 46, p + 46 + nombre)), { modo: v.getUint16(p + 10, true), largo: v.getUint32(p + 20, true), en: v.getUint32(p + 42, true) });
    p += 46 + nombre + extra + nota;
  }
  return { piezas, sacar: async ({ modo, largo, en }) => {
    const desde = en + 30 + v.getUint16(en + 26, true) + v.getUint16(en + 28, true), b = bytes.subarray(desde, desde + largo);
    return texto8(modo === 0 ? b : await inflar(b, 'deflate-raw'));
  } };
}

const columna = (ref) => [...ref.match(/^[A-Z]+/)[0]].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;

// Sin tildes ni mayúsculas ni espacios de más: para comparar nombres escritos por personas.
export const plano = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

// `cual`: el número de la hoja o su nombre. null si no está.
export async function excel(bytes, cual = 0, soloProveedor=false) {
  const { piezas, sacar } = indiceZip(bytes);
  const xml = async (n) => new DOMParser().parseFromString(await sacar(piezas.get(n)), 'application/xml');
  const todos = (x, n) => [...x.getElementsByTagNameNS('*', n)], junto = (x) => todos(x, 't').map((t) => t.textContent).join('');
  if(soloProveedor){
    const hojas=[...piezas.keys()].filter(n=>/^xl\/worksheets\/sheet\d+\.xml$/i.test(n));
    if(hojas.length!==1)return null;
    if(piezas.has('xl/workbook.xml')){
      const nombres=todos(await xml('xl/workbook.xml'),'sheet').map(h=>plano(h.getAttribute('name')));
      if(nombres.length!==1||nombres.some(n=>/^(aplicacion|tesoreria|gestion|motor|casa|fiscal)(\b|_)/.test(n)))return null;
    }
  }
  // El número del archivo no dice qué hoja es: el nombre está en el índice del libro.
  const porNombre = async () => {
    const id = [...(todos(await xml('xl/workbook.xml'), 'sheet').find((h) => plano(h.getAttribute('name')) === plano(cual))?.attributes ?? [])].find((a) => a.localName === 'id')?.value;
    const va = id && todos(await xml('xl/_rels/workbook.xml.rels'), 'Relationship').find((r) => r.getAttribute('Id') === id)?.getAttribute('Target');
    return va && (va.startsWith('/') ? va.slice(1) : `xl/${va}`);
  };
  const primera = typeof cual === 'string' ? await porNombre() : [...piezas.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.length - b.length || a.localeCompare(b))[cual];
  if (!piezas.has(primera)) return null;
  const comunes = piezas.has('xl/sharedStrings.xml') ? todos(await xml('xl/sharedStrings.xml'), 'si').map(junto) : [];
  const filas = todos(await xml(primera), 'row').map((f) => {
    const fila = [];
    for (const c of todos(f, 'c')) {
      const v = todos(c, 'v')[0]?.textContent ?? '', t = c.getAttribute('t');
      fila[columna(c.getAttribute('r'))] = t === 's' ? comunes[+v] : t === 'inlineStr' ? junto(c) : v;
    }
    const contenido=Array.from(fila, (x) => (x ?? '').trim());
    Object.defineProperty(contenido,'numero',{value:Number(f.getAttribute('r'))||null});
    return contenido;
  });
  const creado = piezas.has('docProps/core.xml') ? todos(await xml('docProps/core.xml'), 'created')[0]?.textContent : null;
  return { filas, creado: creado ? new Date(creado) : null };
}

// ---- PDF: cada página es un bloque con textos sueltos y su posición. En los de Strator van las letras; en los de Logista, en hexadecimal;
// en los de las máquinas, unos números que hay que buscar en la tabla de cada tipo de letra.
const TROZO = /(-?[\d.]+) (-?[\d.]+) T[dD]|(?:-?[\d.]+ ){4}(-?[\d.]+) (-?[\d.]+) Tm|\(((?:\\[\s\S]|[^\\()])*)\)\s*Tj|\[((?:\((?:\\[\s\S]|[^\\()])*\)|[^\]])*)\]\s*TJ|\bBT\b|<([\dA-Fa-f\s]*)>\s*Tj|\/(\w+) [\d.]+ Tf/g, PEDAZO = /\(((?:\\[\s\S]|[^\\()])*)\)|<([\dA-Fa-f\s]*)>/g;
const limpio = (s) => s.replace(/\\(\d{3}|[\s\S])/g, (_, c) => (c.length === 3 ? texto1252(Uint8Array.of(parseInt(c, 8))) : c));

const deHex = (h, tabla) => { const s = h.replace(/\s/g, ''); return tabla ? (s.match(/.{4}/g) ?? []).map((k) => tabla.get(parseInt(k, 16)) ?? '').join('') : texto1252(Uint8Array.from(s.match(/../g) ?? [], (k) => parseInt(k, 16))); };

// Algunas cartas bancarias usan los caracteres de Identity-H en cadenas literales
// en vez de escribirlos en hexadecimal. No reinterpretar texto ordinario.
const bytesTexto=new Map(Array.from({length:256},(_,i)=>[texto1252(Uint8Array.of(i)),i]));
function literalPdf(s,tabla){
  const t=tabla && s[0]==='\0' ? s.replace(/\\(\d{1,3}|\r\n|[\s\S])/g,(_,c)=>/^\d/.test(c)?texto1252(Uint8Array.of(parseInt(c,8))):({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f','\r':'','\n':'','\r\n':''})[c]??c) : limpio(s);
  if(!tabla || t[0]!=='\0' || t.length%2)return t;
  const pares=[];
  for(let i=0;i<t.length;i+=2){
    const a=bytesTexto.get(t[i]),b=bytesTexto.get(t[i+1]);
    if(a==null || b==null || !tabla.has(a*256+b))return t;
    pares.push(tabla.get(a*256+b));
  }
  return pares.join('');
}
function lineas(pagina, letras) {
  const filas = new Map(); let x = 0, y = 0, tabla;
  for (const m of pagina.matchAll(TROZO)) {
    if (m[0] === 'BT') { x = 0; y = 0; continue; }
    if (m[1] != null) { x += +m[1]; y += +m[2]; continue; }
    if (m[3] != null) { x = +m[3]; y = +m[4]; continue; }
    if (m[8] != null) { tabla = letras?.get(m[8]); continue; }
    const t = (m[7] != null ? deHex(m[7], tabla) : m[5] != null ? literalPdf(m[5],tabla) : [...m[6].matchAll(PEDAZO)].map((k) => (k[2] != null ? deHex(k[2], tabla) : literalPdf(k[1],tabla))).join('')).trim(), fila = Math.round(y);
    if (!filas.has(fila)) filas.set(fila, []);
    if (t) filas.get(fila).push([x, t]);
  }
  return [...filas].sort((a, b) => b[0] - a[0]).map(([, f]) => { f.sort((a, b) => a[0] - b[0]); return Object.assign(f.map(([, t]) => t), { x: f.map(([x]) => Math.round(x)) }); }).filter((f) => f.length);
}
// Una página a varias columnas, leída columna a columna, como se lee en papel.
export function enColumnas(filas) {
  const c = new Map();
  for (const f of filas) f.forEach((t, i) => { if (!c.has(f.x[i])) c.set(f.x[i], []); c.get(f.x[i]).push(t); });
  return [...c].sort((a, b) => a[0] - b[0]).flatMap(([, ts]) => ts);
}

// La tabla de cada tipo de letra: qué signo es cada número. Solo la traen algunos PDF.
async function letrasDe(todo, bytes) {
  const hay = new Map(); if (!todo.includes('/ToUnicode')) return hay;
  const objetos = new Map([...todo.matchAll(/(?:^|[\r\n])(\d+) 0 obj\b/g)].map((m) => [m[1], m.index + m[0].length])), cabeza = (n) => { const i = objetos.get(n); return i == null ? '' : todo.slice(i, i + 2000).split(/endobj|stream/)[0]; };
  for (const [, nombre, obj] of todo.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const donde = cabeza(obj).match(/\/ToUnicode (\d+) 0 R/)?.[1]; if (!donde || hay.has(nombre)) continue;
    const i = todo.indexOf('stream', objetos.get(donde)), desde = i + (todo[i + 6] === '\r' ? 8 : 7), crudo = bytes.subarray(desde, todo.indexOf('endstream', desde));
    const mapa = texto1252(cabeza(donde).includes('/FlateDecode') ? await inflar(crudo, 'deflate') : crudo), tabla = new Map(), signo = (h) => String.fromCharCode(...(h.match(/.{4}/g) ?? []).map((k) => parseInt(k, 16)));
    for (const [, b] of mapa.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, c, s] of b.matchAll(/<([\dA-Fa-f]+)>\s*<([\dA-Fa-f]+)>/g)) tabla.set(parseInt(c, 16), signo(s));
    for (const [, b] of mapa.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const [, a, z, uno, varios] of b.matchAll(/<([\dA-Fa-f]+)>\s*<([\dA-Fa-f]+)>\s*(?:<([\dA-Fa-f]+)>|\[([^\]]*)\])/g)) {
      const [x, y] = [a, z].map((h) => parseInt(h, 16)), lista = varios?.match(/[\dA-Fa-f]+/g);
      for (let k = x; k <= y && k - x < 65536; k += 1) tabla.set(k, lista ? signo(lista[k - x] ?? '') : String.fromCharCode(parseInt(uno, 16) + k - x));
    }
    hay.set(nombre, tabla);
  }
  return hay;
}

// Da las páginas de una en una, para no leer entero un PDF que no interesa.
export async function* paginasPdf(bytes) {
  const todo = texto1252(bytes), letras = await letrasDe(todo, bytes);
  for (let i = todo.indexOf('stream'); i >= 0; i = todo.indexOf('stream', i)) {
    const cabeza = todo.slice(Math.max(0, i - 300), i).split('obj').at(-1);
    const desde = i + (todo[i + 6] === '\r' ? 8 : 7), dicho = cabeza.match(/\/Length (\d+)(?! \d+ R)/);
    const hasta = dicho ? desde + +dicho[1] : todo.indexOf('endstream', desde);
    if (hasta < desde) return;
    i = Math.max(todo.indexOf('endstream', hasta), desde) + 9;
    if (/\/(Image|XRef|ObjStm|FontFile|Metadata)|\/Length1 /.test(cabeza) || (cabeza.includes('/Filter') && !cabeza.includes('/FlateDecode'))) continue;
    const pagina = cabeza.includes('/Filter') ? await inflar(bytes.subarray(desde, hasta), 'deflate').then(texto1252, () => '') : todo.slice(desde, hasta);
    if (/\bBT\b/.test(pagina)) yield lineas(pagina, letras);
  }
}

// ---- CSV con punto y coma
export function csv(bytes) {
  let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { t = texto1252(bytes); }
  return t.split(/\r?\n/).filter(Boolean).map((l) => [...l.matchAll(/("(?:[^"]|"")*"|[^;]*)(?:;|$)/g)].slice(0, l.split(';').length).map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"').trim()));
}
