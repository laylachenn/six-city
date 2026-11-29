// Six City 100%: the checklist of everything there is to do, how far along you are, and which goals you've just
// finished (each finished goal is an achievement). No page code here, so it can be unit-tested (node --test tests/).
// The page (src/game/30-completion.js) builds a snapshot of your save, shows the checklist on the phone and pops a
// toast for each new achievement.
//
// A snapshot is a plain object:
//   { storyDone, missions:{done,total}, heists:{done,total}, stats:{...SAVE.stats}, guns:{own,total},
//     homes:{own,total}, biz:{own,total}, turf:{mine,total}, gigs:{trips,best,ratings:[]},
//     races:{won,total}, jumps:{done,total}, pads:{done,total}, base:{done,bulls,total} }
// Anything missing counts as zero.

export const CATS = [
  { id: 'story', name: 'Story & jobs', icon: '📖' },
  { id: 'crime', name: 'Crime', icon: '🔫' },
  { id: 'wheels', name: 'Wheels', icon: '🏁' },
  { id: 'money', name: 'Money', icon: '💼' },
  { id: 'city', name: 'City life', icon: '🏙️' },
  { id: 'sky', name: 'Up high', icon: '🪂' },
  { id: 'winter', name: 'Winter', icon: '❄️' },
  { id: 'casino', name: 'The Lucky Six', icon: '🎰' },
];

const n = v => (typeof v === 'number' && isFinite(v) ? v : 0);
const st = (s, k) => n(s && s.stats && s.stats[k]);
const part = (s, k, f) => n(s && s[k] && s[k][f]);
const rating = r => (Array.isArray(r) && r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0);

// need: a number, or a function of the snapshot (for "all of them" goals). w: how much it counts towards 100%.
export const GOALS = [
  { id: 'story', cat: 'story', w: 12, name: 'The Six Is Yours', desc: 'Finish the story', need: 1, have: s => (s && s.storyDone ? 1 : 0) },
  { id: 'missions', cat: 'story', w: 6, name: 'Busy Week', desc: 'Finish every mission', need: s => part(s, 'missions', 'total'), have: s => part(s, 'missions', 'done') },
  { id: 'heists', cat: 'story', w: 6, name: 'Mastermind', desc: 'Pull off every heist and prep job', need: s => part(s, 'heists', 'total'), have: s => part(s, 'heists', 'done') },
  { id: 'favours', cat: 'story', w: 3, name: 'Owe Me One', desc: 'Do 15 favours for Rosie, Dez and the Architect', need: 15, have: s => st(s, 'favours') },
  { id: 'events', cat: 'story', w: 3, name: 'Good Samaritan', desc: 'Deal with 10 street events', need: 10, have: s => st(s, 'events') },

  { id: 'robbed', cat: 'crime', w: 2, name: 'Hands Where I Can See Them', desc: 'Rob 10 stores', need: 10, have: s => st(s, 'robbed') },
  { id: 'chopped', cat: 'crime', w: 2, name: 'Parts Department', desc: 'Sell 5 cars to a chop shop', need: 5, have: s => st(s, 'chopped') },
  { id: 'arsenal', cat: 'crime', w: 2, name: 'Fully Loaded', desc: 'Own every weapon', need: s => part(s, 'guns', 'total'), have: s => part(s, 'guns', 'own') },
  { id: 'turfwars', cat: 'crime', w: 2, name: 'Corner Boss', desc: 'Win 5 turf wars', need: 5, have: s => st(s, 'turfWon') },
  { id: 'turf', cat: 'crime', w: 5, name: 'King of the Six', desc: 'Hold every turf in the city at once', need: s => part(s, 'turf', 'total'), have: s => part(s, 'turf', 'mine') },
  { id: 'fivestar', cat: 'crime', w: 2, name: 'Most Wanted', desc: 'Lose a five-star wanted level', need: 1, have: s => st(s, 'lost5') },

  { id: 'races', cat: 'wheels', w: 6, name: 'Street King', desc: 'Win every street race', need: s => part(s, 'races', 'total'), have: s => part(s, 'races', 'won') },
  { id: 'jumps', cat: 'wheels', w: 5, name: 'Air Time', desc: 'Land every stunt jump', need: s => part(s, 'jumps', 'total'), have: s => part(s, 'jumps', 'done') },
  { id: 'bikes', cat: 'wheels', w: 1, name: 'Pedal Power', desc: 'Take 5 bike-share rides', need: 5, have: s => st(s, 'rides') },

  { id: 'homes', cat: 'money', w: 3, name: 'Landlord', desc: 'Own every home', need: s => part(s, 'homes', 'total'), have: s => part(s, 'homes', 'own') },
  { id: 'biz', cat: 'money', w: 3, name: 'Tycoon', desc: 'Own every business', need: s => part(s, 'biz', 'total'), have: s => part(s, 'biz', 'own') },
  { id: 'takings', cat: 'money', w: 2, name: 'Passive Income', desc: 'Collect $50,000 from your businesses', need: 50000, have: s => st(s, 'bizEarned') },
  { id: 'gigs', cat: 'money', w: 2, name: 'Hustler', desc: 'Finish 50 gig trips', need: 50, have: s => part(s, 'gigs', 'trips') },
  { id: 'streak', cat: 'money', w: 1, name: 'On a Roll', desc: 'Get a 15-trip gig streak', need: 15, have: s => part(s, 'gigs', 'best') },
  { id: 'rated', cat: 'money', w: 1, name: 'Five Stars', desc: 'Hold a 4.8 rating over 20 gig trips', need: 1,
    have: s => { const r = s && s.gigs && s.gigs.ratings; return Array.isArray(r) && r.length >= 20 && rating(r) >= 4.8 ? 1 : 0; } },

  { id: 'subway', cat: 'city', w: 1, name: 'Mind the Gap', desc: 'Ride the subway 10 times', need: 10, have: s => st(s, 'subway') },
  { id: 'streetcar', cat: 'city', w: 1, name: 'Red Rocket', desc: 'Ride a streetcar 5 times', need: 5, have: s => st(s, 'streetcar') },
  { id: 'ferry', cat: 'city', w: 1, name: 'Island Time', desc: 'Take the ferry 3 times', need: 3, have: s => st(s, 'ferry') },
  { id: 'photos', cat: 'city', w: 1, name: 'Tourist', desc: 'Take 10 photos', need: 10, have: s => st(s, 'photos') },
  { id: 'meals', cat: 'city', w: 1, name: 'Foodie', desc: 'Eat 10 meals', need: 10, have: s => st(s, 'meals') },
  { id: 'clothes', cat: 'city', w: 1, name: 'Fresh Fit', desc: 'Buy 10 pieces of clothing', need: 10, have: s => st(s, 'clothes') },
  { id: 'cuts', cat: 'city', w: 1, name: 'New Look', desc: 'Get 3 haircuts or colours', need: 3, have: s => st(s, 'cuts') },

  { id: 'pads', cat: 'sky', w: 3, name: 'Frequent Flyer', desc: 'Land a helicopter on every helipad', need: s => part(s, 'pads', 'total'), have: s => part(s, 'pads', 'done') },
  { id: 'flown', cat: 'sky', w: 2, name: 'Up in the Air', desc: 'Fly 25 km in a helicopter', need: 25000, have: s => st(s, 'heliDist') },
  { id: 'base', cat: 'sky', w: 5, name: 'Leap of Faith', desc: 'Land on target at every BASE jump', need: s => part(s, 'base', 'total'), have: s => part(s, 'base', 'done') },
  { id: 'bulls', cat: 'sky', w: 2, name: 'Dead Centre', desc: 'Land 3 BASE jumps in the bullseye', need: s => Math.min(3, part(s, 'base', 'total')), have: s => part(s, 'base', 'bulls') },
  { id: 'bail', cat: 'sky', w: 1, name: 'Geronimo', desc: 'Bail out of a helicopter in the air', need: 1, have: s => st(s, 'bails') },

  { id: 'skate', cat: 'winter', w: 1, name: 'Rink Rat', desc: 'Skate 10 laps of a rink in winter', need: 10, have: s => st(s, 'skateLaps') },
  { id: 'snowballs', cat: 'winter', w: 1, name: 'Snowball Fight', desc: 'Hit 15 people with snowballs', need: 15, have: s => st(s, 'snowballs') },
  { id: 'snowdrive', cat: 'winter', w: 1, name: 'Winter Tires', desc: 'Drive 5 km on snowy streets', need: 5000, have: s => st(s, 'snowDrive') },

  { id: 'hands', cat: 'casino', w: 1, name: 'Card Counter', desc: 'Play 25 hands of blackjack', need: 25, have: s => st(s, 'bjHands') },
  { id: 'bigwin', cat: 'casino', w: 2, name: 'High Roller', desc: 'Win ◆10,000 in one go', need: 10000, have: s => st(s, 'bigWin') },
  { id: 'wheel', cat: 'casino', w: 1, name: 'Feeling Lucky', desc: 'Spin the Lucky Wheel 3 times', need: 3, have: s => st(s, 'wheel') },
];

