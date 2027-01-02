// Previsión de ventas con los datos propios: la media de los cuatro últimos días iguales. Es «media, no motor».
// Sin pantalla. Un día solo sirve si se sabe entero: lo que falta no es un cero.
import { dia, sumarDias } from './dinero.js';
import { vigentes, turnoDe } from './archivos.js';
import { festivo } from './mano.js';

export const CUANTOS = 4, SEMANAS = 8;
// Antes de poder usarla en la cuenta hay que haberla comparado al menos estos días con la previsión del motor (5 EXCEL, 22/12/2026).
export const MINIMO = 6;
const semana = (f) => new Date(`${f}T12:00Z`).getUTCDay(), suma = (xs) => xs.reduce((a, b) => a + b, 0);
export const claveAparte = (de, f) => `aparta|${de}|${f}`;

// Lo vendido cada día en la tienda: Map(día -> importe) y los días que no sirven, con el motivo.
export function ventasTienda(lecturas, ajustes) {
  const v = [...vigentes(lecturas).values()], de = (t) => v.filter((l) => l.tipo === t).map((l) => l.datos), por = Map.groupBy(de('cierre'), (c) => dia(c.desde)), bien = new Map(), mal = new Map();
  for (const [f, cierres] of por) {
    const vendido = suma(cierres.map((c) => c.efectivo + c.tarjeta - suma(c.otros.map((o) => o.importe)))), hechos = cierres.map((c) => turnoDe(c.desde, c.hasta, ajustes.turnos));
    const entero = hechos.includes('día') || ajustes.turnos.every((t) => hechos.includes(t.nombre)), prod = de('productos').find((p) => p.desde === f && p.hasta === f);
    // Las ventas por producto traen también lo que va a cuenta de cliente (caja 0). Quitado eso, tienen que ser los cierres.
    const sobra = prod ? prod.total - suma(de('caja0').filter((c) => dia(c.desde) === f).map((c) => c.importe)) - vendido : null;
    const orden=[...cierres].sort((a,b)=>a.desde.localeCompare(b.desde));
    if(orden.some((c,i)=>i>0&&c.desde<orden[i-1].hasta))mal.set(f,'hay cierres solapados');
    else if (!Number.isSafeInteger(vendido) || vendido<0 || (sobra!=null&&sobra<0)) mal.set(f,'revisar las ventas frente a los cierres');
    else if (sobra > 0) mal.set(f, 'falta algún cierre');
    else if (entero) bien.set(f, vendido);
    else mal.set(f, sobra === null ? 'falta algún cierre' : 'se abrió medio día');
  }
  for (const p of de('productos')) if (p.desde === p.hasta && !por.has(p.desde)) mal.set(p.desde, 'faltan los cierres');
  return { bien, mal };
}

// Lo mismo en las máquinas, solo lo que entra en la hucha. Vale el día que ya había acabado al sacar el informe.
export function ventasMaquinas(lecturas) {
  const maquinas = {}, dias = new Map();
  for (const l of [...vigentes(lecturas).values()].filter((x) => x.tipo === 'ventas' && x.datos.completo===true && dia(x.cuando)>x.datos.hasta).sort((a, b) => a.cuando.localeCompare(b.cuando))) {
    for (let f = l.datos.desde; f <= l.datos.hasta && f < dia(l.cuando); f = sumarDias(f, 1)) dias.set(f, l.datos.por);
  }
  const nombres = new Set([...dias.values()].flatMap((por) => Object.keys(por).map((k) => k.split('|')[0])));
  for (const n of nombres) {
    const todos = [...dias].sort().map(([f, por]) => [f, por[`${n}|${f}|efectivo`]]), primera = todos.find(([, x]) => x)?.[0];
    maquinas[n] = new Map(todos.filter(([f]) => primera && f >= primera).map(([f, x]) => [f, x ?? 0]));
  }
  return maquinas;
}

