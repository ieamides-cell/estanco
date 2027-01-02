// Lo mismo apuntado dos veces, por dos personas o por la misma: no se quita solo, se pregunta.
import { euros, corta, dia, sumarDias } from './dinero.js';
import { lista } from './mano.js';
import { dice } from './apuntado.js';
import { el, boton } from './apuntar.js';

const DIAS = 3, SUMAN = ['mueve', 'pago'];
const MISMO = {
  mueve: (a, b) => a.que === b.que && a.importe === b.importe && dia(a.cuando) === dia(b.cuando) && (a.que !== 'recojo' || a.maquina === b.maquina),
  pago: (a, b) => a.importe != null && a.importe === b.importe && (!a.vence || !b.vence || a.vence === b.vence) && (!a.pagado || !b.pagado || dia(a.pagado) === dia(b.pagado)),
  saca: (a, b) => a.pago === b.pago,
  corte: (a, b) => Boolean(a.saca) && a.saca === b.saca,
};
// Lo viejo ya no se pregunta: hay recuentos y cortes posteriores.
const TOCA = { mueve: (x, f) => dia(x.cuando) >= f, pago: (x, f) => !x.pagado || dia(x.pagado) >= f, saca: (x, f) => x.pago >= f, corte: (x, f) => dia(x.pagada) >= f };
export const claveDistintos = (a, b) => `distintos|${[a, b].sort().join('+')}`;

// Devuelve parejas [{ tipo, suman, dos: [antes, después] }].
export function gemelos(v, hoy) {
  const desde = sumarDias(hoy, -DIAS), salen = [];
  for (const tipo of Object.keys(MISMO)) {
    const xs = lista(v, tipo).filter((x) => !x.varios && TOCA[tipo](x.datos, desde)).sort((a, b) => a.creado.localeCompare(b.creado));
    xs.forEach((a, i) => { for (const b of xs.slice(i + 1)) if (MISMO[tipo](a.datos, b.datos) && !v.has(claveDistintos(a.clave, b.clave))) salen.push({ tipo, suman: SUMAN.includes(tipo), dos: [a, b] }); });
  }
  return salen;
}

// Lo que puede cambiar de uno a otro. Si no cambia nada, se deja siempre el primero: así, si dos personas contestan a la vez, no se quitan los dos.
const DETALLE = {
  mueve: (x) => [x.que === 'recojo' && (x.queda === 'si' ? 'solo una parte' : 'vaciada'), x.en === 'banco' ? 'en el banco' : { casa: 'en casa', estanco: 'en el estanco' }[x.sitio]],
  pago: (x) => [x.vence && `para el ${corta(x.vence)}`, x.pagado && `pagado el ${corta(x.pagado)}`],
};
const detalle = (p, y) => (DETALLE[p.tipo]?.(y.datos) ?? []).filter(Boolean).join(', ');

const $ = (id) => document.getElementById(id), hora = (t) => { const f = new Date(t), dos = (n) => String(n).padStart(2, '0'); return `${corta(`${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`)} a las ${dos(f.getHours())}:${dos(f.getMinutes())}`; };
export function pintarGemelos(x) {
  const p = x ? gemelos(x.v, x.hoy)[0] : null; $('gemelos').hidden = !p; if (!p) { $('filasGemelos').replaceChildren(); return; }
  const responde = async (cambios) => { const malo = await x.guardar(cambios, x.quien()); if (!malo) return; $('filasGemelos').querySelector('.aviso')?.remove(); $('filasGemelos').append(el('p', 'aviso', malo)); }, [a, b] = p.dos, igual = p.suman && detalle(p, a) === detalle(p, b);
  const fila = (y, otro, n) => {
    const [texto, importe] = dice(y.clave, y.datos), f = el('div', 'linea'), s = el('span', null, texto[0].toUpperCase() + texto.slice(1)); s.append(el('small', null, [`Lo puso ${y.quien}, ${hora(y.creado)}`, detalle(p, y)].filter(Boolean).join(' · '))); f.append(s, el('span', 'cuanto', importe == null ? '' : euros(importe)));
    return igual ? [f] : [f, boton(p.suman ? `Es lo mismo: dejar el ${n}` : `Vale el ${n}`, () => responde([[otro.clave, null]]))];
  };
  $('filasGemelos').replaceChildren(el('h2', null, '¿Está apuntado dos veces?'), el('p', 'nota', p.suman ? 'Se parecen mucho. Mientras no lo digas, se cuentan los dos.' : 'Solo puede valer uno. Di cuál.'), ...fila(a, b, 'primero'), ...fila(b, a, 'segundo'), ...(igual ? [boton('Es lo mismo: dejar solo uno', () => responde([[b.clave, null]]))] : []), ...(p.suman ? [boton('Son dos cosas distintas', () => responde([[claveDistintos(a.clave, b.clave), { si: true }]]))] : []));
}

// Parejas del registro, incluida la posibilidad de retirar una confirmación.
export function pintarPares(pares, guardar) {
  const caja = $('paresLibro');
  caja.replaceChildren(); caja.hidden = !pares?.length;
  if (caja.hidden) return;
  for (const {clave, ref, texto, aceptada} of pares) {
    const grupo = el(aceptada ? 'details' : 'div');
    grupo.append(el(aceptada ? 'summary' : 'h2', '', aceptada ? 'Pagos confirmados como distintos' : '¿Son dos pagos distintos?'),
      el('p', '', texto), el('p', 'nota', 'Se mantienen los dos pagos. Esta respuesta solo cambia el aviso.'));
    const b = el('button', 'suave', aceptada ? 'Volver a revisar' : 'Son dos distintos');
    const aviso = el('p', 'aviso'); aviso.setAttribute('role','status');
    b.type = 'button';
    b.addEventListener('click', async () => {
      if (!b.isConnected || b.disabled) return;
      b.disabled = true;
      try {
        const fallo = await guardar([[clave, aceptada ? null : {si:true,ref}]]);
        if (fallo) aviso.textContent = fallo;
      } catch { aviso.textContent = 'No se ha podido confirmar. Vuelve a comprobar el aviso.'; }
      finally { b.disabled = false; }
    });
    grupo.append(b,aviso); caja.append(grupo);
  }
}
