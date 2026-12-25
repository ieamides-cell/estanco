// Importes en céntimos enteros y fechas como texto AAAA-MM-DD[THH:MM], hora de España.

// "1.234,56" -> 123456. Devuelve null si no se entiende: nunca un cero inventado.
export function aCentimos(texto) {
  const t = String(texto).trim().replace(/\s|€/g, '');
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(t)) return null;
  const [e, d = ''] = t.replace(/\./g, '').split(',');
  return Number(e) * 100 + Number(d.padEnd(2, '0'));
}
export function euros(c) {
  const n = Math.abs(c), e = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${c < 0 ? '−' : ''}${e},${String(n % 100).padStart(2, '0')} €`;
}

const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const utc = (f) => Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10));
export const dia = (f) => f.slice(0, 10);
export const sumarDias = (f, n) => new Date(utc(f) + n * 864e5).toISOString().slice(0, 10);
export const diasEntre = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const corta = (f) => `${+f.slice(8, 10)}/${+f.slice(5, 7)}`;
export const larga = (f) => `${SEMANA[new Date(utc(f)).getUTCDay()]} ${corta(f)}`;
