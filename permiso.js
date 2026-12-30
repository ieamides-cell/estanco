// Permiso de Google para este aparato: se entra una vez y dura hasta que se retira. Sin pantalla.
// Se pide con un código de un solo uso y una prueba que no sale del aparato (PKCE): el código solo, no sirve.
// Google exige además su «secreto». Nunca va en el programa: lo tiene cada aparato, cerrado con la contraseña.
import { azar } from './cofre.js';
import { url64 } from './pase.js';

const ENTRAR = 'https://accounts.google.com/o/oauth2/v2/auth', CANJE = 'https://oauth2.googleapis.com/token';
const AMBITO = 'https://www.googleapis.com/auth/drive.file'; // solo los archivos que crea esta aplicación
// `dicho`: el mensaje es para la persona. `retirado`: hay que volver a entrar en Google. `secreto`: el secreto no vale.
const falla = (que, mas) => { throw Object.assign(new Error(que), { dicho: true, ...mas }); };
export const RETIRADO = 'Google ya no deja entrar a este aparato. Conéctalo otra vez', NO_VALE = 'Google dice que ese secreto no vale. Hay que poner el bueno';
const MEDIAS = 'La conexión con Google se ha quedado a medias. Prueba otra vez';

// Adónde hay que ir para pedirlo, y lo que hay que recordar hasta la vuelta.
export async function ida(cliente, aqui) {
  const prueba = url64(azar(48)), estado = url64(azar(18));
  const q = new URLSearchParams({ client_id: cliente, redirect_uri: aqui, response_type: 'code', scope: AMBITO, state: estado, access_type: 'offline', prompt: 'select_account consent',
    code_challenge: url64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(prueba))), code_challenge_method: 'S256' });
  return { apunte: { prueba, estado, cuando: Date.now() }, url: `${ENTRAR}?${q}` };
}
export const hayGoogle = () => fetch(CANJE, { method: 'POST', body: '', mode: 'no-cors', signal: AbortSignal.timeout(8000) }).then(() => true, () => false);

async function pide(cuerpo) {
  const r = await fetch(CANJE, { method: 'POST', body: new URLSearchParams(cuerpo), signal: AbortSignal.timeout(30000) }), d = await r.json().catch(() => ({}));
  if (r.ok && d.access_token) return d;
  if (r.ok || r.status >= 500 || r.status === 429) throw new Error(`Google no responde: ${r.status}`);
  if (d.error === 'invalid_grant') falla(RETIRADO, { retirado: true });
  if (d.error === 'invalid_client') falla(NO_VALE, { secreto: true });
  return falla(`Google no acepta la conexión. Apunta esto: ${d.error ?? r.status}. ${d.error_description ?? ''}`.trim());
}
const corto = (d) => ({ acceso: d.access_token, caduca: Date.now() + (d.expires_in - 60) * 1000 });

// Pasada una hora, la vuelta ya no se admite: ese intento no se puede terminar.
export const vencida = (apunte) => Date.now() - apunte.cuando > 36e5;
// `q`: lo que trae la dirección al volver. `apunte`: lo que se guardó al ir. Devuelve lo que hace falta para `canjear`.
export function revisar({ apunte, q }) {
  if (!apunte || q.get('state') !== apunte.estado || vencida(apunte)) falla(MEDIAS);
  if (q.has('error')) falla(q.get('error') === 'access_denied' ? 'No se ha dado el permiso en Google' : `Google no ha dejado conectar. Apunta esto: ${q.get('error')}`);
  return { codigo: q.get('code'), prueba: apunte.prueba };
}
export async function canjear({ cliente, secreto, aqui, codigo, prueba }) {
  let d; try { d = await pide({ grant_type: 'authorization_code', code: codigo, code_verifier: prueba, redirect_uri: aqui, client_id: cliente, client_secret: secreto }); } catch (e) { if (e.retirado) falla(MEDIAS); throw e; }
  if (!d.refresh_token || !(d.scope ?? '').split(' ').includes(AMBITO)) falla('Falta permitir que la aplicación guarde sus archivos en Drive. Conecta otra vez y déjalo marcado');
  return { refresco: d.refresh_token, ...corto(d) };
}
export async function renovar(cliente, secreto, refresco) {
  const d = await pide({ grant_type: 'refresh_token', refresh_token: refresco, client_id: cliente, client_secret: secreto });
  return { refresco: d.refresh_token ?? refresco, ...corto(d) };
}
