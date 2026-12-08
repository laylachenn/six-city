// Six City — settings: sound, mouse and key bindings, kept in this browser (shared by all save slots).
// No page needed: src/game/08-input.js, 17-audio.js and 18-menu.js use these; tests/settings.test.mjs checks them.

export const KEY = 'sixcity-settings';

// Keys you can rebind. `code` is the key the game itself listens for; a binding says which physical key
// stands in for it, so every module keeps reading K.KeyW, K.Space and so on.
export const ACTIONS = [
  { code: 'KeyW', label: 'Forward · accelerate', tok: 'W' },
  { code: 'KeyS', label: 'Back · brake', tok: 'S' },
  { code: 'KeyA', label: 'Left', tok: 'A' },
  { code: 'KeyD', label: 'Right', tok: 'D' },
  { code: 'Space', label: 'Jump · handbrake · lift off · parachute', tok: 'Space' },
  { code: 'ShiftLeft', label: 'Sprint · descend', tok: 'Shift' },
  { code: 'KeyE', label: 'Talk · buy · enter', tok: 'E' },
  { code: 'KeyF', label: 'Get in / out · bail out', tok: 'F' },
  { code: 'KeyQ', label: 'Weapon wheel (hold)', tok: 'Q' },
  { code: 'KeyR', label: 'Reload', tok: 'R' },
  { code: 'KeyG', label: 'Throw a snowball', tok: 'G' },
  { code: 'Tab', label: 'Map · teleport', tok: 'Tab' },
  { code: 'KeyJ', label: 'Story, missions & heists', tok: 'J' },
  { code: 'KeyK', label: 'Phone · camera · gigs', tok: 'K' },
  { code: 'Slash', label: 'Go to an address', tok: '/' },
  { code: 'KeyT', label: 'Skip an hour', tok: 'T' },
  { code: 'KeyY', label: 'Change the weather', tok: 'Y' },
  { code: 'KeyN', label: 'Mute', tok: 'N' },
  { code: 'KeyP', label: 'Graphics quality', tok: 'P' },
];
const BY_CODE = new Map(ACTIONS.map(a => [a.code, a]));

// Keys that keep their own job and can't be bound: menus and cutscenes, weapons and options, radio, car look, the map's M.
const FIXED = { Escape: 'menu', Enter: 'play · next line', Backspace: 'skip a cutscene', KeyX: 'skip a cutscene', KeyM: 'the map',
  KeyC: 'look around in a car', Comma: 'radio', Period: 'radio', ArrowUp: 'move', ArrowDown: 'move', ArrowLeft: 'move', ArrowRight: 'move',
  ShiftRight: 'sprint', MetaLeft: 'the system', MetaRight: 'the system', CapsLock: 'the system', ContextMenu: 'the system', Fn: 'the system' };
for (let i = 0; i <= 9; i++) FIXED['Digit' + i] = 'weapons and options';

export const DEFAULTS = Object.freeze({ master: 100, radio: 100, effects: 100, sens: 1, invertY: false, keys: Object.freeze({}) });

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

// whatever was stored (or nothing, or junk) as a whole, valid settings object
export function sanitize(o) {
  o = o && typeof o === 'object' ? o : {};
  const keys = {}, used = new Set();
  if (o.keys && typeof o.keys === 'object') for (const [code, phys] of Object.entries(o.keys)) {
    if (!BY_CODE.has(code) || typeof phys !== 'string' || !/^[A-Za-z0-9]{1,24}$/.test(phys) || phys === code || FIXED[phys] || used.has(phys)) continue;
    keys[code] = phys; used.add(phys);
  }
  // two actions can't share a key: where they would, the one that was moved goes back to its default, until none do
  for (let clash = true; clash;) {
    clash = false; const owner = new Map();
    for (const a of ACTIONS) { const k = keys[a.code] || a.code;
      if (owner.has(k)) { delete keys[keys[a.code] ? a.code : owner.get(k)]; clash = true; break; }
      owner.set(k, a.code); }
  }
  return { master: Math.round(num(o.master, 0, 100, 100)), radio: Math.round(num(o.radio, 0, 100, 100)), effects: Math.round(num(o.effects, 0, 100, 100)),
    sens: Math.round(num(o.sens, .25, 3, 1) * 100) / 100, invertY: o.invertY === true, keys };
}
export function load(storage) { try { return sanitize(JSON.parse(storage.getItem(KEY) || 'null')); } catch (_) { return sanitize(null); } }
export function save(storage, s) { try { storage.setItem(KEY, JSON.stringify(sanitize(s))); return true; } catch (_) { return false; } }

