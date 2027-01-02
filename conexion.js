// Conectar este aparato con Google, para que se ponga al día con los demás, y ayudar a conectar otro. Solo pantalla.
import { traer } from './pantallas.js';
import * as puerta from './puerta.js';
import { dibujar } from './qr.js';

const $ = (id) => document.getElementById(id);
const di = (id, t, bien = false) => { $(id).textContent = t; $(id).classList.toggle('bien', bien); };
const DONDE = 'En un aparato que ya esté conectado, abre «Conexión con los demás aparatos» y pulsa «Añadir otro aparato»';
let cambia = () => {}, ponerAlDia = () => {}, familiaDelCodigo = null; // de qué contraseña es el código que se está viendo

for (const [b, a] of [['conectarUnir', 'avisoUnir'], ['conectarAbrir', 'avisoAbrir'], ['conectar', 'avisoConexion']]) {
  $(b).addEventListener('click', async () => {
    $(b).disabled = true;
    try {
      const pide = b === 'conectar' && !$('ponSecreto').hidden, fallo = pide ? await puerta.ponerSecreto($('secreto').value) : '';
      if (pide && !fallo) $('secreto').value = '';
      const { dentro, caido, antes } = puerta.estado();
      if (fallo) di(a, fallo);
      // Solo se ha cambiado el secreto: el permiso de antes sigue valiendo y no hace falta volver a Google.
      else if (pide && dentro && !caido && !antes) { await cambia(); di(a, 'Secreto guardado', true); ponerAlDia(); }
      else { if (pide) await cambia(); di(a, 'Vamos a la página de Google…', true); if (!await puerta.conectar()) di(a, 'Para esto hace falta conexión'); }
    } catch (e) { console.error(e); di(a, 'No ha podido ser. Prueba otra vez'); }
    $(b).disabled = false;
  });
}
$('secreto').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('conectar').click(); } });
$('desconectar').addEventListener('click', async () => { await puerta.desconectar(); await cambia(); di('avisoConexion', 'Este aparato ya no se pone al día. Los demás siguen igual', true); });

$('dejarPase').addEventListener('click', async () => { await puerta.tirarPase(); di('avisoUnir', ''); pintarEntrada(); });

// ---- Añadir otro aparato: su código QR, y el mismo código en un enlace para los que no tienen cámara
let enlace = '';
function quitarCodigo() { enlace = ''; familiaDelCodigo = null; $('codigo').hidden = true; $('dibujo').width = $('dibujo').height = 0; $('anadir').textContent = 'Añadir otro aparato'; di('avisoCodigo', ''); }
$('anadir').addEventListener('click', async () => {
  if (enlace) return quitarCodigo();
  $('anadir').disabled = true;
  try {
    const f = puerta.estado().familia, e = await puerta.enlace(); if (f !== puerta.estado().familia) return;
    dibujar($('dibujo'), e); enlace = e; familiaDelCodigo = f; $('codigo').hidden = false; $('anadir').textContent = 'Quitar el código'; traer($('codigo'), 'nearest');
  } catch (e) { console.error(e); di('avisoConexion', 'No se ha podido hacer el código. Prueba otra vez'); } finally { $('anadir').disabled = false; }
});
$('copiarEnlace').addEventListener('click', async () => { try { await navigator.clipboard.writeText(enlace); di('avisoCodigo', 'Enlace copiado. Ábrelo en el otro aparato', true); } catch { di('avisoCodigo', 'Este navegador no deja copiarlo. Usa la cámara'); } });

// Ni un fallo de configuración ni un enlace con «ejemplo» en la web
// deben ofrecer un alta independiente. Los ensayos locales la piden expresamente.
export function admiteEjemplo() {
  const { pase, pendiente } = puerta.estado();
  return puerta.ENSAYO && !pase && !pendiente && !location.hash && /^[1-9]\d*$/.test(new URLSearchParams(location.search).get('ejemplo') ?? '');
}

// Un código o un retorno de Google puede desaparecer de la URL al leerlo.
// Esa misma visita sigue reservada a la conexión, incluso si el código era malo.
const visitaDirecta = !location.hash && !location.search;
export function admiteCero() {
  const { conGoogle, puesto, dentro, pase, pendiente } = puerta.estado();
  return visitaDirecta && !location.hash && !location.search && conGoogle && !puesto && !dentro && !pase && !pendiente;
}

