// La carpeta de los Excel buenos, en el ordenador donde están. Se elige una vez y se mira sola al abrir y al poner al día.
// Solo se lee. En el móvil no hay carpeta: sus cifras llegan del ordenador, como lo demás.
import { leerActuales } from './actuales.js';
import { leerArchivos } from './archivos.js';
import { ARCHIVO } from './calendario.js';
import { corta } from './dinero.js';
import * as almacen from './almacen.js';

const $ = (id) => document.getElementById(id), CLAVE = 'carpeta', puede = 'showDirectoryPicker' in window;
const aviso = (t = '', bien = false) => { $('avisoActuales').textContent = t; $('avisoActuales').classList.toggle('bien', bien); };
let ahora = Promise.resolve(), sabe = {}, vacios = null; // sabe: { hay, permiso, sinHoja, fallo }. vacios: los últimos vistos sin la hoja, para no abrirlos otra vez

async function mirar(ultimo, pidiendo, lecturas) {
  const c = await almacen.leerAjuste(CLAVE); sabe = { hay: Boolean(c) }; if (!c) return null;
  // Pedir permiso solo se puede al tocar un botón.
  sabe.permiso = await c.queryPermission({ mode: 'read' }); if (sabe.permiso !== 'granted' && pidiendo) sabe.permiso = await c.requestPermission({ mode: 'read' });
  if (sabe.permiso !== 'granted') return null;
  const dame = async (n) => { try { return new Uint8Array(await (await (await c.getFileHandle(n)).getFile()).arrayBuffer()); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; } };
  // El calendario del año va en la misma carpeta. Entra como si se metiera a mano, con las mismas comprobaciones.
  const cal = await c.getFileHandle(ARCHIVO).then((h) => h.getFile()).catch(() => null), { nuevas, res } = cal ? await leerArchivos([cal], lecturas, []) : { nuevas: [], res: [] };
  sabe.calendario = res.find((x) => x.estado === 'error')?.texto ?? '';
  const r = await leerActuales(dame, [ultimo, vacios?.id]);
  if (r.sinHoja) vacios = r;
  sabe.fallo = r.fallo; sabe.sinHoja = vacios && (r.sinHoja || r.igual === vacios.id) ? vacios.actual : null; return { libros: r.lectura ?? null, calendario: nuevas.find((l) => l.tipo === 'calendario') ?? null };
}
// Lo nuevo que haya, o nada. De una en una: abrir y poner al día pueden coincidir.
export const mirarCarpeta = (ultimo, pidiendo, lecturas = []) => (ahora = ahora.then(() => mirar(ultimo, pidiendo, lecturas)).catch((e) => { console.error(e); sabe.fallo = 'No se ha podido leer la carpeta de los Excel. ¿Sigue conectado el disco?'; return null; }));

export const hayCarpeta = () => Boolean(sabe.hay), faltaPermiso = () => Boolean(sabe.hay && sabe.permiso && sabe.permiso !== 'granted');
// Cuando ya no se está mirando.
export const estadoCarpeta = async () => { await ahora; return { ...sabe }; };
// Lo que se dice al acabar de actualizar. `nuevo`: han entrado otros Excel. `de`: de qué día son los que hay.
export function diceActualizar({ hay, permiso, fallo, sinHoja, nuevo, de, conectado, alDia }) {
  const xs = [], punto = (t) => (/[.?]$/.test(t) ? t : `${t}.`); let bien = true; const mal = (t) => { xs.push(t); bien = false; };
  if (hay && permiso !== 'granted') mal('No he podido abrir la carpeta de los Excel. Toca otra vez y, cuando pregunte, di que sí.');
  else if (hay && fallo) mal(`${punto(fallo)}${de ? ` Sigo con los del ${corta(de)}.` : ''}`);
  else if (hay && sinHoja) mal(`Los Excel nuevos, del ${corta(sinHoja)}, no traen la hoja para la aplicación. Díselo a los chats de los Excel.${de ? ` Sigo con los del ${corta(de)}.` : ''}`);
  else if (nuevo) xs.push(`Hay Excel nuevos, del ${corta(de)}.`);
  else if (de) xs.push(hay ? `Los Excel no han cambiado: son los del ${corta(de)}.` : `Los Excel se leen en el ordenador. Aquí están los del ${corta(de)}.`);
  if (conectado && !alDia) mal('Sin conexión con los demás aparatos.');
  return { texto: `${bien ? 'Actualizado. ' : ''}${xs.join(' ')}`.trim(), bien };
}

export function pintarCarpeta(l, d) {
  const pide = faltaPermiso();
  $('resumenActuales').textContent = sabe.fallo ? 'mira esto' : pide ? 'toca «Actualizar»' : l ? `del ${corta(d?.desde ?? l.datos.actual)}` : 'sin leer';
  $('resumenActuales').className = sabe.fallo || pide ? 'duda' : 'nota';
  $('diceActuales').textContent = [l ? `Los que usa la aplicación se dieron por buenos el ${corta(l.datos.actual)}.` : 'Todavía no hay números de los Excel.', sabe.sinHoja ? `Los de la carpeta, del ${corta(sabe.sinHoja)}, no traen la hoja para la aplicación. No he usado nada de ellos.` : '', sabe.fallo ? `${/[.?]$/.test(sabe.fallo) ? sabe.fallo : `${sabe.fallo}.`} Sigo con los de antes.` : ''].filter(Boolean).join(' ');
  $('elegirCarpeta').hidden = !puede; $('elegirCarpeta').textContent = sabe.hay ? 'Elegir otra carpeta' : 'Elegir la carpeta de los Excel';
  $('notaActuales').textContent = puede ? 'Se elige una vez: ESTANCO_ACTUALES, en el disco E. Después se miran solos cada vez que abras la aplicación en este ordenador.' : 'Se leen en el ordenador donde están y llegan aquí al tocar «Actualizar».';
}

export function prepararCarpeta(leer) {
  const con = (hacer) => async () => { aviso(); try { await hacer(); } catch (e) { if (e.name === 'AbortError') return; console.error(e); aviso('No ha podido ser. Prueba otra vez'); } };
  $('elegirCarpeta').addEventListener('click', con(async () => { const c = await window.showDirectoryPicker({ id: 'actuales', mode: 'read' }); await almacen.guardarAjuste(CLAVE, c); await leer(true); if (!sabe.fallo && !sabe.sinHoja) aviso('Carpeta elegida', true); }));
}
export function olvidarCarpeta() { sabe = {}; aviso(); for (const i of ['resumenActuales', 'diceActuales']) $(i).textContent = ''; }
