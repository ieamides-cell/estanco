// Los tickets de las compras: se guardan cerrados en el aparato y suben a Drive en cuanto hay conexión. Sin pantalla.
// En Drive quedan a la vista, para poder mirarlos sin la aplicación. No tocan ninguna cuenta.
import * as almacen from './almacen.js';
import * as puerta from './puerta.js';
import { guarda, saca, azar } from './cofre.js';
import { url64 } from './pase.js';
import { aLocal } from './archivos.js';
import { euros } from './dinero.js';

const PDF = 'application/pdf', LADO = 2600, CALIDAD = 0.82, TOPE = 6e6;
const dicho = (que) => Object.assign(new Error(que), { dicho: true });

// La foto se reduce y pierde lo que no se ve, como el sitio donde se hizo. Un PDF va tal cual.
export async function preparar(archivo) {
  if (archivo.type === PDF) {
    if (archivo.size > TOPE) throw dicho('Ese PDF pesa demasiado. Tiene que tener menos de 6 MB');
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') throw dicho('Ese archivo no es un PDF');
    return { tipo: PDF, bytes, lienzo: null };
  }
  let foto; try { foto = await createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch { throw dicho('Eso no se puede abrir como foto. Prueba con otra'); }
  const k = Math.min(1, LADO / Math.max(foto.width, foto.height)), lienzo = document.createElement('canvas');
  lienzo.width = Math.max(1, Math.round(foto.width * k)); lienzo.height = Math.max(1, Math.round(foto.height * k));
  const c = lienzo.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, lienzo.width, lienzo.height); c.imageSmoothingQuality = 'high'; c.drawImage(foto, 0, 0, lienzo.width, lienzo.height); foto.close();
  const b = await new Promise((ok) => { lienzo.toBlob(ok, 'image/jpeg', CALIDAD); }); if (!b) throw dicho('No se ha podido preparar la foto. Prueba otra vez');
  return { tipo: 'image/jpeg', bytes: new Uint8Array(await b.arrayBuffer()), lienzo };
}

const limpio = (t) => t.normalize('NFC').replace(/[\\/:*?"<>|_\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
// Empieza por la fecha y la hora: en la carpeta salen en orden.
export function nombrar({ cuando, quien, que, tipo, importe = null, con = '' }) {
  const [d, h] = aLocal(cuando).split('T'), s = String(cuando.getSeconds()).padStart(2, '0');
  return `${[d, h.replace(':', '') + s, limpio(quien), limpio(que), importe == null ? '' : euros(importe), limpio(con)].filter(Boolean).join('_')}.${tipo === PDF ? 'pdf' : 'jpg'}`;
}

const para = (id, que) => `ticket|1|${id}|${que}`;
// `con`: { familia, maestra } de la contraseña puesta. Devuelve el nombre que tendrá en Drive.
export async function dejar(con, { cuando = new Date(), quien, que = '', tipo, bytes, importe, pagadoCon }) {
  const id = url64(azar(9)), nombre = nombrar({ cuando, quien, que, tipo, importe, con: pagadoCon });
  await almacen.guardarTicket({ id, familia: con.familia, ficha: await guarda(con.maestra, new TextEncoder().encode(JSON.stringify({ nombre, tipo })), para(id, 'ficha')), foto: await guarda(con.maestra, bytes, para(id, 'foto')) });
  return nombre;
}
export const cuantos = async () => (await almacen.leerTickets()).length;

// Sube los que haya. `vivas()`: la contraseña puesta y las anteriores, o nada si se ha cerrado con llave.
// El número del archivo se pide antes y se apunta: si se corta y no se sabe si llegó, al repetir no sale dos veces.
export async function subir(vivas) {
  const subidos = []; let fallo = '';
  for (const t of await almacen.leerTickets()) {
    if (!vivas().length || !puerta.subeTickets()) break;
    const con = vivas().find((x) => x.familia === t.familia); let ficha, bytes;
    try { ficha = JSON.parse(new TextDecoder().decode(await saca(con.maestra, t.ficha, para(t.id, 'ficha')))); bytes = await saca(con.maestra, t.foto, para(t.id, 'foto')); } catch { fallo = 'Un ticket guardado en este aparato no se puede abrir'; continue; }
    try {
      if (!t.drive) { t.drive = await puerta.numeroDeTicket(); if (!vivas().length) break; await almacen.guardarTicket(t); }
      await puerta.subirTicket({ id: t.drive, ...ficha, bytes }); await almacen.quitarTicket(t.id); subidos.push(ficha.nombre);
    } catch (e) {
      // El número no vale, por ejemplo porque se ha cambiado de cuenta: la próxima vez se pide otro.
      if ([400, 404].includes(e.estado) && vivas().length) { delete t.drive; await almacen.guardarTicket(t); }
      if (!e.dicho) console.error(e); fallo = e.dicho ? e.message : 'No se ha podido subir. Está guardado en este aparato y se probará otra vez'; break;
    }
  }
  return { subidos, fallo, quedan: await cuantos() };
}
