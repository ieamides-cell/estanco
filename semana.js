// Cómo van las ventas: los días ya acabados de esta semana contra los mismos de la anterior. Solo ventas de verdad, ninguna prevista.
import { sumarDias } from './dinero.js';

const semana = (f) => new Date(`${f}T12:00Z`).getUTCDay(), suma = (xs, k) => xs.reduce((s, x) => s + x[k], 0);
// `ventas`: Map(día -> importe), solo de días completos. El lunes todavía no hay nada de esta semana: se mira la que acaba de pasar.
export function dosSemanas(ventas, hoy) {
  const lunes = sumarDias(hoy, -((semana(hoy) + 6) % 7)), desde = lunes === hoy ? sumarDias(lunes, -7) : lunes;
  const filas = Array.from({ length: 7 }, (_, i) => sumarDias(desde, i)).map((f) => ({ dia: f, ahora: f < hoy ? ventas.get(f) ?? null : null, antes: ventas.get(sumarDias(f, -7)) ?? null }));
  // Solo se comparan los días que están en las dos semanas: si no, un archivo que falta parecería una bajada.
  const van = filas.filter((x) => x.ahora !== null && x.antes !== null), ahora = suma(van, 'ahora'), antes = suma(van, 'antes');
  const recientes = [...ventas].filter(([f]) => f < hoy && f >= sumarDias(hoy, -90)), mejor = recientes.length >= 7 ? recientes.reduce((a, x) => (x[1] > a[1] ? x : a)) : null;
  return { desde, pasada: lunes === hoy, filas, dias: van.length, ahora, antes, total: suma(filas.filter((x) => x.ahora !== null), 'ahora'), cambia: antes ? Math.round((ahora / antes - 1) * 100) : null, mejor: mejor && { dia: mejor[0], importe: mejor[1] } };
}
