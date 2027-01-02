import { crearLlave, abrirLlave, cambiarLlave, cerrarCaja, abrirCaja, azar, b64, guarda, saca } from './cofre.js';
import { atenderCompartido, borrarCompartido, olvidarCompartido } from './compartir.js';
import { loDeMedias, traerMedias, prepararMedias } from './medias.js';
import { aCentimos, euros, corta, larga, dia, sumarDias, diasEntre } from './dinero.js';
import { calcular, compararPagos, juntar, loQueFalta } from './saca.js';
import { pagoCambiado, vivos, aMano, dato, previsto, festivo, abiertoAntes } from './mano.js';
import { el, pintarMano, abrirLoQueFalta, abrirFila, olvidarMano, contador } from './apuntar.js';
import { pintarMirar, olvidarMirar, diceDiferencia, diceRacha } from './mirar.js';
import { diferencias } from './camino.js';
import { pintarHoy, irAlPedido, ir } from './portada.js';
import { alInicio, pintarAccesos, traer } from './pantallas.js';
import { pintarMargen } from './margen.js';
import { pintarPlan } from './plan.js';
import { conFiestas, calendariosVigentes } from './calendario.js';
import { pintarDonde, olvidarDonde } from './donde.js';
import { pintarMotor, olvidarMotor } from './motor.js';
import { recienPagada } from './corte.js';
import { conBases, porSitios } from './arqueo.js';
import './guia.js';
import { taparClaves } from './verclave.js';
import { pintarUltimo, olvidarUltimo } from './ultimo.js';
import { pintarGemelos, pintarPares } from './gemelos.js';
import { fotoDe, ponerFotos, pintarDesde, olvidarDesde, inicioCiclo, inicioPedido } from './desde.js';
import { fotoCiclo } from './ciclo.js';
import { diasDelCiclo, analisisDe, conPedido } from './jornada.js';
import { pintarDeja, olvidarDeja } from './deja.js';
import { pintarLibro, olvidarLibro } from './libro.js';
import { ultimaJornada, avanceTienda, seriesDe } from './jornada.js';
import { incidenciaLocal, falloAlGuardar, esperarCarpeta, comprobandoCarpeta } from './carpeta.js';
import { pintarPlaza, limpiarPlaza } from './plaza.js';
import { pintarExpediente } from './consulta.js';
import {confirmarLecturas,confirmarCambios} from './confirmar.js';
import {propuestaLocal} from './crear.js';
import {prepararDatos} from './expediente.js';
import { pintarMaquinas, olvidarMaquinas } from './maquinas.js';
import { gastos, pintarGastos, olvidarGastos } from './gastos.js';
import { prepararQuien, pintarQuien, ponQuien, pedirQuien, quienHecho, olvidarQuien } from './quien.js';
import { personas, mismo as firmaPersona } from './personas.js';
import { PROGRAMA, pintarVersion, repintarVersion, vigilarVersion, ponerNueva, aMedias } from './version.js';
import { pintarAgenda, olvidarAgenda, prepararAgenda, mirarSuper } from './agenda.js';
import { leerArchivos, faltan, aLocal } from './archivos.js';
import { juntarTodo, actualDe, repartirAvisos, esDeAplicacion, proximoCambio, yaLeido } from './actuales.js';
import { incorporar } from './lote.js';
import { rescateSinRevisar, mirarCarpeta, pintarCarpeta, prepararCarpeta, olvidarCarpeta, diceActualizar, estadoCarpeta, hayCarpeta, faltaPermiso, loLeido } from './carpeta.js';
import * as almacen from './almacen.js';
import * as puerta from './puerta.js';
import { viajar } from './viaje.js';
import { parientes, probar, abrirConNueva, yaNoVale, recerrar } from './mudanza.js';
import { hacerCopia, leerCopia, abrirCopia, exigirCopiaCompleta, llavesDe, anotaCopia, fecha } from './copia.js';
import { pintarRespaldo, olvidarRespaldo, copiarOriginales, resumen } from './respaldo.js';
import { admiteCero, admiteEjemplo, pintarEntrada, pintarConexion, llegar, decirConexion, olvidarConexion } from './conexion.js';
import { pintarTickets, subirTickets, olvidarTickets, coger } from './foto.js';
import { pintarAparatos, olvidarAparatos, avisarAparatos, yaSubido, nombreDe, momento } from './aparatos.js';

const $ = (id) => document.getElementById(id);
const nuevoId = () => b64(azar(9)).replace(/[+/]/g, (c) => (c === '+' ? '-' : '_'));
const MINUTOS_ABIERTA = 5;

let maestra = null, llave = null, aparato = null, mia = null; // mia: contenido de la caja de este aparato
let otras = new Map(); // aparato -> contenido
let ocultaDesde = 0;
let familia = null; // { antes, fuera, de }: qué es para este aparato cada contraseña
let cambios = [], viejas = []; // si la contraseña se cambió en otro aparato, y a qué aparatos les falta la nueva
const tipoAparato = () => (/Android|iPhone|Mobile/.test(navigator.userAgent) ? 'Móvil' : 'Ordenador');

// Una sola ventana abierta a la vez en cada aparato: dos se pisarían lo apuntado.
let soltar = null;
const cerrojo = () => new Promise((ok) => {
  if (soltar || !navigator.locks) { ok(true); return; }
  // El navegador puede resolver la promesa de la ventana anterior un poco
  // antes de hacer efectivo el relevo. Esperar turno sin quitarle nada a otra.
  const cancelar = new AbortController();
  const reloj = setTimeout(() => cancelar.abort(), 900);
  const liberado = navigator.locks.request('estanco', { signal:cancelar.signal }, l => {
    clearTimeout(reloj);
    if (!l) return ok(false);
    return new Promise(fin => {
      // La siguiente apertura espera la liberación efectiva de esta ventana.
      soltar = () => { fin(); return liberado; };
      ok(true);
    });
  }).catch(() => { clearTimeout(reloj); ok(false); });
});
const DOS = 'La aplicación ya está abierta en otra ventana de este aparato. Ciérrala y prueba otra vez';

const ver = (pantalla) => { for (const p of ['inicio', 'bloqueo', 'principal']) $(p).hidden = p !== pantalla; };
const aviso = (id, t = '', bien = false) => { $(id).textContent = t; $(id).classList.toggle('bien', bien); };

// Se guarda de uno en uno. `cierre` es con qué se cierran las cajas de esta apertura: si cambia la
// contraseña mientras algo espera su turno, se cierra ya con la nueva, aunque la pantalla se haya bloqueado.
let fila1 = Promise.resolve(), cierre = null;
const enFila = (hacer) => { const p = fila1.then(hacer); fila1 = p.catch(() => {}); return p; };
const sesion = () => cierre ??= { maestra, llave, aparato, leidos: new Set(), protegidos: new Set() };
function guardarMia() {
  const c = mia, s = sesion();
  c.vez += 1; c.guardado = new Date().toISOString();
  return enFila(async () => almacen.guardarCaja(await cerrarCaja(s.maestra, s.llave, s.aparato, c)));
}

// Una escritura fallida no debe incorporarse al reintentar o al guardar otra cosa.
function guardarEdicion(cambios) {
  const c=mia,s=sesion(),previos=Object.keys(cambios).map(k=>[k,c[k]]);
  const vigente=()=>c===mia&&cierre===s&&previos.every(([k,v])=>c[k]===v);
  return enFila(()=>confirmarCambios({c,s,vigente,cambios}));
}

// Se prepara una caja aparte. Ninguna otra función puede ver ni guardar las
// lecturas propuestas mientras IndexedDB no haya confirmado la transacción.
function guardarLote(previas,propuestas,validar,indice){
  const c=mia,m=maestra,s=sesion();
  const vigente=()=>m===maestra && c===mia && c.lecturas===previas;
  return enFila(async()=>{
    if(!vigente())throw new Error('Las lecturas han cambiado desde el inicio de la carga');
    // Comprobar la cuenta en una vista candidata. Ninguna lectura es visible todavía.
    if(propuestas.some(l=>l.tipo==='actuales'&&l.datos.libro)){
      const lote=[...propuestas,...[...otras.values()].flatMap(x=>x.lecturas??[])].filter(esDeAplicacion);
      const ahora=aLocal(new Date()),v=conBases(conFiestas(vivos(manuales()),lote));
      const d=juntarTodo(aMano(base(),manuales(),ahora.slice(0,10),v),lote,v,ahora);
      calcular(d,apuntes());
    }
    return confirmarLecturas({c,s,vigente,validar,propuestas,indice});
  });
}

async function leerDelAparato() {
  familia = await parientes(llave, maestra); cambios = []; viejas = [];
  otras = new Map(); mia = null;
  let danadas = 0;
  for (const caja of await almacen.leerCajas()) {
    try {
      const c = await abrirCaja(maestra, llave, caja);
      if (caja.aparato === aparato) mia = c; else otras.set(caja.aparato, c);
    } catch { danadas += 1; }
  }
  mia ??= { vez: 0, quien: '', nombre: tipoAparato(), apuntes: [], datos: null, lecturas: [], manuales: [] };
  return danadas;
}

let enMarcha = null;
// Actualizar lee la carpeta una sola vez. No iniciar otra lectura en el paso de aparatos.
const actualizarAparatos=()=>enMarcha??=alDia().finally(()=>{enMarcha=null});
const ponerAlDia=async()=>{
  const inicio=maestra;
  await leerRegistro(false,false);
  return inicio&&inicio===maestra?actualizarAparatos():false;
};
// Para lo que no puede coincidir con una puesta al día.
async function aSolas(hacer) {
  while (enMarcha) await enMarcha;
  const p = hacer(), mio = enMarcha = p.catch(() => {}).finally(() => { enMarcha = null; });
  try { return await p; } finally { await mio; }
}
// Devuelve si ha podido.
async function alDia() {
  if (!maestra || !puerta.hayAlmacen) return false;
  try {
    const m = maestra, r = await viaje();
    if (maestra !== m || r.cambios) return false;
    const hora = new Date();
    await almacen.guardarAjuste('alDia', hora.toISOString());
    pintar(r.sinAbrir ? `Al día, pero ${r.sinAbrir === 1 ? 'un aparato no se puede leer: tiene' : `${r.sinAbrir} aparatos no se pueden leer: tienen`} otra contraseña o su caja está dañada` : null).then(copiarOriginales); yaSubido(); subirTickets();
    return true;
  } catch (e) { pintar(e.dicho ? e.message : 'Sin conexión. Se ve lo último guardado en este aparato'); return false; }
}

