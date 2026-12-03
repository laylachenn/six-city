// Six City — after the story. One of the game's modules; they load in numbered order (src/game/index.js).
import './28-main.js';
import { __gs, __late, later } from './shared.js';
import { NODES, TEST, hypot, max, min, rnd, round, rpick } from './01-core.js';
import { onIsland, solidAt, walkable } from './04-world.js';
import { curbSpot, placeName } from './05-landmarks.js';
import { CT, cars, mkCar } from './06-cars.js';
import { GARAGES, calmPed, peds } from './07-people.js';
import { G, flash, player } from './08-input.js';
import { GIVERS, MS, PLACES, SAVE, ST, done, spawnFlee, startMission } from './11-missions.js';
import * as AS from '../afterstory.js';
later({favourFor:()=>favourFor,stepAfter:()=>stepAfter});

/* ============================== after the story: favours and street events ==============================
   Once the story is over, Rosie, Dez and the Architect keep calling with favours: jobs dealt from a few kinds each
   (src/afterstory.js), built fresh every time on real streets, paying more the more of them you do. The mission code
   asks favourFor(giver) when the story missions run out, so favours show up at their markers, on the phone and in
   their chat like any other job.
   Street events find you while you roam: a purse snatcher, a getaway car, a crew making trouble. Each one runs as a
   short mission (gen:true, so it isn't saved as done), and missing one costs nothing. */
if(!SAVE.stats)SAVE.stats={};
const FV={cur:{},last:{},wait:{R:0,D:0,H:0},told:{},evT:AS.eventGap(),evLast:null,n:0,introT:20};
const hasGun=()=>__late.ARM.own.some((o,i)=>o&&i>0);
const nFav=()=>SAVE.stats.favours||0,nEv=()=>SAVE.stats.events||0;
const COLS=[['red',0xd0101e],['white',0xf2f2f0],['black',0x111214],['silver',0xc9ced6],['blue',0x2f6bd8],['green',0x2f7d4f],['yellow',0xf2c21b],['orange',0xe8701c]];
const where=p=>placeName(p[0],p[1]);
// a kerbside point on the mainland a given distance from you
function roadPt(lo,hi,kind='park',from){const fx=from?from[0]:__gs.FX,fz=from?from[1]:__gs.FZ;
  for(let t=0;t<120;t++){const n=rpick(NODES);if(!n||!n.e||!n.e.length||onIsland(n.x,n.z))continue;const d=hypot(n.x-fx,n.z-fz);
    if(d<lo||d>hi)continue;const s=curbSpot(n.x,n.z,kind);if(s&&!onIsland(s.x,s.z))return[s.x,s.z,s.th];}
  const s=curbSpot(fx+lo,fz,kind);return[s.x,s.z,s.th];}
function parkedCar(pt,ti,col,extra){return()=>{for(let k=cars.length-1;k>=0;k--){const o=cars[k];if(o!==G.car&&o.mode==='parked'&&hypot(o.x-pt[0],o.z-pt[1])<6)cars.splice(k,1);}
  const c=mkCar(ti,pt[0],pt[1],pt[2],'parked',col);Object.assign(c,extra||{});return c;};}
// a crew comes at you in waves at a spot (the turf code runs the fight, as it does for the story)
const fightStep=(at,crew,waves,text)=>({lab:text,init(M){M.fight=0;},target:()=>at,
  text:M=>{const f=__late.fightState();if(M.fight&&f&&f.state==='on')return `${text} — wave ${f.wave+1}/${f.waves}, ${f.left} left`;
    return hasGun()?`${text} — get close and they'll come for you`:`${text} — you need a gun first (the Bullet Barn sells them)`;},
  tick(M){if(!M.fight){if(hasGun()&&hypot(__gs.FX-at[0],__gs.FZ-at[1])<45&&!G.car){M.fight=1;__late.startFight({name:where(at),crew,waves,x:at[0],z:at[1]});}return false;}
    const f=__late.fightState();if(!f||f.state==='lost')return 'fail:'+(f&&f.why||'The fight broke up');return f.state==='won';}});
const nearBoat=()=>{let best=null,bd=1e9;for(const b of __late.BOATS){if(b.T.kind!=='speed'&&b.T.kind!=='cruiser'||b.mode==='player'||b.mode==='leave')continue;
  const d=hypot(b.x-__gs.FX,b.z-__gs.FZ);if(d<bd){bd=d;best=b;}}return best;};
