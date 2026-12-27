// La carpeta de los Excel buenos, en el ordenador donde están. Se elige una vez y se mira sola al abrir y al poner al día.
// Solo se lee. En el móvil no hay carpeta: sus cifras llegan del ordenador, como lo demás.
import { leerActuales, leerLibro, actualDe } from './actuales.js';
import { leerArchivos } from './archivos.js';
import { leerDiario, leidosDe } from './diario.js';
import { PROGRAMA } from './version.js';
import { ARCHIVO } from './calendario.js';
import { controlCarpeta, rescatePendiente } from './originales.js';
import { corta, euros } from './dinero.js';
import * as almacen from './almacen.js';

const $ = (id) => document.getElementById(id), CLAVE = 'carpeta', VISTOS = 'vistosDiario', puede = 'showDirectoryPicker' in window;
const aviso = (t = '', bien = false) => { $('avisoActuales').textContent = t; $('avisoActuales').classList.toggle('bien', bien); };
let ahora = Promise.resolve(), sabe = {}, vacios = null; // sabe: { hay, permiso, sinHoja, fallo }. vacios: los últimos vistos sin la hoja, para no abrirlos otra vez
// Lo leído de los descargados desde la última vez que se dijo. Al ponerse al día se mira la carpeta otra vez: sin esto se perdería la cuenta.
let leido = { leidos: 0, falloDia: '' };
export const loLeido = () => { const x = leido; leido = { leidos: 0, falloDia: '' }; return x; };

async function mirar(pidiendo, lecturas, turnos) {
  const c = await almacen.leerAjuste(CLAVE); sabe = { hay: Boolean(c) }; if (!c) return null;
  // Pedir permiso solo se puede al tocar un botón.
  sabe.permiso = await c.queryPermission({ mode: 'read' }); if (sabe.permiso !== 'granted' && pidiendo) sabe.permiso = await c.requestPermission({ mode: 'read' });
  if (sabe.permiso !== 'granted') return null;
  const dame = async (n) => { try { return new Uint8Array(await (await (await c.getFileHandle(n)).getFile()).arrayBuffer()); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; } };
  const revision = async () => {
    const archivo = async (dir, n) => {
      try { const f = await (await dir.getFileHandle(n)).getFile(); return [f.lastModified, f.size]; }
      catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
    };
    if (await rescatePendiente(c)) {
      sabe.rescate = true;
      return null;
    }
    if (await archivo(c, 'DIA_EN_CURSO')) return null;
    const diario = await c.getDirectoryHandle('DIARIO').catch((e) => { if (e.name !== 'NotFoundError') throw e; });
    return JSON.stringify([await archivo(c, 'LIBRO_2027.csv'), diario && await archivo(diario, 'INDICE.csv')]);
  };
  const corte = await revision();
  if (!corte) { sabe.fallo = sabe.rescate ? 'La recuperación está pendiente de revisión. No uses esta carpeta para la cuenta' : 'El chat aún no ha terminado de guardar el día'; return null; }
  // El calendario del año va en la misma carpeta. Entra como si se metiera a mano, con las mismas comprobaciones.
  const cal = await c.getFileHandle(ARCHIVO).then((h) => h.getFile()).catch(() => null), { nuevas, res } = cal ? await leerArchivos([cal], lecturas, []) : { nuevas: [], res: [] };
  sabe.calendario = res.find((x) => x.estado === 'error')?.texto ?? '';
  // Los descargados de cada día. Una versión nueva puede entender más cosas: vuelve a abrir los que no le servían a la anterior.
  const v = await almacen.leerAjuste(VISTOS), dia = await leerDiario(c, lecturas, turnos, v?.de === PROGRAMA ? v.ids : [], !pidiendo && v?.de === PROGRAMA ? v.malos : []);
  if (dia?.fallo) { sabe.fallo = dia.fallo; return null; }
  if (dia) { const mal = dia.res.find((x) => x.estado === 'error'); leido.leidos += leidosDe(dia.res); leido.falloDia = (dia.faltan.length ? `No encuentro «${dia.faltan[0]}», que estaba guardado. Díselo a Claude` : mal ? `«${mal.archivo}»: ${mal.texto}` : leido.falloDia); }
  sabe.falloDia = dia?.faltan.length || dia?.malos.length;
  // Ya leídos, los de ahora y los de antes: si los de esta carpeta son más antiguos que los de otro aparato, no se leen otra vez.
  const otros = { calendario: nuevas.find((l) => l.tipo === 'calendario') ?? null, dia: dia?.nuevas ?? [] }, leidos = lecturas.filter((l) => l.tipo === 'actuales'), ids = leidos.map((l) => l.id);
  // El libro de 2027 manda. Si ya se usaba y no aparece, no se vuelve a los Excel por las buenas: se dice y se sigue con lo último leído.
  const lib = await leerLibro(dame, ids) ?? (actualDe(lecturas)?.datos.libro ? { fallo: 'No encuentro el libro de 2027 en la carpeta', libro: true } : null);
  if (await revision() !== corte) { sabe.fallo = 'El día cambió mientras lo leía'; return null; }
  if (dia) await almacen.guardarAjuste(VISTOS, { de: PROGRAMA, ids: dia.vistos, malos: dia.malos });
  if (lib && (lib.fallo || (lib.lectura ?? leidos.find((l) => l.id === lib.igual))?.datos.filas.length)) { sabe.fallo = lib.fallo; sabe.libro = true; return { libros: lib.lectura ? [lib.lectura] : [], ...otros }; }
  const r = await leerActuales(dame, [...ids, vacios?.id]);
  if (r.sinHoja) vacios = r;
  sabe.fallo = r.fallo; sabe.sinHoja = vacios && (r.sinHoja || r.igual === vacios.id) ? vacios.actual : null; 
  return { libros: [lib?.lectura, r.lectura].filter(Boolean), ...otros };
}
// Lo nuevo que haya, o nada. De una en una: abrir y poner al día pueden coincidir.
export const mirarCarpeta = (pidiendo, lecturas = [], turnos = []) => (ahora = ahora.then(() => mirar(pidiendo, lecturas, turnos)).catch((e) => { console.error(e); sabe.fallo = 'No se ha podido leer la carpeta de los datos. ¿Sigue conectado el disco?'; return null; }));