async function viaje() {
  const m = maestra, l = llave, r = await viajar({ yo: aparato, familia: l.familia, de: familia.de, mia, otras, abre: (caja) => abrirCaja(m, l, caja), guardarMia, almacen, puerta });
  if (maestra !== m) return r;
  cambios = r.cambios ?? r.hermanas; viejas = r.viejas ?? [];
  if (r.cambios?.some((c) => c.aviso.fuera.includes(aparato))) await quedarFuera();
  else if (r.cambios) pintar('Falta la contraseña nueva. Se ve lo último guardado en este aparato');
  return r;
}

// A este aparato lo han dejado fuera desde otro: manda por última vez lo suyo, cerrado con la contraseña vieja, y borra lo que tiene.
async function quedarFuera() {
  await enFila(async () => {
    const propia = (await almacen.leerCajas()).find((c) => c.aparato === aparato);
    if (propia) await puerta.llevar(propia).catch(() => {});
    await almacen.vaciar(); await borrarCompartido();
  });
  bloquear(false); await puerta.olvidar(); aparato = llave = null; pintarEntrada(); ver('inicio');
  aviso('avisoUnir', 'Este aparato se ha dejado fuera desde otro. Los datos que tenía se han borrado');
}

function pedirDescarte(s, k, motivo, alCambiar = false) {
  if (s !== cierre || document.getElementById('decisionBorrador')) return Promise.resolve(false);
  const nombre = k === 'mediaCaja' ? 'la caja a medias' : 'el recuento a medias';
  const d = el('dialog'), titulo = el('h2','', 'Revisar ' + nombre);
  d.id = 'decisionBorrador'; titulo.id = 'queBorrador'; d.setAttribute('aria-labelledby',titulo.id);
  d.style.cssText = 'max-width:min(26rem,92vw);border:0;border-radius:16px;padding:20px;box-sizing:border-box';
  const accion = el('button','',alCambiar ? 'Descartar y seguir' : 'Descartar este borrador');
  const cancelar = el('button','',alCambiar ? 'Conservar y cancelar el cambio' : 'Conservar el borrador');
  const texto = el('p','',motivo + '. Las cajas y los recuentos ya guardados se conservan.');
  accion.type = cancelar.type = 'button'; cancelar.autofocus = true;
  accion.id = 'descartarPrimero'; cancelar.id = 'conservarBorrador';
  cancelar.onclick = () => d.close();
  accion.onclick = () => {
    texto.textContent = 'Se perderá solo ' + nombre + ' de este aparato. No se podrá recuperar.';
    accion.textContent = 'Sí, descartar ' + nombre;
    accion.id = 'confirmarDescarte'; accion.onclick = () => d.close('si');
    cancelar.focus();
  };
  return new Promise(resolve => {
    d.onclose = () => { d.remove(); resolve(d.returnValue === 'si' && s === cierre); };
    d.append(titulo,texto,cancelar,accion); document.body.append(d); d.showModal();
  });
}

async function revisarProtegido(s,k,x,motivo) {
  if (s !== cierre) return;
  s.protegidos.add(k);
  if (!x || !await pedirDescarte(s,k,motivo)) {
    if (s === cierre) aviso('recuperado', motivo + '. Se conserva aquí. Hasta revisarlo no se guardará otro borrador de ese tipo');
    return;
  }
  try {
    await enFila(async () => {
      if (s !== cierre) return;
      await almacen.descartarBorrador(k,x,s.llave.familia);
      s.protegidos.delete(k); s.leidos.add(k);
    });
    if (s === cierre) aviso('recuperado', 'Borrador descartado. Ya puedes dejar otro a medias', true);
  } catch {
    if (s === cierre) aviso('recuperado', 'No se ha podido descartar el borrador. Vuelve a abrir la aplicación para revisarlo');
  }
}

// Pasa todo lo de este aparato a otra contraseña, de una vez. `yo` cambia si vuelve uno que se había dejado fuera.
async function mudarse(n, yo = aparato) {
  const m = maestra, dentro = { mia, otras }, s = sesion(), antes = familia.fuera;
  await enFila(async () => {
    // Al entrar directamente con la nueva todavía no se ha mostrado el formulario.
    // Esperar las escrituras anteriores y preparar todo antes de abrir la transacción.
    const cajas = await recerrar({ ...n, yo, ...dentro });
    const borradores = tomarBorradores(s), originales = {}, descartes = [];
    for (const k of ['medias', 'mediaCaja']) {
      const x = originales[k] = await almacen.leerAjuste(k);
      if (x == null) continue;
      try {
        const anterior = await saca(s.maestra, x, k);
        JSON.parse(new TextDecoder().decode(anterior));
        if (!Object.hasOwn(borradores, k)) borradores[k] = anterior;
      } catch {
        s.protegidos.add(k);
        const motivo = k === 'mediaCaja' ? 'No puedo abrir el borrador de la caja' : 'No puedo abrir el borrador del recuento';
        if (!await pedirDescarte(s,k,motivo,true)) {
          throw Object.assign(new Error(motivo + '. Se conserva el borrador y aquí sigue la contraseña anterior'), { borrador:true });
        }
        borradores[k] = null; descartes.push(k);
      }
    }
    const listos = await cerrarBorradores(n.maestra, borradores);
    if (s !== cierre) throw Object.assign(new Error('Sesión cerrada. Vuelve a entrar'), {borrador:true});
    try {
      await almacen.mudar(cajas, n.llave, yo, listos, { originales, familia:s.llave.familia });
    } catch {
      throw Object.assign(new Error('No se pudo completar el cambio. Vuelve a entrar para comprobar los borradores'), {borrador:true});
    }
    for (const k of descartes) { s.protegidos.delete(k); s.leidos.add(k); }
    Object.assign(s, { maestra: n.maestra, llave: n.llave, aparato: yo }); llave = n.llave; aparato = yo;
  });
  if (maestra !== m) return; // se ha cerrado con llave mientras tanto
  maestra = n.maestra; familia = await parientes(llave, maestra); cambios = []; viejas = [];
  await puerta.abrir(maestra, llave, familia.antes); if (!mia) return;
  await guardarMia(); await pintar();
  // Se cambió a la vez en dos aparatos: vale la otra, y puede no saber a quién se dejó fuera desde aquí.
  const sinDejar = [...antes].filter((x) => !familia.fuera.has(x)).map((x) => nombreDe(otras.get(x)));
  if (sinDejar.length) avisarAparatos(`Vuelve a pulsar «Se ha perdido» en: ${sinDejar.join(', ')}`);
}
async function cambiarContrasena(ahora, nueva, fuera) {
  const fallo = await aSolas(async () => {
    if (puerta.hayAlmacen) {
      let r; try { r = await viaje(); } catch (e) { return e.dicho ? e.message : 'Para esto hace falta conexión'; }
      if (r.cambios || r.hermanas.length) return 'La contraseña ya se ha cambiado en otro aparato. Escribe esa arriba del todo';
    }
    const n = await cambiarLlave(ahora, llave, nueva, { fuera, quien: `«${nombreDe(mia)}»${mia.quien ? ` (${mia.quien})` : ''}`, cuando: new Date().toISOString() });
    if (!n) return 'La contraseña de ahora no es esa';
    try { await mudarse(n); } catch (e) { if (e.borrador) return e.message; throw e; }
    return null;
  });
  // La nueva ya vale aquí. Hasta que no se sube, los demás no se enteran.
  return fallo ? { fallo } : { subida: await ponerAlDia() || !puerta.hayAlmacen };
}

// Todo lo que hay en este aparato, cerrado, para llevarlo en un archivo. Antes intenta traer lo último de los demás.
async function copiar() {
  const alDia = await ponerAlDia() || !puerta.hayAlmacen;
  if (!maestra) return null;
  return aSolas(async () => {
    await enFila(() => {}); const m = maestra, l = llave; if (!m) return null;
    return { alDia, maestra: m, ...await hacerCopia({ maestra: m, llave: l, cajas: await almacen.leerCajas(), cuando: new Date().toISOString() }) };
  });
}
async function marcarCopia(anota) { if (!mia) return; mia.copia = anota(mia.copia); await guardarMia(); await pintar(); ponerAlDia(); }
// Con qué se abre una copia de esa contraseña: la de ahora, una anterior o ninguna que se conozca aquí.
const llaveDe = (f) => { if (f === llave.familia) return { maestra, vieja: false }; const a = familia.antes.find((x) => x.familia === f); return a ? { maestra: a.maestra, vieja: true } : null; };

const contenidos = () => [mia, ...otras.values()].filter(Boolean);
// `base`: el ejemplo inventado o, si alguien ya ha empezado de verdad, lo suyo. Nunca se mezclan.
const base = () => contenidos().map((c) => c.datos).filter(Boolean).sort((a, b) => (b.empezado ?? '').localeCompare(a.empezado ?? ''))[0];
const deVerdad = () => Boolean(base()?.empezado);
// El filtro afecta solo a la consulta. Conservamos los datos históricos de las cajas.
const lecturas = () => (deVerdad() ? contenidos().flatMap(c=>c.lecturas??[]).filter(esDeAplicacion) : []);
const manuales = () => (deVerdad() ? contenidos().flatMap((c) => c.manuales ?? []).filter((m) => m.creado >= base().empezado) : []);
// Lo puesto a mano y, además, las fiestas del calendario.
const sabido = () => conBases(conFiestas(vivos(manuales()), lecturas()));
const datos = () => { const ahora = aLocal(new Date()); return deVerdad() ? juntarTodo(aMano(base(), manuales(), ahora.slice(0, 10), sabido()), lecturas(), sabido(), ahora) : base(); };
// Los números vienen de los Excel: entonces no se piden los archivos de la mañana (S32). Con el libro de 2027 sí: el día a día lo ponen ellos.
const conLibro = () => deVerdad() && Boolean(actualDe(lecturas())?.datos.libro), conExcel = () => deVerdad() && Boolean(actualDe(lecturas())) && !conLibro();
const apuntes = () => contenidos().flatMap((c) => c.apuntes).filter((a) => a.creado >= (base()?.empezado ?? ''));
const EMPEZAR = { ajustes: { turnos: [{ nombre: 'mañana', abre: '09:30', cierra: '14:30' }, { nombre: 'tarde', abre: '17:00', cierra: '21:00' }], cerrado: [0] } };

const GRUPOS = [['pagar', 'Hay que pagar'], ['antes', 'Otros pagos antes de la saca'], ['hay', 'Hay'], ['espera', 'Se espera'], ['aparte', 'No está contado']];
const dos = (l) => (l.sinCifra ? '—' : l.normal == null ? 'falta' : (l.poco ?? l.normal) !== l.normal ? `${euros(l.normal)} / ${euros(l.poco)}` : euros(l.normal));

