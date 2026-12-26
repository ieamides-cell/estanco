// Lo último que se ha apuntado: quién, qué y cuándo, en todos los aparatos. Sin pantalla.
// No es otra cuenta: solo cuenta lo que ya está guardado, lo nuevo primero.
import { corta, larga } from './dinero.js';
import { nombreDe } from './mano.js';

const del = (f) => (f ? ` del ${corta(f)}` : '');
const de = (q) => (q === 'tienda' ? 'la tienda' : q);
const MUEVE = { alBanco: 'dinero llevado al banco', delBanco: 'dinero sacado del banco', aCasa: 'dinero del estanco a casa', aEstanco: 'dinero de casa al estanco' };
// Cada cosa dice [qué es, importe]. Lo que no esté aquí sale con su nombre general.
const QUE = {
  saca: (x) => (x.pagada ? [`la saca${del(x.pago)}, pagada`, null] : [`la saca${del(x.pago)}`, x.total ?? x.pedido]),
  recuento: (x) => ['un recuento del dinero', x.importe],
  corte: (x) => [`el corte cero${x.saca ? ` de la saca${del(x.saca)}` : ''}`, null],
  cambio: (x) => ['el cambio que no se toca', x.importe],
  pago: (x) => [`un pago: ${x.texto}${x.pagado ? ', pagado' : ''}`, x.importe],
  mueve: (x) => [x.que === 'recojo' ? (x.junta ? 'dinero recogido de las máquinas' : `dinero recogido de ${x.maquina}`) : MUEVE[x.que] ?? `dinero que entra: ${x.texto}`, x.importe],
  prev: (_, k) => [`la previsión de ${de(k[0])}`, null], semana: (_, k) => [`la previsión de ${de(k[0])}`, null],
  recoge: (x, k) => [`la recogida de ${k[0]}`, null], como: (x, k) => [`la recogida de ${k[0]}`, null],
  fiesta: (x, k) => [`la fiesta${del(k[0])}`, null],
  distintos: () => ['que dos apuntes parecidos son distintos', null],
  bizum: (x, k) => [`un Bizum${del(k[0])}: ${x.clase === 'fuera' ? 'no' : 'sí'} es una venta`, Number(k[1])],
  entro: (x, k) => [`de dónde salió lo que entró en el banco${del(k[0])}`, Number(k[1])],
  visto: () => ['que un recibo del banco ya está pagado', null],
};
export const dice = (clave, datos) => { const [tipo, ...k] = clave.split('|'); return (datos && QUE[tipo]?.(datos, k)) ?? [nombreDe(clave), null]; };
const DIAS = 14, SOLOS = ['super', 'calendario', 'actuales'];

// Devuelve [{ id, creado, quien, aparato, mio, hizo, texto, importe }]. `contenidos`: la caja de cada aparato, la de este la primera.
export function apuntado({ contenidos, manuales, apuntes, lecturas, ahora, tope = 40 }) {
  const desde = new Date(new Date(ahora) - DIAS * 864e5).toISOString(), xs = [], vistos = new Set(), por = new Map(manuales.map((m) => [m.id, m]));
  const [M, A, L] = [manuales, apuntes, lecturas].map((ys) => new Set(ys.map((y) => y.id)));
  contenidos.forEach((c, i) => {
    const pon = (id, creado, x) => { if (creado >= desde && !vistos.has(id)) { vistos.add(id); xs.push({ id, creado, aparato: c.nombre ?? '', mio: i === 0, ...x }); } };
    for (const a of c.apuntes ?? []) if (A.has(a.id)) pon(a.id, a.creado, { quien: a.quien, hizo: 'contó', texto: `la caja del ${larga(a.dia)}, ${a.turno}`, importe: a.importe });
    for (const m of c.manuales ?? []) {
      if (!M.has(m.id)) continue;
      const antes = (m.antes ?? []).map((id) => por.get(id)).find((y) => y?.datos), [texto, importe] = dice(m.clave, m.datos ?? antes?.datos);
      pon(m.id, m.creado, { quien: m.quien, hizo: !m.datos ? 'quitó' : antes ? 'cambió' : 'puso', texto, importe: importe ?? null });
    }
    for (const l of c.lecturas ?? []) if (L.has(l.id) && l.leido && !SOLOS.includes(l.tipo)) pon(l.id, l.leido, { quien: '', hizo: 'archivos', texto: '', importe: null });
  });
  // Lo que se guardó de una vez es una sola línea: los archivos de la mañana, o una previsión de varios días.
  const junto = new Map();
  for (const x of xs.sort((a, b) => b.creado.localeCompare(a.creado) || a.id.localeCompare(b.id))) {
    const k = x.hizo === 'archivos' ? `${x.aparato}|${x.mio}|archivos|${x.creado.slice(0, 15)}` : `${x.quien}|${x.creado}|${x.texto}`, y = junto.get(k);
    if (y) { y.ids.push(x.id); if (y.importe !== x.importe) y.importe = null; } else junto.set(k, { ...x, ids: [x.id] });
  }
  return [...junto.values()].slice(0, tope).map(({ id, ...x }) => (x.hizo === 'archivos' ? { ...x, hizo: 'metió', texto: x.ids.length === 1 ? 'un archivo' : `${x.ids.length} archivos` } : x));
}
// Lo que ha llegado de otros aparatos y aquí no se ha mirado todavía. `visto`: los que ya se miraron, o nada si es la primera vez.
export const sinMirar = (xs, visto) => (visto ? xs.filter((x) => !x.mio && x.ids.some((id) => !visto.includes(id))) : []);