const boatStep=text=>({lab:text,text:()=>text,target:()=>{const b=nearBoat();return b?[b.x,b.z]:PLACES.harbour;},tick:()=>!!G.car&&!!G.car.boat});
const crewPick=()=>rpick(['kings','saints','gardiner']);
const crewName={kings:'Raccoon Kings',saints:'Neon Saints',gardiner:'Gardiner Boys'};

// --- favours
const BUILD={
  parcel(t){const A=roadPt(150,450,'walk'),B=roadPt(350,800,'walk',A),d=hypot(B[0]-A[0],B[1]-A[1]);
    return{area:where(A),desc:`A regular at the shop left a parcel in ${where(A)} and needs it in ${where(B)} before close. Don't ask what's in it. Rosie didn't.`,steps:[
      ST.car('Get a car'),done(ST.go(A,8,`Pick up the parcel in ${where(A)}`,{car:true}),'Got the parcel'),
      ST.go(B,8,`Deliver it to ${where(B)}`,{car:true,time:round(d/(9+3*t)+30)})]};},
  wish(t){const ti=rpick([1,1,4,2]),[cn,col]=rpick(COLS),P=roadPt(200,600),g=rpick(GARAGES),car=`${cn} ${CT[ti].name.toLowerCase()}`,keep=round(50+25*t);
    return{area:where(P),desc:`One of Rosie's customers would trade a lot of vintage for a ${car}. There's one parked in ${where(P)}. Keep it pretty.`,steps:[
      ST.steal(parkedCar(P,ti,col),`Steal the ${car} parked in ${where(P)}`),ST.deliver(g,7,'Deliver it to the garage',keep)]};},
  race(t){const S=roadPt(80,260),a=roadPt(250,550,'park',S),b=roadPt(250,550,'park',a),stops=[S,a,b,S].map(p=>[p[0],p[1]]);
    let len=0;for(let i=1;i<stops.length;i++)len+=hypot(stops[i][0]-stops[i-1][0],stops[i][1]-stops[i-1][1]);
    return{area:where(S),desc:`Jay put money on you against a kid from ${where(a)}. Start in ${where(S)}, out to ${where(b)} and back.`,steps:[
      ST.car('Get a fast car'),ST.go([S[0],S[1]],12,`Drive to the start line in ${where(S)}`,{car:true}),
      ST.race(stops,round(len*1.4/(15+4*t)+25),'Race through the checkpoints')]};},
  debt(t){const ti=rpick([0,1,2]),[cn,col]=rpick(COLS),car=`${cn} ${CT[ti].name.toLowerCase()}`;
    return{area:'Downtown',desc:`A guy in a ${car} borrowed from Dez to open a juice bar. There is no juice bar. Ram him until he remembers.`,steps:[
      ST.car('Get a car'),ST.chase(()=>spawnFlee(ti,col,14+3*t,60+40*t,car),`Ram the ${car} until it's wrecked`)]};},
  envelope(t){return{area:'Downtown',desc:'A courier is driving an envelope of Dez\'s money to the wrong people. Stop the silver coupe, take the envelope and bring it to the Market.',steps:[
      ST.car('Get a fast car'),ST.chase(()=>spawnFlee(1,0xc9ced6,15+3*t,70+40*t,'silver coupe'),'Run the silver coupe off the road'),
      done(ST.grab('Get out and grab the envelope'),'GOT THE ENVELOPE'),ST.car('Get in a car'),ST.escape(1+round(t),'Lose the cops'),
      ST.go(PLACES.stlawrence,6,'Bring it to Dez at St. Lawrence Market (on foot)',{foot:true,meet:'D'})]};},
  cruiser(t){const P=roadPt(200,600),g=rpick(GARAGES);
    return{area:where(P),desc:`Dez's sergeant needs a cruiser to go missing for a few days. There's one parked in ${where(P)}.`,steps:[
      ST.steal(parkedCar(P,0,0x2a2e34,{copCar:1}),`Steal the police cruiser parked in ${where(P)}`,{heat:2}),
      ST.escape(2+round(t),'Lose the cops'),ST.deliver(g,7,'Get it resprayed at the garage',0)]};},
  truck(t){return{area:'Downtown',desc:'An armoured truck is doing its rounds. The company that owns it owes the Architect for a vault design they never paid for.',steps:[
      ST.car('Get a fast car'),ST.chase(()=>spawnFlee(2,0x3b473c,12.5+2*t,95+40*t,'armoured truck'),'Run the armoured truck off the road'),
      done(ST.grab('Get out and grab the cash bags'),'GOT THE CASH BAGS'),ST.car('Get a car'),ST.escape(3+round(t),'Lose the cops'),
      ST.go(PLACES.hideout,10,'Get to the hideout in East Bayfront',{car:true})]};},
  crew(t){const P=roadPt(250,700,'walk'),crew=crewPick(),waves=t<.5?[3,3]:[3,4,4];
    return{area:where(P),desc:`The ${crewName[crew]} have been leaning on a locksmith the Architect likes in ${where(P)}. She would like them to stop.`,steps:[
      ST.go([P[0],P[1]],50,`Get to ${where(P)}`),done(fightStep([P[0],P[1]],crew,waves,`Run the ${crewName[crew]} off`),'THE LOCKSMITH SAYS THANKS')]};},
  island(t){return{area:'Toronto Island',desc:'A package is waiting by the airport on the Island. The tunnel has cameras, so go by water, and expect the Marine Unit on the way back.',steps:[
      boatStep('Take a boat from the Harbourfront'),done(ST.go(PLACES.airport,40,'Pick up the package by Billy Bishop Airport'),'GOT THE PACKAGE'),
      ST.escape(2+round(t),'Lose the cops'),ST.go(PLACES.harbour,25,'Bring it back to the Harbourfront',{time:round(150-40*t)})]};},
};
function buildFavour(k){const f=AS.pickFavour(k,FV.last[k]),t=AS.tier(nFav()),b=BUILD[f.id](t);
  return{id:`fav-${k}-${f.id}-${++FV.n}`,gen:true,favour:f.id,giver:k,title:f.title,pay:AS.favourPay(f.base,nFav()),icon:'🤝',tag:'FAVOUR',...b,
    onPass(){FV.last[k]=f.id;FV.cur[k]=null;FV.wait[k]=AS.FAVOUR_WAIT;FV.told[k]=false;SAVE.stats.favours=nFav()+1;}};}