function fila(l, abierta) {
  const izq = el('div'); izq.append(el('div', '', l.texto));
  if (l.estado) izq.append(el('small', '', l.estado));
  const cuerpo = [izq, el('strong', l.normal == null && !l.sinCifra ? 'duda' : '', dos(l))];
  if (!l.partes) { const f = el('div', 'linea'); f.append(...cuerpo); return f; }
  const d = el('details'), s = el('summary', 'linea'); d.open = abierta; d.dataset.texto = l.texto;
  s.append(...cuerpo); d.append(s, ...l.partes.map((p) => fila(p))); return d;
}

const diceSaldo = (n) => (n > 0 ? 'FALTAN ' : n < 0 ? 'SOBRAN ' : 'JUSTO ') + euros(Math.abs(n));
function enDos(id, texto) {
  const k = texto.indexOf(' ');
  $(id).replaceChildren(el('span', '', texto.slice(0, k)), texto.slice(k));
}

function pintarComparacion(c) {
  $('escenarioSin').hidden = $('rotuloCon').hidden = $('verPrevistos').hidden = !c;
  $('comparacionSaca').classList.toggle('compara', !!c);
  $('totalPrevistos').textContent = c ? euros(c.total) : '';
  if (!c) { $('sinOtros').replaceChildren(); return; }
  enDos('sinOtros', diceSaldo(c.sinOtros));
  enDos('cifra', diceSaldo(c.conOtros));
}

// Se abre el desglose de la cuenta que dio las cifras. No hay un segundo
// listado que pueda incluir un recibo ya abonado o una previsión sin fecha.
$('verPrevistos').addEventListener('click', () => {
  const h = $('grupoPrevistos');
  if (!h || $('verPrevistos').hidden) return;
  $('cuenta').querySelector('details').open = true;
  traer(h);
  h.focus({ preventScroll: true });
});