export const goal = id => GOALS.find(g => g.id === id) || null;

// how far along one goal is. A goal whose total is 0 (its part of the game hasn't loaded yet) is never done, so it
// can't be announced early.
export function progress(g, s) {
  const need = Math.max(0, n(typeof g.need === 'function' ? g.need(s) : g.need));
  const have = Math.max(0, n(g.have(s)));
  if (!need) return { have: 0, need: 0, done: false, frac: 0 };
  return { have: Math.min(have, need), need, done: have >= need, frac: Math.min(1, have / need) };
}

// overall completion, 0-100: each goal counts by its weight, with partial credit, rounded down so 100 means everything
export function percent(s) {
  let sum = 0, tot = 0;
  for (const g of GOALS) { sum += g.w * progress(g, s).frac; tot += g.w; }
  return Math.floor((sum / tot) * 100 + 1e-9);
}

// goals that are done now but weren't in `seen` (a list of ids): the achievements to announce
export function newlyDone(s, seen = []) {
  const had = new Set(seen);
  return GOALS.filter(g => !had.has(g.id) && progress(g, s).done);
}

// the checklist grouped by category, for the phone
export function sheet(s) {
  return CATS.map(c => {
    const rows = GOALS.filter(g => g.cat === c.id).map(g => ({ id: g.id, name: g.name, desc: g.desc, ...progress(g, s) }));
    return { ...c, rows, done: rows.filter(r => r.done).length };
  });
}

// short progress text: "3 / 10", money as "$12,000 / $50,000", diamonds as "◆…"
export function label(r) {
  if (r.need <= 1) return r.done ? 'Done' : r.need ? 'Not yet' : '—';
  const f = v => Math.floor(v).toLocaleString('en-US');
  if (r.id === 'snowdrive' || r.id === 'flown') return `${(Math.floor(r.have / 100) / 10).toFixed(1)} / ${r.need / 1000} km`;
  if (r.id === 'takings') return `$${f(r.have)} / $${f(r.need)}`;
  if (r.id === 'bigwin') return `◆${f(r.have)} / ◆${f(r.need)}`;
  return `${f(r.have)} / ${f(r.need)}`;
}
