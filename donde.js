// «Dónde está el dinero»: cada sitio, lo que tiene que haber y de qué sale. Y los billetes del último arqueo.
import { el } from './apuntar.js';
import { ir } from './portada.js';
import { euros, corta } from './dinero.js';
import { conQuePagar, dicePieza } from './billetes.js';
import { relato } from './relato.js';
import { pasadas, dicePasada } from './pasadas.js';
import { porSitios, juntarPiezas, nombrePieza, arqueos, diceCuadra } from './arqueo.js';

const $ = (id) => document.getElementById(id), LIMPIA = ['resumenDonde', 'filasDonde', 'filasPiezas', 'filasPagar', 'filasCiclo', 'filasPasadas', 'notaDonde', 'avisoDonde'];
let copia = null; // el último arqueo, en un texto
const linea = (texto, nota, importe) => { const f = el('div', 'linea'), t = el('div', '', texto); if (nota) t.append(el('small', '', nota)); f.append(t, el('span', importe == null ? 'duda' : 'cuanto', importe == null ? 'falta' : euros(importe))); return f; };

function paraPagar(p, debe, cambio) {
  if (!p) return []; const nota = (t, clase = 'nota') => el('p', clase, t);
  if (p.falta) return [nota(`La saca son ${euros(debe)}. En lo contado por billetes o montones faltan ${euros(p.falta)}. Cuando esté todo, haz otro arqueo y te digo con cuáles pagar.`)];
  if (p.abrir) return [nota(`La saca son ${euros(debe)}. Para juntarlos hay que abrir un montón: cuéntalo por billetes y te digo cuáles.`)];
  const quedan = p.quedan.map(dicePieza).join(', ').replace(/ €/g, '\u00a0€');
  return [nota(`La saca son ${euros(debe)}. Los billetes grandes primero, para que te quede cambio.`), ...p.usa.map((q) => linea(dicePieza(q), '', q.valor * q.cuantas)),
    ...(p.vuelta ? [nota(`Justo no sale: das ${euros(debe + p.vuelta)} y te devuelven ${euros(p.vuelta)}.`)] : []),
    nota(p.queda ? `Te quedan ${euros(p.queda)}${quedan ? `: ${quedan}${p.vuelta ? ', y la vuelta' : ''}` : ''}.` : 'No te queda nada de lo contado.'), ...(cambio && p.queda < cambio ? [nota(`Es menos que el cambio que no se toca, ${euros(cambio)}.`, 'aviso')] : [])];
}
export function pintarDonde(x) {
  const p = x && porSitios(x.d, x.r), abiertos = new Set([...$('filasDonde').querySelectorAll('details[open]')].map((q) => q.dataset.id));
  $('donde').hidden = !p; if (!p) { olvidarDonde(); return; }
  $('resumenDonde').textContent = p.total == null ? 'Falta algún dato' : `Se supone que hay ${euros(p.total)} en total`;
  $('filasDonde').replaceChildren(...p.sitios.map((s) => {
    if (s.de.length === 1) return linea(s.texto, s.de[0].texto, s.importe);
    const d = el('details'), q = el('summary'); d.dataset.id = s.id; d.open = abiertos.has(s.id); q.append(linea(s.texto, `${s.de.length} apuntes`, s.importe)); d.append(q, ...s.de.map((y) => linea(y.texto, '', y.importe))); return d;
  }), linea('Todo junto', x.d.cambio?.importe ? 'Sin el cambio que no se toca' : '', p.total));
  const c = x.d.recuento.cuenta, j = juntarPiezas(c); $('piezasDonde').hidden = !j.piezas.length && !j.cuantos;
  $('filasPiezas').replaceChildren(...j.piezas.map((q) => linea(`${q.cuantas} de ${nombrePieza(q.pieza)}`, '', q.suma)), ...(j.cuantos ? [linea(j.cuantos === 1 ? 'Un montón' : `${j.cuantos} montones`, 'Sin decir de qué billetes', j.montones)] : []));
  const pagar = x.r.lineas.filter((q) => q.grupo === 'pagar'), debe = pagar.length && pagar.every((q) => q.normal != null) ? x.r.total('pagar', 'normal') : null;
  $('filasPagar').replaceChildren(...paraPagar(debe == null ? null : conQuePagar(c, debe), debe, x.d.cambio?.importe));
  const suyos = arqueos(x.v, x.d.saca?.pago), este = suyos.filter((a) => a.ciclo === suyos.at(-1)?.ciclo).slice(-8); $('cicloDonde').hidden = !este.length;
  $('filasCiclo').replaceChildren(...este.map((a) => linea(a.nombre, [`${corta(a.datos.cuando)} a las ${a.datos.cuando.slice(11, 16)}`, ...(a.datos.cuadra ?? []).map(diceCuadra)].join('. '), a.datos.importe)));
  const ya = pasadas(x.v, x.ls).slice(0, 12); $('pasadasDonde').hidden = !ya.length;
  $('filasPasadas').replaceChildren(...ya.map((s) => linea(s.saca ? `Saca del ${corta(s.saca)}` : 'Saca sin apuntar', dicePasada(s), s.importe)));
  copia = suyos.length ? relato(suyos.at(-1), { d: x.d, r: x.r, lecturas: x.ls }) : null; $('copiarArqueo').hidden = !copia;
  $('notaDonde').textContent = $('piezasDonde').hidden ? '' : `Como se contó el ${corta(x.d.recuento.cuando)}.`;
}
export function olvidarDonde() { copia = null; for (const i of LIMPIA) $(i).replaceChildren(); $('donde').hidden = true; for (const q of $('donde').querySelectorAll('details')) q.open = false; }
$('copiarArqueo').addEventListener('click', async () => {
  if (!copia) return; let t = 'Copiado. Pégalo en el chat que lleva las cuentas o en un mensaje';
  try { await navigator.clipboard.writeText(copia); } catch { t = 'No ha podido ser. Prueba otra vez'; }
  $('avisoDonde').textContent = t;
});
$('hacerArqueo').addEventListener('click', () => ir('arqueo')); $('llevarDinero').addEventListener('click', () => ir('mueve'));