// El chat y la portada usan la misma distribución del dinero. Si alguna
// cantidad falta, no se presenta la suma de las conocidas como un total.
function resumenDeHoy(d, r) {
  const panel = $('saldoHoy');
  panel.replaceChildren();
  const foto = deVerdad() && conLibro() && !r.incompleta.length && !incidenciaLocal() ? porSitios(d,r) : null;
  panel.hidden = !foto;
  if (!foto) return;
  const fila = (nombre, importe, clase) => {
    const linea = el('div', clase);
    linea.append(el('span','',nombre),el('strong','',importe == null ? 'Por comprobar' : euros(importe)));
    panel.append(linea);
  };
  const motivo = r.dudaMinuto || r.incompleta?.find(t=>t.startsWith('El corte cero') || t.startsWith('Repetir el recuento') || t.startsWith('Confirmar la tarde del')) || d.dudas?.[0];
  if (motivo) {
    fila('Disponible',null,'totalHoy');
    panel.append(el('div','lugarHoy',motivo));
    return;
  }
  fila('Disponible',foto.total,'totalHoy');
  for (const s of foto.sitios) {
    const nombre = s.id.startsWith('banco ') ? s.texto.replace(/^Banco Banco /,'Banco ') : s.texto;
    fila(nombre,s.importe,'lugarHoy');
  }
}
function accionesPlan(d){
 const propietario=mia,inicio=maestra,anteriores=mia.lecturas;
 const sigue=()=>maestra&&maestra===inicio&&mia===propietario&&mia.lecturas===anteriores&&!incidenciaLocal();
 return {
  crear:async campos=>{
    if(!sigue())throw Error('Sesión cambiada');
    return propuestaLocal({...campos,hecha:aLocal(new Date()),d,v:sabido(),lecturas:lecturas()});
  },
  guardar:async propuesta=>{
    if(!sigue()||!propuesta.localR15||propuesta.tipo!=='hipotesis'||propuesta.cuando.slice(0,10)!==aLocal(new Date()).slice(0,10))throw Error('Propuesta caducada');
    const siguientes=[...(anteriores??[]),propuesta];
    prepararDatos([...lecturas(),propuesta],[],aLocal(new Date()));
    if(!await guardarLote(anteriores,siguientes))throw Error('Guardado interrumpido');
    await pintar('Guardada la versión propia');
  }
 };
}
async function pintar(estado) {
  if (!maestra || !mia) return;
  const apertura = mia, clave = maestra;
  const cuando = await almacen.leerAjuste('alDia');
  if (apertura !== mia || clave !== maestra) return;
  let d = datos();
  cambioDeSaldo = d && conLibro() ? proximoCambio(actualDe(lecturas()).datos,d.ahora) : '';
  // Repintar al acabar el turno aunque no llegue un fichero nuevo.
  for (const t of d?.turnos ?? []) if (t.hastaParcial && t.dia === dia(d.ahora)) {
    const hora = d.ajustes.turnos.find(h=>h.nombre===t.turno)?.cierra;
    const fin = t.dia+'T'+hora;
    if (hora && d.ahora<fin && (!cambioDeSaldo || fin<cambioDeSaldo)) cambioDeSaldo=fin;
  }
  if(d && deVerdad() && !conLibro()) d={...d,dudas:['Falta validar la apertura de la aplicación',...(d.dudas??[])]};
  if (d && deVerdad() && incidenciaLocal()) d={...d,dudas:[incidenciaLocal(),...(d.dudas??[])]};
  if (d && deVerdad() && rescateSinRevisar())
    d = { ...d, dudas:['La recuperación está pendiente de revisión', ...(d.dudas ?? [])] };
  const ultimaConexion = cuando && puerta.hayAlmacen ? new Date(cuando) : null;
  const sincronizacion = ultimaConexion ? 'Última sincronización el ' + ultimaConexion.toLocaleDateString('es-ES') + ' a las ' + ultimaConexion.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
  aviso('estado', [estado, sincronizacion].filter(Boolean).join(' · ') || (puerta.hayAlmacen ? 'Sin poner al día todavía' : 'Guardado solo en este aparato'));
  ponerBoton();
  $('formApunte').hidden = $('entrada').hidden = !d; $('mano').hidden = !deVerdad();
  $('principal').classList.toggle('lecturaDudosa',Boolean(deVerdad() && incidenciaLocal()));
  $('ejemploAntiguo').hidden = !d || deVerdad();
  $('cinta').textContent = !d ? 'ESTANCO' : deVerdad() ? (conLibro() ? 'Registro de 2027' : 'Apertura pendiente') : 'EJEMPLO · Datos ficticios';
  pintarTickets({ vivas: () => (maestra ? [{ familia: llave.familia, maestra }, ...familia.antes] : []), recordar: async (q) => { if (mia && mia.quien !== q) { mia.quien = q; await guardarMia(); } } });
  pintarQuien({ persona: mia.persona, ultimo: mia.quien, nombres: personas(contenidos()), verdad: deVerdad(), guardar: async (n) => { mia.persona = n; await guardarMia(); await pintar(); ponerAlDia(); } });
  if (!d) { // Aparato recién conectado: sin datos no se enseña ninguna cifra
    limpiarPlaza();
    pintarExpediente(null);
    pintarComparacion(null);
    pintarPares(null); pintarMirar(null); pintarMargen(null); pintarPlan(null); pintarHoy(null); pintarDonde(null); pintarMotor(null); pintarUltimo(null); pintarDesde(null); pintarGemelos(null); pintarDeja(null); pintarMaquinas(null); pintarGastos(null); pintarLibro(null);
    for (const i of ['titulo', 'dias', 'sin', 'fecha']) $(i).textContent = ''; for (const i of ['lineas', 'segun', 'avisos']) $(i).replaceChildren(); $('avisos').hidden = true;
    $('saldoHoy').replaceChildren(); $('saldoHoy').hidden = true;
    $('cifra').textContent = 'Aún no han llegado los datos'; $('cifra2').textContent = puerta.hayAlmacen ? 'Saldrán cuando este aparato se ponga al día con los demás' : 'Este aparato no está conectado con los demás'; pintarAccesos(); return;
  }
  const r = calcular(d, apuntes());
  const ya = deVerdad() && !rescateSinRevisar() ? recienPagada(d, sabido()) : null; // recién pagada: empieza la cuenta de la siguiente
  $('titulo').textContent = d.saca?.pago ? `Saca del ${larga(d.saca.pago)}` : ya ? `Saca ${ya.saca ? `del ${larga(ya.saca)}` : 'de hoy'}` : 'Próxima saca: sin apuntar';
  const dice = diceSaldo;
  const comparacion = ya ? null : compararPagos(r);
  const falta = r.incompleta.length > 0 || (!ya && !comparacion);
  resumenDeHoy(d,r);
  if (!comparacion) $('cifra').textContent = ya ? 'PAGADA' : comprobandoCarpeta() ? 'Comprobando…' : 'Cuenta incompleta';
  pintarComparacion(comparacion);
  const van = d.saca?.pago ? diasEntre(dia(d.ahora), d.saca.pago) : null; $('dias').textContent = van === null ? '' : van < 0 ? `Pagos hasta hoy, ${corta(d.ahora)}` : van === 0 ? 'es hoy' : van === 1 ? 'es mañana' : `quedan ${van} días`;
  const preveVentas = !ya && !falta && r.lineas.some(l => l.grupo==='espera' && (l.normal>0 || l.poco>0));
  if (preveVentas) {
    const escenario = el('span','','Si se vende lo previsto');
    escenario.style.display='block';
    $('dias').append(escenario);
  }
  const hay = r.lineas.filter((l) => l.grupo === 'hay'), tengo = !r.dudaMinuto && hay.length && hay.every((l) => l.normal != null || l.sinCifra);
  $('cifra2').textContent = ya ? tengo ? `Hay ${euros(r.total('hay', 'normal'))} para la siguiente. El corte cero, hecho` : 'Y el corte cero, hecho. Lo que entre desde ahora es para la siguiente' : falta ? `No se sabe: ${loQueFalta(r.incompleta) || 'Revisa los importes de la cuenta'}` : r.poco === r.normal ? (preveVentas ? 'La previsión es la misma si se vende poco' : 'No queda ninguna venta por esperar') : `${dice(r.poco)} si se vende poco`;
  if (!ya && !comparacion && comprobandoCarpeta()) $('cifra2').textContent = 'Se está leyendo el registro';
  if (!ya && !falta && r.poco !== r.normal) enDos('cifra2', `${dice(r.poco)} si se vende poco`);
  const sin = [dice(r.normalSin).toLowerCase()];
  if (r.poco !== r.normal) sin.push(r.normalSin >= 0 && r.pocoSin >= 0 ? euros(r.pocoSin) : dice(r.pocoSin).toLowerCase());
  // Saca siguiente según el registro o sus documentos.
  const deEsta = ya && (conExcel() || conLibro()) && !d.saca ? r.incompleta.filter((t) => !['Cuánto es la saca y qué día', 'Previsión de ventas'].includes(t)) : null;
  $('sin').textContent=deEsta?'Cuando consten la próxima saca o sus facturas, verás cuánto falta.'+(deEsta.length?' Falta comprobar '+loQueFalta(deEsta):''):ya?'Para la siguiente queda por comprobar '+loQueFalta(r.incompleta):falta?'':'Sin huchas ni banco, '+sin.join(' y ')+'. Lo que se cobre por Bizum no estará en efectivo.';
  // Con cada máquina y sin ninguna: no siempre da tiempo a recogerlas todas.
  $('segun').replaceChildren(...(falta ? [] : r.segun).map((s) => { const li = el('li', 'linea'), t = el('span', '', s.texto); for (const m of s.con.length === 1 ? s.con : []) { const c = deVerdad() && dato(vivos(manuales()), `como|${m}`)?.texto; if (c) t.append(el('small', '', c)); } const n = el('span', '', dice(s.normal).toLowerCase()); if (s.poco !== s.normal) n.append(el('small', '', `${dice(s.poco).toLowerCase()} si se vende poco`)); li.append(t, n); return li; }));
  const suyo = conLibro() ? actualDe(lecturas()).cuando : null, x = suyo ?? d.excel?.desde, ultima = deVerdad() ? lecturas().filter((l) => !['actuales', ...(x ? ['calendario', 'super'] : [])].includes(l.tipo) && !(x && !suyo && l.cuando <= d.excel.hasta)).map((l) => l.cuando).sort().at(-1) : d.ahora;
  // Siempre a la vista, de qué fecha son los números.
  $('fecha').textContent = [x && `${suyo ? 'Registro' : 'Excel'} del ${corta(x)} a las ${x.slice(11)}`, ultima ? `${x ? 'archivos' : 'Datos'} del ${corta(ultima)} a las ${ultima.slice(11)}` : x ? '' : 'Sin archivos todavía'].filter(Boolean).join(' · ');
  $('actuales').hidden = !deVerdad(); if (deVerdad()) pintarCarpeta(actualDe(lecturas()), d.excel);
  const { tuyos, excel: suyos } = repartirAvisos(r.avisos, d.avisosExcel);
  const rojos = tuyos.filter((x) => !x.startsWith(`Falta la caja del ${corta(dia(d.ahora))},`)); // la de hoy ya está en «Lo de hoy»
  $('avisos').replaceChildren(...rojos.map((x) => el('li', '', x))); $('avisos').hidden = !rojos.length;
  $('avisosExcel').replaceChildren(...suyos.map((x) => el('li', '', x))); $('paraExcel').hidden = !suyos.length;
  const caja = $('lineas'), abiertas = new Set([...caja.querySelectorAll('details[open]')].map((x) => x.dataset.texto));
  caja.replaceChildren();
  for (const [g, nombre] of GRUPOS) {
    const ls = r.lineas.filter((l) => l.grupo === g);
    if (!ls.length && !(g === 'antes' && comparacion)) continue;
    const h = el('h2', 'linea'); h.append(el('span', '', nombre));
    if (g === 'antes') { h.id = 'grupoPrevistos'; h.tabIndex = -1; }
    // El desglose de «Hay» tampoco debe mostrar un saldo aún sin comprobar.
    if (g === 'hay' && r.dudaMinuto) {
      h.append(el('span', '', 'Por comprobar'));
      caja.append(h, el('p', 'nota', r.dudaMinuto));
      continue;
    }
    if (g !== 'aparte') h.append(el('span', '', ls.some((l) => l.normal == null) ? 'incompleto' : dos({ normal: r.total(g, 'normal'), poco: r.total(g, 'poco') })));
    caja.append(h, ...ls.map((l) => fila(l, abiertas.has(l.texto))));
    if (!ls.length) caja.append(el('p', 'nota', 'No hay otros pagos previstos hasta la saca.'));
  }
  const preve = (m, f) => (deVerdad() ? previsto(sabido(), m, f) : null);
  pintarMargen({ d, r, apuntes: apuntes(), preve }, () => ir('ensayo')); pintarPlan({ d, r, apuntes: apuntes(), preve });
  pintarMirar({ d, r, apuntes: apuntes(), preve, lecturas: deVerdad() ? lecturas() : [], ajustes: d.ajustes, hoy: dia(d.ahora) });
  $('ponerFalta').hidden = !(falta && deVerdad()) || deEsta?.length === 0;
  if (deVerdad()) pintarMano({ v: sabido(), manuales: manuales(), d, r, lecturas: lecturas(), hoy: dia(d.ahora), ahora: d.ahora, reloj: () => aLocal(new Date()), guardar: guardarMano, nuevoId, apartar });
  ponerTurnos(d); ponerFaltan();
  const cal = { hoy: dia(d.ahora), v: deVerdad() ? sabido() : new Map(), cerrados: d.ajustes.cerrado, lecturas: deVerdad() ? lecturas() : [] };
  const motor = pintarMotor(deVerdad() ? { base: aMano(base(), manuales(), cal.hoy, cal.v), lecturas: cal.lecturas, v: cal.v, ahora: d.ahora, hoy: cal.hoy, apuntes: apuntes(), r } : null);
  pintarHoy({ d, r, apuntes: apuntes(), v: cal.v, cal, motor, falta: deVerdad() && !conExcel() ? { ...faltan(lecturas(), cal.hoy, base().ajustes, cal.v), recoge: conLibro() } : null }); pintarAgenda(cal); pintarDonde(deVerdad() ? { d, r, v: cal.v, ls: lecturas() } : null);
  pintarPares(deVerdad() && !incidenciaLocal() ? d.paresLibro : null, cambios => {
    if (!maestra || incidenciaLocal() || !deVerdad()) return 'Vuelve a abrir la aplicación antes de confirmar.';
    return guardarMano(cambios, mia.persona || mia.quien || 'Sin decir');
  });
  pintarGemelos(deVerdad() ? { v: cal.v, hoy: cal.hoy, guardar: guardarMano, quien: () => mia.persona || $('quienMano').value.trim() || mia.quien || 'Sin decir' } : null);
  pintarDeja(deVerdad() ? cal : null); pintarMaquinas(deVerdad() ? { lecturas: lecturas(), ahora: d.ahora } : null); pintarGastos(deVerdad() ? lecturas() : null, d.movs, d.ahora); pintarLibro(deVerdad() ? lecturas() : null);
  const actualCiclo=deVerdad() && conLibro() && !incidenciaLocal() && !r.incompleta.length ?
    conPedido(fotoCiclo(d,r,diasDelCiclo(cal.lecturas,d)),cal.lecturas) : null;
  guardarFotos(pintarDesde(deVerdad() && !incidenciaLocal() ? fotoDe(d, r) : null,actualCiclo));
  pintarUltimo(deVerdad() ? { contenidos: contenidos(), manuales: manuales(), apuntes: apuntes(), lecturas: lecturas(), ahora: new Date().toISOString(), hoy: cal.hoy } : null);
  const ciclo=actualCiclo && inicioCiclo() ? {inicio:inicioCiclo(),pedido:inicioPedido(),ahora:actualCiclo} : null;
  if(ciclo){
    const desde=dia(ciclo.ahora.corte||ciclo.inicio.cuando);
    const g=gastos(cal.lecturas,{desde,movs:d.movs,ahora:d.ahora});
    ciclo.gastos={confirmados:g.hechos.filter(x=>x.dia<=cal.hoy),sin:g.sin.filter(x=>x.dia<=cal.hoy)};
  }
  const analisis=actualCiclo?analisisDe(cal.lecturas,d,r,cal.v):null;
  const jornada=deVerdad()?ultimaJornada(cal.lecturas,d.revisarCorte?null:d.pagada,d.ajustes.turnos):d.jornadaEjemplo;
  if(deVerdad()&&conLibro()&&jornada&&!incidenciaLocal()&&r.incompleta.length&&d.saca?.pago&&Array.isArray(d.ajustes?.turnos))
    jornada.avance=avanceTienda(seriesDe(cal.lecturas,d,cal.v),d.saca.pago);
  pintarPlaza({d,r,analisis,jornada,ciclo,ejemplo:!deVerdad(),ir});
  if(suyo) $('modoCopia').textContent=(incidenciaLocal()?'Corte anterior':'Registro')+' · '+corta(suyo)+' · '+suyo.slice(11,16);
  const verExpediente=deVerdad()&&conLibro()&&!incidenciaLocal();
  pintarExpediente(verExpediente?d:null,verExpediente?accionesPlan(d):null);
  pintarCambiada();
  pintarVersion(deVerdad() ? { cajas: [[aparato, mia], ...otras], yo: aparato, fuera: familia.fuera } : null);
  pintarAparatos({ yo: aparato, cajas: [[aparato, mia], ...otras], fuera: familia.fuera, viejas, google: puerta.conGoogle && puerta.hayAlmacen, cambiar: cambiarContrasena });
  pintarConexion(deVerdad(), async () => { await pintar(); }, ponerAlDia);
  pintarRespaldo({ contenidos: contenidos(), familia: llave.familia, empezado: base()?.empezado, verdad: deVerdad(), copiar, marcar: marcarCopia, llaveDe, con: () => ({ maestra, llave }),
    paraExcel: () => { const x = datos(), a = apuntes(); return { d: x, r: calcular(x, a), contenidos: contenidos(), apuntes: a, lecturas: lecturas(), manuales: manuales(), verdad: deVerdad() }; } });
  pintarAccesos();
  $('cuantos').textContent = contenidos().length === 1 ? 'Datos de 1 aparato' : `Datos de ${contenidos().length} aparatos`;
}

function pintarCambiada() {
  $('formCambiada').hidden = !cambios.length; if (!cambios.length) return;
  const { quien, cuando } = cambios[0].aviso;
  $('diceCambiada').textContent = `Se cambió en ${quien} el ${momento(cuando)}. Escríbela aquí para seguir al día. No se pierde nada de lo apuntado.`;
}

// Con el reloj por detrás del día en que se empezó, lo apuntado no contaría y nadie se enteraría.
const relojMal = () => (deVerdad() && new Date().toISOString() < base().empezado ? 'La fecha o la hora de este aparato va atrasada. Ponla en automático y guarda otra vez' : null);
// Lo puesto a mano: cada cambio dice a cuáles sustituye. Lo anterior se conserva.
async function guardarMano(cambios, quien, vista) {
  const malo = relojMal(); if (malo) return malo;
  const v = vivos(manuales()), creado = new Date().toISOString();
  const cambiado = pagoCambiado(cambios, vista, v);
  if (cambiado) return cambiado;
  const nuevos=[];
  for (const [clave, datos] of cambios) {
    const x = v.get(clave);
    if (x ? x.distintos.length === 1 && JSON.stringify(x.distintos[0].datos) === JSON.stringify(datos) : datos === null) continue;
    nuevos.push({ id: nuevoId(), clave, datos, quien, antes: x?.ids ?? [], creado });
  }
  if(!nuevos.length)return null;
  if(!await guardarEdicion({quien,manuales:[...(mia.manuales??[]),...nuevos]}))return 'Vuelve a abrir la aplicación para comprobar lo guardado';
  await pintar(); ponerAlDia(); return null;
}