function favourFor(k){if(!SAVE.storyDone||!GIVERS[k]||FV.wait[k]>0)return null;return FV.cur[k]||(FV.cur[k]=buildFavour(k));}

// --- street events
function thiefStep(p,sid){return{lab:'Stop the thief',init(M){M.refs.thief=p;M.sid=sid;},target:M=>{const p=M.refs.thief;return p?[p.x,p.z]:null;},
  text:M=>{const p=M.refs.thief,d=p?hypot(p.x-__gs.FX,p.z-__gs.FZ)|0:0;return `Stop the thief — knock them down or hold them at gunpoint (${d} m)`;},
  tick(M){const p=M.refs.thief;if(!p||!peds.includes(p)||p.hidden||p.snatch!==M.sid)return 'fail:The thief got away';
    const d=hypot(p.x-__gs.FX,p.z-__gs.FZ);if(d>110)return 'fail:The thief got away';
    if(p.state==='down'||p.state==='dead'||(p.state==='hands'&&d<12)){M.bag=[p.x+.8,p.z+.4];p.snatch=0;return true;}
    if(p.state==='walk'||p.state==='cower'||p.state==='chat'){p.state='flee';p.timer=999;p.pt=null;}return false;}};}
const bagStep={lab:'Grab the bag',init(M){M.timer=45;},text:()=>'Grab the stolen bag',target:M=>M.bag,
  tick:M=>!G.car&&hypot(player.x-M.bag[0],player.z-M.bag[1])<1.8};
function grabThief(){let best=null,bd=1e9;
  for(let k=1;k<peds.length;k++){const p=peds[k];if(!calmPed(p)||p.state==='dead'||p.state==='down')continue;const d=hypot(p.x-__gs.FX,p.z-__gs.FZ);
    if(d<14||d>38)continue;if(d<bd){bd=d;best=p;}}
  return best;}
