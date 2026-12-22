// El pase: lo que un aparato ya conectado le da a otro para que pueda conectarse. Lleva el secreto de Google
// cerrado con la contraseña de la aplicación: ni el código QR, ni el enlace, ni una foto suya sirven a quien no la sepa.
import { b64, deB64, guarda, saca } from './cofre.js';

const PARA = (familia) => `pase|1|${familia}`, TROZOS = { familia: 9, sal: 16, iv: 12, cerrada: 48 };
export const url64 = (b) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deUrl64 = (t) => deB64(t.replace(/-/g, '+').replace(/_/g, '/'));

// En texto corto, para que el QR tenga pocos cuadros: versión, vueltas y los trozos uno detrás de otro.
export async function hacerPase(maestra, llave, secreto) {
  const c = await guarda(maestra, new TextEncoder().encode(secreto), PARA(llave.familia)), v = new Uint8Array(5);
  v[0] = 1; new DataView(v.buffer).setUint32(1, llave.vueltas);
  const p = [v, ...Object.keys(TROZOS).map((k) => deB64(llave[k])), deB64(c.iv), deB64(c.datos)];
  return url64(await new Blob(p).arrayBuffer());
}
// Devuelve { llave, iv, datos }, o null si no es un pase o no ha llegado entero.
export function leerPase(texto) {
  let b; try { b = deUrl64(texto); } catch { return null; }
  if (b[0] !== 1 || b.length < 5 + 85 + 12 + 17 || b.length > 400) return null;
  let d = 5; const toma = (n) => b64(b.slice(d, d += n)), llave = { vueltas: new DataView(b.buffer, b.byteOffset).getUint32(1) };
  for (const [k, n] of Object.entries(TROZOS)) llave[k] = toma(n);
  return { llave, iv: toma(12), datos: toma(b.length) };
}
// null si esa llave maestra no lo abre o si alguien lo ha cambiado.
export const abrirPase = (maestra, pase) => saca(maestra, pase, PARA(pase.llave.familia)).then((b) => new TextDecoder().decode(b), () => null);