// Registro local y archivos de la jornada.
// Una lectura que sustituye a las suyas de antes: el calendario y el horario del súper.
async function soloUna(l) {
  if (!mia || !deVerdad()) return;
  const lecturas = mia.lecturas ?? [];
  const guardar = l.tipo==='calendario' ? [...new Set(calendariosVigentes([...lecturas,l]).map(x=>x.l))] : [l];
  if(!await guardarEdicion({lecturas:[...lecturas.filter(x=>x.tipo!==l.tipo),...guardar]}))return;
  await pintar(); ponerAlDia();
}
const guardarSuper = (x) => soloUna({ clave: 'super', tipo: 'super', id: nuevoId(), cuando: `${x.desde}T00:00`, leido: new Date().toISOString(), datos: x });
// Una vuelta cada vez, hasta guardar lo leído: así la siguiente ya lo tiene y no lo abre de nuevo. Lo de los demás aparatos va fuera de la fila.
let vueltas = Promise.resolve();
async function leerRegistro(pidiendo=false,avisar=true){
  const m=maestra;
  const p=vueltas.then(()=>m&&maestra===m?unaVuelta(pidiendo):false);
  vueltas=p.catch(()=>{});
  if(await p&&avisar&&m===maestra)await actualizarAparatos();
}
async function unaVuelta(pidiendo) {
  if (!maestra || !deVerdad()) return;
  const antes = incidenciaLocal(), m = maestra, propia = mia;
  const lote=await mirarCarpeta(pidiendo, lecturas(), base().ajustes.turnos);
  if(maestra!==m || mia!==propia)return;
  if(!lote){
    if(!pidiendo&&incidenciaLocal())aviso('avisoActualizar',faltaPermiso()?TOCA:incidenciaLocal());
    if(antes!==incidenciaLocal())await pintar();
    else {pintarCarpeta(actualDe(lecturas()),datos()?.excel);ponerBoton();}
    return;
  }
  const {libros=[],calendario,dia:xs=[],confirmar}=lote;
  const previas=mia.lecturas,antiguas=previas??[],tengo=new Set(lecturas().map(x=>x.id));
  const altas=xs.filter(x=>!tengo.has(x.id));
  const nuevos=libros.filter(l=>!yaLeido(lecturas(),l));
  const cambia=altas.length || nuevos.length || (calendario&&!tengo.has(calendario.id));
  if(cambia){
    const unidas=incorporar(antiguas,{calendario,dia:altas,libros:nuevos});
    try{if(!await guardarLote(previas,unidas,lote.validar,lote.indice))return false;}
    catch(error){
      if(maestra===m && mia===propia){falloAlGuardar(error);await pintar();}
      return false;
    }
  }
  if(maestra!==m || mia!==propia)return;
  if(confirmar)await confirmar();
  if(!pidiendo&&(cambia||antes!==incidenciaLocal()))aviso('avisoActualizar');
  if(cambia || antes!==incidenciaLocal())await pintar();
  else { pintarCarpeta(actualDe(lecturas()), datos()?.excel); ponerBoton(); }
  return Boolean(cambia);
}

const TOCA = 'Toca «Actualizar» para ver si hay números nuevos.';
function ponerBoton() {
  const sin = !(puerta.hayAlmacen || (deVerdad() && hayCarpeta())); if ($('actualizar').hidden !== sin) { $('actualizar').hidden = sin; repintarVersion(); }
  const dice = $('avisoActualizar').textContent; if (faltaPermiso() ? !dice : dice === TOCA) aviso('avisoActualizar', faltaPermiso() ? TOCA : '', true);
}
// Un solo botón para todo: los Excel de la carpeta, lo de los demás aparatos y el programa. Siempre dice en qué ha quedado.
async function actualizarTodo() {
  const b = $('actualizar'), m = maestra; if (!m || b.disabled) return;
  const antes = actualDe(lecturas())?.id; let alDia = false, carpeta = {};
  b.disabled = true; b.textContent = 'Actualizando…'; aviso('avisoActualizar');
  try { await leerRegistro(true,false); if(maestra!==m)return; alDia = await actualizarAparatos(); if (maestra === m && await ponerNueva()) return; carpeta = await estadoCarpeta(); } catch (e) { console.error(e); } finally { b.disabled = false; b.textContent = 'Actualizar'; }
  if (maestra !== m) return;
  const l = actualDe(lecturas()), { texto, bien } = diceActualizar({ ...carpeta, ...loLeido(), libro: conLibro(), nuevo: Boolean(l) && l.id !== antes, de: l && (conLibro() ? l.cuando : datos()?.excel?.desde ?? l.datos.actual), conectado: puerta.hayAlmacen, alDia });
  aviso('avisoActualizar', texto, bien);
}

function ponerFaltan() {
  $('empezar').hidden = deVerdad(); $('faltan').hidden = !deVerdad() || conExcel(); $('entradaNota').hidden = !(conExcel() || conLibro());
  $('entradaNota').textContent='El Arquitecto Contable comprueba los originales del día. Si hace falta revisar alguno por separado, puedes abrirlo aquí en la copia.';
  $('entradaTitulo').textContent='Documentos del día';
  if (!deVerdad() || conExcel()) return;
  const { cuenta, resto } = faltan(lecturas(), aLocal(new Date()).slice(0, 10), base().ajustes, sabido());
  const cuantos=cuenta.length+resto.length;
  $('faltanTitulo').textContent=cuantos===1?'Una comprobación pendiente':cuantos?cuantos+' comprobaciones pendientes':'Sin avisos en los documentos revisados';
  $('faltanCuenta').replaceChildren(...cuenta.map((t) => el('li', '', t)));
  $('faltanResto').replaceChildren(...resto.map((t) => el('li', '', t))); $('faltanNota').hidden = !resto.length;
}

const DICE = { nuevo: 'Leído', cambia: 'Leído, sustituye a otro', repetido: 'Repetido', viejo: 'Antiguo', aparte: 'No suma', desconocido: 'No lo conozco', error: 'No vale' };
async function meter(archivos) {
  if (!maestra || !archivos.length) return;
  $('entrada').querySelector('details').open = true; $('vistos').hidden = true; aviso('avisoEntrada', 'Leyendo…', true);
  const sesionAntes=maestra,propia=mia,previas=mia.lecturas;
  const { res, nuevas } = await leerArchivos(archivos, lecturas(), base().ajustes.turnos);
  if (!maestra||maestra!==sesionAntes||mia!==propia) return;
  const n = (e) => res.filter((r) => e.includes(r.estado)).length;
  const cuentas = [[['nuevo', 'cambia'], 'leído', 'leídos'], [['repetido'], 'repetido', 'repetidos'], [['viejo'], 'antiguo', 'antiguos'], [['aparte'], 'que no suma', 'que no suman'], [['desconocido'], 'que no conozco', 'que no conozco'], [['error'], 'que no vale', 'que no valen']]
    .map(([e, uno, varios]) => [n(e), uno, varios]).filter(([c]) => c).map(([c, uno, varios]) => `${c} ${c === 1 ? uno : varios}`).join(', ');
  let fallo='';
  if (deVerdad() && res.some(r=>r.estado==='error')) fallo='Hay un documento que no se ha podido leer. Se conserva el corte previo. Vuelve a cargar el lote completo';
  else if(deVerdad() && nuevas.length){
    try{if(!await guardarLote(previas,[...(previas??[]),...nuevas]))return;}
    catch{
      if(maestra!==sesionAntes||mia!==propia)return;
      fallo='No se ha podido guardar el lote completo. Se conserva el corte previo. Vuelve a intentarlo';
    }
  }
  if(fallo)aviso('avisoEntrada',fallo);
  else aviso('avisoEntrada', deVerdad() ? `${cuentas}. ${nuevas.length ? 'Guardado en este aparato' : 'No cambia nada'}` : `${cuentas}. Es el ejemplo inventado: no se han sumado ni guardado`, deVerdad());
  const orden = ['error', 'cambia', 'nuevo', 'repetido', 'viejo', 'aparte', 'desconocido'];
  $('leidos').replaceChildren(...res.sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado)).map((r) => { const li = el('li', r.estado); li.append(el('b', '', DICE[r.estado]), r.texto, el('small', '', r.archivo)); return li; }));
  $('vistos').hidden = false; $('vistos').open = n(['error', 'cambia']) > 0;
  await pintar(); if(!fallo)ponerAlDia();
  $('faltan').open = deVerdad() && $('faltanCuenta').children.length > 0;
  return res;
}

// Turnos que se pueden apuntar: de hoy hacia atrás, hasta el día del recuento. Un turno que hoy no ha empezado no se puede haber contado; una hora antes ya sale, por si se abre pronto.
// Se propone el último que se ha cerrado, o está a punto. Lo que elija la persona se respeta, y desde que toca la casilla para contar no se cambia: contar lleva un rato y el reloj sigue.
let propuesto = null;
function ponerTurnos(d) {
  const s = $('turno'), antes = s.value, ops = [], hoy = dia(d.ahora), T = d.ajustes.turnos, v = sabido(), yaPasa = (hora) => `${hoy}T${hora}` <= new Date(Date.parse(`${d.ahora}Z`) + 36e5).toISOString().slice(0, 16);
  for (let f = hoy; f >= (d.recuento ? d.recuento.ultima?.dia ?? d.recuento.sinAyer ?? dia(d.recuento.cuando) : sumarDias(hoy, -6)); f = sumarDias(f, -1)) {
    for (const { nombre, abre } of T) if (f !== hoy || !abre || yaPasa(abre)) ops.push([`${f}|${nombre}`, `${f === hoy ? 'Hoy' : f === sumarDias(hoy, -1) ? 'Ayer' : larga(f)}, ${nombre}`]);
  }
  if (!ops.length) ops.push([`${hoy}|${T[0].nombre}`, `Hoy, ${T[0].nombre}`]);
  s.replaceChildren(...ops.map(([v, x]) => { const o = el('option', '', x); o.value = v; return o; }));
  const hay = (x) => ops.some(([y]) => y === x); if (hay(antes)) s.value = antes;
  const cerrado = (d.ajustes.cerrado ?? []).includes(new Date(`${hoy}T12:00Z`).getUTCDay()) || festivo(hoy, v), suyo = cerrado ? null : T.filter((t) => t.cierra && yaPasa(t.cierra)).at(-1);
  const toca = suyo ? `${hoy}|${suyo.nombre}` : `${abiertoAntes(hoy, d.ajustes.cerrado, v)}|${T.at(-1).nombre}`;
  if (hay(antes) && (s.dataset.elegido || antes !== propuesto || $('importe').value)) return;
  propuesto = hay(toca) ? toca : ops[0][0]; s.value = propuesto;
}

