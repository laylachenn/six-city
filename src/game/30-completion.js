// Six City — 100% and achievements. One of the game's modules; they load in numbered order (src/game/index.js).
import './29-afterstory.js';
import { __gs, __late, later } from './shared.js';
import { $, TEST, max } from './01-core.js';
import { G } from './08-input.js';
import { MISSIONS, SAVE } from './11-missions.js';
import { BIZ, HOUSES } from './13-homes.js';
import { ARM, WEAPONS } from './25-weapons.js';
import * as CP from '../completion.js';
later({compHTML:()=>compHTML,stepComp:()=>stepComp,compPct:()=>()=>CP.percent(snap())});

/* ============================== Six City 100% ==============================
   Everything there is to do, as a checklist on the phone (the 🏆 app) with a completion percentage. The goals and
   the maths are in src/completion.js; this builds a snapshot of your save for it once a second and pops a toast for
   each goal you finish. Finished goals are kept in SAVE.ach, so each achievement is announced once. */
if(!SAVE.stats)SAVE.stats={};
const achEl=$('ach');
function snap(){const m=MISSIONS.filter(q=>!q.heist&&!q.prep),h=MISSIONS.filter(q=>q.heist||q.prep),d=id=>SAVE.done.includes(id),T=SAVE.turf||{};
  const rj=__late.raceTotals?__late.raceTotals():{races:{won:0,total:0},jumps:{done:0,total:0}};
  return{storyDone:!!SAVE.storyDone,stats:SAVE.stats,
    missions:{done:m.filter(q=>d(q.id)).length,total:m.length},heists:{done:h.filter(q=>d(q.id)).length,total:h.length},
    guns:{own:ARM.own.filter(Boolean).length,total:WEAPONS.length},homes:{own:(SAVE.homes||[]).length,total:HOUSES.length},
    biz:{own:Object.keys(SAVE.biz||{}).length,total:BIZ.length},turf:{mine:Object.values(T).filter(o=>o==='you').length,total:Object.keys(T).length},
    gigs:SAVE.gigs||{},races:rj.races,jumps:rj.jumps,pads:__late.heliTotals?__late.heliTotals():{done:0,total:0},
    base:__late.chuteTotals?__late.chuteTotals():{done:0,bulls:0,total:0}};}

// --- toasts: one at a time, a few seconds each
const Q=[];let showT=0;
function toast(html){Q.push(html);}
// the toast drops in under the job banner and the GPS directions, whichever are showing, instead of over them
const topBanners=[$('job'),$('gps')];let placeT=0;
function placeToast(){let y=16;for(const el of topBanners){if(!el||!el.textContent||el.offsetParent===null)continue;const r=el.getBoundingClientRect();if(r.height)y=max(y,r.bottom);}
  const t=(y+10|0)+'px';if(achEl.style.top!==t)achEl.style.top=t;}
function stepToast(dt){if(showT>0){showT-=dt;if((placeT-=dt)<=0){placeT=.25;placeToast();}if(showT<=0)achEl.classList.remove('on');return;}
  if(!Q.length||G.photo||__late.CUT)return;achEl.innerHTML=Q.shift();placeToast();placeT=.25;achEl.classList.add('on');showT=4.5;__late.thud?.(.18);}

let tick=0;
function stepComp(dt){stepToast(dt);
  if((tick-=dt)>0)return;tick=1;
  const s=snap();
  if(!Array.isArray(SAVE.ach)){ // first time on this save: count what's already done without a toast for each
    SAVE.ach=CP.newlyDone(s,[]).map(g=>g.id);
    if(SAVE.ach.length&&!TEST)toast(`<b>🏆 Six City 100%</b><span>${SAVE.ach.length} achievement${SAVE.ach.length>1?'s':''} already done · ${CP.percent(s)}% complete · see it on your phone (K)</span>`);
    return;}
  const fresh=CP.newlyDone(s,SAVE.ach);if(!fresh.length)return;
  const pct=CP.percent(s);
  for(const g of fresh){SAVE.ach.push(g.id);toast(`<b>🏆 ${g.name}</b><span>${g.desc} · ${pct}% complete</span>`);
    __late.feedPost?.(`${g.name.toLowerCase()} 🏆`,'@you',null,false);}
  if(pct>=100)toast('<b>💯 SIX CITY 100%</b><span>You did everything. The city is yours.</span>');
  __gs.saveGame();}

// --- the phone app
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function compHTML(){const s=snap(),pct=CP.percent(s),sh=CP.sheet(s),n=sh.reduce((a,c)=>a+c.done,0);
  return `<div class="ph-h">Six City 100%</div><div class="cp-top"><b>${pct}%</b><span>${n} / ${CP.GOALS.length} achievements</span><u><i style="width:${pct}%"></i></u></div>`
    +sh.map(c=>`<div class="cp-cat">${c.icon} ${esc(c.name)}<span>${c.done}/${c.rows.length}</span></div>`
      +c.rows.map(r=>`<div class="cp-row${r.done?' y':''}"><i>${r.done?'✓':''}</i><span>${esc(r.name)}<small>${esc(r.desc)}</small>${r.done||r.need<=1?'':`<u><b style="width:${r.frac*100|0}%"></b></u>`}</span><em>${esc(CP.label(r))}</em></div>`).join('')).join('');}

if(TEST){window.__comp=()=>({pct:CP.percent(snap()),snap:snap(),ach:SAVE.ach});window.__toast=h=>toast(h);window.__compTick=()=>{tick=0;stepComp(0);return SAVE.ach;};}
export { compHTML, stepComp };
