// Por qué ha cambiado la cifra desde el último día que se miró en este aparato. Compara dos fotos de la cuenta; no calcula nada nuevo.
import { el } from './apuntar.js';
import { euros, corta, larga, dia } from './dinero.js';
import { referenciaCiclo } from './ciclo.js';

const $ = (id) => document.getElementById(id);
const SUMAS = { efectivo: 'Efectivo', maquinas: 'Dentro de las máquinas', banco: 'En los bancos', espera: 'Lo que se espera' };
const DONDE = { banco: 'banco', maquina: 'maquinas' };
// Solo se hace foto de una cuenta completa: comparar con algo a medias engañaría.
export function fotoDe(d, r) {
  if (!d.saca || r.incompleta.length) return null;
  const f = { cuando: d.ahora, saca: d.saca.pago, normal: r.normal, debe: {}, sumas: { efectivo: 0, maquinas: 0, banco: 0, espera: 0 } };
  for (const l of r.lineas) {
    if (l.grupo === 'pagar' || l.grupo === 'antes') f.debe[l.texto] = (f.debe[l.texto] ?? 0) + (l.normal ?? 0);
    else if (l.grupo === 'hay' || l.grupo === 'espera') f.sumas[l.grupo === 'espera' ? 'espera' : DONDE[l.sitio] ?? 'efectivo'] += l.normal ?? 0;
  }
  return f;
}
// Se guardan dos: la de hoy, que se va poniendo al día, y la última de un día anterior.
export const siguiente = (tengo, foto) => (!foto ? tengo : !tengo?.hoy || dia(tengo.hoy.cuando) >= dia(foto.cuando) ? { ...tengo, hoy: foto } : { antes: tengo.hoy, hoy: foto });
export function compara({ antes, hoy } = {}) {
  if (!antes || !hoy || antes.saca !== hoy.saca) return null;
  const solo = (x, y) => Object.keys(x.debe).filter((k) => !(k in y.debe)), quita = solo(antes, hoy), pone = solo(hoy, antes), suma = (x, ks) => ks.reduce((s, k) => s + x.debe[k], 0);
  // Si algo desaparece y algo aparece, suele ser lo mismo con otro nombre (el pedido, que ya es factura): va junto.
  const junto = quita.length && pone.length, debe = Object.keys({ ...antes.debe, ...hoy.debe }).filter((k) => !junto || (k in antes.debe && k in hoy.debe)).map((k) => ({ texto: k, debe: true, dif: (hoy.debe[k] ?? 0) - (antes.debe[k] ?? 0) }));
  if (junto) debe.push({ texto: `Antes: ${quita.join(', ')}. Ahora: ${pone.join(', ')}`, debe: true, dif: suma(hoy, pone) - suma(antes, quita) });
  const filas = [...debe, ...Object.entries(SUMAS).map(([k, texto]) => ({ texto, ...(k === 'espera' ? { espera: true } : {}), dif: hoy.sumas[k] - antes.sumas[k] }))].filter((x) => x.dif);
  return filas.length ? { cuando: antes.cuando, antes: antes.normal, ahora: hoy.normal, dif: hoy.normal - antes.normal, filas } : null;
}
const cuanto = (n, era) => `${n >= 0 ? (era ? 'faltaban' : 'faltan') : era ? 'sobraban' : 'sobran'} ${euros(Math.abs(n))}`;
export const diceDesde = (c) => `${c.dif ? `${euros(Math.abs(c.dif))} ${c.dif < 0 ? 'mejor' : 'peor'}` : 'Igual'} que el ${corta(c.cuando)}`;

let tengo; // undefined: aún no se ha leído lo guardado
export const ponerFotos = (x) => { tengo = x ?? null; };
// Devuelve lo que hay que guardar, o nada si no ha cambiado.
export const inicioCiclo=()=>tengo?.inicioCiclo??null;
export const inicioPedido=()=>tengo?.pedidoCiclo??null;
export function pintarDesde(foto,ciclo=null) {
  let nuevo = null;
  if (tengo !== undefined && foto) {
    const s = siguiente(tengo, foto);
    s.inicioCiclo=referenciaCiclo(tengo?.inicioCiclo,ciclo);
    const previo=tengo?.pedidoCiclo;
    const seMantiene=previo && previo.saca===s.inicioCiclo?.saca && previo.corte===s.inicioCiclo?.corte;
    s.pedidoCiclo=seMantiene ? previo : ciclo?.origen==='diaPedido'?ciclo:null;
    const sin = x => JSON.stringify([x?.inicioCiclo,x?.pedidoCiclo,x?.antes, { ...x?.hoy, cuando: x?.hoy && dia(x.hoy.cuando) }]);
    if (sin(s) !== sin(tengo)) nuevo = s;
    tengo = s;
  }
  const c = foto && tengo ? compara(tengo) : null; $('desde').hidden = !c;
  $('resumenDesde').textContent = c ? diceDesde(c) : '';
  $('filasDesde').replaceChildren(...(c ? [el('p', 'nota', `El ${larga(c.cuando)} ${cuanto(c.antes, true)}. Ahora ${cuanto(c.ahora)}. Esto es lo que ha cambiado:`), ...c.filas.map((x) => {
    const f = el('div', 'linea'), t = el('div', '', x.texto); if (x.debe) t.append(el('small', '', x.dif > 0 ? 'más que pagar' : 'menos que pagar')); else if (x.espera && x.dif < 0) t.append(el('small', '', 'lo que ya se ha vendido pasa a ser efectivo'));
    f.append(t, el('span', 'cuanto', `${x.dif > 0 ? '+' : ''}${euros(x.dif)}`)); return f;
  })] : []));
  return nuevo;
}
export function olvidarDesde() { tengo = undefined; $('resumenDesde').textContent = ''; $('filasDesde').replaceChildren(); $('desde').hidden = true; }
