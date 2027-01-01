// Preferiti del dispositivo, ognuno con la data della modifica.
// entries: { id: { t, s, r } } con s = 'added' (preferito), 'hidden' (del catalogo, tolto), 'gone' (aggiunto a mano, tolto).
// Tra due dispositivi vince, voce per voce, la modifica più recente.
import { BASE_RESORTS, fromCatalog } from './resorts.js';

const KEY = 'neve.preferiti';
const VERSION = 'neve.versione';
const place = (p) => p && typeof p.name === 'string' && [p.lat, p.lon, p.alt].every(Number.isFinite);
const valid = (e) => Number.isFinite(e?.t) && (e.s === 'hidden' || e.s === 'gone' || (e.s === 'added' && e.r?.id && e.r.name && place(e.r.base) && place(e.r.top)));
const essential = ({ id, name, base, top }) => ({ id, name, base, top });

export function mergeEntries(mine, theirs) {
  const out = { ...mine };
  for (const [id, e] of Object.entries(theirs ?? {})) if (valid(e) && !(out[id]?.t > e.t)) out[id] = e;
  return out;
}

export function createStore(storage) {
  const entries = () => {
    try {
      const s = JSON.parse(storage.getItem(KEY)) ?? {};
      // Formato della prima versione: { hidden: [id], added: [comprensorio] }
      const raw = s.entries ?? Object.fromEntries([...(s.hidden ?? []).map((id) => [id, { t: 1, s: 'hidden' }]), ...(s.added ?? []).map((r) => [r.id, { t: 1, s: 'added', r }])]);
      return Object.fromEntries(Object.entries(raw).filter(([, e]) => valid(e)));
    } catch { return {}; }
  };
  const write = (e) => storage.setItem(KEY, JSON.stringify({ entries: e }));
  const set = (all, id, change) => { all[id] = { t: Math.max(Date.now(), (all[id]?.t ?? 0) + 1), ...change }; };
  return {
    entries,
    // Prima del catalogo i comprensori di partenza erano impliciti: chi usava già la pagina li ritrova come preferiti.
    // La data minima fa vincere qualsiasi modifica vera arrivata da un altro dispositivo.
    migrate(alreadyUsed) {
      if (storage.getItem(VERSION)) return;
      if (alreadyUsed) {
        const all = entries();
        for (const r of BASE_RESORTS) if (all[r.id]?.s !== 'hidden') all[r.id] = { t: (all[r.id]?.t ?? 0) + 1, s: 'added', r: essential(r) };
        write(all);
      }
      storage.setItem(VERSION, '2');
    },
    merge(theirs) { write(mergeEntries(entries(), theirs)); },
    list() { return Object.entries(entries()).filter(([, e]) => e.s === 'added').map(([id, e]) => fromCatalog(id) ?? e.r); },
    has(id) { return entries()[id]?.s === 'added'; },
    add(resort) { const all = entries(); set(all, resort.id, { s: 'added', r: essential(resort) }); write(all); },
    remove(id) { const all = entries(); set(all, id, { s: fromCatalog(id) ? 'hidden' : 'gone' }); write(all); },
  };
}
