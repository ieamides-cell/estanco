// Cómo acabó cada saca ya pagada: cuánto se pagó, cuántos arqueos se hicieron, qué diferencia sumaron y qué quedó. Sin pantalla.
import { euros, corta, dia, diasEntre } from './dinero.js';
import { lista, pagadas } from './mano.js';
import { arqueos } from './arqueo.js';
import { verCorte } from './corte.js';

const unDato = (x) => (x && !x.varios ? x.datos : null);
const importe = (s, c) => c?.pagado ?? s?.total ?? (s?.pedido != null && s?.recargas != null ? s.pedido + s.recargas : null);
export function pasadas(v, lecturas = []) {
  const todos = arqueos(v), sacas = lista(v, 'saca'), cortes = todos.filter((a) => a.tipo === 'corte');
  const hechas = [...pagadas(v)].map(([saca, pagada]) => ({ saca, pagada })), sin = cortes.filter((c) => !c.datos.saca).map((c) => ({ saca: null, pagada: c.datos.pagada, corte: c }));
  const xs = [...hechas, ...sin].sort((a, b) => a.pagada.localeCompare(b.pagada));
  return xs.map((x, i) => {
    const c = x.corte ?? cortes.find((y) => y.datos.saca === x.saca) ?? null, antes = xs[i - 1]?.pagada ?? '', s = x.saca && unDato(sacas.find((y) => y.datos.pago === x.saca));
    // Los arqueos del ciclo que cierra esta saca: después de pagar la anterior y antes de pagar esta. Y lo que no cuadró al pagar.
    const suyos = todos.filter((a) => a.tipo === 'recuento' && a.datos.cuando > antes && a.datos.cuando <= x.pagada), difs = [...suyos, ...(c ? [c] : [])].filter((a) => !a.varios).flatMap((a) => a.datos.cuadra ?? []);
    return { saca: x.saca, pagada: x.pagada, importe: importe(s, unDato(c)), arqueos: suyos.length, dif: difs.length ? difs.reduce((q, y) => q + y.habia - y.debia, 0) : null, quedo: c && !c.varios ? verCorte(c.datos, lecturas).total : null, corte: !!c, dias: i ? diasEntre(dia(antes), dia(x.pagada)) : null };
  }).reverse();
}
export function dicePasada(x) {
  const t = [`Pagada el ${corta(x.pagada)} a las ${x.pagada.slice(11, 16)}${x.dias ? `, ${x.dias === 1 ? 'un día' : `${x.dias} días`} después de la anterior` : ''}`];
  t.push(x.arqueos ? `${x.arqueos === 1 ? 'Un arqueo' : `${x.arqueos} arqueos`} antes de pagar` : 'Sin arqueos antes de pagar');
  if (x.dif !== null) t.push(!x.dif ? 'Todo cuadró' : `Entre todos ${x.dif < 0 ? 'faltaron' : 'sobraron'} ${euros(Math.abs(x.dif))}`);
  t.push(!x.corte ? 'Sin corte cero' : x.quedo === null ? 'En el corte cero falta algún dato' : `Quedaron ${euros(x.quedo)} entre todo, con el cambio`);
  if (x.importe == null) t.push('No está apuntado cuánto se pagó');
  return `${t.join('. ')}.`;
}
