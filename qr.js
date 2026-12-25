// Dibuja un código QR (ISO/IEC 18004): letras tal cual, corrección media, tamaños 1 a 20. Sin pantalla salvo `dibujar`.
const CONTROL = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26]; // bytes de control por bloque
const BLOQUES = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
function bytesDe(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
  return r >> 3;
}
const deDatos = (v) => bytesDe(v) - CONTROL[v - 1] * BLOQUES[v - 1];
export const caben = (v) => deDatos(v) - (v < 10 ? 2 : 3);

function por(x, y) { let z = 0; for (let i = 7; i >= 0; i -= 1) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; }
export function control(datos, n) {
  const g = Array(n).fill(0); g[n - 1] = 1;
  for (let i = 0, r = 1; i < n; i += 1, r = por(r, 2)) for (let j = 0; j < n; j += 1) g[j] = por(g[j], r) ^ (g[j + 1] ?? 0);
  const s = Array(n).fill(0);
  for (const b of datos) { const f = b ^ s.shift(); s.push(0); for (let i = 0; i < n; i += 1) s[i] ^= por(g[i], f); }
  return s;
}
// Los bytes en el orden en que van dibujados: por bloques, mezclados.
function enOrden(bytes, v) {
  const bits = []; const pon = (x, n) => { for (let i = n - 1; i >= 0; i -= 1) bits.push((x >>> i) & 1); };
  pon(4, 4); pon(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) pon(b, 8);
  const cabe = deDatos(v) * 8; pon(0, Math.min(4, cabe - bits.length)); pon(0, (8 - bits.length % 8) % 8);
  for (let x = 0xec; bits.length < cabe; x ^= 0xec ^ 0x11) pon(x, 8);
  const d = []; for (let i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const n = BLOQUES[v - 1], corto = Math.floor(d.length / n), largos = d.length % n, bl = [];
  for (let i = 0, k = 0; i < n; i += 1) { const l = corto + (i >= n - largos ? 1 : 0); bl.push(d.slice(k, k += l)); }
  const c = bl.map((b) => control(b, CONTROL[v - 1])), sale = [];
  for (let i = 0; i <= corto; i += 1) for (const b of bl) if (i < b.length) sale.push(b[i]);
  for (let i = 0; i < CONTROL[v - 1]; i += 1) for (const b of c) sale.push(b[i]);
  return sale;
}
export function centros(v) { // dónde van los cuadrados pequeños
  if (v < 2) return [];
  const n = Math.floor(v / 7) + 2, paso = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [];
  for (let p = v * 4 + 10; r.length < n - 1; p -= paso) r.unshift(p);
  return [6, ...r];
}
export const MASCARAS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => (x * y) % 2 + (x * y) % 3, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2];
export function formato(mascara) { let r = mascara; for (let i = 0; i < 10; i += 1) r = (r << 1) ^ ((r >>> 9) * 0x537); return ((mascara << 10) | r) ^ 0x5412; }
export function version(v) { let r = v; for (let i = 0; i < 12; i += 1) r = (r << 1) ^ ((r >>> 11) * 0x1f25); return (v << 12) | r; }

// Lo difícil que se lo pone a la cámara: cuanto menos, mejor.
function estorbo(m) {
  const t = m.length; let e = 0, negros = 0;
  for (const f of [...m, ...m.map((_, x) => m.map((g) => g[x]))]) {
    const s = f.join('');
    for (const x of s.match(/0{5,}|1{5,}/g) ?? []) e += x.length - 2;
    e += 40 * [...`0000${s}0000`.matchAll(/(?=00001011101|10111010000)/g)].length;
  }
  for (let y = 0; y < t; y += 1) for (let x = 0; x < t; x += 1) { negros += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) e += 3; }
  return e + 10 * Math.floor(Math.abs(negros * 20 - t * t * 10) / (t * t));
}
// Filas de unos (negro) y ceros (blanco), sin el borde.
export function cuadros(texto) {
  const bytes = new TextEncoder().encode(texto); let v = 1;
  while (v <= 20 && caben(v) < bytes.length) v += 1;
  if (v > 20) throw new Error('No cabe en el código');
  const t = v * 4 + 17, m = Array.from({ length: t }, () => Array(t).fill(0)), fijo = m.map((f) => f.map(() => false));
  const pon = (x, y, c) => { if (x >= 0 && y >= 0 && x < t && y < t) { m[y][x] = c ? 1 : 0; fijo[y][x] = true; } };
  for (let i = 0; i < t; i += 1) { pon(6, i, i % 2 === 0); pon(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [t - 4, 3], [3, t - 4]]) for (let y = -4; y <= 4; y += 1) for (let x = -4; x <= 4; x += 1) { const d = Math.max(Math.abs(x), Math.abs(y)); pon(cx + x, cy + y, d !== 2 && d !== 4); }
  const cs = centros(v), ult = cs.length - 1;
  cs.forEach((cx, i) => cs.forEach((cy, j) => {
    if ((!i && !j) || (!i && j === ult) || (i === ult && !j)) return;
    for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2; x += 1) pon(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }));
  const ponFormato = (k) => {
    const b = formato(k), bit = (i) => (b >>> i) & 1;
    for (let i = 0; i < 6; i += 1) pon(8, i, bit(i));
    pon(8, 7, bit(6)); pon(8, 8, bit(7)); pon(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) pon(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) pon(t - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) pon(8, t - 15 + i, bit(i));
    pon(8, t - 8, 1);
  };
  ponFormato(0);
  if (v >= 7) for (let i = 0, b = version(v); i < 18; i += 1) { const a = t - 11 + i % 3, c = Math.floor(i / 3); pon(a, c, (b >>> i) & 1); pon(c, a, (b >>> i) & 1); }
  const d = enOrden(bytes, v); let i = 0;
  for (let der = t - 1; der >= 1; der -= 2) {
    if (der === 6) der = 5;
    for (let k = 0; k < t; k += 1) for (const x of [der, der - 1]) {
      const y = ((der + 1) & 2) === 0 ? t - 1 - k : k;
      if (!fijo[y][x]) { m[y][x] = i < d.length * 8 ? (d[i >>> 3] >>> (7 - (i & 7))) & 1 : 0; i += 1; }
    }
  }
  const cambia = (k) => m.forEach((f, y) => f.forEach((_, x) => { if (!fijo[y][x] && MASCARAS[k](x, y) === 0) f[x] ^= 1; }));
  let mejor = 0, menos = Infinity;
  for (let k = 0; k < 8; k += 1) { cambia(k); ponFormato(k); const e = estorbo(m); if (e < menos) { menos = e; mejor = k; } cambia(k); }
  cambia(mejor); ponFormato(mejor); return m;
}
// Con su borde blanco de cuatro cuadros: sin él, las cámaras no lo encuentran.
export function dibujar(lienzo, texto) {
  const m = cuadros(texto), P = 8, t = (m.length + 8) * P; lienzo.width = lienzo.height = t;
  const c = lienzo.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, t, t); c.fillStyle = '#000';
  m.forEach((f, y) => f.forEach((v, x) => { if (v) c.fillRect((x + 4) * P, (y + 4) * P, P, P); }));
}
