// Preferiti: si salvano solo le differenze dalla lista di base, ognuna con la data della modifica.
// entries: { id: { t, s, r } } con s = 'added' (aggiunto), 'hidden' (di base, tolto), 'gone' (annullato).
// Tra due dispositivi vince, voce per voce, la modifica più recente.
import { BASE_RESORTS } from './resorts.js';

const KEY = 'neve.preferiti';
const isBase = (id) => BASE_RESORTS.some((r) => r.id === id);
const place = (p) => p && typeof p.name === 'string' && [p.lat, p.lon, p.alt].every(Number.isFinite);
const valid = (e) => Number.isFinite(e?.t) && (e.s === 'hidden' || e.s === 'gone' || (e.s === 'added' && e.r?.id && e.r.name && place(e.r.base) && place(e.r.top)));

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
    merge(theirs) { write(mergeEntries(entries(), theirs)); },
    list() {
      const all = entries();
      return [...BASE_RESORTS.filter((r) => all[r.id]?.s !== 'hidden'), ...Object.entries(all).filter(([id, e]) => e.s === 'added' && !isBase(id)).map(([, e]) => e.r)];
    },
    add(resort) { const all = entries(); set(all, resort.id, { s: 'added', r: resort }); write(all); },
    remove(id) { const all = entries(); set(all, id, { s: isBase(id) ? 'hidden' : 'gone' }); write(all); },
    changed() { return Object.values(entries()).some((e) => e.s !== 'gone'); },
    reset() { const all = entries(); for (const id of Object.keys(all)) if (all[id].s !== 'gone') set(all, id, { s: 'gone' }); write(all); },
  };
}