// La carpeta, solo si ya se puede mirar. No pregunta nada.
export async function carpetaAbierta() { const c = await almacen.leerAjuste(CLAVE); return c && await c.queryPermission({ mode: 'read' }) === 'granted' ? c : null; }
export const rescateSinRevisar = () => Boolean(sabe.rescate);
export const hayCarpeta = () => Boolean(sabe.hay), faltaPermiso = () => Boolean(sabe.hay && sabe.permiso && sabe.permiso !== 'granted');
// Cuando ya no se está mirando.
export const estadoCarpeta = async () => { await ahora; return { ...sabe }; };
// Lo que se dice al acabar de actualizar. `nuevo`: han entrado otros Excel. `de`: de qué día son los que hay.
export function diceActualizar({ hay, permiso, fallo, sinHoja, libro, nuevo, de, conectado, alDia, leidos, falloDia }) {
  const xs = [], punto = (t) => (/[.?]$/.test(t) ? t : `${t}.`); let bien = true; const mal = (t) => { xs.push(t); bien = false; };
  if (hay && permiso !== 'granted') mal(`No he podido abrir la carpeta de los ${libro ? 'datos' : 'Excel'}. Toca otra vez y, cuando pregunte, di que sí.`);
  else if (hay && fallo) mal(`${punto(fallo)}${de ? ` Sigo con ${libro ? 'lo último que leí, ' : 'los '}del ${corta(de)}.` : ''}`);
  else if (hay && sinHoja) mal(`Los Excel nuevos, del ${corta(sinHoja)}, no traen la hoja para la aplicación. Díselo a los chats de los Excel.${de ? ` Sigo con los del ${corta(de)}.` : ''}`);
  else if (libro && de) xs.push(nuevo ? `El libro de 2027 trae líneas nuevas, del ${corta(de)}.` : hay ? `El libro de 2027 no ha cambiado: la última línea es del ${corta(de)}.` : `El libro de 2027 se lee en el ordenador. Aquí está el del ${corta(de)}.`);
  else if (nuevo) xs.push(`Hay Excel nuevos, del ${corta(de)}.`);
  else if (de) xs.push(hay ? `Los Excel no han cambiado: son los del ${corta(de)}.` : `Los Excel se leen en el ordenador. Aquí están los del ${corta(de)}.`);
  if (leidos) xs.push(leidos === 1 ? 'He leído 1 archivo de los descargados.' : `He leído ${leidos} archivos de los descargados.`);
  if (falloDia) mal(punto(falloDia));
  if (conectado && !alDia) mal('Sin conexión con los demás aparatos.');
  return { texto: `${bien ? 'Actualizado. ' : ''}${xs.join(' ')}`.trim(), bien };
}

export function resumenRegistro({ registro = [], totalRegistro } = {}) {
  if (!registro.length) return '';
  // En las lecturas antiguas con veinte líneas no sabemos cuántas más había.
  const n = registro.length, total = totalRegistro ?? (n < 20 ? n : null);
  const cantidad = total === n ? (n === 1 ? '1 apunte' : n + ' apuntes') : 'Últimos ' + n + (total ? ' de ' + total : ' · total sin comprobar');
  return 'Apuntado por el chat · ' + cantidad + ' · ' + registro[0].fecha;
}

