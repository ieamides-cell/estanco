// El calendario: fiestas, sacas, días de Europa, días señalados y el horario del súper. Sin pantalla.
// Lo del pueblo, la comunidad y Logista viene en un archivo de cada año, que no va en el programa. Lo fijo se calcula aquí.
import { sumarDias, corta, larga, diasEntre } from './dinero.js';
import { csv, plano } from './leer.js';
import { festivo, viernesSanto, dato } from './mano.js';

const semana = (f) => new Date(`${f}T12:00Z`).getUTCDay(), dos = (n) => String(n).padStart(2, '0');
const existe = (f) => /^\d{4}-\d\d-\d\d$/.test(f) && !Number.isNaN(Date.parse(`${f}T12:00Z`)) && new Date(`${f}T12:00Z`).toISOString().startsWith(f);
export const ARCHIVO = 'CALENDARIO.csv', CLASES = ['nacional', 'regional', 'local', 'pedido', 'entrega', 'señalado', 'super'], DE_FIESTA = ['nacional', 'regional', 'local'], DE_AQUI = ['regional', 'local'];

// ---- El archivo: Clase;Día;Qué es. Si algo no se entiende, no se usa nada: una fiesta de menos no se nota hasta que es tarde.
export function calendarioDe(bytes) {
  const [cab = [], ...filas] = csv(bytes), i = ['clase', 'dia', 'que es'].map((t) => cab.findIndex((c) => plano(c) === t)); if (i.includes(-1)) return null;
  const mal = (n, t) => { throw Object.assign(new Error(`Calendario, fila ${n + 2}: ${t}`), { cuadre: true }); }, dias = []; let cp = null;
  filas.forEach((f, n) => {
    if (!f.some(Boolean)) return;
    const [c, d, texto = ''] = i.map((k) => (f[k] ?? '').trim()), clase = CLASES.find((x) => plano(x) === plano(c)), m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/), dia = m ? `${m[3]}-${dos(m[2])}-${dos(m[1])}` : '';
    if (!clase) mal(n, `no conozco «${c}»`);
    if (clase === 'super') { if (!/^\d{5}$/.test(texto)) mal(n, 'el código postal no vale'); cp = texto; return; }
    if (!existe(dia)) mal(n, `el día «${d}» no vale`);
    dias.push({ clase, dia, texto });
  });
  const ped = dias.filter((x) => x.clase === 'pedido'), ent = dias.filter((x) => x.clase === 'entrega');
  if (ped.length !== ent.length) mal(filas.length - 1, `hay ${ped.length} pedidos y ${ent.length} entregas`);
  if (!dias.length) return null;
  const orden = dias.map((x) => x.dia).sort(), fiestas = dias.filter((x) => DE_FIESTA.includes(x.clase)).length;
  return { tipo: 'calendario', foto: true, clave: 'calendario', datos: { dias, cp, desde: orden[0], hasta: orden.at(-1) }, texto: `Calendario: ${ped.length} sacas y ${fiestas} fiestas, hasta el ${corta(orden.at(-1))}/${orden.at(-1).slice(0, 4)}` };
}
const ultima = (lecturas, tipo) => lecturas.filter((l) => l.tipo === tipo).reduce((a, l) => (!a || `${l.cuando}|${l.leido}` > `${a.cuando}|${a.leido}` ? l : a), null);
// Las entregas pertenecen al año de su pedido, incluso si cruzan el 31/12.
function porAnio(l) {
  const de = clase => l.datos.dias.filter(x=>x.clase===clase).sort((a,b)=>a.dia.localeCompare(b.dia));
  const pedidos = de('pedido'), entregas = de('entrega');
  const origen = new Map(entregas.map((x,i)=>[x,pedidos[i]?.dia]));
  return Map.groupBy(l.datos.dias,x=>(origen.get(x) || x.dia).slice(0,4));
}
export function calendariosVigentes(lecturas) {
  const por = new Map();
  for (const l of lecturas.filter(x=>x.tipo==='calendario')) {
    for (const [anio,dias] of porAnio(l)) {
      const otro = por.get(anio);
      if (!otro || ultima([otro.l,l],'calendario')===l) por.set(anio,{l,dias});
    }
  }
  return [...por.values()];
}
export function calendario(lecturas) {
  const dias = calendariosVigentes(lecturas).flatMap(x=>x.dias);
  if (!dias.length) return { dias: [], cp: null };
  const orden = dias.map(x=>x.dia).sort();
  return { dias, cp:ultima(lecturas,'calendario').datos.cp, desde:orden[0], hasta:orden.at(-1) };
}