const EV={
  snatch(){const p=grabThief();if(!p)return null;const sid=++FV.n;p.snatch=sid;p.tough=false;p.state='flee';p.timer=999;p.pt=null;
    return{title:'Stop, Thief!',flash:'PURSE SNATCHER!',desc:'Someone just grabbed a bag off a stranger.',
      onEnd:M=>{const q=M.refs.thief;if(q&&q.snatch===sid){q.snatch=0;if(q.state==='flee')q.timer=6;}},
      steps:[thiefStep(p,sid),done(bagStep,'The owner says thank you')]};},
  getaway(t){const ti=rpick([0,1,2]),[cn,col]=rpick(COLS),car=`${cn} ${CT[ti].name.toLowerCase()}`;
    return{title:'Getaway',flash:'ROBBERY IN PROGRESS',desc:`Someone just robbed a store and took off in a ${car}.`,
      steps:[ST.chase(()=>spawnFlee(ti,col,14+3*t,55+30*t,car),`Wreck the robbers' ${car}`)]};},
  crew(t){const P=roadPt(80,170,'walk'),crew=crewPick(),at=[P[0],P[1]];if(!walkable(at[0],at[1])||solidAt(at[0],1,at[1]))return null;
    return{title:'Trouble on the Corner',flash:`${crewName[crew].toUpperCase()} MAKING TROUBLE`,desc:`The ${crewName[crew]} are shaking down shops in ${where(at)}.`,
      steps:[ST.go(at,50,`Get to ${where(at)} — the ${crewName[crew]} are shaking down shops`,{time:110}),done(fightStep(at,crew,t<.5?[3]:[3,3],`Run the ${crewName[crew]} off`),'THE SHOPKEEPERS CHEER')]};},
};
function startEvent(kind){const t=AS.tier(nEv()),e=EV[kind]&&EV[kind](t);if(!e)return false;
  const def={id:`ev-${kind}-${++FV.n}`,gen:true,event:kind,title:e.title,desc:e.desc,pay:AS.eventPay(kind,nEv()),icon:'🚨',tag:'EVENT',steps:e.steps,onEnd:e.onEnd,
    onPass(){SAVE.stats.events=nEv()+1;}};
  FV.evLast=kind;startMission(def);flash(e.flash,2.4);
  if(MS&&MS.def===def)__late.feedPost(rpick([`something's going down in ${placeName(__gs.FX,__gs.FZ)} rn 👀`,`${e.desc.toLowerCase().replace(/\.$/,'')} 😳`,`stay safe ${placeName(__gs.FX,__gs.FZ)}`]),null,null,false);
  return MS&&MS.def===def;}
// what you're doing has to leave room for one: no job, no gig, no cops, no fight, outside, on the mainland
function eventRoom(){const c=G.car;return G.started&&!G.busy&&!MS&&!__late.CUT&&!G.boardOpen&&!(__late.GIG&&__late.GIG.mode)&&!__gs.IN&&G.heat<=0&&
  !(G.job&&G.job.stage)&&!G.ride&&!(c&&(c.boat||c.heli||c.bike||c.T.tram))&&!(__late.GANG&&__late.GANG.mode!=='idle')&&!onIsland(__gs.FX,__gs.FZ);}

// --- the story's over: a phone call to say the work keeps coming
__late.SCENES.after_call={kind:'call',beats:[
  ['R','You awake? Block party\'s still going. Mr. Leung is doing karaoke. It\'s mostly Celine.'],
  ['R','Listen. Dez says he has work if you want it, and the Architect called. She doesn\'t call.'],
  ['Y','And you?'],
  ['R','I always have favours. Come by the shop when you\'re bored. And keep your eyes open out there. The city doesn\'t stop because Vale did.']]};

function stepAfter(dt){
  if(!SAVE.storyDone||!G.started)return;
  if(!SAVE.seen.includes('after_call')){ // queued once; the cutscene code waits until you're free to take the call
    if(!__late.CUTS_ON)SAVE.seen.push('after_call');else if(!FV.introQ&&(FV.introT-=dt)<=0&&!MS&&!__late.CUT){FV.introQ=true;__late.queueCut('after_call');}return;}
  if(!MS)for(const k in FV.wait){if(FV.wait[k]>0){FV.wait[k]-=dt;continue;}
    if(!FV.told[k]&&!__late.CUT&&!G.busy){FV.told[k]=true;const g=GIVERS[k];if(!G.noteT||G.noteT<=0){G.note=`📱 ${g.name} has a favour to ask — ${g.area}`;G.noteT=7;}}}
  if(!eventRoom())return;
  if((FV.evT-=dt)>0)return;
  FV.evT=AS.eventGap();
  const kind=AS.pickEvent({inCar:!!G.car,hasGun:hasGun(),last:FV.evLast});
  if(kind)startEvent(kind);}

if(TEST){window.__event=k=>startEvent(k);window.__favour=k=>{SAVE.storyDone=true;FV.wait[k]=0;return favourFor(k);};window.__fv=FV;window.__givers=GIVERS;window.__favStart=k=>{const d=window.__favour(k);startMission(d);return d.title;};}
export { favourFor, stepAfter };
