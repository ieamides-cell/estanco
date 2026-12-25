// «Lo último apuntado» en la pantalla. Marca como nuevo lo que ha llegado de otros aparatos desde la última vez que se miró aquí.
import { el } from './apuntar.js';
import { apuntado, sinMirar } from './apuntado.js';
import { aLocal } from './archivos.js';
import { corta, euros, sumarDias } from './dinero.js';
import * as almacen from './almacen.js';

const $ = (id) => document.getElementById(id), caja = $('ultimo').querySelector('details'), VISTO = 'visto|apuntado';
let xs = [], visto, leyendo = null, nuevas = new Set();
const cuando = (iso, hoy) => { const t = aLocal(new Date(iso)), f = t.slice(0, 10), h = t.slice(11, 16); return f === hoy ? `hoy a las ${h}` : f === sumarDias(hoy, -1) ? `ayer a las ${h}` : `el ${corta(f)} a las ${h}`; };
const recordar = () => { visto = xs.flatMap((x) => x.ids); almacen.guardarAjuste(VISTO, visto).catch(() => {}); };

export async function pintarUltimo(x) {
  if (!x) { olvidarUltimo(); return; }
  xs = apuntado(x); const estos = xs;
  if (visto === undefined) { leyendo ??= almacen.leerAjuste(VISTO).catch(() => null); const y = await leyendo; if (estos !== xs) return; visto = y ?? null; if (!visto) recordar(); }
  const hoy = x.hoy, faltan = sinMirar(xs, visto), n = faltan.length;
  if (caja.open) { for (const f of faltan) nuevas.add(f.ids[0]); if (n) recordar(); }
  $('ultimo').hidden = !xs.length;
  $('resumenUltimo').textContent = n && !caja.open ? (n === 1 ? 'Hay 1 cosa nueva de otro aparato' : `Hay ${n} cosas nuevas de otros aparatos`) : xs.length ? `Lo último, ${cuando(xs[0].creado, hoy)}` : '';
  $('resumenUltimo').classList.toggle('nuevo', n > 0 && !caja.open);
  $('filasUltimo').replaceChildren(...xs.map((y) => {
    const li = el('li', 'linea'), t = el('span', '', `${y.quien || y.aparato || 'Un aparato'} ${y.hizo} ${y.texto}`);
    if (nuevas.has(y.ids[0]) || faltan.includes(y)) t.prepend(el('b', 'nuevo', 'Nuevo '));
    t.append(el('small', '', [cuando(y.creado, hoy), y.quien && (y.mio ? 'en este aparato' : y.aparato)].filter(Boolean).join(', '))); li.append(t);
    if (y.importe != null) li.append(el('span', 'cuanto', euros(y.importe)));
    return li;
  }));
  repintar = () => pintarUltimo(x);
}
let repintar = () => {};
caja.addEventListener('toggle', () => { if (!caja.open) nuevas = new Set(); repintar(); });
export function olvidarUltimo() { xs = []; nuevas = new Set(); repintar = () => {}; caja.open = false; $('ultimo').hidden = true; for (const i of ['resumenUltimo', 'filasUltimo']) $(i).replaceChildren(); }
