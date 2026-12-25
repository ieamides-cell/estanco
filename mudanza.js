// Pasar los datos de una contraseña a otra. Sin pantalla.
import { abrirLlave, avisoPara, leerAntes, cerrarCaja } from './cofre.js';

// Qué es para este aparato la contraseña con la que está cerrada una caja:
//   igual · vieja (de antes de un cambio) · nueva (se cambió en otro aparato) · hermana (se cambió en dos a la vez y manda la otra) · ajena
export async function parientes(llave, maestra) {
  const antes = await leerAntes(maestra, llave), vistas = new Map();
  const mira = async (l) => {
    if (typeof l?.familia !== 'string') return { es: 'ajena' };
    if (l.familia === llave.familia) return { es: 'igual' };
    if (antes.some((a) => a.familia === l.familia)) return { es: 'vieja' };
    const aviso = await avisoPara(maestra, llave.familia, l);
    if (aviso) return { es: 'nueva', aviso, llave: l };
    // Desde la última que tuvieron en común: ahí se separaron, y manda quien la cambió primero.
    for (const a of [...antes].reverse()) {
      const otro = await avisoPara(a.maestra, a.familia, l);
      if (otro) return `${otro.desde}|${l.familia}` < `${a.aviso.desde}|${llave.familia}` ? { es: 'hermana', aviso: otro, llave: l } : { es: 'vieja' };
    }
    return { es: 'ajena' };
  };
  return { antes, fuera: new Set(antes.flatMap((a) => a.aviso.fuera)), de: (l) => { const k = `${l?.familia}|${l?.cerrada}`; if (!vistas.has(k)) vistas.set(k, mira(l)); return vistas.get(k); } };
}

const distintas = (llaves) => [...new Map(llaves.filter((l) => typeof l?.familia === 'string').map((l) => [`${l.familia}|${l.cerrada}`, l])).values()];
// Prueba la contraseña en varias llaves. Devuelve la que abre, o null.
export async function probar(clave, llaves) {
  for (const llave of distintas(llaves)) { const maestra = await abrirLlave(clave, llave).catch(() => null); if (maestra) return { llave, maestra }; }
  return null;
}
// Con el aparato cerrado y la contraseña nueva: abre la nueva y, con ella, la vieja con la que están cerrados sus datos.
export async function abrirConNueva(clave, llaves, familia) {
  const n = await probar(clave, llaves.filter((l) => Array.isArray(l?.antes) && l.antes.some((a) => a?.familia === familia)));
  const vieja = n && (await leerAntes(n.maestra, n.llave)).find((a) => a.familia === familia);
  return vieja ? { ...n, vieja: vieja.maestra, fuera: vieja.aviso.fuera } : null;
}
// Una contraseña que ya se cambió no sirve para entrar en un aparato nuevo.
export async function yaNoVale({ llave, maestra }, llaves) {
  for (const l of distintas(llaves)) if (await avisoPara(maestra, llave.familia, l)) return true;
  return false;
}
// Todo lo que hay en este aparato, cerrado con otra llave.
export const recerrar = ({ llave, maestra, yo, mia, otras }) => Promise.all([[yo, mia], ...otras].map(([a, c]) => cerrarCaja(maestra, llave, a, c)));
