// Los nombres de quienes apuntan, sacados de lo ya apuntado. Sin pantalla. En el programa no hay ninguno escrito.
export const mismo = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
// Primero quien más apunta. «ana» y «Ana» son la misma persona: vale cómo se escribió la última vez.
export function personas(contenidos, tope = 5) {
  const por = new Map(), pon = (n, cuando = '') => { const k = mismo(n); if (!k) return; const x = por.get(k) ?? { veces: 0, cuando: '', nombre: '' }; x.veces += 1; if (!x.nombre || cuando > x.cuando) { x.nombre = n.trim(); x.cuando = cuando; } por.set(k, x); };
  // El dueño dicho en un aparato manda en cómo se escribe.
  for (const c of contenidos) { pon(c.persona, '9'); pon(c.quien); for (const x of [...(c.apuntes ?? []), ...(c.manuales ?? [])]) pon(x.quien, x.creado); }
  return [...por.values()].sort((a, b) => b.veces - a.veces || a.nombre.localeCompare(b.nombre)).slice(0, tope).map((x) => x.nombre);
}
