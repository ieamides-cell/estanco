// El dinero día a día hasta la saca, probar un cambio sin guardarlo y las diferencias de caja. Sin pantalla: entran datos y salen filas.
// No hace otra cuenta: reparte por días las líneas de `calcular`. El último día da siempre la misma falta.
import { juntar } from './saca.js';
import { dia, sumarDias, corta } from './dinero.js';

const sin = (r) => r.incompleta.length > 0;
// Recogidas que todavía no se han hecho y llegan antes de pagar.
const planes = (d) => (d.recogidas ?? []).filter((r) => r.importe == null && r.cuando >= d.ahora && r.cuando < d.saca.pago);

// null si a la cuenta le falta algún dato.
export function camino(d, r) {
  if (!d.saca || sin(r)) return null;
  const hoy = dia(d.ahora), { pago } = r, dias = new Map(), van = planes(d), partes = (g) => r.lineas.filter((l) => l.grupo === g);
  for (let f = hoy; f <= pago; f = sumarDias(f, 1)) dias.set(f, { dia: f, entra: [], sale: [] });
  const en = (f) => dias.get(f < hoy ? hoy : f > pago ? pago : f), uno = (texto, x) => ({ texto, normal: x.normal, poco: x.poco ?? x.normal });
  // Lo de una máquina no está en la mano hasta que se recoge. Lo vendido el mismo día de la recogida no se cuenta (S3).
  const recogida = (m, desde) => van.filter((x) => x.maquina === m && dia(x.cuando) > desde).map((x) => dia(x.cuando)).sort()[0];
  const huchas = partes('hay').flatMap((l) => (l.partes ?? []).filter((p) => p.maquina)), deMaquina = new Map();
  const suma = (m, f, x) => { const k = `${m}|${f ?? ''}`, y = deMaquina.get(k) ?? { m, f, junto: x.junto, normal: 0, poco: 0 }; y.normal += x.normal ?? 0; y.poco += x.poco ?? x.normal ?? 0; deMaquina.set(k, y); };
  for (const h of huchas) suma(h.maquina, recogida(h.maquina, ''), h);
  for (const p of partes('espera').flatMap((l) => l.partes)) {
    if (p.maquina) suma(p.maquina, recogida(p.maquina, p.dia), p);
    else en(p.dia).entra.push(uno(`Ventas previstas, ${p.texto}`, p));
  }
  for (const x of deMaquina.values()) en(x.f ?? pago).entra.push(uno(x.f ? `Recogida de ${x.m}` : x.junto ? `${x.m}, sin día de recogida` : `Hucha de ${x.m}, sin día de recogida`, x));
  // El importe se inmoviliza hoy a efectos de disponibilidad prevista.
  for (const l of partes('antes')) {
    if(l.reserva) en(hoy).sale.push({...uno(`Reserva sin fecha de pago · ${l.texto}`,l),reserva:true});
    else en(l.dia).sale.push(uno(l.dia < hoy ? `${l.texto}, venció el ${corta(l.dia)}` : l.texto, l));
  }
  for (const l of partes('pagar')) en(pago).sale.push(uno(l.texto, l));

  const total = (xs, k) => xs.reduce((s, x) => s + x[k], 0), dentro = (k) => total(huchas.map((h) => uno('', h)), k);
  const inicio = { normal: r.total('hay', 'normal') - dentro('normal'), poco: r.total('hay', 'poco') - dentro('poco') };
  let va = inicio;
  const filas = [...dias.values()].map((x) => {
    const [e, s] = [x.entra, x.sale].map((xs) => ({ normal: total(xs, 'normal'), poco: total(xs, 'poco') }));
    // Un recibo se cobra por la mañana, antes de vender: si entonces no llega, se dice aunque por la noche salga bien.
    const pronto = { normal: va.normal - s.normal, poco: va.poco - s.poco };
    va = { normal: pronto.normal + e.normal, poco: pronto.poco + e.poco };
    return { ...x, tEntra: e, tSale: s, queda: va, pronto, saca: x.dia === pago, apuro: x.dia !== pago && s.normal > 0 && pronto.poco < 0 };
  });
  const antes = filas.filter((x) => !x.saca), justo = antes.reduce((a, x) => (!a || x.queda.normal < a.queda.normal ? x : a), null);
  return { inicio, filas, justo: justo && justo.queda.normal < inicio.normal ? justo.dia : null };
}