async function entrar(estado) {
  const danadas = await leerDelAparato(), m = maestra;
  const fallo = await puerta.abrir(m, llave, familia.antes); if (maestra !== m) return;
  // Se da a conocer desde que entra, aunque solo mire: si no, no se le podría dejar fuera desde otro.
  // Deja dicho qué código de conexión ha usado: así otro aparato sabe que ya no vale.
  const usado = puerta.paseUsado(), apunta = usado && !mia.pases?.includes(usado); if (apunta) (mia.pases ??= []).push(usado);
  // Y qué versión del programa lleva: los demás avisan si se queda atrás.
  const otra = mia.programa !== PROGRAMA; mia.programa = PROGRAMA;
  if ((!mia.vez || apunta || otra) && !danadas) await guardarMia();
  if (deVerdad()) { await esperarCarpeta(); if (maestra !== m) return; }
  ver('principal');
  if (deVerdad()) { await recuperar(); await traerFotos(); }
  await pintar(danadas ? `${danadas} caja(s) dañada(s) en este aparato` : fallo || estado); decirConexion(fallo); if (deVerdad()) await recuperarCaja(); irAlPedido(); conFallo(atenderCompartido({ ticket: (fs) => { ir('ticket'); coger(fs); }, meter })); if (deVerdad()) mirarSuper(false, guardarSuper);
  ponerAlDia();
}

// Un arqueo o la caja de un turno a medias se apartan al salir, cerrado con la contraseña y solo en este aparato, para poder seguirlo.
function tomarBorradores(s) {
  const datos = {};
  if (s !== cierre || $('principal').hidden) return datos;
  for (const [k, x] of Object.entries({ medias: loDeMedias(), mediaCaja: cajaAMedias() })) {
    // Un formulario aún vacío al entrar o un borrador ilegible no autorizan a sustituir lo guardado.
    if (s.protegidos.has(k) || (!x && !s.leidos.has(k))) continue;
    datos[k] = x ? new TextEncoder().encode(JSON.stringify(x)) : null;
    s.leidos.add(k);
  }
  return datos;
}
async function cerrarBorradores(m, datos) {
  const cerrados = {};
  for (const [k, x] of Object.entries(datos)) cerrados[k] = x && await guarda(m, x, k);
  return cerrados;
}
async function apartar() {
  if (!maestra) return;
  // Tomar la foto antes de cerrar la pantalla. Usar la llave vigente al llegar el turno.
  const s = sesion(), datos = tomarBorradores(s);
  if (!Object.keys(datos).length) return;
  try {
    await enFila(async () => {
      const activos = Object.fromEntries(Object.entries(datos).filter(([k]) => !s.protegidos.has(k)));
      await almacen.guardarBorradores(await cerrarBorradores(s.maestra, activos), s.llave.familia);
    });
  } catch (e) { console.error(e); }
}
async function leerBorrador(k) {
  const s = sesion();
  let x;
  try {
    x = await almacen.leerAjuste(k);
    if (k === 'mediaCaja') s.originalCaja = x;
    const t = x == null ? null : JSON.parse(new TextDecoder().decode(await saca(s.maestra, x, k)));
    s.leidos.add(k);
    return t;
  } catch {
    await revisarProtegido(s,k,x,k === 'mediaCaja' ? 'No puedo abrir el borrador de la caja' : 'No puedo abrir el borrador del recuento');
    return null;
  }
}
let cajaDesde = null;
function cajaAMedias() {
  const cuenta = contar.toma(), importe = $('importe').value; if (!cuenta && !importe.trim()) { cajaDesde = null; return null; }
  return { desde: cajaDesde ??= new Date().toISOString(), turno: $('turno').value, quien: $('quien').value, importe, cuenta };
}
// Vuelve a su sitio lo que se estaba contando. Si fue hace un rato, se va directo a ello.
async function recuperarCaja() {
  const m = maestra, t = await leerBorrador('mediaCaja'); if (!t || maestra !== m || cajaAMedias()) return;
  const hace = Date.now() - Date.parse(t.desde); if (maestra !== m || !(hace < 24 * 3600000)) return;
  if (![...$('turno').options].some((o) => o.value === t.turno)) {
    const s = sesion();
    await revisarProtegido(s,'mediaCaja',s.originalCaja,'El turno de esta caja ya no aparece');
    return;
  }
  cajaDesde = t.desde; $('turno').value = t.turno; ponQuien(t.quien); if (t.cuenta) contar.pon(t.cuenta); else $('importe').value = t.importe;
  aviso('avisoApunte', `Sigue por donde ibas: lo empezaste a las ${new Date(t.desde).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} y no está guardado`, true);
  if (hace < 3600000 && !new URLSearchParams(location.search).get('ir')) ir('caja');
}
async function recuperar() {
  const m = maestra, t = await leerBorrador('medias');
  if (t && maestra === m && !loDeMedias()) traerMedias(t);
}
// Las dos fotos de la cuenta que hacen falta para decir qué ha cambiado: cerradas con la contraseña y solo en este aparato.
async function traerFotos() {
  const m = maestra, x = await almacen.leerAjuste('fotos'); let f = null;
  if (x) try { f = JSON.parse(new TextDecoder().decode(await saca(m, x, 'fotos'))); } catch { /* de otra contraseña: se empieza de nuevo */ }
  if (maestra === m) ponerFotos(f);
}
let colaFotos=Promise.resolve();
function guardarFotos(f) {
  const m=maestra;
  if(!f || !m)return;
  const datos=new TextEncoder().encode(JSON.stringify(f));
  // Conservar el orden incluso al actualizar varias veces seguidas.
  colaFotos=colaFotos.then(async()=>{
    if(maestra!==m)return;
    const x=await guarda(m,datos,'fotos');
    if(maestra===m)await almacen.guardarAjuste('fotos',x);
  }).catch(()=>{
    if(maestra===m)$('estadoLectura').textContent='No se ha podido guardar la comparación del ciclo en este aparato.';
  });
  return colaFotos;
}
function bloquear(guardar = true) {
  document.getElementById('decisionBorrador')?.close();
  propuesto = $('turno').value; delete $('turno').dataset.elegido;
  if (guardar) apartar();
  olvidarCompartido();
  // La pantalla se oculta ya. Ninguna otra ventana debe leer antes del último guardado.
  if (soltar) enFila(soltar);
  $('ejemploAntiguo').hidden = true; pintarPares(null);
  soltar = null; puerta.cerrar(); olvidarConexion(); $('conectarAbrir').hidden = true; olvidarAparatos(); olvidarRespaldo(); olvidarTickets(); olvidarCarpeta(); aviso('recuperado', '', true); $('formCambiada').hidden = true; $('formCambiada').reset(); aviso('avisoCambiada'); familia = null; cambios = []; viejas = [];
  cierre = null; maestra = null; mia = null; otras = new Map(); olvidarMano(); olvidarMirar(); pintarMargen(null); pintarPlan(null); pintarHoy(null); olvidarAgenda(); olvidarDonde(); olvidarMotor(); olvidarUltimo(); olvidarDesde(); olvidarDeja(); olvidarMaquinas(); olvidarGastos(); olvidarLibro(); pintarGemelos(null); pintarVersion(null); olvidarQuien(); contar.vaciar(); $('cajaMotivo').replaceChildren(); $('cajaMotivo').hidden = true;
  for (const i of ['saldoHoy', 'lineas', 'segun', 'leidos', 'faltanCuenta', 'faltanResto', 'faltanTitulo']) $(i).replaceChildren();
  pintarComparacion(null);
  limpiarPlaza();
  cambioDeSaldo = '';
  pintarExpediente(null);
  for (const d of document.querySelectorAll('#principal details')) d.open = false;
  $('vistos').hidden = true;
  for (const i of ['titulo', 'dias', 'cifra', 'cifra2', 'sin', 'fecha', 'avisos', 'avisosExcel', 'avisoActualizar', 'turno', 'cuantos', 'estado', 'avisoApunte', 'avisoEntrada']) aviso(i);
  $('claveAbrir').value = ''; taparClaves(); $('formApunte').reset(); alInicio(); ver('bloqueo');
}

const ocupado = async (form, hacer) => {
  const b = form.querySelector('button[type=submit]'); if(b.dataset.guardando)return;
  b.dataset.guardando='1'; b.disabled = true;
  try { await hacer(); } catch (e) { console.error(e); aviso(form.dataset.aviso, 'No ha podido ser. Prueba otra vez'); }
  finally { delete b.dataset.guardando; b.disabled = false; }
};

// Google puede tardar varios segundos en contestar: mientras, se dice.
const ESPERA = 'Terminando la conexión con Google. Puede tardar un poco';
const esperando = (id) => { if (puerta.estado().pendiente) aviso(id, ESPERA, true); };

// Otra ventana ha empezado antes en este aparato: no se empieza dos veces.
async function yaEmpezada() {
  const [a, l] = [await almacen.leerAjuste('aparato'), await almacen.leerAjuste('llave')]; if (!a || !l) return false;
  aparato = a; llave = l; soltar?.(); soltar = null; ver('bloqueo'); return true;
}

