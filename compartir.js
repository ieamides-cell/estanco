// Lo que llega con el botón «Compartir» del móvil: una foto va a los tickets; un archivo, a los de la mañana.
// Espera en este aparato a que se ponga la contraseña. Al recogerlo se borra, y a la hora también.
import { traer } from './pantallas.js';
const SITIO = 'estanco-compartido', HORA = 3600000, $ = (id) => document.getElementById(id);
export const borrarCompartido = () => caches.delete(SITIO).catch(() => {});

export async function recoger(ahora = Date.now()) {
  if (!('caches' in globalThis) || !await caches.has(SITIO)) return [];
  const c = await caches.open(SITIO), fs = [];
  for (const k of await c.keys()) {
    const r = await c.match(k), cuando = Number(r.headers.get('x-cuando'));
    if (ahora - cuando < HORA) fs.push(new File([await r.arrayBuffer()], decodeURIComponent(r.headers.get('x-nombre')), { type: r.headers.get('content-type') }));
  }
  await borrarCompartido(); return fs;
}
export const repartir = (fs) => { const foto = (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name); return { fotos: fs.filter(foto), archivos: fs.filter((f) => !foto(f)) }; };

// Una foto se enseña para mirarla. Un archivo no se mete solo: se pregunta, porque cambia las cuentas.
let espera = [];
export function olvidarCompartido() { espera = []; $('compartido').hidden = true; $('textoCompartido').textContent = ''; }
export async function atenderCompartido({ ticket, meter }) {
  const fs = await recoger(); if (!fs.length) return false;
  const { fotos, archivos } = repartir(fs); if (fotos.length) ticket(fotos); if (!archivos.length) return true;
  espera = archivos; $('compartido').hidden = false;
  $('textoCompartido').textContent = `${archivos.length === 1 ? 'Ha llegado un archivo' : `Han llegado ${archivos.length} archivos`}: ${archivos.slice(0, 4).map((f) => f.name).join(', ')}${archivos.length > 4 ? '…' : ''}`;
  $('meterCompartido').onclick = async () => {
    const xs = espera; olvidarCompartido(); const res = await meter(xs);
    // Un PDF que no es un informe puede ser una factura: se ofrece como ticket.
    const sueltos = xs.filter((f) => /\.pdf$/i.test(f.name) && res?.some((r) => r.archivo === f.name && r.estado === 'desconocido')); if (sueltos.length) ticket(sueltos);
  };
  $('quitarCompartido').onclick = olvidarCompartido;
  if (!fotos.length) traer($('compartido'), 'center');
  return true;
}
