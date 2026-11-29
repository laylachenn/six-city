// Six City — getting knocked out and getting arrested: where you wake up, what it costs, what the police keep and how
// long you're gone. No page code here, so it can be unit-tested (node --test tests/). The page (src/game/10-police.js
// and src/game/33-custody.js) uses it.
//
// Knocked out: an ambulance takes you to the nearest real hospital. OHIP covers the stay, so the bill is only the $45
// ambulance co-payment, but if you went down in the street somebody went through your pockets first.
// Arrested: you're booked at the nearest real police division. The fine grows with your wanted level, at 3★ and up
// the police keep guns as evidence, and you're held for a while. Seized guns wait at that division's front desk:
// walk in and pay the release fee to get them back.

export const HOSPITALS = [
  { id: 'tgh', name: 'Toronto General Hospital', lat: 43.6590, lon: -79.3884 },
  { id: 'smh', name: "St. Michael's Hospital", lat: 43.6533, lon: -79.3775 },
  { id: 'msh', name: 'Mount Sinai Hospital', lat: 43.6575, lon: -79.3904 },
  { id: 'twh', name: 'Toronto Western Hospital', lat: 43.6536, lon: -79.4058 },
  { id: 'mgh', name: 'Michael Garron Hospital', lat: 43.6900, lon: -79.3255 },
  { id: 'sb', name: 'Sunnybrook Hospital', lat: 43.7224, lon: -79.3760 },
  { id: 'nyg', name: 'North York General Hospital', lat: 43.7697, lon: -79.3628 },
];
export const STATIONS = [
  { id: 'd52', name: '52 Division', lat: 43.6537, lon: -79.3906 },
  { id: 'd51', name: '51 Division', lat: 43.6517, lon: -79.3618 },
  { id: 'd14', name: '14 Division', lat: 43.6549, lon: -79.4179 },
  { id: 'd53', name: '53 Division', lat: 43.7067, lon: -79.4007 },
  { id: 'd55', name: '55 Division', lat: 43.6767, lon: -79.3237 },
  { id: 'd32', name: '32 Division', lat: 43.7748, lon: -79.4170 },
  { id: 'd33', name: '33 Division', lat: 43.7676, lon: -79.3416 },
];

export const AMBULANCE = 45; // Ontario's ambulance co-payment
export const FINES = [0, 100, 250, 500, 1000, 2000, 4000]; // by wanted level
// what Bullet Barn charges for each gun (index = weapon slot); the release fee is a quarter of it
export const GUN_PRICE = [0, 400, 1200, 1800, 4500, 7500];
export const RELEASE = 0.25;
export const PISTOL = 1;

const hyp = (a, b) => Math.sqrt(a * a + b * b);

// list: places with x, z (game metres); returns the closest one, or null for an empty list
export function nearest(list, x, z) {
  let best = null, bd = Infinity;
  for (const p of list) { const d = hyp(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
  return best;
}

// hours you're gone, and the clock when you're back out (0-24, may wrap past midnight)
export function hoursAway(arrest, stars, time) {
  if (!arrest) return 3;
  if (stars >= 5) { const h = (8 - time + 24) % 24; return h < 8 ? h + 24 : h; } // overnight: out at 8 the next morning
  return stars >= 3 ? 6 : 2;
}

// own: which weapon slots you own (booleans). Returns the slots the police keep.
export function seizeGuns(own, stars) {
  const guns = own.map((v, i) => (v && i >= 2 ? i : -1)).filter(i => i >= 0);
  if (stars >= 5) return guns; // everything but your fists and pistol
  if (stars >= 3) return guns.length ? [guns[guns.length - 1]] : []; // the biggest gun you had on you
  return [];
}

export const releaseFee = slots => slots.reduce((s, i) => s + Math.round((GUN_PRICE[i] || 0) * RELEASE), 0);

// what happens when you go down: cash before, whether it happened out in the street
export function knockedOut({ cash, street = true }) {
  const bill = Math.min(cash, AMBULANCE), left = cash - bill;
  const lost = street ? Math.min(2500, Math.floor(Math.max(0, left - 100) * 0.1)) : 0;
  return { bill, lost, total: bill + lost };
}

// what happens when you're caught: stars 1-6, cash before, own = weapon slots you own, time = clock when caught
export function arrested({ stars, cash, own, time }) {
  const s = Math.max(1, Math.min(6, stars | 0)), fine = Math.min(cash, FINES[s]);
  const seized = seizeGuns(own, s);
  return { stars: s, fine, total: fine, seized, hours: hoursAway(true, s, time) };
}

// seized guns are kept per division: { [stationId]: [slots] }. Adds new ones without duplicates.
export function addSeized(store, stationId, slots) {
  const out = { ...(store || {}) };
  if (!slots.length) return out;
  const all = new Set([...(out[stationId] || []), ...slots]);
  out[stationId] = [...all].sort((a, b) => a - b);
  return out;
}

// you've bought a gun again (or got it back some other way): no reason to keep it waiting at a desk
export function dropOwned(store, own) {
  const out = {};
  for (const [k, v] of Object.entries(store || {})) { const left = v.filter(i => !own[i]); if (left.length) out[k] = left; }
  return out;
}

// the lines on the card you see as you come round
export function fateLines(kind, o) {
  const $ = n => '$' + n.toLocaleString('en-US');
  if (kind === 'ko') {
    const L = [`Ambulance co-pay −${$(o.bill)} · OHIP covered the rest`];
    if (o.lost) L.push(`Someone went through your pockets −${$(o.lost)}`);
    return L;
  }
  const L = [`Fine −${$(o.fine)}`];
  if (o.seized.length) L.push(`Kept as evidence: ${o.names.join(', ')} · pick up at the front desk`);
  L.push(o.hours >= 8 ? 'Held overnight' : `Held for ${o.hours} hours`);
  return L;
}
