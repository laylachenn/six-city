// After the story: favours from Rosie, Dez and the Architect, and street events that find you while you drive around.
// No page code here, so it can be unit-tested (node --test tests/). The page (src/game/29-afterstory.js) builds the
// missions and spawns the cars, thieves and crews.

// favours: each person who gives you work has a few kinds of job, dealt out at random so you never get the same one twice in a row
export const FAVOURS = {
  R: [
    { id: 'parcel', title: 'Special Delivery', base: 1200 },
    { id: 'wish', title: 'Wish List', base: 2200 },
    { id: 'race', title: 'Street Race', base: 2500 },
  ],
  D: [
    { id: 'debt', title: 'Late Payment', base: 3000 },
    { id: 'envelope', title: 'The Envelope', base: 4000 },
    { id: 'cruiser', title: 'Blue and White', base: 4500 },
  ],
  H: [
    { id: 'truck', title: 'Cash in Transit', base: 14000 },
    { id: 'crew', title: 'Housekeeping', base: 9000 },
    { id: 'island', title: 'Island Drop', base: 7000 },
  ],
};
export const FAVOUR_WAIT = 75;       // seconds before the same person has more work for you
export const EVENT_GAP = [70, 140];  // seconds between street events
export const EVENTS = ['snatch', 'getaway', 'crew'];

// how hard the favours get: 0 at first, 1 after a dozen of them
export const tier = done => Math.min(1, Math.max(0, done) / 12);
// pay grows with how many favours you've done, up to double, rounded to $50
export const favourPay = (base, done) => Math.round(base * (1 + tier(done)) / 50) * 50;

// the next favour from a giver: any of theirs except the last one they gave you
export function pickFavour(giver, last, rnd = Math.random) {
  const L = FAVOURS[giver];
  if (!L) return null;
  const pool = L.length > 1 ? L.filter(f => f.id !== last) : L;
  return pool[Math.floor(rnd() * pool.length) % pool.length];
}

export const eventGap = (rnd = Math.random) => EVENT_GAP[0] + rnd() * (EVENT_GAP[1] - EVENT_GAP[0]);

// which street event can happen right now. A purse snatcher needs you on foot, a getaway car needs you in one, and
// a crew fight needs a gun. The last kind is avoided when there's another choice.
export function eventsFor({ inCar, hasGun }) {
  const L = [];
  if (!inCar) L.push('snatch');
  if (inCar) L.push('getaway');
  if (hasGun) L.push('crew');
  return L;
}
export function pickEvent(o, rnd = Math.random) {
  const L = eventsFor(o);
  if (!L.length) return null;
  const pool = L.length > 1 ? L.filter(k => k !== o.last) : L;
  return pool[Math.floor(rnd() * pool.length) % pool.length];
}

// what a street event pays, rounded to $50; it grows a little with how many you've done
const EVENT_PAY = { snatch: [250, 600], getaway: [1500, 3000], crew: [2000, 4000] };
export function eventPay(kind, done, rnd = Math.random) {
  const r = EVENT_PAY[kind];
  if (!r) return 0;
  return Math.round((r[0] + rnd() * (r[1] - r[0])) * (1 + tier(done) * .5) / 50) * 50;
}
