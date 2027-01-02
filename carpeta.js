// La carpeta del registro y los originales, en el ordenador donde están. Se elige una vez y se mira sola al abrir y al poner al día.
// Solo se lee. En el móvil no hay carpeta: sus cifras llegan del ordenador, como lo demás.
import { leerCorte } from './lote.js';
import { aLocal } from './archivos.js';
import { PROGRAMA } from './version.js';
import { controlCarpeta } from './originales.js';
import { corta, euros } from './dinero.js';
import * as almacen from './almacen.js';

const $ = (id) => document.getElementById(id), CLAVE = 'carpeta', VISTOS = 'vistosDiario', puede = 'showDirectoryPicker' in window;
const aviso = (t = '', bien = false) => { $('avisoActuales').textContent = t; $('avisoActuales').classList.toggle('bien', bien); };
let porMirar = false; // al abrir, hasta la primera lectura de la carpeta
let ahora = Promise.resolve(), sabe = {}, vacios = null; // sabe: { hay, permiso, sinHoja, fallo }. vacios: los últimos vistos sin la hoja, para no abrirlos otra vez
// Lo leído de los descargados desde la última vez que se dijo. Al ponerse al día se mira la carpeta otra vez: sin esto se perdería la cuenta.
let leido = { leidos: 0, falloDia: '' };
export const loLeido = () => { const x = leido; leido = { leidos: 0, falloDia: '' }; return x; };

async function mirar(pidiendo, lecturas, turnos) {
  if(sabe.reintento&&!pidiendo)return null;
  const c = await almacen.leerAjuste(CLAVE); sabe = { hay: Boolean(c), libro:true }; if (!c) return null;
  // Pedir permiso solo se puede al tocar un botón.
  sabe.permiso = await c.queryPermission({ mode: 'read' }); if (sabe.permiso !== 'granted' && pidiendo) sabe.permiso = await c.requestPermission({ mode: 'read' });
  if (sabe.permiso !== 'granted') return null;
  const v=await almacen.leerAjuste(VISTOS),compatible=v?.de===PROGRAMA&&v?.formato==='jornada-3';
  const lote=await leerCorte(c,lecturas,turnos,compatible?v.ids:[],!pidiendo&&compatible?v.malos:[],aLocal(new Date()));
  const indice={de:PROGRAMA,formato:'jornada-3',ids:lote.vistos,malos:lote.malos};
  const confirmar=()=>{leido.leidos+=lote.leidos;leido.falloDia=''};
  return {...lote,indice,confirmar};
}
// Lo nuevo que haya, o nada. De una en una: abrir y poner al día pueden coincidir.
export const mirarCarpeta = (pidiendo,lecturas=[],turnos=[]) => (ahora=ahora.then(()=>mirar(pidiendo,lecturas,turnos)).catch(e=>{
  sabe.rescate=!!e.rescate;
  sabe.fallo=e.corte?e.message:'No se ha podido leer la carpeta. Se conserva el último corte comprobado';
  leido={leidos:0,falloDia:sabe.fallo};
  return null;
}).then(x=>{porMirar=false;return x}));
// Lo guardado no se da por bueno al abrir: primero se mira si la carpeta trae un registro rechazado.
export async function esperarCarpeta(){porMirar=Boolean(await almacen.leerAjuste(CLAVE))}

// La carpeta, solo si ya se puede mirar. No pregunta nada.
export async function carpetaAbierta() { const c = await almacen.leerAjuste(CLAVE); return c && await c.queryPermission({ mode: 'read' }) === 'granted' ? c : null; }
export const rescateSinRevisar = () => Boolean(sabe.rescate);
export const hayCarpeta = () => Boolean(sabe.hay), faltaPermiso = () => Boolean(sabe.hay && sabe.permiso && sabe.permiso !== 'granted');
// Cuando ya no se está mirando.
export const estadoCarpeta = async () => { await ahora; return { ...sabe }; };
export const comprobandoCarpeta = () => porMirar;
export const incidenciaLocal = () => (porMirar?'Comprobando el registro':'') || sabe.fallo || (faltaPermiso()?'Falta permiso para consultar la carpeta de datos':'');
export function falloAlGuardar(e){sabe.reintento=true;sabe.fallo=e?.corte?e.message:'No se ha podido guardar el lote completo. Se conserva el corte previo. Pulsa «Actualizar» para reintentar';}
// El sello corresponde a la última anotación del registro. La sincronización tiene su propia hora.
export function diceActualizar({ hay, permiso, fallo, sinHoja, libro, nuevo, de, conectado, alDia, leidos, falloDia }) {
  const xs = [], punto = (t) => (/[.?]$/.test(t) ? t : `${t}.`); let bien = true; const mal = (t) => { xs.push(t); bien = false; };
  if (hay && permiso!=='granted') mal('Falta el permiso de lectura de la carpeta de datos.');
  else if (hay && fallo) mal(punto(fallo));
  else if(de) xs.push((nuevo?'Registro recibido del':'Registro del')+' '+corta(de)+(de.includes('T')?' a las '+de.slice(11,16):'')+'.');
  else mal('Apertura pendiente de comprobar.');
  if (leidos) xs.push(leidos === 1 ? 'He leído 1 archivo de los descargados.' : `He leído ${leidos} archivos de los descargados.`);
  if (falloDia && falloDia!==fallo) mal(punto(falloDia));
  if (conectado && !alDia) mal('Sin conexión con los demás aparatos.');
  return { texto: `${bien ? nuevo||leidos?'Actualizado. ':'Sin cambios. ' : ''}${xs.join(' ')}`.trim(), bien };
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
  $('tituloActuales').textContent = 'Registro de la aplicación';
  $('tituloParaExcel').textContent = 'Para Arquitecto Contable';
  $('notaParaExcel').textContent = 'El chat revisará estos avisos con los documentos del día.';
  $('resumenActuales').textContent = sabe.fallo ? 'mira esto' : pide ? 'toca «Actualizar»' : l ? `del ${corta(libro ? l.cuando : d?.desde ?? l.datos.actual)}` : 'sin leer';
  $('resumenActuales').className = sabe.fallo || pide ? 'duda' : 'nota';
  $('diceActuales').textContent = [libro ? `Última anotación del ${corta(l.cuando)} a las ${l.cuando.slice(11)}.` : 'Registro pendiente de apertura.', sabe.fallo||''].join(' ');
  $('elegirCarpeta').hidden = !puede; $('elegirCarpeta').textContent = sabe.hay ? 'Elegir otra carpeta' : 'Elegir la carpeta de datos';
  $('notaActuales').textContent = puede ? 'Con permiso, se lee al abrir y al volver y cada 30 segundos mientras esté visible y libre de edición. Es ESTANCO_ACTUALES, en el disco E.' : 'El ordenador lee los documentos. Aquí se muestra la última lectura que ha llegado.';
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
export function olvidarCarpeta() { $('registroChat').open = false; $('registroChat').hidden = true; sabe = {}; porMirar = false; loLeido(); aviso(); for (const i of ['resumenActuales', 'diceActuales', 'estadoLectura', 'resumenChat', 'listaChat']) $(i).textContent = ''; }
