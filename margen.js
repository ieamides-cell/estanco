// El aviso con días de margen: si con lo previsto no se llega a la saca, o a un pago de antes, se dice desde el primer día.
// No hace otra cuenta: mira la de la saca, la del día a día y «¿Y si…?». Si se llega aunque se venda poco, no dice nada.
import { dia, corta, larga, euros, sumarDias, diasEntre } from './dinero.js';
import { calcular } from './saca.js';
import { camino, loQueSePrueba, probar } from './camino.js';
import { el, boton } from './apuntar.js';

// Los días de antes de la saca en que hay que pagar y puede no llegar. `normal`: lo que falta con lo previsto; si es menos de cero, solo falla vendiendo poco.
export const losApuros = (c) => c.filas.filter((x) => x.apuro).map((x) => ({ dia: x.dia, que: x.sale.map((y) => y.texto), importe: x.tSale.normal, normal: -x.pronto.normal, poco: -x.pronto.poco }));
// Con un cambio, ¿algún día se queda peor que antes?
const empeora = (k, c) => { const antes = new Map(losApuros(c).map((x) => [x.dia, x])), falta = (n) => Math.max(0, n); return losApuros(k).some((x) => { const y = antes.get(x.dia); return !y || falta(x.normal) > falta(y.normal) || falta(x.poco) > falta(y.poco); }); };
const juntos = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

// null: no hay nada que avisar, falta algún dato o ya es el día de pagar (entonces manda el arqueo).
export function margen(d, r, apuntes = [], preve = () => null) {
  const c = camino(d, r), hoy = dia(d.ahora); if (!c || r.pago <= hoy) return null;
  // Manda el primero que falla con lo previsto; si no hay, el primero que falla vendiendo poco. Se dicen todos.
  const apuros = losApuros(c), apuro = apuros.find((x) => x.normal > 0) ?? apuros[0] ?? null;
  if (r.poco <= 0 && r.normal <= 0 && !apuro) return null;
  const vispera = sumarDias(r.pago, -1), nombre = new Map(loQueSePrueba(d, r).maquinas.map((m) => [m.maquina, m.maquina]));
  for (const h of d.huchas ?? []) if (h.junto && nombre.has(h.maquina)) nombre.set(h.maquina, 'las máquinas');
  // La misma cuenta, recogiendo la víspera: cuanto más tarde se recoge, más ventas entran. Si así falla otro pago, no se propone.
  const con = (ms) => { const p = probar(d, { recoge: Object.fromEntries(ms.map((m) => [m, vispera])) }, preve), s = calcular(p.d, apuntes), k = camino(p.d, s); return k && !empeora(k, c) ? { normal: s.normal, poco: s.poco } : null; };
  const mejoran = [...nombre.keys()].filter((m) => { const s = con([m]); return s && s.normal < r.normal; }), s = mejoran.length ? con(mejoran) : null;
  return { nivel: r.normal > 0 || apuro?.normal > 0 ? 'falta' : 'justo', dias: diasEntre(hoy, r.pago), pago: r.pago, normal: r.normal, poco: r.poco, apuro, apuros, vispera,
    maquinas: [...nombre.keys()].filter((m) => r.pesan.includes(m)).map((m) => nombre.get(m)), mejor: s && { cuales: mejoran, maquinas: mejoran.map((m) => nombre.get(m)), ...s } };
}

export function diceMargen(m) {
  if (!m) return null;
  const cuando = m.dias === 1 ? 'Es mañana' : `Quedan ${m.dias} días`, el_ = `el ${larga(m.pago)}`, xs = [], saca = m.normal > 0 || m.poco > 0;
  const pagos = m.apuros.length > 1 ? [...m.apuros.filter((a) => a.normal > 0), ...m.apuros.filter((a) => a.normal <= 0)] : m.apuros, primero = m.normal <= 0 && m.apuro?.normal > 0;
  const deAntes = () => { for (const a of pagos) {
    const falta = a.normal > 0 ? `faltarán ${euros(a.normal)}` : `si se vende poco, faltarán ${euros(a.poco)}`;
    xs.push(`${saca && !primero ? 'Antes, el' : 'El'} ${larga(a.dia)} hay que pagar ${euros(a.importe)} (${juntos(a.que)}) y, antes de vender nada ese día, ${falta}.`);
  } };
  if (primero) deAntes(); // lo que falla con lo previsto va delante
  if (m.normal > 0) xs.push(`${cuando}. Con las ventas previstas, ${el_} faltarán ${euros(m.normal)}${m.poco > m.normal ? `. Si se vende poco, ${euros(m.poco)}` : ''}.`);
  else if (saca) xs.push(`${cuando}. Con las ventas previstas llegas a la saca, pero si se vende poco, ${el_} faltarán ${euros(m.poco)}.`);
  if (!primero) deAntes();
  if (saca && m.maquinas.length) xs.push(`Ya cuento con recoger ${juntos(m.maquinas)} antes de pagar.`);
  if (saca && m.mejor) {
    const { maquinas, normal, poco } = m.mejor, si = `Si recoges ${juntos(maquinas)} el ${larga(m.vispera)}, `;
    xs.push(si + (normal > 0 ? `faltarán ${euros(normal)}.` : poco > 0 ? `llegas con lo previsto; vendiendo poco, faltarán ${euros(poco)}.` : 'llegas aunque se venda poco.'));
  }
  if ((m.mejor?.normal ?? m.normal) > 0) xs.push(`El resto hay que tenerlo antes del ${corta(m.pago)}.`);
  return { titulo: m.normal > 0 ? 'Ojo: así no llegas a la saca' : primero ? 'Ojo: así no llegas a un pago de antes de la saca' : saca ? 'La saca va justa' : 'Ojo con un pago de antes de la saca', frases: xs };
}

export function pintarMargen(x, ver) {
  const s = document.getElementById('margen'), m = x && margen(x.d, x.r, x.apuntes, x.preve), t = diceMargen(m);
  s.hidden = !t; s.classList.toggle('falta', m?.nivel === 'falta'); s.classList.toggle('antes', Boolean(m) && m.normal <= 0 && m.apuro?.normal > 0);
  document.getElementById('filasMargen').replaceChildren(...(t ? [el('h2', '', t.titulo), ...t.frases.map((f) => el('p', '', f)), boton('Probar un cambio', ver)] : []));
}
