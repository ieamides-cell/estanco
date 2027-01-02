// Ver lo que se escribe en una casilla de contraseña. Empieza tapada y se vuelve a tapar al enviar, al vaciarse y al salir de la aplicación.
const puestas = new Set();

export function conVer(i) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'suave verClave'; b.setAttribute('aria-controls', i.id);
  i.autocapitalize = 'off'; i.spellcheck = false; i.setAttribute('autocorrect', 'off'); // a la vista, el teclado del móvil no debe corregirla
  const pon = (vista) => { i.type = vista ? 'text' : 'password'; b.textContent = vista ? 'Tapar la contraseña' : 'Ver la contraseña'; };
  b.addEventListener('pointerdown', (e) => e.preventDefault()); // sin esto, el teclado del móvil se cierra
  b.addEventListener('click', () => { const [a, z] = [i.selectionStart, i.selectionEnd], dentro = document.activeElement === i; pon(i.type === 'password'); if (dentro) i.setSelectionRange(a, z); });
  i.verTapar = () => pon(false);
  i.addEventListener('input', () => { if (!i.value) i.verTapar(); });
  pon(false); puestas.add(i); return b;
}

export function taparClaves(de = null) {
  for (const i of puestas) {
    if (!de || i.form === de || !i.isConnected) i.verTapar();
    if (!i.isConnected) puestas.delete(i);
  }
}

if (typeof document !== 'undefined' && document.querySelectorAll && typeof window !== 'undefined') {
for (const i of document.querySelectorAll('input[type=password]:not(#secreto)')) i.after(conVer(i));
// Antes que nadie: el navegador no llega a ver enviada una contraseña en una casilla de texto.
document.addEventListener('submit', (e) => taparClaves(e.target), true);
document.addEventListener('reset', (e) => taparClaves(e.target), true);
document.addEventListener('visibilitychange', () => { if (document.hidden) taparClaves(); });
window.addEventListener('pagehide', () => taparClaves());
}
