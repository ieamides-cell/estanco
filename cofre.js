// Cifrado. La contraseña abre una llave maestra al azar; la llave maestra cierra las cajas.
// Cada caja lleva dentro su copia de la llave (cerrada), para poder recuperarse sola.
const VUELTAS = 600000;
const txt = new TextEncoder();
const des = new TextDecoder();

export const b64 = (buf) => {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
};
export const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const azar = (n) => crypto.getRandomValues(new Uint8Array(n));

async function llaveDeClave(clave, sal, vueltas) {
  const base = await crypto.subtle.importKey('raw', txt.encode(clave.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const maestra = (bruta) => crypto.subtle.importKey('raw', bruta, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function crearLlave(clave, vueltas = VUELTAS) {
  const bruta = azar(32), sal = azar(16), iv = azar(12), familia = b64(azar(9));
  const k = await llaveDeClave(clave, sal, vueltas);
  const cerrada = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: txt.encode(familia) }, k, bruta);
  return { llave: { familia, vueltas, sal: b64(sal), iv: b64(iv), cerrada: b64(cerrada) }, maestra: await maestra(bruta) };
}

// Devuelve null si la contraseña no es la buena.
async function brutaDe(clave, llave) {
  // Una caja manipulada no puede rebajar la protección ni bloquear el aparato.
  if (!(llave.vueltas >= 100000 && llave.vueltas <= 5000000)) throw new Error('Llave no válida');
  const k = await llaveDeClave(clave, deB64(llave.sal), llave.vueltas);
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(llave.iv), additionalData: txt.encode(llave.familia) }, k, deB64(llave.cerrada));
  } catch { return null; }
}
export async function abrirLlave(clave, llave) { const bruta = await brutaDe(clave, llave); return bruta && maestra(bruta); }

// ---- Cambiar la contraseña. La llave nueva lleva dentro, por cada una anterior:
//   `llave`: la vieja cerrada con la nueva. Quien sabe la nueva puede leer lo que había.
//   `sello`: un aviso cerrado con la vieja. Quien solo sabe la vieja se entera del cambio y de si se ha quedado fuera, y nada más.
export const guarda = async (k, bytes, para) => { const iv = azar(12); return { iv: b64(iv), datos: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: txt.encode(para) }, k, bytes)) }; };
export const saca = (k, c, para) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(c.iv), additionalData: txt.encode(para) }, k, deB64(c.datos));

// El aviso que la llave `nueva` deja a los de la familia vieja, o null si no lo hay o no es auténtico.
export async function avisoPara(vieja, familia, nueva) {
  const x = Array.isArray(nueva?.antes) ? nueva.antes.find((a) => a?.familia === familia) : null;
  try { return x ? JSON.parse(des.decode(await saca(vieja, x.sello, `aviso|1|${familia}|${nueva.familia}`))) : null; } catch { return null; }
}
export async function leerAntes(maestraK, llave) {
  const hay = [];
  for (const x of Array.isArray(llave.antes) ? llave.antes : []) {
    try {
      const bruta = await saca(maestraK, x.llave, `antes|1|${llave.familia}|${x.familia}`), k = await maestra(bruta), aviso = await avisoPara(k, x.familia, llave);
      if (aviso) hay.push({ familia: x.familia, bruta, maestra: k, aviso });
    } catch { /* una llave vieja estropeada no impide usar la nueva */ }
  }
  return hay;
}
// `fuera`: aparatos que se quedan sin acceso. Devuelve null si la contraseña de ahora no es la buena.
export async function cambiarLlave(clave, llave, claveNueva, { fuera = [], quien = '', cuando, vueltas = VUELTAS }) {
  const bruta = await brutaDe(clave, llave); if (!bruta) return null;
  const vieja = await maestra(bruta), anteriores = await leerAntes(vieja, llave), n = await crearLlave(claveNueva, vueltas), nueva = n.llave.familia, antes = [];
  const todos = [...new Set([...anteriores.flatMap((a) => a.aviso.fuera), ...fuera])];
  for (const a of [...anteriores, { familia: llave.familia, bruta, maestra: vieja }]) {
    // `desde`: cuándo se dejó esa llave por primera vez. Decide quién manda si se cambia en dos aparatos a la vez.
    const aviso = { fuera: todos, quien, cuando, desde: a.aviso?.desde ?? cuando };
    antes.push({ familia: a.familia, llave: await guarda(n.maestra, a.bruta, `antes|1|${nueva}|${a.familia}`), sello: await guarda(a.maestra, txt.encode(JSON.stringify(aviso)), `aviso|1|${a.familia}|${nueva}`) });
  }
  return { llave: { ...n.llave, antes }, maestra: n.maestra };
}

const etiqueta = (llave, aparato) => txt.encode(`caja|1|${llave.familia}|${aparato}`);

export async function cerrarCaja(maestraK, llave, aparato, contenido) {
  const iv = azar(12);
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: etiqueta(llave, aparato) }, maestraK, txt.encode(JSON.stringify(contenido)));
  return { version: 1, aparato, llave, iv: b64(iv), datos: b64(datos) };
}

// Lanza un error si la caja está dañada, cambiada o es de otra familia.
export async function abrirCaja(maestraK, llave, caja) {
  if (caja.version !== 1 || caja.llave.familia !== llave.familia) throw new Error('Caja de otra familia');
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(caja.iv), additionalData: etiqueta(llave, caja.aparato) }, maestraK, deB64(caja.datos));
  return JSON.parse(des.decode(claro));
}
