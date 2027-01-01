// Sincronizza i preferiti tra dispositivi con un codice personale.
export const SERVER = 'https://neve.neve-meteo-7k2.workers.dev';
const KEY = 'neve.codice';

// Accetta il codice scritto a mano (con spazi, trattini, minuscole) o il link completo.
export function parseCode(input) {
  const raw = /codice=([^&\s]+)/i.exec(input)?.[1] ?? input;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return code.length === 16 ? code : null;
}
export const showCode = (code) => code.match(/.{4}/g).join('-');

export function createSync(storage, store, server = SERVER) {
  async function post(path, code, body) {
    const res = await fetch(server + path, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { ...(code && { Authorization: `Bearer ${code}` }), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    return res.json();
  }
  const code = () => storage.getItem(KEY);
  async function exchange(c) { store.merge((await post('/sync', c, { entries: store.entries() })).entries); }
  return {
    code,
    async run() { if (code()) await exchange(code()); },
    async create() { const { code: c } = await post('/lists', null, {}); await exchange(c); storage.setItem(KEY, c); },
    async join(c) { await exchange(c); storage.setItem(KEY, c); }, // il codice si salva solo se il server lo riconosce
    leave() { storage.removeItem(KEY); },
  };
}
