// La pregunta se hace en un marco aislado: lo que venga de fuera se ejecuta allí, sin acceso a nada de aquí.
export const preguntar = (cp) => new Promise((ok, mal) => {
  const f = document.createElement('iframe'), fin = (hacer, x) => { clearTimeout(t); removeEventListener('message', oye); f.remove(); hacer(x); };
  const oye = (e) => { if (e.source !== f.contentWindow) return; if (e.data?.fallo || !Array.isArray(e.data?.tiendas)) fin(mal, new Error('sin datos')); else fin(ok, e.data); }, t = setTimeout(() => fin(mal, new Error('tarda demasiado')), 45000);
  f.hidden = true; f.setAttribute('sandbox', 'allow-scripts'); f.src = new URL('./super.html', import.meta.url); f.addEventListener('load', () => f.contentWindow.postMessage({ cp }, '*')); addEventListener('message', oye); document.body.append(f);
});
