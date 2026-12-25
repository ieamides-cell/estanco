// Con qué billetes se paga la saca: los más grandes primero, para que lo pequeño se quede para dar cambio.
import { euros } from './dinero.js';
import { nombrePieza } from './arqueo.js';

const REDONDOS = [1, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
// Un montón va entero, porque no se sabe de qué billetes es. Devuelve null si no hay nada contado por piezas; { falta } si no llega; { abrir } si solo sale abriendo un montón.
// `mide.pasos` cuenta lo que ha costado, para las pruebas.
export function conQuePagar(cuenta, total, mide = { pasos: 0 }) {
  const n = new Map(), pon = (valor, monton, q) => { const k = `${monton}|${valor}`; if (n.has(k)) n.get(k).hay += q; else n.set(k, { valor, monton, hay: q }); };
  for (const c of Object.values(cuenta ?? {})) { for (const [p, q] of Object.entries(c.piezas ?? {})) pon(+p, false, q); for (const m of c.montones ?? []) pon(m, true, 1); }
  const xs = [...n.values()].sort((a, b) => b.valor - a.valor); if (!xs.length || !(total > 0)) return null;
  const detras = xs.map((_, i) => xs.slice(i).reduce((s, x) => s + x.valor * x.hay, 0)); if (detras[0] < total) return { falta: total - detras[0] };
  // Lo que no es múltiplo de lo que hay (por ejemplo, céntimos sin tener monedas) no se intenta.
  const mcd = (a, b) => (b ? mcd(b, a % b) : a), paso = xs.map((_, i) => xs.slice(i).reduce((a, x) => mcd(a, x.valor), 0));
  const busca = (meta) => {
    const no = new Set(), usa = xs.map(() => 0); let pasos = 0;
    const baja = (i, resta) => {
      if (!resta) return true; if (i === xs.length || resta > detras[i] || resta % paso[i] || no.has(resta * 64 + i) || (pasos += 1) > 20000) return false;
      const max = Math.min(xs[i].hay, Math.floor(resta / xs[i].valor));
      for (let q = max; q >= Math.max(0, max - 12); q -= 1) { usa[i] = q; if (baja(i + 1, resta - q * xs[i].valor)) return true; }
      usa[i] = 0; no.add(resta * 64 + i); return false;
    };
    const sale = baja(0, meta); mide.pasos += pasos; return sale ? usa : null;
  };
  // Si justo no sale, lo más cercano por encima; y si tampoco, se da todo menos lo que sobre entero.
  const sube = (m) => Math.ceil(total / m) * m, primero = sube(paso[0]), metas = [...new Set([...Array.from({ length: 30 }, (_, i) => primero + i * paso[0]), ...REDONDOS.map(sube)])].filter((m) => m <= detras[0]).sort((a, b) => a - b);
  const todoMenos = () => { let s = detras[0]; return xs.map((x) => { const q = Math.min(x.hay, Math.floor((s - total) / x.valor)); s -= q * x.valor; return x.hay - q; }); };
  for (const meta of [...metas, null]) {
    const usa = meta === null ? todoMenos() : mide.pasos < 100000 && busca(meta); if (!usa) continue;
    const dado = usa.reduce((s, q, i) => s + q * xs[i].valor, 0); if (dado - total > 5000 && xs.some((x, i) => x.monton && usa[i])) break;
    const con = (f) => xs.map((x, i) => ({ valor: x.valor, monton: x.monton, cuantas: f(x, i) })).filter((x) => x.cuantas);
    return { usa: con((x, i) => usa[i]), quedan: con((x, i) => x.hay - usa[i]), vuelta: dado - total, queda: detras[0] - total };
  }
  return { abrir: true };
}
export const dicePieza = (x) => (x.monton ? `${x.cuantas === 1 ? 'El montón' : `${x.cuantas} montones`} de ${euros(x.valor)}` : `${x.cuantas} de ${nombrePieza(x.valor)}`);