// No se reutiliza el alta del ejemplo. Incluso con todos los campos completos,
// Intro no confirma. Hace falta pulsar el botón del diálogo abierto.
const dialogoCero = $('dialogoCero');
let creandoCero = false;
function disponibleCero() {
  return admiteCero() && !aparato && !llave && !maestra && !$('inicio').hidden &&
    !$('sinAcceso').hidden && $('sinAcceso').open &&
    !$('formRecuperar').querySelector('button[type=submit]').disabled &&
    !$('formUnir').querySelector('button[type=submit]').disabled;
}
function faltaCero() {
  const clave = $('claveCero').value;
  if ($('fraseCero').value.trim().toUpperCase() !== 'EMPEZAR DE CERO') return 'Escribe la frase completa para confirmar.';
  if (clave.trim().length < 12) return 'Elige una contraseña de al menos 12 caracteres.';
  if (clave !== $('repiteCero').value) return 'Las dos contraseñas no coinciden.';
  return '';
}
function limpiarCero() {
  $('formCero').reset(); aviso('avisoCero'); $('crearCero').disabled = true; $('abandonarIda').hidden = true;
}
$('verCero').addEventListener('click', () => {
  if (!disponibleCero() || dialogoCero.open || creandoCero) return;
  limpiarCero(); dialogoCero.showModal();
});
$('formCero').addEventListener('submit', (ev) => ev.preventDefault());
$('formCero').addEventListener('input', () => {
  const falta = faltaCero();
  $('crearCero').disabled = creandoCero || !!falta;
  aviso('avisoCero', $('repiteCero').value ? falta : '');
});
$('cancelarCero').addEventListener('click', () => { if (!creandoCero) dialogoCero.close(); });
dialogoCero.addEventListener('cancel', (ev) => { if (creandoCero) ev.preventDefault(); });
dialogoCero.addEventListener('close', () => {
  limpiarCero(); $('sinAcceso').open = false;
  if (!$('inicio').hidden) $('sinAcceso').querySelector('summary').focus();
});
$('crearCero').addEventListener('click', async () => {
  if (creandoCero || !dialogoCero.open || !disponibleCero() || faltaCero()) return;
  creandoCero = true;
  const controles = [...$('formCero').querySelectorAll('button, input')];
  for (const control of controles) control.disabled = true;
  aviso('avisoCero', 'Preparando el perfil vacío…', true);
  let reservado = false, creado = false;
  try {
    const n = await crearLlave($('claveCero').value), yo = nuevoId(), ahora = new Date().toISOString();
    const contenido = { vez: 1, programa: PROGRAMA, guardado: ahora, quien: '', nombre: tipoAparato(),
      datos: { ...EMPEZAR, empezado: ahora }, apuntes: [], lecturas: [], manuales: [] };
    const caja = await cerrarCaja(n.maestra, n.llave, yo, contenido);
    if (!await cerrojo()) return aviso('avisoCero', DOS);
    reservado = true;
    if (!dialogoCero.open || !disponibleCero()) return aviso('avisoCero', 'La entrada ha cambiado. Vuelve a abrir la aplicación.');
    creado = await almacen.iniciarVacio(caja, n.llave);
    if (!creado) {
      const medias = await puerta.aMedias();
      $('abandonarIda').hidden = medias !== 'vencida';
      return aviso('avisoCero', medias === 'vencida' ? 'Hay una conexión con Google que se quedó a medias y ya no se puede terminar. No se ha creado el perfil. Si no la quieres, abandónala y vuelve a pulsar «Crear».'
        : medias ? 'Hay una conexión con Google empezada hace menos de una hora. Termínala o vuelve a probar cuando pase esa hora. No se ha creado el perfil.'
          : 'Ya hay datos o una conexión en este aparato. No se ha creado el perfil. Vuelve a abrir la aplicación.');
    }
    aparato = yo; llave = n.llave; maestra = n.maestra;
    dialogoCero.close(); limpiarCero();
    navigator.storage?.persist?.();
    await entrar('Perfil vacío. Elige la carpeta para leer tus archivos.');
  } catch (e) {
    console.error(e);
    if (!creado) aviso('avisoCero', 'No se ha podido crear el perfil. No se han cambiado los datos.');
    else { bloquear(false); aviso('avisoAbrir', 'El perfil ya se ha guardado. Ábrelo con la contraseña nueva.'); }
  } finally {
    if (reservado && !creado) { soltar?.(); soltar = null; }
    creandoCero = false;
    for (const control of controles) control.disabled = false;
    $('crearCero').disabled = !!faltaCero();
  }
});

$('abandonarIda').addEventListener('click', async () => {
  if (creandoCero || !dialogoCero.open || !disponibleCero()) return;
  let ido = false; try { ido = await puerta.abandonarIda(); } catch (e) { console.error(e); }
  $('abandonarIda').hidden = true;
  aviso('avisoCero', ido ? 'Conexión abandonada. Ya puedes crear el perfil.' : 'La entrada ha cambiado. Vuelve a abrir la aplicación.', ido);
});

$('formNueva').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (!admiteEjemplo() || $('formNueva').hidden || $('inicio').hidden) return;
  ocupado(ev.target, async () => {
    const c = $('claveNueva').value;
    if (c.length < 12) return aviso('avisoNueva', 'Usa al menos 12 letras. Sirven cuatro palabras seguidas');
    if (c !== $('claveOtra').value) return aviso('avisoNueva', 'Las dos no son iguales');
    const inventados = await (await fetch('./datos_inventados.json')).json();
    const datos = inventados[Number(new URLSearchParams(location.search).get('ejemplo')) - 1];
    if (!datos) return aviso('avisoNueva', 'Ese ejemplo no existe');
    if (!await cerrojo()) return aviso('avisoNueva', DOS);
    if (await yaEmpezada()) return;
    ({ llave, maestra } = await crearLlave(c));
    aparato = nuevoId();
    mia = { vez: 0, quien: '', nombre: tipoAparato(), apuntes: [], lecturas: [], datos };
    await almacen.guardarAjuste('aparato', aparato); await almacen.guardarAjuste('llave', llave);
    await guardarMia(); ev.target.reset(); aviso('avisoNueva');
    navigator.storage?.persist?.();
    await entrar();
  });
});

const CADUCADO = 'Ese código ha caducado. Haz otro en el aparato que ya funciona. Si lo acabas de hacer, mira que la fecha y la hora de los dos aparatos estén bien';
// Un código vale para un solo aparato: el que lo usa lo deja apuntado en su caja. Ayuda a no reutilizarlo; lo que protege los datos es la contraseña.
async function yaUsado(n, cajas) {
  const id = puerta.paseUsado(); if (!id) return false;
  for (const c of cajas) try { if (c && (await abrirCaja(n.maestra, n.llave, c)).pases?.includes(id)) return true; } catch { /* de otra contraseña o dañada */ }
  return false;
}
$('formUnir').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (dialogoCero.open || creandoCero || $('inicio').hidden) return;
  ocupado(ev.target, async () => {
    let cajas;
    try {
      const { conGoogle, dentro } = puerta.estado(); esperando('avisoUnir');
      const r = conGoogle && !dentro ? await puerta.entrarConPase($('claveUnir').value) : 'bien';
      if (r === 'caducado') { await puerta.rechazarPase(); pintarEntrada(); return aviso('avisoUnir', CADUCADO); }
      if (r !== 'bien') return aviso('avisoUnir', $('ayudaUnir').textContent + ' Si se ha cambiado, haz otro código en el aparato que ya funciona.');
    } catch (e) { pintarEntrada(); return aviso('avisoUnir', e.dicho ? e.message : 'No se ha podido terminar la conexión con Google. Prueba otra vez'); }
    try { cajas = (await puerta.traer()).map((x) => x.caja); } catch (e) { return aviso('avisoUnir', e.dicho ? e.message : 'Para esto hace falta conexión'); }
    const llaves = cajas.filter((c) => c?.version === 1).map((c) => c.llave);
    if (!llaves.length) return aviso('avisoUnir', puerta.conGoogle ? 'En esa cuenta de Google no hay ninguna caja. Mira si es la cuenta buena' : 'No hay ninguna caja guardada todavía');
    const n = await probar($('claveUnir').value, llaves);
    if (!n) return aviso('avisoUnir', 'No coincide. ' + $('ayudaUnir').textContent);
    if (await yaNoVale(n, llaves)) return aviso('avisoUnir', 'Esa contraseña ya no vale: se cambió en otro aparato. Escribe la nueva');
    if (await yaUsado(n, cajas)) { await puerta.rechazarPase(); pintarEntrada(); return aviso('avisoUnir', 'Ese código ya se usó en otro aparato. Haz otro en el aparato que ya funciona'); }
    if (!await cerrojo()) return aviso('avisoUnir', DOS);
    if (await yaEmpezada()) return;
    ({ llave, maestra } = n); aparato = nuevoId();
    await almacen.guardarAjuste('aparato', aparato); await almacen.guardarAjuste('llave', llave);
    ev.target.reset(); aviso('avisoUnir');
    navigator.storage?.persist?.();
    await entrar();
  });
});

// Un aparato vacío se llena con una copia. Entra como aparato nuevo: lo de los demás llega tal cual, y nada se cuenta dos veces.
$('formRecuperar').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (dialogoCero.open || creandoCero || $('inicio').hidden) return;
  ocupado(ev.target, async () => {
    const di = (t) => aviso('avisoRecuperar', t), f = $('archivoCopia').files[0]; let c, n, d;
    di('');
    try {
      c = await leerCopia(f); n = await probar($('claveCopia').value, llavesDe(c));
      if (!n) return di(`Esa contraseña no abre esta copia. Es la que había el ${fecha(c.cuando)}`);
      d = exigirCopiaCompleta(await abrirCopia(c, n.maestra));
    } catch (e) { if (!e.dicho) throw e; return di(e.message); }
    if (!await cerrojo()) return di(DOS);
    if (await yaEmpezada()) return;
    const yo = nuevoId(); await almacen.mudar(c.cajas, c.llave, yo); // de una vez: o entra entera, o nada
    aparato = yo; llave = c.llave; maestra = n.maestra; ev.target.reset();
    navigator.storage?.persist?.();
    await entrar(); if (!mia) return;
    mia.copia = anotaCopia(mia.copia, { cuando: c.cuando, familia: c.llave.familia, aparatos: d.contenidos.size, danadas: d.danadas }); await guardarMia(); await pintar();
    aviso('recuperado', `Recuperada la copia ${resumen(c.cuando, d.contenidos.size)}. Lo apuntado después de ese momento no está en ella`, true);
  });
});

// La contraseña no abre este aparato: puede ser la nueva, cambiada en otro. Devuelve con qué seguir, o el fallo.
async function conLaNueva(clave) {
  $('conectarAbrir').hidden = true;
  await puerta.llegando(); const { conGoogle, puesto, pase } = puerta.estado(); if (!puesto && !pase) return 'Esa contraseña no es';
  // El permiso y el secreto de Google están cerrados con la contraseña de antes: sin ella hace falta el código de otro aparato.
  if (conGoogle && !puerta.estado().dentro) {
    let vale; try { vale = await puerta.entrarConPase(clave); } catch (e) { if (!e.dicho) console.error(e); return e.dicho ? e.message : 'No se ha podido terminar la conexión con Google. Prueba otra vez'; }
    if (vale === 'caducado') return CADUCADO;
    if (vale !== 'bien') return pase ? 'Esa contraseña no abre este código. Vuelve a escribirla' : 'Esa contraseña no es. Si se ha cambiado en otro aparato, entra con la de antes y aquí se pedirá la nueva. Si no la recuerdas, haz un código en otro aparato y léelo con este';
    if (!puerta.estado().dentro) {
      $('conectarAbrir').hidden = false;
      return 'Código válido. Conecta con Google y vuelve a escribir la contraseña';
    }
  }
  try { return await abrirConNueva(clave, (await puerta.traer()).filter((x) => x.caja?.version === 1).map((x) => x.caja.llave), llave.familia) ?? 'Esa contraseña no es'; } catch { return 'Esa contraseña no es. Si se ha cambiado en otro aparato, para poner la nueva hace falta conexión'; }
}