export function pintarCarpeta(l, d) {
  const pide = faltaPermiso(), libro = Boolean(l?.datos.libro);
  const problema = pide || sabe.fallo || sabe.falloDia || sabe.sinHoja;
  $('estadoLectura').textContent = problema ? 'Última lectura sin comprobar. ' + (sabe.fallo || (pide ? 'Falta permiso para leer la carpeta.' : 'Hay archivos pendientes de revisar.')) : '';
  const registro = l?.datos.registro ?? [];
  $('registroChat').hidden = !registro.length;
  $('resumenChat').textContent = resumenRegistro(l?.datos);
  $('listaChat').replaceChildren(...registro.map((r) => {
    const li = document.createElement('li');
    const titulo = r.tipo === 'recuento' ? 'Contado' : r.concepto;
    const dia = r.dia ? (r.estado === 'pendiente' ? 'previsto para el ' : '') + corta(r.dia) : '';
    const hecho = [dia,r.hora].filter(Boolean).join(' a las ');
    const anotado = !hecho || r.fecha !== registro[0].fecha ? 'anotado el '+r.fecha : '';
    li.textContent = [r.sustituido ? 'Sustituido' : '', titulo, r.lugar, r.estado,
      r.importe == null ? 'sin importe' : euros(r.importe), hecho, anotado].filter(Boolean).join(' · ');
    return li;
  }));
  $('tituloActuales').textContent = libro ? 'El libro de 2027' : 'Números de los Excel';
  $('tituloParaExcel').textContent = libro ? 'Para quien lleva el libro' : 'Para los chats de los Excel'; $('notaParaExcel').textContent = `Tú no tienes que hacer nada. Lo ${libro ? 'arregla el ARQUITECTO en el libro' : 'arreglan ellos en los libros'}.`;
  $('resumenActuales').textContent = sabe.fallo ? 'mira esto' : pide ? 'toca «Actualizar»' : l ? `del ${corta(libro ? l.cuando : d?.desde ?? l.datos.actual)}` : 'sin leer';
  $('resumenActuales').className = sabe.fallo || pide ? 'duda' : 'nota';
  $('diceActuales').textContent = [libro ? `La última línea es del ${corta(l.cuando)} a las ${l.cuando.slice(11)}. Lo de después lo ponen los archivos de cada día.` : l ? `Los que usa la aplicación se dieron por buenos el ${corta(l.datos.actual)}.` : 'Todavía no hay números de los Excel.', sabe.sinHoja ? `Los de la carpeta, del ${corta(sabe.sinHoja)}, no traen la hoja para la aplicación. No he usado nada de ellos.` : '', sabe.fallo ? `${/[.?]$/.test(sabe.fallo) ? sabe.fallo : `${sabe.fallo}.`} Sigo con lo de antes.` : ''].filter(Boolean).join(' ');
  $('elegirCarpeta').hidden = !puede; $('elegirCarpeta').textContent = sabe.hay ? 'Elegir otra carpeta' : `Elegir la carpeta de los ${libro ? 'datos' : 'Excel'}`;
  $('notaActuales').textContent = puede ? 'Se elige una vez: ESTANCO_ACTUALES, en el disco E. Después se mira sola cada vez que abras la aplicación en este ordenador.' : 'Se lee en el ordenador donde está y llega aquí al tocar «Actualizar».';
}

export function prepararCarpeta(leer) {
  const con = (hacer) => async () => { aviso(); try { await hacer(); } catch (e) { if (e.name === 'AbortError') return; console.error(e); aviso('No ha podido ser. Prueba otra vez'); } };
  $('elegirCarpeta').addEventListener('click', con(async () => { const c = await window.showDirectoryPicker({ id: 'actuales', mode: 'read' });
    // Al actualizar desde una versión anterior, atribuir su mínimo a la
    // carpeta que se estaba usando, antes de guardar la nueva.
    const t = await almacen.leerAjuste('copiaOriginales');
    if (t?.diarios && !t.carpetas?.length) {
      const anterior = await almacen.leerAjuste(CLAVE);
      if (anterior) {
        await controlCarpeta(t, anterior);
        await almacen.guardarAjuste('copiaOriginales', t);
      }
    }
    await almacen.guardarAjuste(CLAVE, c); await leer(true); if (!sabe.fallo && !sabe.sinHoja) aviso('Carpeta elegida', true); }));
}
export function olvidarCarpeta() { $('registroChat').open = false; $('registroChat').hidden = true; sabe = {}; loLeido(); aviso(); for (const i of ['resumenActuales', 'diceActuales', 'estadoLectura', 'resumenChat', 'listaChat']) $(i).textContent = ''; }
