// Qué ha cambiado en las previsiones entre los dos últimos Excel leídos, o entre las dos últimas veces que se leyó el libro de 2027, y cuánto mueve lo que falta para la saca.
import { el } from './apuntar.js';
import { euros, larga, dia, sumarDias } from './dinero.js';
import { juntarTodo } from './actuales.js';
import { calcular } from './saca.js';

const $ = (id) => document.getElementById(id), plano = (t) => (t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const CASO = { '': 'normal', normal: 'normal', central: 'normal', flojo: 'poco', floja: 'poco', poco: 'poco', prudente: 'poco' };
// Las dos últimas, por la fecha en que se dieron por buenas y, el mismo día, por la hora.
const dos = (lecturas) => [...new Map(lecturas.filter((l) => l.tipo === 'actuales').map((l) => [l.id, l])).values()].sort((a, b) => a.cuando.localeCompare(b.cuando) || a.leido.localeCompare(b.leido)).slice(-2);
const previsiones = (l) => {
  const m = new Map();
  for (const f of l.datos.filas) { const c = CASO[plano(f.caso)]; if (f.clave !== 'prevision' || f.estado === 'por confirmar' || !f.dia || !c || f.importe == null) continue; const k = `${f.dia}|${plano(f.donde)}|${f.hora ?? ''}`; if (!m.has(k)) m.set(k, { dia: f.dia, donde: f.donde }); m.get(k)[c] = f.importe; }
  return m;
};

// Solo los días que están en los dos: que un día pase o que se añada otro no es cambiar de idea.
export function cambiosMotor(lecturas, hoy) {
  const [a, b] = dos(lecturas); if (!b) return null;
  const A = previsiones(a), xs = [...previsiones(b)].filter(([k, x]) => x.dia >= hoy && A.has(k) && (A.get(k).normal !== x.normal || A.get(k).poco !== x.poco)).map(([k, x]) => ({ ...x, antes: A.get(k) }));
  return { leido: b.leido, cambios: xs.sort((x, y) => x.dia.localeCompare(y.dia) || x.donde.localeCompare(y.donde)) };
}
// Lo que falta ahora menos lo que faltaría con las previsiones de antes, dejando igual todo lo demás.
export function efectoMotor(base, lecturas, v, ahora, apuntes, r) {
  const [a, b] = dos(lecturas); if (!b || r.incompleta.length) return null;
  const deAntes = previsiones(a), clave = (f) => `${f.dia}|${plano(f.donde)}|${f.hora ?? ''}`, filas = b.datos.filas.map((f) => { const y = f.clave === 'prevision' && deAntes.get(clave(f))?.[CASO[plano(f.caso)]]; return typeof y === 'number' ? { ...f, importe: y } : f; });
  const x = calcular(juntarTodo(base, lecturas.map((l) => (l.id === b.id ? { ...l, datos: { ...l.datos, filas } } : l)), v, ahora), apuntes);
  return x.incompleta.length ? null : r.normal - x.normal;
}
export const diceMotor = (n) => (n === null ? '' : !n ? 'lo que falta para la saca no cambia' : `para la saca ${n > 0 ? 'faltan' : 'hacen falta'} ${euros(Math.abs(n))} ${n > 0 ? 'más' : 'menos'}`);

// Se enseña el día que llega y el siguiente. Devuelve la frase para el parte.
export function pintarMotor(x) {
  const m = x && cambiosMotor(x.lecturas, x.hoy), vale = m?.cambios.length && dia(m.leido) >= sumarDias(x.hoy, -1);
  $('motor').hidden = !vale; if (!vale) { olvidarMotor(); return null; }
  const n = efectoMotor(x.base, x.lecturas, x.v, x.ahora, x.apuntes, x.r), dice = diceMotor(n);
  $('resumenMotor').textContent = dice ? `${dice[0].toUpperCase()}${dice.slice(1)}` : '';
  $('filasMotor').replaceChildren(...m.cambios.map((c) => {
    const d = c.normal - c.antes.normal, f = el('div', 'linea'), t = el('div', '', `${larga(c.dia)}, ${c.donde}`);
    t.append(el('small', '', `Antes ${euros(c.antes.normal)}, ahora ${euros(c.normal)}${c.antes.poco !== c.poco ? `. Si se vende poco, antes ${euros(c.antes.poco)} y ahora ${euros(c.poco)}` : ''}`));
    f.append(t, el('span', 'cuanto', `${d > 0 ? '+' : ''}${euros(d)}`)); return f;
  }));
  return `${m.cambios.length === 1 ? 'Ha cambiado una previsión' : `Han cambiado ${m.cambios.length} previsiones`}${dice ? `: ${dice}` : ''}.`;
}
export function olvidarMotor() { for (const i of ['resumenMotor', 'filasMotor']) $(i).replaceChildren(); $('motor').hidden = true; }
