// El pase: lo que un aparato ya conectado le da a otro para que pueda conectarse. Lleva el secreto de Google
// cerrado con la contraseña de la aplicación: ni el código QR, ni el enlace, ni una foto suya sirven a quien no la sepa.
// Vale un día y para un solo aparato. Eso solo ayuda a no dejar enlaces sueltos: lo que protege es la contraseña.
import { b64, deB64, guarda, saca, azar } from './cofre.js';

export const HORAS = 24;
const PARA = (familia) => `pase|2|${familia}`, ID = 9, TROZOS = { familia: 9, sal: 16, iv: 12, cerrada: 48 };
export const url64 = (b) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deUrl64 = (t) => deB64(t.replace(/-/g, '+').replace(/_/g, '/'));

// En texto corto, para que el QR tenga pocos cuadros: versión, vueltas y los trozos uno detrás de otro.
// Dentro de lo cerrado: el número del pase, hasta cuándo vale y el secreto. Así nadie puede alargarlo.
export async function hacerPase(maestra, llave, secreto, ahora = Date.now()) {
  const caduca = Math.floor(ahora / 1000) + HORAS * 3600, hasta = new Uint8Array(4); new DataView(hasta.buffer).setUint32(0, caduca);
  const dentro = new Uint8Array(await new Blob([azar(ID), hasta, new TextEncoder().encode(secreto)]).arrayBuffer()), c = await guarda(maestra, dentro, PARA(llave.familia)), v = new Uint8Array(5);
  v[0] = 2; new DataView(v.buffer).setUint32(1, llave.vueltas);
  const p = [v, ...Object.keys(TROZOS).map((k) => deB64(llave[k])), deB64(c.iv), deB64(c.datos)];
  return url64(await new Blob(p).arrayBuffer());
}
// Devuelve { llave, iv, datos }, o null si no es un pase o no ha llegado entero.
export function leerPase(texto) {
  let b; try { b = deUrl64(texto); } catch { return null; }
  if (b[0] !== 2 || b.length < 5 + 85 + 12 + 17 || b.length > 400) return null;
  let d = 5; const toma = (n) => b64(b.slice(d, d += n)), llave = { vueltas: new DataView(b.buffer, b.byteOffset).getUint32(1) };
  for (const [k, n] of Object.entries(TROZOS)) llave[k] = toma(n);
  return { llave, iv: toma(12), datos: toma(b.length) };
}
// { id, secreto, caducado }, o null si esa llave maestra no lo abre o si alguien lo ha cambiado.
export const abrirPase = (maestra, pase, ahora = Date.now()) => saca(maestra, pase, PARA(pase.llave.familia)).then((x) => { const b = new Uint8Array(x); return { id: b64(b.slice(0, ID)), caducado: ahora / 1000 > new DataView(b.buffer).getUint32(ID), secreto: new TextDecoder().decode(b.slice(ID + 4)) }; }, () => null);