// ---- ¿Y si…? Devuelve otros datos con los cambios puestos. Los de verdad no se tocan.
export const clavePago = (p) => `${p.texto}|${p.importe}|${p.vence}`;
// Lo cobra el banco por su cuenta: domiciliado, recibo del banco completado a mano (`recibo`) o apuntado que es una de esas facturas (`cargo`). Aplazarlo aquí no para el cobro: no se prueba.
export const cobraElBanco = (p) => Boolean(p.domiciliado || p.recibo || p.cargo);
// Y los que tienen el importe justo de un recibo o de un apuntado que se ha unido a una factura: no se sabe cuál de ellos cobra el banco, así que no se prueba con ninguno, estén en el orden que estén. De una factura puesta aparte no: ya se sabe que es otra cosa, y si se duda se marca `cargo`.
// `recibosDelBanco`: los importes de los recibos que el banco tiene pendientes, también los que se están preguntando y por eso no salen en los pagos.
export function losDelBanco(d) { const xs = (d.pagos ?? []).filter((p) => !p.pagado), son = new Set([...(d.recibosDelBanco ?? []), ...xs.filter((p) => p.recibo || p.cargo).map((p) => p.importe)].filter((i) => i != null)); return new Set(xs.filter((p) => cobraElBanco(p) || son.has(p.importe))); }
// Lo que se puede probar: pagos que restan antes de la saca, máquinas con dinero dentro y hasta cuánto puede bajar la saca.
export function loQueSePrueba(d, r) {
  if (!d.saca || sin(r)) return null;
  const hoy = dia(d.ahora), dias = []; for (let f = hoy; f < r.pago; f = sumarDias(f, 1)) dias.push(f);
  const van = planes(d), banco = losDelBanco(d), con = new Set(r.segun.flatMap((s) => s.con));
  return { dias, pago: r.pago, tope: d.saca.oficial?.importe ?? Math.max(0, ...d.saca.lineas.map((l) => l.importe ?? 0)),
    maquinas: [...con].sort().map((m) => ({ maquina: m, dia: van.filter((x) => x.maquina === m).map((x) => dia(x.cuando)).sort().at(-1) ?? null })),
    pagos: (d.pagos ?? []).filter((p) => !p.pagado && p.con !== 'aparte' && p.vence && p.importe != null && dia(p.vence) <= r.pago && !banco.has(p)).map((p) => ({ clave: clavePago(p), texto: p.texto, importe: p.importe, vence: dia(p.vence) })) };
}
// `menos`: cuánto menos se pide. `entra` y `sale`: otro dinero, hoy. `recoge`: { máquina: día | 'no' }. `aplaza`: { clave del pago: día | 'despues' }.
// `preve(maquina, dia)`: la previsión de aquí, si la hay. Sin ella no se inventa: cuenta cero y se dice en `faltan`.
export function probar(d, { menos = 0, entra = 0, sale = 0, recoge = {}, aplaza = {} }, preve = () => null) {
  const x = structuredClone(d), faltan = new Set();
  if (menos) { const s = x.saca.oficial ?? x.saca.lineas.reduce((a, l) => ((l.importe ?? 0) > (a.importe ?? 0) ? l : a)); s.importe -= Math.min(menos, s.importe); }
  if (entra) (x.entradas ??= []).push({ cuando: `${d.ahora}:59`, texto: 'De la prueba', importe: entra, estado: 'prueba', en: 'caja' });
  const banco = losDelBanco(x);
  for (const p of x.pagos ?? []) { const f = !p.pagado && !banco.has(p) && aplaza[clavePago(p)]; if (f) p.vence = f === 'despues' ? sumarDias(d.saca.pago > dia(d.ahora) ? d.saca.pago : dia(d.ahora), 1) : f; }
  if (sale) (x.pagos ??= []).push({ texto: 'De la prueba', importe: sale, vence: dia(d.ahora), con: 'cuenta' });
  for (const [m, f] of Object.entries(recoge)) {
    if (!f) continue;
    x.recogidas = (x.recogidas ?? []).filter((r) => !(r.maquina === m && r.importe == null && r.cuando >= d.ahora));
    if (f === 'no') { x.huchas = (x.huchas ?? []).filter((h) => h.maquina !== m); continue; }
    x.recogidas.push({ maquina: m, cuando: `${f}T23:59`, importe: null });
    const prev = x.prevision ??= { origen: 'puesta a mano', hecha: dia(d.ahora), tienda: [], maquinas: [] };
    prev.maquinas ??= [];
    const medida = [(x.huchas ?? []).find((h) => h.maquina === m)?.cuando ?? d.ahora, ...x.recogidas.filter((r) => r.maquina === m && r.importe != null).map((r) => r.cuando)].sort().at(-1);
    for (let q = sumarDias(dia(medida), 1); q < f; q = sumarDias(q, 1)) {
      if (prev.maquinas.some((p) => p.maquina === m && p.dia === q)) continue;
      const p = prev.otras?.find((o) => o.maquina === m && o.dia === q) ?? preve(m, q); if (!p || p.cerrado) faltan.add(m);
      prev.maquinas.push({ normal: 0, poco: 0, ...(p && !p.cerrado ? p : {}), maquina: m, dia: q });
    }
  }
  return { d: x, faltan: [...faltan] };
}

// Cuántas de las últimas cajas seguidas cuadran al euro.
export const racha = (difs) => { const i = difs.findIndex((x) => Math.abs(x.dif) > 100); return i < 0 ? difs.length : i; };
// ---- Diferencias de caja: lo contado contra lo que dice el cierre de Strator, turno a turno. Lo más reciente, primero.
export function diferencias(d, apuntes) {
  const T = d.ajustes.turnos.map((t) => t.nombre), filas = [], quienes = (cs) => [...new Set(cs.flatMap((c) => c.apuntes.map((a) => a.quien)))].join(' y ');
  const pon = (f, turno, cs, cierre) => { const contado = cs.reduce((s, c) => s + c.importe, 0); filas.push({ dia: f, turno, contado, cierre, dif: contado - cierre, quien: quienes(cs), bizum: d.bizum?.[f] ?? 0 }); };
  for (const [f, suyos] of Map.groupBy([...juntar(apuntes)].filter(([, c]) => c.importe !== null), ([k]) => k.split('|')[0])) {
    const c = new Map(suyos.map(([k, x]) => [k.split('|')[1], x])), de = (t) => (d.turnos ?? []).find((x) => x.dia === f && x.turno === t), entera = de('día');
    // Con un solo cierre para todo el día hace falta haber contado todos los turnos.
    if (entera) { if (entera.efectivo != null && T.every((t) => c.has(t))) pon(f, 'todo el día', T.map((t) => c.get(t)), entera.efectivo); continue; }
    for (const t of T) if (c.has(t) && de(t)?.efectivo != null) pon(f, t, [c.get(t)], de(t).efectivo);
  }
  return filas.sort((a, b) => b.dia.localeCompare(a.dia) || T.indexOf(b.turno) - T.indexOf(a.turno));
}