// Las fiestas del archivo, como si estuvieran puestas a mano. Lo que haya dicho una persona manda.
export function conFiestas(v, lecturas) {
  const vigentes = calendariosVigentes(lecturas); if (!vigentes.length) return v;
  const r = new Map(v);
  for (const {l,dias} of vigentes) for (const x of dias) { const clave = `fiesta|${x.dia}`; if (DE_AQUI.includes(x.clase) && !dato(v, clave)) r.set(clave, { clave, ids: v.get(clave)?.ids ?? [], distintos: [{ id: clave, clave, datos: { nombre: x.texto, calendario: true }, quien: 'el calendario', creado: l.leido }] }); }
  return r;
}

// ---- Las sacas. Cada pedido, con la entrega que le sigue.
export function sacasDe(lecturas) {
  const de = (c) => calendario(lecturas).dias.filter((x) => x.clase === c).map((x) => x.dia).sort(), ent = de('entrega');
  return de('pedido').map((pedido, i) => ({ pedido, entrega: ent[i] })).filter((x) => x.entrega > x.pedido);
}
export const proximaEntrega = (lecturas, desde, menos = []) => sacasDe(lecturas).map((s) => s.entrega).find((f) => f >= desde && !menos.includes(f)) ?? null;

// ---- Lo que se sabe sin archivo
const NACIONAL = { '01-01': 'Año Nuevo', '01-06': 'Reyes', '05-01': 'Día del Trabajo', '08-15': 'La Asunción', '10-12': 'Fiesta Nacional', '11-01': 'Todos los Santos', '12-06': 'La Constitución', '12-08': 'La Inmaculada', '12-25': 'Navidad' };
const ultimoDomingo = (y, m) => { const f = new Date(Date.UTC(y, m, 0, 12)).toISOString().slice(0, 10); return sumarDias(f, -semana(f)); };
// Días sin cobros ni pagos corrientes entre bancos de Europa: los de cierre de TARGET, del Banco Central Europeo. Y los cambios de hora.
export function deEuropa(f) {
  const y = +f.slice(0, 4), vs = viernesSanto(y), xs = [];
  if ([`${y}-01-01`, vs, sumarDias(vs, 3), `${y}-05-01`, `${y}-12-25`, `${y}-12-26`].includes(f) && ![0, 6].includes(semana(f))) xs.push('Bancos de Europa cerrados: no entran transferencias corrientes ni recibos');
  if (f === ultimoDomingo(y, 3)) xs.push('Cambia la hora: a las 2 son las 3'); if (f === ultimoDomingo(y, 10)) xs.push('Cambia la hora: a las 3 son las 2');
  return xs;
}
const SENALADOS = { '02-14': 'San Valentín', '03-19': 'Día del Padre', '05-31': 'Día Mundial Sin Tabaco', '10-31': 'Halloween', '12-24': 'Nochebuena', '12-31': 'Nochevieja' };
export function senalados(f) {
  const xs = [], y = f.slice(0, 4), n = +f.slice(8); if (SENALADOS[f.slice(5)]) xs.push(SENALADOS[f.slice(5)]);
  if (f.slice(5, 7) === '05' && semana(f) === 0 && n <= 7) xs.push('Día de la Madre');
  if (f.slice(5, 7) === '11' && semana(f) === 5 && n >= 23 && n <= 29) xs.push('Black Friday');
  return y ? xs : [];
}
export const fiestaDe = (f, v) => (dato(v, `fiesta|${f}`)?.abre ? null : dato(v, `fiesta|${f}`)?.nombre ?? NACIONAL[f.slice(5)] ?? (f === viernesSanto(+f.slice(0, 4)) ? 'Viernes Santo' : null));

