// Qué queda dentro de cada máquina, según el último listado «Stock actual». Solo enseña lo que hay: cuánto cargar lo decide quien carga.
import { euros, corta, larga, dia, sumarDias } from './dinero.js';
import { vigentes } from './archivos.js';
import { el, boton } from './apuntar.js';

const suma = (xs) => xs.reduce((s, x) => s + x, 0), POCOS = 2;
export const GRUPOS = [['nada', 'No queda'], ['pocos', 'Quedan uno o dos'], ['mas', 'El resto']];
// De cada máquina, sus productos en tres grupos, de menos a más. El mismo producto puede estar en dos canales: se junta.
export function dentro(lecturas) {
  return [...vigentes(lecturas).values()].filter((l) => l.tipo === 'existencias').map(({ datos: { maquina, dia: f, total, ps } }) => {
    const junto = new Map(); for (const [nombre, n, pvp, codigo] of ps) { const k = `${codigo}|${pvp}`, x = junto.get(k); if (x) x.n += n; else junto.set(k, { nombre, n, pvp }); }
    const xs = [...junto.values()].sort((a, b) => a.n - b.n || a.nombre.localeCompare(b.nombre)), paquetes = suma(xs.map((x) => x.n));
    return { maquina, dia: f, total, paquetes, nada: xs.filter((x) => x.n <= 0), pocos: xs.filter((x) => x.n > 0 && x.n <= POCOS), mas: xs.filter((x) => x.n > POCOS) };
  }).sort((a, b) => a.maquina.localeCompare(b.maquina));
}

const $ = (id) => document.getElementById(id);
let cual = null, ctx = null;
export function pintarMaquinas(x) {
  ctx = x; const s = $('maquinas'), sitio = $('filasMaquinas'), hay = x ? dentro(x.lecturas) : []; s.hidden = !hay.length; sitio.replaceChildren(); $('resumenMaquinas').textContent = ''; if (!hay.length) return;
  const faltan = suma(hay.map((m) => m.nada.length)), m = hay.find((y) => y.maquina === cual) ?? hay[0], nota = (t, clase = 'nota') => sitio.append(el('p', clase, t));
  $('resumenMaquinas').textContent = `${hay.map((y) => `${y.maquina}, ${y.paquetes}`).join(' · ')}${faltan ? ` · sin nada, ${faltan}` : ''}`;
  if (hay.length > 1) { const bs = el('div', 'botones'); for (const y of hay) { const b = boton(y.maquina, () => { cual = y.maquina; pintarMaquinas(ctx); [...$('filasMaquinas').querySelectorAll('button')].find((q) => q.textContent === cual)?.focus(); }, `corto${y === m ? ' puesto' : ''}`); b.setAttribute('aria-pressed', y === m); bs.append(b); } sitio.append(bs); }
  nota(`${m.maquina}, el ${larga(m.dia)}: ${m.paquetes} paquetes, ${euros(m.total)}.`);
  if (m.dia < sumarDias(dia(x.ahora), -1)) nota(`El listado es del ${corta(m.dia)}: desde entonces se ha vendido y puede que se haya cargado.`, 'aviso');
  for (const [k, t] of GRUPOS) {
    if (!m[k].length) continue; const ul = el('ul');
    for (const p of m[k]) { const li = el('li', k === 'nada' ? 'duda' : ''), a = el('div', 'linea'), n = el('div'); n.append(el('div', '', p.nombre), el('small', '', euros(p.pvp))); a.append(n, el('strong', '', String(p.n))); li.append(a); ul.append(li); }
    sitio.append(el('h3', '', t), ul);
  }
  nota('Es lo que dice la máquina, no un recuento. Aquí no se propone qué cargar.');
}
export function olvidarMaquinas() { cual = null; pintarMaquinas(null); }
