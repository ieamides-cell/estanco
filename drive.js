// Las cajas cerradas en Google Drive. Sin pantalla. Con este permiso solo se ven los archivos que ha creado la aplicación.
const API = 'https://www.googleapis.com/drive/v3/files', SUBIR = 'https://www.googleapis.com/upload/drive/v3/files', QUIEN = 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)';
const CARPETA = 'ESTANCO CAJAS (no tocar)', TICKETS = 'TICKETS DEL ESTANCO', ORIGINALES = 'ESTANCO ARCHIVOS (no tocar)', DE_CARPETA = 'application/vnd.google-apps.folder', DE_PAQUETE = 'application/octet-stream', PAQUETE = /^archivos_\d{4}-\d{2}-\d{2}_[\w-]{12}\.estanco$/, NOMBRE = /^(caja_[\w-]{8,40}|copia_[\w-]{8,40}\.[\w-]{8,40})\.json$/;
const RECIEN = 300000; // lo recién creado puede tardar en salir en la lista de Google
const huella = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', typeof t === 'string' ? new TextEncoder().encode(t) : t))].map((x) => x.toString(16).padStart(2, '0')).join('');
const dicho = (que) => Object.assign(new Error(que), { dicho: true });

// acceso(otro): da el permiso corto; con `otro`, uno nuevo. conocidas(): las cajas que ya hay en el aparato, para no bajarlas otra vez.
export function abrirDrive({ acceso, conocidas, pausa = 1000 }) {
  let vistos = null; const recientes = new Map(); // nombre -> archivo

  async function pide(url, { plazo = 60000, ...o } = {}) {
    for (let n = 0, renovado = false; ; n += 1) {
      const r = await fetch(url, { ...o, cache: 'no-store', headers: { ...o.headers, Authorization: `Bearer ${await acceso()}` }, signal: AbortSignal.timeout(plazo) });
      if (r.ok) return r;
      const motivo = (await r.json().catch(() => null))?.error?.errors?.[0]?.reason ?? '';
      if (r.status === 401 && !renovado) { renovado = true; await acceso(true); continue; }
      if (n < 3 && (r.status === 429 || r.status >= 500 || /rateLimit/i.test(motivo))) { await new Promise((ok) => { setTimeout(ok, pausa * 2 ** n * (1 + Math.random() / 2)); }); continue; }
      if (/storageQuota/i.test(motivo)) throw dicho('El Drive donde se guardan las cajas está lleno. Lo apuntado sigue en este aparato');
      if (motivo === 'accessNotConfigured') throw dicho('Falta activar Google Drive en la consola de Google');
      throw Object.assign(new Error(`Drive: ${r.status} ${motivo}`), { estado: r.status });
    }
  }
  // Todas las páginas, lo más nuevo primero.
  async function lista(q) {
    const todos = []; let pagina = '';
    do {
      const d = await (await pide(`${API}?${new URLSearchParams({ q, orderBy: 'modifiedTime desc', pageSize: 200, fields: 'nextPageToken,files(id,name,sha256Checksum)', ...(pagina && { pageToken: pagina }) })}`)).json();
      todos.push(...d.files); pagina = d.nextPageToken;
    } while (pagina);
    return todos;
  }
  async function carpeta(nombre = CARPETA) {
    const [ya] = await lista(`name = '${nombre}' and mimeType = '${DE_CARPETA}' and trashed = false`);
    return (ya ?? await (await pide(`${API}?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nombre, mimeType: DE_CARPETA }) })).json()).id;
  }
  async function mira() {
    const todos = (await lista("mimeType = 'application/json' and trashed = false")).filter((f) => NOMBRE.test(f.name));
    for (const f of todos) recientes.delete(f.name); // ya ha salido: si luego falta, es que lo han quitado
    vistos = new Map([...recientes].filter(([, r]) => Date.now() - r.cuando < RECIEN).map(([n, r]) => [n, r.f]));
    for (const f of [...todos].reverse()) vistos.set(f.name, f);
    return todos;
  }

  async function traer() {
    const aqui = new Map(await Promise.all((await conocidas()).map(async (c) => [await huella(JSON.stringify(c)), c])));
    return (await Promise.all((await mira()).map(async (f) => {
      const de = { duenno: f.name.replace(/^(caja|copia)_/, '').split('.')[0], suya: f.name.startsWith('caja_') };
      if (aqui.has(f.sha256Checksum)) return { ...de, caja: aqui.get(f.sha256Checksum) };
      let r; try { r = await pide(`${API}/${f.id}?alt=media`); } catch (e) { if (e.estado === 404) return null; throw e; } // se ha borrado entretanto
      const t = await r.text();
      try { return { ...de, caja: JSON.parse(t) }; } catch { return { ...de, caja: null }; }
    }))).filter(Boolean);
  }
  // El archivo aparece entero o no aparece: se pide sitio y después se manda de una vez.
  async function poner(nombre, caja) {
    if (!vistos) await mira();
    const cuerpo = JSON.stringify(caja), h = await huella(cuerpo), ya = vistos.get(nombre);
    if (ya?.sha256Checksum === h) return;
    const sitio = await pide(`${SUBIR}${ya ? `/${ya.id}` : ''}?uploadType=resumable&fields=id,name,sha256Checksum`, { method: ya ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/json' },
      body: JSON.stringify(ya ? {} : { name: nombre, mimeType: 'application/json', parents: [await carpeta()] }) });
    const r = await fetch(sitio.headers.get('Location'), { method: 'PUT', body: cuerpo, headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(180000) });
    if (!r.ok) throw new Error(`Drive: no se ha subido ${r.status}`);
    const f = await r.json(); if (f.sha256Checksum && f.sha256Checksum !== h) throw new Error('Drive: ha llegado cambiada');
    f.name = nombre; f.sha256Checksum = h; vistos.set(nombre, f); if (!ya) recientes.set(nombre, { f, cuando: Date.now() });
  }
  // Un ticket va a la vista, en su carpeta. El número se pide antes de subirlo: con el mismo número, Google no lo crea dos veces.
  const numeroDeTicket = async () => (await (await pide(`${API}/generateIds?count=1&space=drive`)).json()).ids[0];
  async function subirTicket({ id, nombre, tipo, bytes }) {
    const h = await huella(bytes);
    const yaEsta = async () => { const f = await (await pide(`${API}/${id}?fields=id,sha256Checksum`)).json(); if (f.sha256Checksum !== h) throw new Error('Drive: el ticket ha llegado cambiado'); };
    let sitio;
    try { sitio = await pide(`${SUBIR}?uploadType=resumable&fields=id,sha256Checksum`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': tipo }, body: JSON.stringify({ id, name: nombre, mimeType: tipo, parents: [await carpeta(TICKETS)] }) }); } catch (e) { if (e.estado === 409) return yaEsta(); throw e; }
    const r = await fetch(sitio.headers.get('Location'), { method: 'PUT', body: bytes, headers: { 'Content-Type': tipo }, signal: AbortSignal.timeout(180000) });
    if (r.status === 409) return yaEsta();
    if (!r.ok) throw new Error(`Drive: no se ha subido el ticket ${r.status}`);
    const f = await r.json(); if (f.sha256Checksum && f.sha256Checksum !== h) throw new Error('Drive: el ticket ha llegado cambiado');
    return undefined;
  }
  // Los archivos originales, en paquetes cerrados (originales.js). Van en su carpeta y son de otro tipo: no se confunden con las cajas.
  // Google puede guardarlos con otro tipo del que se le dice: se buscan también por el nombre.
  const paquetes = async () => (await lista(`(mimeType = '${DE_PAQUETE}' or name contains 'archivos') and trashed = false`)).filter((f) => PAQUETE.test(f.name));
  const bajarPaquete = async (id) => new Uint8Array(await (await pide(`${API}/${id}?alt=media`, { plazo: 180000 })).arrayBuffer());
  async function subirPaquete(nombre, bytes, id = '') {
    const h = await huella(bytes), sitio = await pide(`${SUBIR}${id ? `/${id}` : ''}?uploadType=resumable&fields=id,name,sha256Checksum`, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': DE_PAQUETE },
      body: JSON.stringify(id ? {} : { name: nombre, mimeType: DE_PAQUETE, parents: [await carpeta(ORIGINALES)] }) });
    const r = await fetch(sitio.headers.get('Location'), { method: 'PUT', body: bytes, headers: { 'Content-Type': DE_PAQUETE }, signal: AbortSignal.timeout(180000) });
    if (!r.ok) throw new Error(`Drive: no se ha subido el paquete ${r.status}`);
    const f = await r.json(); if (f.sha256Checksum && f.sha256Checksum !== h) throw new Error('Drive: el paquete ha llegado cambiado');
    return { id: f.id, sha256Checksum: h };
  }
  return { numeroDeTicket, subirTicket, paquetes, bajarPaquete, subirPaquete, traer, llevar: (caja) => poner(`caja_${caja.aparato}.json`, caja), dejarCopia: (caja, yo) => poner(`copia_${caja.aparato}.${yo}.json`, caja),
    cuenta: async () => (await (await pide(QUIEN)).json()).user?.emailAddress ?? '' };
}
