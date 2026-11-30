// Six City — save slots, export and import. No page needed: the game passes in localStorage (or anything with
// getItem / setItem / removeItem), so this is unit-tested with a plain object (tests/saves.test.mjs).
// Slot 1 keeps the original key, so a save from before slots existed simply becomes slot 1.

export const SLOTS = 3;
export const LEGACY_KEY = 'sixcity-save-v1';
export const ACTIVE_KEY = 'sixcity-slot';
export const MAX_IMPORT = 4 * 1024 * 1024; // a real save is a few kB; anything this big isn't one

export const slotKey = n => (n === 1 ? LEGACY_KEY : 'sixcity-save-' + n);
const okSlot = n => Number.isInteger(n) && n >= 1 && n <= SLOTS;

export function activeSlot(store) {
  let n = 1;
  try { n = +store.getItem(ACTIVE_KEY); } catch (e) {}
  return okSlot(n) ? n : 1;
}
export function setActive(store, n) {
  if (!okSlot(n)) throw new Error('No such slot');
  store.setItem(ACTIVE_KEY, String(n));
}

// the one thing every save has had since the first version: the list of missions you've passed
export const isSave = s => !!s && typeof s === 'object' && !Array.isArray(s) && Array.isArray(s.done) && s.done.every(x => typeof x === 'string');

export function read(store, n) {
  try { const s = JSON.parse(store.getItem(slotKey(n)) || 'null'); return isSave(s) ? s : null; } catch (e) { return null; }
}
export function write(store, n, s) {
  if (!okSlot(n)) throw new Error('No such slot');
  if (!isSave(s)) throw new Error('Not a Six City save');
  store.setItem(slotKey(n), JSON.stringify(s));
}
export function erase(store, n) { if (okSlot(n)) store.removeItem(slotKey(n)); }

const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
// what the Saves menu shows for a slot (meta is written with every save by the game)
export function summary(s) {
  if (!isSave(s)) return null;
  const m = s.meta && typeof s.meta === 'object' ? s.meta : {};
  return {
    cash: Math.floor(num(s.cash)),
    missions: s.done.length,
    pct: Math.max(0, Math.min(100, Math.round(num(m.pct)))),
    place: typeof m.place === 'string' ? m.place.slice(0, 60) : '',
    ts: num(m.ts) || num(s.state && s.state.ts),
    storyDone: !!s.storyDone,
    started: !!s.state,
  };
}
export function list(store) {
  return Array.from({ length: SLOTS }, (_, i) => { const s = read(store, i + 1); return { slot: i + 1, empty: !s, ...(s ? summary(s) : {}) }; });
}

// --- export / import: a save as a small .json file you can keep or move to another browser
export function exportText(s, now = Date.now()) {
  if (!isSave(s)) throw new Error('Nothing saved in this slot yet');
  return JSON.stringify({ game: 'six-city', kind: 'save', v: 1, exported: now, save: s });
}
export function importText(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('That file is empty');
  if (text.length > MAX_IMPORT) throw new Error('That file is too big to be a Six City save');
  let o;
  try { o = JSON.parse(text); } catch (e) { throw new Error("That file isn't a Six City save"); }
  if (o && o.game === 'six-city') {
    if (o.kind !== 'save') throw new Error("That file isn't a Six City save");
    if (num(o.v) > 1) throw new Error('That save is from a newer version of Six City');
    o = o.save;
  }
  if (!isSave(o)) throw new Error("That file isn't a Six City save");
  return o;
}
export function fileName(slot, now = Date.now()) {
  const d = new Date(now), p = n => String(n).padStart(2, '0');
  return `six-city-slot${slot}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

export function ago(ts, now = Date.now()) {
  if (!ts) return '';
  const s = Math.max(0, (now - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return 'yesterday';
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} days ago`;
  return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
