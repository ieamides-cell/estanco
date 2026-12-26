// Hacer la foto de un ticket, o elegirla, mirar que se lea y mandarla a Drive. Solo pantalla.
import { traer } from './pantallas.js';
import * as puerta from './puerta.js';
import { aCentimos } from './dinero.js';
import { preparar, dejar, subir, cuantos } from './tickets.js';
import { pedirQuien, quienHecho } from './quien.js';

const $ = (id) => document.getElementById(id);
// `malas`: las fotos de esta tanda que no han valido. Se siguen viendo aunque las demás suban bien.
let malas = [];
const di = (t, bien = false) => { $('avisoTicket').textContent = [...malas, t].filter(Boolean).join('. '); $('avisoTicket').classList.toggle('bien', bien && !malas.length); };
let yo = null; // { vivas, recordar } mientras la aplicación está abierta
let cola = [], total = 0, actual = null, vez = 0;

async function pintarCuantos() {
  const n = yo ? await cuantos() : 0; if (!yo) return;
  $('resumenTickets').textContent = n ? `${n === 1 ? '1 ticket' : `${n} tickets`} sin subir` : '';
}
export function pintarTickets(o) {
  yo = o;
  const { puesto, cuenta } = puerta.estado();
  $('diceTickets').textContent = `${puerta.conGoogle && puesto ? `Van a la carpeta «TICKETS DEL ESTANCO»${cuenta ? ` de ${cuenta}` : ''}. Allí los ve quien entre en esa cuenta.` : 'Subirán a Drive cuando conectes este aparato. Mientras, se guardan aquí, cerrados.'} El ticket es solo el justificante: el pago se apunta aparte.`;
  pintarCuantos();
}

function tapar() { actual = null; $('fotoTicket').width = $('fotoTicket').height = 0; $('formTicket').hidden = true; }
// Enseña la siguiente foto elegida, para mirar que se lea antes de mandarla.
async function ensenar() {
  const v = vez += 1; tapar(); $('cogerTicket').hidden = cola.length > 0;
  while (cola.length) {
    let p; try { p = await preparar(cola[0]); } catch (e) { if (v !== vez) return; if (!e.dicho) console.error(e); malas.push(`${total > 1 ? `La ${total - cola.length + 1} no ha subido: ` : ''}${e.dicho ? e.message : 'No ha podido ser. Prueba otra vez'}`); di(''); cola.shift(); continue; }
    if (v !== vez || !yo) return;
    const c = $('fotoTicket'); c.hidden = !p.lienzo;
    if (p.lienzo) { const k = Math.min(1, 1400 / Math.max(p.lienzo.width, p.lienzo.height)); c.width = p.lienzo.width * k; c.height = p.lienzo.height * k; c.getContext('2d').drawImage(p.lienzo, 0, 0, c.width, c.height); p.lienzo.width = p.lienzo.height = 0; }
    $('miraTicket').textContent = `${total > 1 ? `${total - cola.length + 1} de ${total}. ` : ''}${p.lienzo ? 'Mira que se lea bien.' : `PDF: ${cola[0].name}`}`;
    actual = p; $('formTicket').hidden = false; traer($('formTicket'), 'nearest'); return;
  }
  $('cogerTicket').hidden = false;
}
export function coger(fs) { if (!yo || !fs.length) return; cola = fs; total = fs.length; malas = []; di(''); ensenar(); }

for (const [b, i] of [['hacerFoto', 'camara'], ['elegirFoto', 'galeria']]) {
  $(b).addEventListener('click', () => $(i).click());
  $(i).addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; coger(fs); });
}
$('quitarTicket').addEventListener('click', () => { cola.shift(); di(''); ensenar(); });
$('formTicket').addEventListener('submit', async (e) => {
  e.preventDefault(); const p = actual, quien = $('quienTicket').value.trim(), b = e.target.querySelector('button[type=submit]');
  if (!p || !yo) return; if (!quien) { pedirQuien('quienTicket'); return di('Di quién lo sube'); }
  const escrito = $('importeTicket').value.trim(), importe = escrito ? aCentimos(escrito) : null; if (escrito && importe === null) return di('No entiendo el importe. Escríbelo así: 23,45, o déjalo vacío');
  b.disabled = true;
  try {
    await dejar(yo.vivas()[0], { quien, que: $('queTicket').value, tipo: p.tipo, bytes: p.bytes, importe, pagadoCon: $('conTicket').value }); if (!yo) return;
    $('queTicket').value = $('importeTicket').value = $('conTicket').value = ''; cola.shift();
    di(puerta.subeTickets() ? 'Guardado. Subiendo a Drive…' : 'Guardado en este aparato. Subirá a Drive cuando esté conectado', true);
    await yo.recordar(quien); quienHecho(); subirTickets(); ensenar();
  } catch (x) { console.error(x); di('No ha podido ser. Prueba otra vez'); } finally { b.disabled = false; }
});

// Una subida a la vez. Si llega otro ticket mientras, se da otra vuelta.
let subiendo = null, otra = false;
export function subirTickets() {
  otra = true;
  return subiendo ??= (async () => {
    try {
      while (otra && yo) {
        otra = false; const r = await subir(() => yo?.vivas() ?? []); if (!yo) return;
        if (r.fallo) di(r.fallo); else if (r.subidos.length) di(r.subidos.length === 1 ? 'Subido a Drive' : `Subidos a Drive ${r.subidos.length} tickets`, true);
        await pintarCuantos();
      }
    } catch (e) { console.error(e); } finally { subiendo = null; }
  })();
}
export function olvidarTickets() { yo = null; cola = []; malas = []; total = 0; vez += 1; tapar(); $('formTicket').reset(); $('cogerTicket').hidden = false; di(''); for (const i of ['resumenTickets', 'diceTickets', 'miraTicket']) $(i).textContent = ''; }
