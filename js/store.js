// Preferiti di questo dispositivo: si salvano solo le differenze dalla lista di base,
// così i comprensori aggiunti in futuro alla lista di base compaiono comunque.
import { BASE_RESORTS } from './resorts.js';

const KEY = 'neve.preferiti';
const EMPTY = { hidden: [], added: [] };
const place = (p) => p && typeof p.name === 'string' && [p.lat, p.lon, p.alt].every(Number.isFinite);

export function createStore(storage) {
  const read = () => {
    try {
      const s = JSON.parse(storage.getItem(KEY)) ?? EMPTY;
      return {
        hidden: Array.isArray(s.hidden) ? s.hidden : [],
        added: Array.isArray(s.added) ? s.added.filter((r) => r?.id && r.name && place(r.base) && place(r.top)) : [],
      };
    } catch { return EMPTY; }
  };
  const write = (s) => storage.setItem(KEY, JSON.stringify(s));
  return {
    list() { const s = read(); return [...BASE_RESORTS.filter((r) => !s.hidden.includes(r.id)), ...s.added]; },
    add(resort) { const s = read(); write({ ...s, added: [...s.added.filter((r) => r.id !== resort.id), resort] }); },
    remove(id) {
      const s = read();
      const isBase = BASE_RESORTS.some((r) => r.id === id);
      write({ hidden: isBase ? [...new Set([...s.hidden, id])] : s.hidden, added: s.added.filter((r) => r.id !== id) });
    },
    changed() { const s = read(); return s.hidden.length > 0 || s.added.length > 0; },
    reset() { storage.removeItem(KEY); },
  };
}
