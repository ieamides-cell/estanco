// El banco, movimiento a movimiento. De cada uno: su número, día, importe, saldo y clase. Quién y para qué, solo en el original.
import { plano } from './leer.js';

const CLASES = [
  ['bizum', 'Bizum', /\bbizum\b/], ['devuelto', 'Recibo devuelto', /^devol/], ['logista', 'Logista', /distribuci ?o?n integral|\blogista\b/], ['tpv', 'Cobros con tarjeta', /facturacion comercio/],
  ['comision', 'Comisión de la tarjeta', /descuentos comercio|mant\.? ?tpv/], ['cajero', 'Efectivo ingresado', /^ingreso en (cajero|efectivo)/], ['sacado', 'Efectivo sacado', /^reintegro/],
  ['embargo', 'Embargo', /^ejec\.? ?emb/], ['recibo', 'Recibo', /^(rcbo|pago recibo)/], ['compra', 'Compra con tarjeta', /^tj-/], ['transferencia', 'Transferencia', /^(trf|transf)/],
];
export const claseBanco = (t) => { const p = plano(t); return CLASES.find(([, , r]) => r.test(p))?.[0] ?? 'otro'; };
export const nombreBanco = (c, importe) => { const n = CLASES.find(([k]) => k === c)?.[1] ?? 'Otro'; return ['bizum', 'transferencia'].includes(c) ? (importe < 0 ? (c === 'bizum' ? 'Bizum enviado' : 'Transferencia hecha') : c === 'bizum' ? 'Bizum recibido' : 'Transferencia recibida') : n; };

// Todo lo que se ha leído de cada cuenta, junto. El número del apunte dice cuál es: el mismo en dos archivos entra una vez, y manda el archivo más nuevo.
export function apuntesDe(lecturas) {
  const cuentas = new Map();
  for (const l of lecturas.filter((x) => x.tipo === 'apuntes').sort((a, b) => `${a.cuando}|${a.leido}`.localeCompare(`${b.cuando}|${b.leido}`))) {
    if (!cuentas.has(l.datos.cuenta)) cuentas.set(l.datos.cuenta, new Map()); const m = cuentas.get(l.datos.cuenta);
    for (const [n, f, importe, saldo, clase] of l.datos.xs) m.set(n, { n, dia: f, importe, saldo, clase, de: l.id, cuando: l.cuando });
  }
  return new Map([...cuentas].sort().map(([c, m]) => [c, [...m.values()].sort((a, b) => a.n - b.n)]));
}
// Dónde falta algo: el saldo de un movimiento no sale del anterior. Los números del banco se saltan alguno, así que por ellos no se sabe.
export const huecos = (xs) => xs.flatMap((x, i) => (i && xs[i - 1].saldo + x.importe !== x.saldo ? [{ desde: [xs[i - 1].dia, x.dia].sort()[0], hasta: [xs[i - 1].dia, x.dia].sort()[1], falta: x.saldo - x.importe - xs[i - 1].saldo }] : []));
// De un archivo recién leído, lo que no se tenía. `cuando`: de qué momento es el archivo.
export function apuntesNuevos(lecturas, cuenta, xs, cuando) {
  const ya = new Map((apuntesDe(lecturas).get(cuenta) ?? []).map((x) => [x.n, x]));
  const tipos = new Map(lecturas.filter(l=>l.tipo==='apuntes' && l.datos.cuenta===cuenta)
    .map(l=>[l.id,new Map(l.datos.xs.map(f=>[f[0],f[5]]))]));
  return xs.filter(([n,f,i,s,c,tipo])=>{
    const x=ya.get(n);
    if (!x) return true;
    const igual=x.dia===f && x.importe===i && x.saldo===s && x.clase===c;
    if (!igual) return cuando>x.cuando;
    const anterior=tipos.get(x.de)?.get(n);
    // El mismo número puede pasar de ingreso genérico a cajero o al revés.
    return c==='cajero' && !!tipo && anterior!==tipo && (cuando>x.cuando || (!anterior && cuando===x.cuando));
  });
}
