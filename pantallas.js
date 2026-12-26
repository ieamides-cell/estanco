// Las pantallas: Inicio, Dinero, Apuntar, Ventas y Más, y las que se abren desde los botones de Inicio.
// Cada apartado lleva en index.html, en «data-p», en qué pantalla va. Aquí no se calcula nada: solo se enseña una u otra.
const $ = (id) => document.getElementById(id);
const NOMBRE = { inicio: 'Inicio', dinero: 'Dinero', apuntar: 'Apuntar', ventas: 'Ventas', mas: 'Más', plan: 'Plan para llegar', hoy: 'Lo de hoy', avisos: 'Avisos' };
const DENTRO = ['plan', 'hoy', 'avisos']; // se abren desde Inicio y vuelven a Inicio
export const esPantalla = (p) => Object.hasOwn(NOMBRE, p);
const cual = () => $('principal').dataset.ve;

function ensena(p) {
  const m = $('principal'), cambia = m.dataset.ve !== p; m.dataset.ve = p;
  $('cabeza').hidden = p === 'inicio'; $('nombrePantalla').textContent = NOMBRE[p]; $('volver').hidden = !DENTRO.includes(p);
  for (const b of document.querySelectorAll('#barra button')) if (b.dataset.ir === (DENTRO.includes(p) ? 'inicio' : p)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  vacia(); if (cambia) scrollTo({ top: 0 });
}
const vacia = () => { const p = cual(); $('vacia').hidden = p === 'inicio' || [...$('principal').children].some((x) => x.dataset.p === p && !x.hidden); };

// El botón «atrás» del móvil vuelve a Inicio. Solo se añade un paso: así no hay que darle muchas veces para salir.
export function pantalla(p) {
  if (!esPantalla(p)) return false;
  if (cual() !== p) { const s = { pantalla: p }; if (history.state?.pantalla) history.replaceState(s, ''); else if (p !== 'inicio') history.pushState(s, ''); }
  ensena(p); return true;
}
// Enseña la pantalla donde está algo y lo pone a la vista.
export function traer(x, block = 'start') {
  const p = x?.closest('#principal > [data-p]')?.dataset.p; if (p) pantalla(p);
  x?.scrollIntoView({ block });
}

// Los botones grandes de Inicio dicen lo que hay detrás. Ningún importe.
export function pintarAccesos() {
  const plan = !$('plan').hidden, ojo = !$('margen').hidden, quedan = $('barraHoy').hidden ? 0 : $('barraHoy').max - $('barraHoy').value, n = $('avisos').hidden ? 0 : $('avisos').children.length;
  const b = $('accesoPlan'); b.hidden = $('camino').hidden && !plan && !ojo; b.dataset.ir = plan || ojo ? 'plan' : 'camino'; b.classList.toggle('ojo', $('margen').classList.contains('falta') && ojo);
  $('dicePlan').textContent = plan ? 'Plan para llegar' : ojo ? 'Ojo con un pago' : 'Día a día'; $('notaPlan').textContent = b.classList.contains('ojo') ? $('margen').classList.contains('antes') ? 'Un pago no llega' : 'Así no llegas' : ojo ? 'Va justo' : plan ? 'Paso a paso' : 'Hasta la saca';
  $('accesoHoy').hidden = $('hoy').hidden; $('notaHoy').textContent = quedan ? `Queda${quedan === 1 ? '' : 'n'} ${quedan} cosa${quedan === 1 ? '' : 's'}` : $('resumenHoy').textContent;
  $('accesoAvisos').hidden = $('hoy').hidden; $('accesoAvisos').classList.toggle('ojo', n > 0); $('diceAvisos').textContent = n ? `${n} aviso${n === 1 ? '' : 's'}` : 'Avisos'; $('notaAvisos').textContent = n ? 'Para mirar' : 'Ninguno';
  $('sinAvisos').hidden = n > 0;
  if (!$('segun').children.length && $('sin').textContent) $('masCifra').open = true; // sin cuenta, ahí se dice qué falta
  vacia();
}
export const alInicio = () => pantalla('inicio');

if ($('principal')?.dataset.ve) { // hay pruebas que cargan otras piezas sin la pantalla
  $('volver').addEventListener('click', alInicio);
  addEventListener('popstate', (e) => ensena(esPantalla(e.state?.pantalla) ? e.state.pantalla : 'inicio'));
  ensena('inicio');
}
