// El corte cero: al pagar la saca, qué dinero ha quedado y dónde, y qué tabaco. Desde ahí se cuenta para la siguiente.
// Es un recuento (casa, estanco, cambio) y además las huchas sin recoger y los bancos de ese momento.
import { euros, corta } from './dinero.js';
import { lista } from './mano.js';

// Los mismos sitios que en un recuento, dichos como se dicen al pagar la saca.
export const QUEDA = { casa: 'En casa', estanco: 'En el estanco, sin usar', usa: 'Del cambio del estanco, lo que no se ha gastado', queda: 'En los cajones de las cajas' };
export const JUNTO = { banco: 'Los bancos, todo junto', hucha: 'Las máquinas, todas juntas' };
// Una máquina en uso siempre tiene cambio en los tubos. Sin él está parada: no se pregunta por su hucha.
export const parada = (m) => m && m.tubos === 0;
const cuatro = (t) => t.match(/(\d{4})\s*$/)?.[1] ?? null, DIA_Y_MEDIO = 36 * 3600e3, el = (t) => `${corta(t)} a las ${t.slice(11, 16)}`;
// Lo que se enseña pero no se suma lleva `fuera`.
const suma = (xs) => sumaDe(xs.filter((x) => !x.fuera)), sumaDe = (xs) => (xs.length && xs.every((x) => x.importe != null) ? xs.reduce((s, x) => s + x.importe, 0) : null);

// Lo de las máquinas sale del informe más cercano al pago, si es de ese día o del anterior. Un archivo metido más tarde también vale.
const cercana = (lecturas, tipo, vale, cuando) => lecturas.filter((l) => l.tipo === tipo && vale(l.datos)).map((l) => [Math.abs(Date.parse(l.cuando) - Date.parse(cuando)), l]).filter(([t]) => t <= DIA_Y_MEDIO).sort((a, b) => a[0] - b[0])[0]?.[1];

// El de la tienda, no: la mañana de la saca Strator ya la da por recibida, y el tabaco saldría hinchado (S30). Vale el último de antes de ese día, aunque en medio haya habido un día cerrado.
const TRES_NOCHES = 64 * 3600e3;
const deAntes = (lecturas, pagada) => lecturas.filter((l) => l.tipo === 'listado' && l.datos.valor != null && l.cuando < pagada.slice(0, 10) && Date.parse(pagada) - Date.parse(l.cuando) <= TRES_NOCHES).sort((a, b) => b.cuando.localeCompare(a.cuando))[0];

// Las dos vistas del corte consultan exactamente las mismas fotos.
export function fotosDeCorte(lecturas,pagada){
  return {lt:deAntes(lecturas,pagada),lm:cercana(lecturas,'valor',x=>x.dentro?.length,pagada)};
}

// Lo que se enseña de un corte, repartido como en Tesorería: fuera del cambio, cambio y, aparte, el tabaco.
// Un dato que falta no es un cero: sin él no hay total.
export function verCorte(c, lecturas) {
  const sitio = (k) => ({ texto: QUEDA[k], importe: c.sitios?.[k] ?? null, estado: 'contado' });
  const {lt,lm}=fotosDeCorte(lecturas,c.pagada), dentro = lm?.datos.dentro ?? [], con = (k) => (dentro.some((m) => m[k] !== 0) ? dentro.filter((m) => m[k] !== 0) : dentro);
  const deMaquinas = (k, texto, estado) => (dentro.length ? con(k).map((m) => ({ texto: texto(m.maquina), importe: m[k], estado: `${estado} del ${el(lm.cuando)}` })) : [{ texto: texto('las máquinas'), importe: null, estado: 'falta el informe de valor de las máquinas de ese día' }]);
  const libre = [sitio('casa'), sitio('estanco'), ...(c.huchas ?? []).map((h) => ({ texto: h.junto ? h.maquina : `Sin recoger en ${h.maquina}`, importe: h.importe, estado: 'en la hucha' })), ...(c.bancos ?? []).map((b) => ({ texto: b.texto, importe: b.importe, estado: 'en el banco' }))];
  const cambio = [sitio('queda'), sitio('usa'), ...deMaquinas('tubos', (m) => `En los tubos de ${m}`, 'informe de valor')];
  const DE = { tabaco: '', logista: ', lo que sirve Logista', todo: ', todo el género y no solo el tabaco' };
  const debe = (n, de) => { const u = de === 'tabaco' ? ['paquete', 'paquetes', 'os'] : ['unidad', 'unidades', 'as']; return !n ? '' : n === 1 ? `. Descontado: se debe 1 ${u[0]}` : `. Descontado: se deben ${n} ${u[1]} prestad${u[2]}`; };
  // El tabaco de una máquina parada se enseña y no se suma, hasta que se sepa si sigue allí (S30).
  const quieta = (x, m) => (dentro.length && parada(m) ? { ...x, fuera: true, estado: `${x.estado}. Máquina parada: no se suma` } : x);
  const tabaco = [{ texto: 'En la tienda', importe: lt?.datos.valor ?? null, estado: lt ? `listado del ${el(lt.cuando)}${DE[lt.datos.de]}${debe(lt.datos.deben, lt.datos.de)}` : 'falta el listado de productos de la noche de antes, con el precio. El de esa mañana no vale: ya trae la saca sumada' }, ...deMaquinas('stock', (m) => `En ${m}`, 'informe de valor').map((x, i) => quieta(x, con('stock')[i]))];
  const sinComprobar=lm?.datos.stockComprobado===false || dentro.some(m=>m.tubos==null) ||
    (lt?.datos.tienda && lt.datos.de==='tabaco' && lt.datos.tienda.tabaco==null);
  return { libre, cambio, tabaco, totalLibre: suma(libre), totalCambio: suma(cambio), total: suma([...libre, ...cambio]), totalTabaco: sinComprobar ? null : suma(tabaco), faltan: [...libre, ...cambio].filter((x) => x.importe == null).map((x) => x.texto) };
}