// Las pantallas de entrada. En un aparato nuevo: el código del que ya funciona, después Google y al final la contraseña.
export function pintarEntrada() {
  const { conGoogle, puesto, dentro, pase, pendiente } = puerta.estado(), falta = conGoogle && !dentro && !(pase && pendiente);
  $('formUnir').hidden = !conGoogle && !puesto && puerta.ENSAYO;
  $('unirClave').hidden = falta || (!conGoogle && !puesto);
  $('conectarUnir').hidden = !conGoogle || !pase; $('conectarUnir').textContent = falta ? 'Conectar con Google' : 'Conectar con otra cuenta'; $('conectarUnir').classList.toggle('suave', !falta);
  $('diceUnir').hidden = !falta && (conGoogle || puesto);
  $('dejarPase').hidden = !pase;
  $('formRecuperar').hidden = pase;
  $('sinAcceso').hidden = !admiteCero();
  $('formNueva').hidden = $('formNueva').inert = !admiteEjemplo();
  $('diceUnir').textContent = !conGoogle ? 'No se ha podido preparar la conexión. Vuelve a abrir la aplicación con internet.'
    : pase ? 'Elige la cuenta de Google del estanco donde se guardan las cajas. Si no aparece, pulsa «Usar otra cuenta». Después escribe la contraseña de la aplicación.'
    : `${DONDE}. Abre el código con la cámara de este aparato. Elige la cuenta de Google del estanco donde se guardan las cajas. Si no aparece, pulsa «Usar otra cuenta».`;
}
export function pintarConexion(verdad, alCambiar, alPonerAlDia) {
  cambia = alCambiar; ponerAlDia = alPonerAlDia;
  const { conGoogle, puesto, dentro, caido, malo, conSecreto, cuenta, antes, familia } = puerta.estado(), otra = !caido && !!antes, pide = !conSecreto || malo, sana = puesto && dentro && !caido && !malo && !otra;
  $('conexion').hidden = !conGoogle;
  $('resumenConexion').textContent = caido ? 'Google ya no deja entrar a este aparato' : malo ? 'El secreto de Google no vale' : otra ? 'Este aparato está en otra cuenta de Google que antes' : !puesto && verdad ? 'Sin conectar. Lo que apuntas se queda en este aparato' : '';
  $('diceConexion').textContent = caido ? 'Pasa si se quita el permiso en la cuenta de Google o si el aparato no se usa en seis meses. No se ha perdido nada: conéctalo otra vez.'
    : malo ? 'Pasa si se copia mal o si se cambia en Google. No se ha perdido nada: pon el bueno.'
      : otra ? `Ahora está con ${cuenta} y antes estaba con ${antes}. Si los demás siguen en la de antes, no se ven entre ellos. Conéctalo con la de antes.`
        : puesto ? `Conectado${cuenta ? ` con ${cuenta}` : ''}.` : 'Al conectarlo, recibe lo que se apunta en los demás aparatos y ellos reciben lo de este.';
  $('ponSecreto').hidden = !pide; $('diceSecreto').textContent = 'Solo hace falta en el primer aparato. Se guarda cerrado con la contraseña. Si ya hay otro conectado, no lo escribas: pulsa allí «Añadir otro aparato».';
  $('conectar').hidden = sana; $('conectar').textContent = pide ? (dentro && !caido && !otra ? 'Guardar el secreto' : 'Guardar y conectar con Google') : caido || otra ? 'Conectar otra vez' : 'Conectar con Google';
  $('anadir').hidden = !sana; $('desconectar').hidden = !puesto;
  if (enlace && (!sana || familiaDelCodigo !== familia)) quitarCodigo(); // con la contraseña cambiada, el código de antes ya no sirve
}
// Al arrancar, si se viene del código de otro aparato o de Google. `en`: el aviso de la pantalla que se ve.
export async function llegar(en, empezado) {
  const r = await puerta.recibir();
  if (r !== null) { pintarEntrada(); di(en, r ? `Código recibido. ${empezado ? 'Escribe la contraseña' : 'Ahora conecta con Google'}` : 'El código no ha llegado entero o es antiguo. Haz otro en el aparato que ya funciona', r); }
  const v = puerta.vuelta(); if (!v) return;
  try { await v; di(en, 'Para terminar, escribe la contraseña de la aplicación', true); } catch (e) { if (!e.dicho) console.error(e); di(en, e.dicho ? e.message : 'No se ha podido terminar la conexión con Google. Prueba otra vez'); }
  pintarEntrada();
}
addEventListener('hashchange', () => { if (location.hash.startsWith('#pase=')) location.reload(); });
export const decirConexion = (t) => di('avisoConexion', t);
export const olvidarConexion = () => { cambia = ponerAlDia = () => {}; quitarCodigo(); $('secreto').value = ''; for (const i of ['resumenConexion', 'diceConexion', 'avisoConexion']) di(i, ''); };