// ---- El súper. Sus datos traen siete días desde el de su fecha y los días especiales que vienen.
const HORA = /^([01]\d|2[0-4])[0-5]\d$/, hora = (t) => `${+t.slice(0, 2)}:${t.slice(2)}`;
export function superDe({ creado, tienda }) {
  const m = String(creado).match(/^(\d\d)-(\d\d)-(\d{4})$/), desde = m && `${m[3]}-${m[2]}-${m[1]}`, a = String(tienda?.abre).split('#'), c = String(tienda?.cierra).split('#'); if (!desde || !existe(desde) || a.length !== 7 || c.length !== 7) return null;
  const dias = a.map((x, i) => ({ dia: sumarDias(desde, i), ...(HORA.test(x) && HORA.test(c[i]) ? { abre: hora(x), cierra: hora(c[i]) } : x === 'C' && c[i] === 'C' ? { cerrado: true } : { raro: true }) }));
  const especiales = String(tienda.especiales ?? '').split('#').map((x) => x.match(/^(\d\d)\/(\d\d)\/(\d\d)-([A-Z]{1,3})$/)).filter(Boolean).map((x) => ({ dia: `20${x[3]}-${x[2]}-${x[1]}`, ...(x[4] === 'C' ? { cerrado: true } : { raro: true }) }));
  // Los dos sitios tienen que decir lo mismo. Si no, es que han cambiado la forma de contarlo y no me fío.
  if (especiales.some((e) => { const d = dias.find((x) => x.dia === e.dia); return d && e.cerrado && !d.cerrado; })) return null;
  return { id: Number(tienda.id), texto: String(tienda.texto ?? '').slice(0, 80), cp: String(tienda.cp ?? ''), desde, dias, especiales };
}
export const superDelDia = (s, f) => (s ? s.dias.find((x) => x.dia === f) ?? s.especiales.find((x) => x.dia === f) ?? null : null);
export const diceSuper = (x) => (!x ? '' : x.cerrado ? 'cerrado' : x.raro ? 'horario especial' : `${x.abre} a ${x.cierra}`);
// El horario que más se repite: sirve para saber qué día es distinto.
export const normalSuper = (s) => { const n = {}; for (const x of s?.dias ?? []) if (x.abre) { const k = diceSuper(x); n[k] = (n[k] ?? 0) + 1; } return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
export const superDeAhora = (lecturas) => ultima(lecturas, 'super')?.datos ?? null;

// ---- Los días que vienen, con todo lo de cada uno
export function agenda({ hoy, cuantos, v, cerrados = [], lecturas }) {
  const cal = calendario(lecturas).dias, s = superDeAhora(lecturas);
  return Array.from({ length: cuantos }, (_, i) => sumarDias(hoy, i)).map((f) => {
    const nombre = festivo(f, v) ? fiestaDe(f, v) ?? 'Fiesta' : null, de = (c) => cal.some((x) => x.dia === f && x.clase === c), cosas = [];
    if (de('pedido')) cosas.push({ clase: 'saca', texto: 'Hacer el pedido de la saca' });
    if (de('entrega')) cosas.push({ clase: 'saca', texto: 'Llega la saca' });
    if (nombre) cosas.push({ clase: 'fiesta', texto: nombre });
    for (const texto of deEuropa(f)) cosas.push({ clase: 'europa', texto });
    for (const texto of [...senalados(f), ...cal.filter((x) => x.dia === f && x.clase === 'señalado').map((x) => x.texto)]) cosas.push({ clase: 'senalado', texto });
    return { dia: f, cosas, fiesta: nombre, cerrada: Boolean(nombre) || cerrados.includes(semana(f)), super: superDelDia(s, f) };
  });
}
// Sacas que caen mal: con la tienda cerrada no hay quien la reciba ni caja de ese día.
export const choques = ({ hoy, v, cerrados = [], lecturas }) => sacasDe(lecturas).flatMap((s) => [['pedido', 'hay que hacer el pedido'], ['entrega', 'llega la saca']].filter(([k]) => s[k] >= hoy && (festivo(s[k], v) || cerrados.includes(semana(s[k])))).map(([k, que]) => ({ dia: s[k], texto: `El ${larga(s[k])}/${s[k].slice(0, 4)} ${que} y ${festivo(s[k], v) ? `es fiesta: ${fiestaDe(s[k], v) ?? 'cerrado'}` : 'la tienda no abre'}` })));

// Lo que conviene saber hoy de hoy y de mañana, en frases para el parte.
export function deHoy({ hoy, v, cerrados = [], lecturas }) {
  const [a, b] = agenda({ hoy, cuantos: 2, v, cerrados, lecturas }), s = superDeAhora(lecturas), normal = normalSuper(s), t = [];
  const saca = (x, cuando) => { for (const c of x.cosas.filter((y) => y.clase === 'saca')) t.push(`${cuando} ${c.texto === 'Llega la saca' ? 'llega la saca' : 'toca hacer el pedido de la saca'}.`); };
  saca(a, 'Hoy'); if (a.fiesta) t.push(`Hoy es fiesta: ${a.fiesta}.`); saca(b, 'Mañana'); if (b.fiesta) t.push(`Mañana es fiesta: ${b.fiesta}. La tienda no abre.`);
  for (const [x, cuando] of [[a, 'Hoy'], [b, 'Mañana']]) if (x.super && diceSuper(x.super) !== normal && !(x.super.cerrado && semana(x.dia) === 0)) t.push(x.super.cerrado ? `${cuando} el Mercadona cierra todo el día.` : x.super.raro ? `${cuando} el Mercadona tiene horario especial.` : `${cuando} el Mercadona abre de ${x.super.abre} a ${x.super.cierra}.`);
  return t;
}

// ---- Para el calendario del teléfono. Días y nada más: ningún importe.
export function paraTelefono({ hoy, v, lecturas }) {
  const cal = calendario(lecturas).dias.filter((x) => x.dia >= hoy), limpio = (t) => t.replace(/([\\;,])/g, '\\$1').replace(/\n/g, ' '), junto = (f) => f.replaceAll('-', ''), ya = new Set();
  const xs = cal.filter((x) => !DE_FIESTA.includes(x.clase) || festivo(x.dia, v)).map((x) => ({ dia: x.dia, texto: x.clase === 'pedido' ? 'Hacer el pedido de la saca' : x.clase === 'entrega' ? 'Llega la saca' : DE_FIESTA.includes(x.clase) ? `Fiesta: ${x.texto}` : x.texto, avisa: x.clase === 'pedido' || x.clase === 'entrega' })).filter((x) => { const k = `${x.dia}|${x.texto}`; if (ya.has(k)) return false; ya.add(k); return true; });
  const sello = `${junto(hoy)}T000000Z`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Estanco//Calendario//ES', 'CALSCALE:GREGORIAN', ...xs.flatMap((x) => ['BEGIN:VEVENT', `UID:${junto(x.dia)}-${plano(x.texto).replace(/[^a-z]+/g, '-')}@estanco`, `DTSTAMP:${sello}`, `DTSTART;VALUE=DATE:${junto(x.dia)}`, `DTEND;VALUE=DATE:${junto(sumarDias(x.dia, 1))}`, `SUMMARY:${limpio(x.texto)}`, 'TRANSP:TRANSPARENT', ...(x.avisa ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${limpio(x.texto)}`, 'TRIGGER:-PT15H', 'END:VALARM'] : []), 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');
}
export const faltaPara = (hoy, f) => { const n = diasEntre(hoy, f); return n === 0 ? 'hoy' : n === 1 ? 'mañana' : `dentro de ${n} días`; };