// Contado mucho después de pagar: la cuenta de la siguiente sale igual, pero en lo que ha quedado ya hay ventas nuevas. Se dice.
export function contadoTarde(c) {
  const h = (Date.parse(c.cuando) - Date.parse(c.pagada)) / 3600e3; if (!(h >= 2)) return null;
  return `Se contó ${h < 24 ? `${Math.floor(h)} horas` : h < 48 ? 'un día' : `${Math.floor(h / 24)} días`} después de pagar: aquí dentro va también lo vendido desde entonces. Para la siguiente saca, la cuenta sale igual.`;
}

// Qué ha cambiado desde el corte anterior. Solo lo que se sabe en los dos.
export const contraAnterior = (x, y) => [['totalLibre', 'Dinero, sin el cambio'], ['totalCambio', 'Cambio'], ['totalTabaco', 'Tabaco, a precio de venta']].filter(([k]) => x[k] != null && y[k] != null).map(([k, texto]) => ({ texto, dif: x[k] - y[k] }));

// Lo último que se sabe de cada banco, con lo que se haya apuntado después. Con varios bancos no se sabe de cuál salió.
export function conMovimientos(bancos, entradas = []) {
  return bancos.map((b) => {
    const xs = entradas.filter((e) => e.en === 'banco' && b.importe != null && e.cuando > b.cuando); if (!xs.length) return b;
    return bancos.length === 1 ? { ...b, importe: b.importe + xs.reduce((s, e) => s + e.importe, 0), luego: 'si' } : { ...b, luego: 'duda' };
  });
}

export const cortes = (v) => lista(v, 'corte').filter((c) => !c.varios).sort((a, b) => b.datos.cuando.localeCompare(a.datos.cuando));

// El día en que se paga y ya está el corte cero, si la siguiente saca aún no está apuntada: no es que la cuenta esté mal, es que empieza otra.
export function recienPagada(d, v) {
  if (d.saca || d.revisarCorte) return null;
  const c = cortes(v)[0]?.datos, hoy = (x) => x?.slice(0, 10) === d.ahora.slice(0, 10); if (hoy(c?.pagada) && !(d.pagada > c.cuando)) return c;
  // El libro de 2027 también puede traer la saca pagada y el dinero contado después: es lo mismo que el corte cero hecho aquí.
  return d.conLibro && hoy(d.pagada) && d.recuento?.importe != null && d.recuento.cuando >= d.pagada ? { saca: d.pagada.slice(0, 10), pagada: d.pagada } : null;
}

// Bancos y huchas del último corte: valen hasta que llegue un archivo más nuevo. Lo que se dejó en blanco falta hasta entonces.
export function conCorte(d, v) {
  // También los arqueos en los que se hayan contado máquinas o mirado los bancos: de cada cosa vale lo último.
  const contados = lista(v, 'recuento').filter((r) => !r.varios && (r.datos.huchas?.length || r.datos.bancos?.length)).map((r) => r.datos);
  return [cortes(v)[0]?.datos, ...contados].filter(Boolean).sort((a, b) => a.cuando.localeCompare(b.cuando)).reduce(conFotos, d);
}
function conFotos(d, c) {
  const avisos = [...(d.avisos ?? [])], junta = (hay = [], suyos = [], igual, duda) => {
    // Lo de antes de pagar ya no vale tras un corte cero (se pudo recoger o sacar para la saca). Falta, no es lo de antes.
    const olvida = (x) => (c.pagada && x.cuando < c.pagada ? { ...x, importe: null, cuando: c.cuando } : x), sabe = suyos.some((s) => !s.junto && s.importe != null);
    // Lo contado de cada una sustituye a lo que se puso todo junto antes: es el mismo dinero.
    let xs = hay.filter((x) => !(x.junto && sabe && x.cuando < c.cuando)); const base = xs.length;
    for (const { importe, junto, ...s } of suyos) {
      const y = { ...s, importe, cuando: c.cuando };
      if (junto) {
        // Todo junto es la suma de todas: o vale eso, o vale lo de cada una. Nunca las dos cosas.
        // Si lo que ya se sabía de cada una suma justo eso, es el mismo dinero: se conserva el reparto, contado ahora.
        const cuadra = xs.length > 0 && xs.every((x) => !x.junto && x.importe != null) && xs.reduce((q, x) => q + x.importe, 0) === importe;
        if (importe == null || xs.some((x) => x.cuando >= c.cuando)) xs = xs.map(olvida); else xs = cuadra ? xs.map((x) => ({ ...x, cuando: c.cuando })) : [{ ...y, junto }];
        continue;
      }
      const i = xs.findIndex((x) => igual(x, s));
      if (importe == null) { if (i >= 0) xs[i] = olvida(xs[i]); continue; }
      if (i >= 0) { if (c.cuando > xs[i].cuando) xs[i] = { ...xs[i], importe, cuando: c.cuando }; } else if (base && duda?.(s)) avisos.push(`No sé si «${s.texto}», ${euros(importe)} ${c.pagada ? 'en el corte cero' : 'en el arqueo'}, es una de las cuentas que ya has metido. No la sumo`); else xs.push(y);
    }
    return xs.length ? xs : undefined;
  };
  const bancos = junta(d.bancos, c.bancos, (x, s) => x.texto === s.texto || (cuatro(s.texto) && cuatro(x.texto) === cuatro(s.texto)), (s) => !cuatro(s.texto)), huchas = junta(d.huchas, c.huchas, (x, s) => x.maquina === s.maquina);
  return { ...d, avisos, bancos, huchas };
}
