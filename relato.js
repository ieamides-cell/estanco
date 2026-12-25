// Un arqueo o un corte cero contado en un texto, para pegarlo en otro sitio sin dictarlo. Sin pantalla.
// Cada cifra dice si está contada o calculada. Lo que falta se dice: no es un cero.
import { euros, corta, larga } from './dinero.js';
import { SITIOS } from './saca.js';
import { verCorte, contadoTarde } from './corte.js';
import { juntarPiezas, nombrePieza, diceCuadra, cuentaFinal } from './arqueo.js';

const cuando = (t) => `${larga(t)}/${t.slice(0, 4)} a las ${t.slice(11, 16)}`;
const dinero = (n) => (n == null ? 'falta' : euros(n));
const fila = (x) => `- ${x.texto}: ${x.importe == null && x.estado?.startsWith('falta') ? x.estado : `${dinero(x.importe)}${x.estado && x.estado !== 'contado' ? ` (${x.estado})` : ''}`}`;

// Qué cajas y qué recogidas estaban dentro de lo contado.
function dentro(x, turnos) {
  const xs = [], nombre = (i) => turnos[i]?.nombre ?? '?';
  if (x.sinAyer) xs.push(`No está dentro la caja del ${corta(x.sinAyer)}`);
  else if (x.cerrados != null) {
    if (x.cerrados) xs.push(`Dentro están las cajas de ese día ya cerradas: ${turnos.slice(0, x.cerrados).map((t) => t.nombre).join(' y ')}`);
    if (x.abierta) xs.push(`Dentro está la caja del turno de ${nombre(x.cerrados)}, sin cerrar. Strator marcaba ${dinero(x.vendido)}`);
    if (!x.cerrados && !x.abierta) xs.push('No hay dentro ninguna caja de ese día. Las de los días anteriores, sí');
  }
  for (const [m, y] of Object.entries(x.maquinas ?? {})) xs.push(`Lo recogido de ${m} ${y === 'si' ? 'está dentro' : 'va aparte, no está dentro'}`);
  return xs;
}
function billetes(cuenta) {
  const j = juntarPiezas(cuenta), xs = j.piezas.map((q) => `${q.cuantas} de ${nombrePieza(q.pieza)}`);
  if (j.cuantos) xs.push(`${j.cuantos === 1 ? 'un montón' : `${j.cuantos} montones`} sin decir de qué billetes, ${euros(j.montones)}`);
  return xs.length ? [`Billetes y monedas: ${xs.join('; ')}`] : [];
}
// `a`: uno de `arqueos()`. `ultimo`: si es el último, se dice también cómo queda la saca que toca.
export function relato(a, { d, r, lecturas = [], ultimo = true }) {
  const x = a.datos, t = [`ESTANCO · ${a.nombre}`, `Contado el ${cuando(x.cuando)}${a.quien ? `. Lo apuntó ${a.quien}` : ''}`];
  if (a.varios) t.push('OJO: este arqueo está puesto dos veces con datos distintos y falta decir cuál vale');
  if (a.tipo === 'corte') {
    const c = verCorte(x, lecturas); if (x.pagada) t.push(`Saca pagada el ${cuando(x.pagada)}`); const tarde = contadoTarde(x); if (tarde) t.push(tarde);
    t.push('', 'DINERO, SIN EL CAMBIO', ...c.libre.map(fila), `Suma: ${dinero(c.totalLibre)}`, '', 'CAMBIO', ...c.cambio.map(fila), `Suma: ${dinero(c.totalCambio)}`, '', 'TABACO, A PRECIO DE VENTA (no es dinero)', ...c.tabaco.map(fila), `Suma: ${dinero(c.totalTabaco)}`);
  } else {
    t.push('', 'EFECTIVO CONTADO'); if (x.sitios) t.push(...Object.entries(SITIOS).map(([k, texto]) => fila({ texto, importe: x.sitios[k] ?? null })));
    t.push(`Suma: ${dinero(x.importe)}`);
    const mas = [...(x.huchas ?? []).map((h) => ({ texto: h.junto ? h.maquina : `Dentro de ${h.maquina}`, importe: h.importe })), ...(x.bancos ?? [])];
    if (mas.length) t.push('', 'ADEMÁS, SIN SUMAR ARRIBA', ...mas.map((y) => fila({ ...y, estado: '' })));
  }
  const que = [...dentro(x, d.ajustes?.turnos ?? []), ...billetes(x.cuenta)]; if (que.length) t.push('', 'QUÉ SE HA CONTADO', ...que.map((y) => `- ${y}`));
  if (x.cuadra?.length) t.push('', 'CONTRA LO QUE TENÍA QUE HABER, CALCULADO', ...x.cuadra.map((y) => `- ${diceCuadra(y)}`));
  if (ultimo && d.saca) {
    const f = cuentaFinal(d, r); t.push('', `PARA LA SACA DEL ${corta(d.saca.pago)}, CALCULADO EL ${corta(d.ahora)} A LAS ${d.ahora.slice(11, 16)}`);
    if (!f) t.push(`- No se puede saber todavía. Falta: ${r.incompleta.join('; ')}`);
    else t.push(`- Hay que pagar ${euros(f.total)}`, ...(f.antes ? [`- Otros pagos antes de la saca: ${euros(f.antes)}`] : []), `- Hay ${euros(f.hay)}, con bancos y máquinas`, `- Se espera vender ${euros(f.espera)}, o ${euros(f.espera2)} si se vende poco (previsto)`, `- ${como(f.normal)}. Si se vende poco, ${como(f.poco).toLowerCase()}`);
  }
  return t.join('\n');
}
const como = (n) => (n > 0 ? `Faltan ${euros(n)}` : n < 0 ? `Sobran ${euros(-n)}` : 'Está justo');
