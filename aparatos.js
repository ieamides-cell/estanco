// Qué aparatos comparten los datos, cambiar la contraseña y dejar fuera uno perdido. Solo pantalla.
import { el, formulario, boton } from './apuntar.js';
import { esVieja } from './version.js';

let ctx = null, sinSubir = false; // sinSubir: la contraseña cambió aquí y los demás aún no lo saben
const $ = (id) => document.getElementById(id);
export const momento = (iso) => { const t = new Date(iso); return `${t.getDate()}/${t.getMonth() + 1} a las ${t.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`; };
export const nombreDe = (c) => c?.nombre || 'Aparato sin nombre';
const di = (t, bien = false) => { $('avisoAparatos').textContent = t; $('avisoAparatos').classList.toggle('bien', bien); };
const cierra = () => $('sitioAparatos').replaceChildren(boton('Cambiar la contraseña', () => abre(null), 'suave'));

// `perdido`: [id, contenido] del que se deja fuera, o null si solo se cambia la contraseña.
function abre(perdido) {
  di('');
  const { f } = formulario({
    ahora: { texto: 'Contraseña de ahora', tipo: 'clave', auto: 'current-password' },
    nueva: { texto: 'Contraseña nueva', tipo: 'clave', auto: 'new-password', nota: 'Al menos 12 letras. Sirven cuatro palabras seguidas. Apúntala en papel: si se pierde, nadie puede abrir los datos.' },
    otra: { texto: 'Repite la nueva', tipo: 'clave', auto: 'new-password' },
  }, async (v) => {
    if (!v.ahora) return 'Pon la contraseña de ahora';
    if (v.nueva.length < 12) return 'La nueva tiene que tener al menos 12 letras';
    if (v.nueva !== v.otra) return 'Las dos nuevas no son iguales';
    if (v.nueva.normalize('NFC') === v.ahora.normalize('NFC')) return 'La nueva tiene que ser distinta de la de ahora';
    const { fallo, subida } = await ctx.cambiar(v.ahora, v.nueva, perdido ? [perdido[0]] : []);
    if (fallo) return fallo;
    cierra(); sinSubir = !subida;
    if (subida) di(`Hecho. La contraseña ya es la nueva${perdido ? ` y «${nombreDe(perdido[1])}» se queda fuera` : ''}`, true);
    else di('Aquí ya vale la contraseña nueva, pero se ha cortado la conexión y los demás aparatos aún no lo saben. Toca «Actualizar» cuando vuelva');
    return null;
  }, { boton: perdido ? 'Dejarlo fuera y cambiar la contraseña' : 'Cambiar la contraseña', dejar: cierra });
  const que = perdido ? [`Se queda fuera: ${nombreDe(perdido[1])}.`, 'No recibirá nada nuevo. Si alguien lo abre con conexión, se borrarán los datos de ese aparato. Lo que mandó hasta ahora se conserva aquí.',
    'Sin conexión no se le puede borrar nada: quien sepa la contraseña de antes seguiría viendo lo que ya tenía.',
    'Lo que se apuntó en él sin conexión y no llegó a mandarse no se puede recuperar desde aquí.',
    ...(ctx.google ? ['Si alguien puede saber la contraseña de antes, quita también el permiso en la cuenta de Google. Después habrá que conectar otra vez los demás aparatos.'] : [])] : ['Los demás aparatos pedirán la nueva. No pierden nada de lo apuntado.'];
  $('sitioAparatos').replaceChildren(...que.map((t, i) => el('p', i || !perdido ? 'nota' : '', t)), f);
  f.querySelector('input').focus();
}

export function pintarAparatos(nuevo) {
  ctx = nuevo;
  const { yo, cajas, fuera, viejas } = ctx, faltan = cajas.filter(([id]) => viejas.includes(id) && !fuera.has(id));
  $('listaAparatos').replaceChildren(...cajas.map(([id, c]) => {
    const li = el('li'), mio = id === yo, falta = faltan.some(([x]) => x === id);
    li.append(el('b', '', `${nombreDe(c)}${mio ? ' (este)' : ''}`), el('small', '', c.guardado ? `Último cambio: ${momento(c.guardado)}${c.quien ? `, ${c.quien}` : ''}` : 'Sin fecha del último cambio'));
    if (c.persona != null) li.append(el('small', '', c.persona ? `Es de ${c.persona}` : 'Lo usan varios'));
    if (fuera.has(id)) li.append(el('small', 'duda', 'Fuera. Ya no recibe nada'));
    else if (falta) li.append(el('small', 'duda', 'Falta poner en él la contraseña nueva'));
    if (!mio && !fuera.has(id) && esVieja(c)) li.append(el('small', 'duda', 'Lleva una versión vieja de la aplicación'));
    if (!mio && !fuera.has(id)) { const bs = el('div', 'botones'); bs.append(boton('Se ha perdido', () => abre([id, c]))); li.append(bs); }
    return li;
  }));
  $('resumenAparatos').textContent = faltan.length ? `Falta la contraseña nueva en: ${faltan.map(([, c]) => nombreDe(c)).join(', ')}` : '';
  const n = $('nombreAparato'); if (document.activeElement !== n) n.value = cajas.find(([id]) => id === yo)?.[1].nombre ?? '';
  if (!$('sitioAparatos').children.length) cierra();
}
export function yaSubido() { if (sinSubir) { sinSubir = false; di('Hecho. La contraseña ya es la nueva y los demás aparatos la pedirán', true); } }
export function olvidarAparatos() { ctx = null; sinSubir = false; for (const i of ['listaAparatos', 'sitioAparatos', 'resumenAparatos']) $(i).replaceChildren(); $('nombreAparato').value = ''; di(''); }
export const avisarAparatos = di;