// El 24 y el 31 de diciembre son jornadas especiales de tienda (S16).
// Para las máquinas se mantiene su calendario propio.
const especial = f => ['12-24','12-31'].includes(f.slice(5));
// Los cuatro últimos días iguales anteriores a `antes`, sin festivos ni apartados. Con menos de cuatro no hay previsión.
export function mediaDe(ventas, cual, antes, fuera = especial) {
  const dias = [];
  let f = sumarDias(antes, -1); while (semana(f) !== cual) f = sumarDias(f, -1);
  for (let k = 0; k < SEMANAS && dias.length < CUANTOS; k += 1, f = sumarDias(f, -7)) if (ventas.has(f) && !festivo(f) && !fuera(f)) dias.push({ dia: f, importe: ventas.get(f) });
  const xs = dias.map((d) => d.importe);
  return { dias, ...(dias.length < CUANTOS ? { faltan: CUANTOS - dias.length } : { normal: Math.round(suma(xs) / xs.length), poco: Math.min(...xs) }) };
}

// Cómo habría ido en los últimos días, usando para cada uno solo lo que se sabía antes.
export function acierto(ventas, hoy, fuera = especial, atras = 28) {
  const dias = [];
  for (let f = sumarDias(hoy, -atras); f < hoy; f = sumarDias(f, 1)) {
    if (!ventas.has(f) || festivo(f) || fuera(f)) continue;
    const m = mediaDe(ventas, semana(f), f, fuera); if (m.normal != null) dias.push({ dia: f, real: ventas.get(f), normal: m.normal, poco: m.poco });
  }
  if (!dias.length) return null;
  const real = suma(dias.map((d) => d.real)), normal = suma(dias.map((d) => d.normal));
  return { dias, cuantos: dias.length, real, normal, poco: suma(dias.map((d) => d.poco)), fallo: Math.round(suma(dias.map((d) => Math.abs(d.normal - d.real))) / dias.length), peor: dias.filter((d) => d.real < d.poco).length };
}

// La media al lado del motor: lo que habría dicho cada uno y lo que se vendió. `puestas`: Map(día -> previsión del motor, puesta a mano a tiempo).
export function comparar(ventas, puestas, fuera = especial) {
  const dias = [...puestas].filter(([f]) => ventas.has(f) && !festivo(f) && !fuera(f)).map(([f, motor]) => ({ dia: f, real: ventas.get(f), motor, media: mediaDe(ventas, semana(f), f, fuera).normal })).filter((d) => d.media != null).sort((a, b) => a.dia.localeCompare(b.dia));
  const t = (k) => suma(dias.map((d) => d[k])), falla = (k) => (dias.length ? Math.round(suma(dias.map((d) => Math.abs(d[k] - d.real))) / dias.length) : 0);
  return { dias, cuantos: dias.length, vale: dias.length >= MINIMO, real: t('real'), motor: t('motor'), media: t('media'), falloMotor: falla('motor'), falloMedia: falla('media') };
}

// La semana que queda al aceptar la media: solo los días que la tienen. Lo demás se queda como estaba.
export const aceptar = (de, antes = {}) => ({ ...antes, ...Object.fromEntries(Object.entries(de.semana).filter(([, m]) => m.normal != null).map(([i, m]) => [i, { normal: m.normal, poco: m.poco, origen: 'media' }])) });

// La tabla entera: para la tienda y cada máquina, los siete días de la semana.
export function tabla(lecturas, ajustes, hoy, fuera = () => false, puestas = () => new Map()) {
  const { bien, mal } = ventasTienda(lecturas, ajustes), de = { tienda: bien, ...ventasMaquinas(lecturas) };
  return Object.fromEntries(Object.entries(de).filter(([, v]) => v.size).map(([q, v]) => {
    const no = (f) => (q === 'tienda' && especial(f)) || fuera(q, f), cuales = [1, 2, 3, 4, 5, 6, 0].filter((i) => q !== 'tienda' || !(ajustes.cerrado ?? []).includes(i));
    return [q, { semana: Object.fromEntries(cuales.map((i) => [i, mediaDe(v, i, hoy, no)])), orden: cuales, acierto: acierto(v, hoy, no), compara: comparar(v, puestas(q), no), ...(q === 'tienda' ? { mal } : {}) }];
  }));
}
