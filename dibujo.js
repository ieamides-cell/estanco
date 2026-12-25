// Barras sencillas, dibujadas aquí mismo. Los números exactos van siempre en la lista que las acompaña.
const s = (tag, at, texto) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); if (texto != null) e.textContent = texto; return e; };
const W = 320, H = 116, ARRIBA = 6, ABAJO = 20;

// `xs`: { texto, valor, marca?, dice, toca? }. Sin valor no hay barra: un dato que falta no es un cero. `marca`: una raya con la que comparar.
export function barras(xs, nombre) {
  const g = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'barras', role: 'img', 'aria-label': nombre }), todos = xs.flatMap((x) => [x.valor, x.marca]).filter((v) => v != null);
  const max = Math.max(0, ...todos), min = Math.min(0, ...todos), alto = (H - ARRIBA - ABAJO) / (max - min || 1), y = (v) => ARRIBA + (max - v) * alto, paso = W / xs.length, ancho = Math.min(26, paso - 3), cada = Math.ceil(24 / paso);
  xs.forEach((x, i) => {
    const izq = i * paso + (paso - ancho) / 2, c = s('g', x.toca ? { class: 'toca' } : {}); c.append(s('title', {}, x.dice), s('rect', { class: 'hueco', x: i * paso, y: 0, width: paso, height: H }));
    if (x.valor) {
      const a = y(0), b = y(x.valor), r = Math.min(4, ancho / 2, Math.abs(a - b)), v = x.valor > 0 ? 1 : -1; // redonda por la punta, recta por la base
      c.append(s('path', { class: v > 0 ? 'barra' : 'barra mal', d: `M${izq} ${a}V${b + v * r}Q${izq} ${b} ${izq + r} ${b}H${izq + ancho - r}Q${izq + ancho} ${b} ${izq + ancho} ${b + v * r}V${a}Z` }));
    }
    if (x.marca != null) c.append(s('line', { class: 'marcada', x1: izq - 2, x2: izq + ancho + 2, y1: y(x.marca), y2: y(x.marca) }));
    if (i % cada === 0) c.append(s('text', { x: i * paso + paso / 2, y: H - 5, 'text-anchor': 'middle' }, x.texto));
    if (x.toca) c.addEventListener('click', x.toca); g.append(c);
  });
  g.append(s('line', { class: 'base', x1: 0, x2: W, y1: y(0), y2: y(0) })); return g;
}