$('formCambiada').addEventListener('submit', (ev) => {
  ev.preventDefault();
  ocupado(ev.target, async () => {
    const n = await probar($('claveCambiada').value, cambios.map((c) => c.llave));
    if (!n) return aviso('avisoCambiada', 'Esa contraseña no es la nueva');
    ev.target.reset(); aviso('avisoCambiada');
    try { await aSolas(() => mudarse(n)); }
    catch (e) { if (e.borrador) return aviso('avisoCambiada', e.message); throw e; }
    ponerAlDia();
  });
});
$('formNombre').addEventListener('submit', (ev) => {
  ev.preventDefault();
  ocupado(ev.target, async () => { mia.nombre = $('nombreAparato').value.trim(); await guardarMia(); await pintar(); avisarAparatos('Nombre guardado', true); ponerAlDia(); });
});

$('formAbrir').addEventListener('submit', (ev) => {
  ev.preventDefault();
  ocupado(ev.target, async () => {
    await fila1;
    if (!await cerrojo()) return aviso('avisoAbrir', DOS);
    // Otra ventana puede haber cambiado la contraseña mientras esta estaba cerrada.
    [aparato, llave] = [await almacen.leerAjuste('aparato'), await almacen.leerAjuste('llave')];
    if (!aparato || !llave) { soltar?.(); soltar = null; return ver('inicio'); }
    const clave = $('claveAbrir').value, m = await abrirLlave(clave, llave), n = m ? null : await conLaNueva(clave);
    if (typeof n === 'string') { soltar?.(); soltar = null; return aviso('avisoAbrir', n); }
    maestra = m ?? n.vieja; ev.target.reset(); aviso('avisoAbrir'); esperando('avisoAbrir');
    if (n) {
      try { await aSolas(async () => { await leerDelAparato(); await mudarse(n, n.fuera.includes(aparato) ? nuevoId() : aparato); }); }
      catch (e) {
        bloquear(false);
        if (e.borrador) return aviso('avisoAbrir', e.message);
        throw e;
      }
    }
    await entrar();
    if ($('avisoAbrir').textContent === ESPERA) aviso('avisoAbrir');
  });
});

// Enseña lo que ya había, con quién y a qué hora se apuntó, y pregunta. Devuelve lo elegido, o nada si aún no se ha elegido.
function preguntarCual(ya, importe, quien) {
  const c = $('cajaMotivo'), marca = `${$('turno').value}|${importe}|${ya.apuntes.map((a) => a.id)}`, puesto = c.querySelector('input:checked')?.value;
  if (c.dataset.marca === marca && !c.hidden && puesto) return puesto;
  const hora = (a) => new Date(a.creado).toLocaleString('es-ES', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }), unico = ya.importe !== null;
  const ops = [['despues', `En momentos distintos, y este es el último: vale ${euros(importe)}`], ...(unico ? [['antes', `En momentos distintos, y el último es el que ya estaba: vale ${euros(ya.importe)}`]] : []), ['mismo', `Es el mismo recuento y el importe bueno es ${euros(importe)}`]];
  c.dataset.marca = marca; c.hidden = false;
  c.replaceChildren(el('legend', '', '¿Se contó a la vez o en momentos distintos?'), el('p', 'nota', `Ya estaba: ${ya.apuntes.map((a) => `${euros(a.importe)}, ${a.quien}, apuntado el ${hora(a)}`).join('; ')}. Ahora: ${euros(importe)}, ${quien}.`),
    ...ops.map(([v, t]) => { const l = el('label', 'opcion'), i = el('input'); i.type = 'radio'; i.name = 'cual'; i.value = v; l.append(i, t); return l; }));
  return null;
}

$('formApunte').addEventListener('focusin', () => { $('turno').dataset.elegido = '1'; });
const contar = contador($('importe')); $('importe').closest('.dos').after(contar);
$('formApunte').addEventListener('submit', (ev) => {
  ev.preventDefault();
  ocupado(ev.target, async () => {
    const importe = aCentimos($('importe').value), quien = $('quien').value.trim();
    if (importe === null) return aviso('avisoApunte', 'No entiendo el importe. Escríbelo así: 640,50');
    if (!quien) { pedirQuien('quien'); return aviso('avisoApunte', 'Di quién lo apunta'); }
    const malo = relojMal(); if (malo) return aviso('avisoApunte', malo);
    const [f, turno] = $('turno').value.split('|');
    const ya = juntar(apuntes()).get(`${f}|${turno}`);
    // Dos importes distintos pueden ser buenos los dos, si se contó en momentos distintos: se pregunta y no se borra ninguno.
    const otra = ya && (ya.importe === null || ya.importe !== importe), vale = otra ? preguntarCual(ya, importe, quien) : 'nuevo';
    if (!vale) return aviso('avisoApunte', 'Elige cuál vale y guarda otra vez');
    // Solo se evita la repetición del mismo recuento vigente de la misma persona y aparato.
    // Una operación diferente de idéntico importe conserva siempre su identificador.
    const repetido=ya?.importe===importe&&ya.apuntes.some(a=>firmaPersona(a.quien)===firmaPersona(quien)&&mia.apuntes.some(b=>a.id===b.id));
    if(!repetido){
      const nuevo={ id: nuevoId(), dia: f, turno, importe, quien, motivo: otra ? vale : '', creado: new Date().toISOString(),
        ...(vale === 'antes' ? { corrige: [], vale: false } : { corrige: otra ? ya.apuntes.map((a) => a.id) : [] }) };
      if(!await guardarEdicion({quien,apuntes:[...mia.apuntes,nuevo]}))return;
    }
    propuesto = $('turno').value; delete $('turno').dataset.elegido;
    quienHecho(); $('importe').value = ''; contar.vaciar(); apartar(); $('cajaMotivo').replaceChildren(); $('cajaMotivo').hidden = true;
    if(repetido)return aviso('avisoApunte','Ese cierre ya estaba guardado en este aparato. No se ha repetido',true);
    // Se dice ahora, y no antes de contar, para que nadie cuente sabiendo lo que tiene que salir.
    const difs = diferencias(datos(), apuntes()), suya = difs.find((x) => x.dia === f && (x.turno === turno || x.turno === 'todo el día'));
    aviso('avisoApunte', ['Guardado en este aparato', diceDiferencia(suya), suya && suya === difs[0] && diceRacha(difs)].filter(Boolean).join('. '), true);
    await pintar(); ponerAlDia();
  });
});

const conFallo = (hacer) => hacer.catch((e) => { console.error(e); aviso('avisoEntrada', 'No ha podido ser. Prueba otra vez'); });
$('archivos').addEventListener('change', (ev) => { const fs = [...ev.target.files]; ev.target.value = ''; conFallo(meter(fs)); });
const zona = document.querySelector('.zona');
addEventListener('dragover', (ev) => { ev.preventDefault(); zona.classList.add('encima'); });
addEventListener('dragleave', () => zona.classList.remove('encima'));
addEventListener('drop', (ev) => { ev.preventDefault(); zona.classList.remove('encima'); conFallo(meter([...ev.dataTransfer.files])); });
$('empezar').addEventListener('click', () => conFallo((async () => {
  mia.datos = { ...EMPEZAR, empezado: new Date().toISOString() }; mia.apuntes = []; mia.lecturas = []; mia.manuales = [];
  await guardarMia(); $('leidos').replaceChildren(); $('vistos').hidden = true;
  aviso('avisoEntrada', 'Listo. Ahora mete los archivos', true);
  await pintar(); ponerAlDia();
})()));

$('ponerFalta').addEventListener('click', () => {
  if (abrirLoQueFalta()) return;
  $('entrada').querySelector('details').open = $('faltan').open = true; traer($('entrada'));
});
$('emergencia').addEventListener('click', () => {
  const panel = abrirFila('recuento');
  if (!panel) return;
  const mostrar = () => {
    if (!panel.querySelector('form')) [...panel.querySelectorAll('button')].find((b) => b.textContent === 'Hacer un arqueo')?.click();
    traer($('quienMano').value ? panel : $('detalleMano'));
  };
  if (panel.querySelector('.cuerpo').childElementCount) mostrar();
  else panel.addEventListener('toggle', mostrar, { once: true });
});
$('actualizar').addEventListener('click', actualizarTodo);
prepararCarpeta(leerRegistro); prepararAgenda(guardarSuper); prepararQuien();
prepararMedias((tipo) => traer(abrirFila(tipo)), apartar);
$('cerrar').addEventListener('click', bloquear);
addEventListener('online', ponerAlDia);
// Vuelve al ordenador tras una entrega del chat. No pedir permisos ni interrumpir una edición.
let mirando = false;
async function refrescarCarpeta() {
  if (mirando || aMedias() || !maestra || !deVerdad() || document.hidden || !hayCarpeta() || faltaPermiso()
      || document.activeElement?.matches('input, select, textarea') || document.querySelector('#principal form.dentro:focus-within')) return;
  mirando = true;
  try { await leerRegistro(); } finally { mirando = false; }
}
addEventListener('focus', refrescarCarpeta);
setInterval(refrescarCarpeta, 30000);
// Con la pantalla a la vista horas y horas, «hoy» y las horas se quedan viejos: se repinta cada diez minutos y al cambiar de día, si nadie está escribiendo.
let pintada = '', turnosDe = '', cambioDeSaldo = '';
setInterval(() => {
  const ya = aLocal(new Date()), pasa = (t) => dia(ya) !== dia(t) || Date.parse(`${ya}Z`) - Date.parse(`${t}Z`) >= 6e5; pintada ||= ya; turnosDe ||= ya;
  if (document.hidden || !deVerdad() || !maestra) return;
  // Con el cursor en una casilla no se repinta, pero los turnos sí se ponen al día: si no, el de la tarde no saldría.
  const donde = document.activeElement; if (donde?.matches('input, select, textarea')) { if (pasa(turnosDe) && donde.id !== 'turno') { turnosDe = ya; ponerTurnos(datos()); } return; }
  if (pasa(pintada) || (cambioDeSaldo && ya>=cambioDeSaldo)) { pintada = turnosDe = ya; pintar(); }
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { ocultaDesde = Date.now(); apartar(); }
  else if (maestra && ocultaDesde && Date.now() - ocultaDesde > MINUTOS_ABIERTA * 60000) bloquear();
  else if(maestra) {
    if(cambioDeSaldo&&aLocal(new Date())>=cambioDeSaldo&&!aMedias())pintar();
    ponerAlDia();
  }
});

// A la nueva se pasa sola si está cerrada con llave y no hay a medias una conexión con Google ni algo compartido desde otra aplicación.
vigilarVersion(() => !maestra && !location.search && !puerta.estado().pendiente);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.error);
aparato = await almacen.leerAjuste('aparato'); llave = await almacen.leerAjuste('llave');
pintarEntrada(); ver(aparato && llave ? 'bloqueo' : 'inicio');
llegar(aparato && llave ? 'avisoAbrir' : 'avisoUnir', !!(aparato && llave));