export const boundKey = (s, code) => s.keys[code] || code;

// Bind `code` to physical key `phys`. Returns {keys} or {error}. If another action has that key, the two swap.
export function bind(s, code, phys) {
  if (!BY_CODE.has(code)) return { error: 'Unknown action' };
  if (FIXED[phys]) return { error: `That key is kept for ${FIXED[phys]}` };
  const mine = boundKey(s, code), keys = { ...s.keys };
  const other = ACTIONS.find(a => a.code !== code && boundKey(s, a.code) === phys);
  if (other) { if (mine === other.code) delete keys[other.code]; else keys[other.code] = mine; }
  if (phys === code) delete keys[code]; else keys[code] = phys;
  return { keys: sanitize({ keys }).keys, swapped: other ? other.code : null };
}

// physical key code -> the code the game listens for; null swallows a default key that was moved away.
// Keys not in the table pass through as they are.
export function remap(keys) {
  const m = new Map();
  for (const a of ACTIONS) m.set(keys[a.code] || a.code, a.code);
  for (const a of ACTIONS) if (!m.has(a.code)) m.set(a.code, null);
  return m;
}

// a key's name on screen. `layout` (navigator.keyboard.getLayoutMap(), where the browser has it) gives what's
// printed on the key, so an AZERTY keyboard shows Z Q S D for the default W A S D.
const NAMES = { Space: 'Space', Tab: 'Tab', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt', AltRight: 'Right Alt', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
  Minus: '-', Equal: '=', Backquote: '`', IntlBackslash: '<' };
export function keyName(phys, layout) {
  if (NAMES[phys] && !/^(Slash|Backslash|Semicolon|Quote|Bracket|Minus|Equal|Backquote|Intl)/.test(phys)) return NAMES[phys];
  const l = layout && typeof layout.get === 'function' ? layout.get(phys) : null;
  if (l && l.trim()) return l.length === 1 ? l.toUpperCase() : l;
  if (NAMES[phys]) return NAMES[phys];
  let m;
  if ((m = /^Key([A-Z])$/.exec(phys))) return m[1];
  if ((m = /^Digit(\d)$/.exec(phys))) return m[1];
  if ((m = /^Numpad(.+)$/.exec(phys))) return 'Num ' + m[1];
  if ((m = /^Arrow(.+)$/.exec(phys))) return m[1];
  return phys;
}

// The game's hints say "Press E", "Space to lift off", "W/S fly". `relabeler` gives a function that rewrites those
// for the current keys, or null when every key shows as its default (then the text is left alone).
export function relabeler(s, layout) {
  const tok = {}; let changed = false;
  for (const a of ACTIONS) {
    const n = !s.keys[a.code] && /^(Shift|Space|Tab)$/.test(a.tok) ? a.tok : keyName(boundKey(s, a.code), layout);
    tok[a.tok] = n; if (n !== a.tok) changed = true; }
  if (!changed) return null;
  const T = t => tok[t] || t, K = 'E|F|G|J|K|N|P|Q|R|T|Y|W|A|S|D|Space|Tab|Shift';
  const re1 = new RegExp(`\\b(press|Press|hold|Hold) (${K})\\b`, 'g');
  const re2 = new RegExp(`(^|· |— |\\. |\\(|, )(${K}) (to|track|fly|turn)\\b`, 'g');
  const re3 = /\b([WASD])\/([WASD])\b/g;
  return text => typeof text !== 'string' ? text : text
    .replace(re1, (_, p, k) => `${p} ${T(k)}`)
    .replace(re2, (_, p, k, w) => `${p}${T(k)} ${w}`)
    .replace(re3, (_, a, b) => `${T(a)}/${T(b)}`);
}

// Web Audio gain for each bus: the game always ran its master at 0.5
// (squared, so the slider feels even to the ear); the radio DJs talk through speech synthesis, which has its own volume
const sq = v => (v / 100) ** 2;
export const gains = s => ({ master: .5 * sq(s.master), radio: sq(s.radio), effects: sq(s.effects), voice: .9 * sq(s.radio) * sq(s.master) });
