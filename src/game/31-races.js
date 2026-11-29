// Six City — street races and stunt jumps. One of the game's modules; they load in numbered order (src/game/index.js).
import './30-completion.js';
import * as THREE from 'three';
import { __gs, __late, later } from './shared.js';
import { MAP, TEST, abs, atan2, clamp, cos, hypot, max, min, rnd, rpick, scene, sin } from './01-core.js';
import { onIsland, solidAt } from './04-world.js';
import { CT, cars, collideCars, mkCar, pathTo } from './06-cars.js';
import { beacon } from './07-people.js';
import { G, flash } from './08-input.js';
import { MS, SAVE, startMission } from './11-missions.js';
import { PANEL, money, openPanel } from './13-homes.js';
import { setWaypointAt } from './16-map.js';
import * as RC from '../races.js';
later({stepRaces:()=>stepRaces,raceTotals:()=>raceTotals,racesHTML:()=>racesHTML,raceWaypoint:()=>raceWaypoint,mapPins:()=>mapPins});

/* ============================== street races ==============================
   Seven races on real streets (src/races.js has the routes): the Lake Shore, a downtown loop, Bloor and the Danforth,
   Yonge, Eglinton, the DVP and the 401. Drive into a race's chequered marker, put money on yourself and race three
   rivals through the checkpoints. Rivals follow the route at the speed each corner allows, shove traffic out of their
   way, and ease off or push depending on where you are, so a clean drive wins. First place pays three times your bet
   (and a prize the first time), second gets the bet back. Best times are kept in SAVE.races. */
if(!SAVE.races||typeof SAVE.races!=='object')SAVE.races={};
if(!Array.isArray(SAVE.jumps))SAVE.jumps=[];
const RS={cool:0,away:null,n:0,tracks:{}};
const RIVAL_COLS=[0xd0101e,0xf2c21b,0x2f6bd8,0x111214,0xe8701c,0xf2f2f0,0x2f7d4f,0x8e3fd8];
// where each race starts: its first stop (cheap to find); the full route is built the first time you race it
const STARTS=[];
for(const r of RC.RACES){const i=RC.resolveStop(r.stops[0],MAP);if(i<0)continue;const n=MAP.nodes[i];
  const b=beacon(0xf4f4f4,2.4,30);b.position.set(n.x,0,n.z);STARTS.push({r,at:[n.x,n.z],b});}
const startOf=id=>STARTS.find(s=>s.r.id===id);
function trackFor(r){if(RS.tracks[r.id])return RS.tracks[r.id];
  const ids=r.stops.map(s=>RC.resolveStop(s,MAP));if(ids.some(i=>i<0))return null;
  let path=[ids[0]];for(let k=1;k<ids.length;k++){const p=pathTo({i:ids[k-1]},{i:ids[k]});if(p.length<2||p[0]!==ids[k-1])return null;path=path.concat(p.slice(1));}
  return RS.tracks[r.id]=RC.buildTrack(RC.lapLine(RC.pathLine(path,MAP),r.laps),r.top);}
const best=id=>SAVE.races[id]&&SAVE.races[id].best;
const okCar=c=>c&&!c.boat&&!c.heli&&!c.T.tram;

// --- the start: a panel to pick your bet
function offerRace(s){const r=s.r,rec=SAVE.races[r.id]||{};RS.away=r.id; // offered once until you drive off and come back
  const text=`${r.desc}<br><br>${r.laps>1?r.laps+' laps · ':''}3 rivals · ${rec.won?'won ✓':`first win pays ${money(r.prize)}`}${rec.best?` · best ${RC.clock(rec.best)}`:''}<br><small>Win: 3× your bet back. 2nd: your bet back.</small>`;
  openPanel(`🏁 ${r.name}`,text,RC.BETS.map(b=>({label:b?`Race for ${money(b)}`:'Race for fun',off:G.cash<b,fn:()=>beginRace(r,b)})).concat([{label:'Not now',fn:()=>{}}]));PANEL.car=true;}

// --- a race in progress, run as a mission so the tracker, beacon and fail handling come for free
function laneOf(k){return[[ -1, 6],[1,6],[-1,16],[1,16]][k];} // [side, metres from the line]; you get slot 0
function placeCar(c,T,k){const[side,s]=laneOf(k),p=RC.posAt(T,s),rx=-cos(p.th),rz=sin(p.th);
  c.x=p.x+rx*side*2.1;c.z=p.z+rz*side*2.1;c.th=p.th;c.vx=c.vz=c.w=c.speed=0;c.y=0;}
function beginRace(r,bet){const T=trackFor(r);if(!T){flash('THIS RACE IS CLOSED TODAY',1.8);return;}
  const c=G.car;if(!okCar(c)||MS)return;G.cash-=bet;const sid=++RS.n;
  const rivals=[];const fast=r.top>=38;
  const def={id:`race-${r.id}-${sid}`,gen:true,race:r.id,tag:'RACE',icon:'🏁',title:r.name,pay:0,failFlash:'RACE OVER',noRetry:true,
    desc:r.desc,steps:[gridStep(r,T,rivals,fast),raceStep(r,T,rivals,bet)],
    onEnd(){G.busy=false;for(const q of rivals){const o=q.car;o.keep=0;o.spawned=true;o.flee=0;if(cars.includes(o)&&o.mode==='race'){o.mode='free';o.vx=sin(o.th)*q.v*.6;o.vz=cos(o.th)*q.v*.6;}}}};
  startMission(def);}
function gridStep(r,T,rivals,fast){return{lab:'Line up',text:M=>M.cd>3?'Line up':`Get ready… ${max(1,Math.ceil(M.cd))}`,
  init(M){M.cd=3.6;G.busy=true;placeCar(G.car,T,0);__gs.FX=G.car.x;__gs.FZ=G.car.z;__gs.camYaw=G.car.th;
    const names=RC.RIVALS.slice().sort(()=>rnd()-.5);
    for(let k=1;k<=3;k++){const ti=fast?rpick([1,4,4]):rpick([0,1,1,4]),c=mkCar(ti,0,0,0,'race',rpick(RIVAL_COLS));placeCar(c,T,k);c.keep=1;c.spawned=false;c.hp=c.maxHp=120;c.label=names[k];
      rivals.push({car:c,name:names[k],s:laneOf(k)[1],v:0,side:laneOf(k)[0]*2.1,skill:.9+rnd()*.09+(k===1?.03:0),out:false,fin:false});}
    M.refs.rivals=rivals.map(q=>q.car);},
  target:()=>null,
  tick(M,dt){const prev=Math.ceil(M.cd);M.cd-=dt;const now=Math.ceil(M.cd);
    if(now!==prev&&now>=1&&now<=3){flash(String(now),.8);__late.thud(.08);}
    if(G.car){G.car.vx=G.car.vz=G.car.speed=0;}
    if(M.cd<=0){G.busy=false;flash('GO!',1.2);__late.thud(.2);return true;}return false;}};}
function stepRivals(T,rivals,me,dt){
  for(const q of rivals){const c=q.car;if(q.out||q.fin)continue;
    if(!cars.includes(c)||c.hp<=0){q.out=true;if(cars.includes(c)){c.mode='free';}continue;}
    const want=RC.rivalTarget(T,q.s,q.skill,q.s-me);q.v=q.v<want?min(want,q.v+8.5*dt):max(want,q.v-10*dt);
    q.s+=q.v*dt;q.side+=(clamp(q.side,-1.8,1.8)-q.side)*min(1,dt*.5);
    if(q.s>=T.len){q.fin=true;q.finT=MS?MS.t:0;c.mode='free';c.vx=sin(c.th)*q.v*.7;c.vz=cos(c.th)*q.v*.7;continue;}
    // a rival sits on the line; a bump (collisions move the car) pushes it off, costs it speed, and fades away
    const dx=q.wx===undefined?0:c.x-q.wx,dz=q.wz===undefined?0:c.z-q.wz,off=hypot(dx,dz);if(off>1)q.v*=1-min(.4,dt*off*.06);
    const p=RC.posAt(T,q.s),rx=-cos(p.th),rz=sin(p.th),k=Math.exp(-dt*(off>6?.8:2.5));
    q.wx=p.x+rx*q.side;q.wz=p.z+rz*q.side;c.x=q.wx+dx*k;c.z=q.wz+dz*k;
    let dth=p.th-c.th;dth=atan2(sin(dth),cos(dth));c.th+=dth*min(1,dt*6);
    c.speed=q.v;c.vx=sin(c.th)*q.v;c.vz=cos(c.th)*q.v;c.spin+=q.v/c.T.wr*dt;c.steer=clamp(dth*2,-.5,.5);
    const hp=c.hp;collideCars(c);c.hp=hp;}} // shoving traffic aside doesn't hurt them; you ramming them does (that's your collision)
function raceStep(r,T,rivals,bet){return{lab:'Win the race',
  init(M){M.ci=0;M.t=0;M.off=0;M.me=0;},
  target:M=>{const s=T.cps[min(M.ci,T.cps.length-1)],p=RC.posAt(T,s);return[p.x,p.z];},
  text:M=>{const lap=r.laps>1?` · lap ${min(r.laps,1+Math.floor(M.me/(T.len/r.laps)))}/${r.laps}`:'';
    return `${RC.ord(M.place||1)} of ${rivals.length+1}${lap} · checkpoint ${min(M.ci+1,T.cps.length)}/${T.cps.length} · ${RC.clock(M.t)}`+(G.car?'':' — get back in your car!');},
  tick(M,dt){M.t+=dt;
    const c=G.car;
    if(!okCar(c)){M.off+=dt;if(M.off>12)return 'fail:You left the race';}else{M.off=0;if(c.hp<=0)return 'fail:Your car was wrecked';}
    const cp=RC.posAt(T,T.cps[M.ci]),d=hypot(__gs.FX-cp.x,__gs.FZ-cp.z);
    if(c&&d<RC.CP_RADIUS){M.ci++;__late.thud(.1);
      if(M.ci>=T.cps.length)return finish(M,RC.placeOf(T.len,rivals));}
    M.me=RC.playerS(T,M.ci,M.ci<T.cps.length?hypot(__gs.FX-RC.posAt(T,T.cps[M.ci]).x,__gs.FZ-RC.posAt(T,T.cps[M.ci]).z):0);
    stepRivals(T,rivals,M.me,dt);M.place=RC.placeOf(M.me,rivals);
    const done=rivals.filter(q=>q.fin);if(done.length&&rivals.every(q=>q.fin||q.out)&&M.t-max(...done.map(q=>q.finT||0))>45)return 'fail:Everyone else went home';
    return false;}};
  function finish(M,place){const rec=SAVE.races[r.id]||(SAVE.races[r.id]={won:false,best:0}),first=place===1&&!rec.won,P=RC.payout(bet,place,first,r.prize);
    const pb=place===1&&(!rec.best||M.t<rec.best);if(place===1){rec.won=true;if(pb)rec.best=+M.t.toFixed(1);}
    SAVE.stats.races=(SAVE.stats.races||0)+1;if(place===1)SAVE.stats.raceWins=(SAVE.stats.raceWins||0)+1;
    G.note=`${r.name}: ${RC.ord(place)} in ${RC.clock(M.t)}${pb?' — new best!':''}${P.total?` · +${money(P.total)}`:bet?` · lost ${money(bet)}`:''}`;G.noteT=8;
    if(place===1){M.take=P.total;__late.feedPost?.(rpick([`someone just tore down ${r.area} like it was a racetrack 🏁`,`street race on ${r.area} again. who is this person`,`${r.name.toLowerCase()} record just got smashed?? 😳`]),null,null,true);return true;}
    G.cash+=P.total;return `fail:You finished ${RC.ord(place)}`;}}

// --- the board's Races tab and the map
function racesHTML(){return STARTS.map(({r})=>{const rec=SAVE.races[r.id]||{},live=MS&&MS.def.race===r.id;
  return `<div class="bc ${live?'live':rec.won?'done':'ready'}"><div class="bh"><b>🏁 ${r.name}</b><span class="bs">${live?'RACING':rec.won?'WON ✓':'OPEN'}</span></div>
    <div class="bm">${r.area} · ${r.laps>1?r.laps+' laps · ':''}first win <b>${money(r.prize)}</b>${rec.best?` · best ${RC.clock(rec.best)}`:''}</div><div class="bd">${r.desc}</div>
    <div class="bb"><button data-rw="${r.id}">Waypoint to the start</button></div></div>`;}).join('')
  +`<div class="bd">Drive into a race's chequered marker in any car to start. Stunt jumps found: ${SAVE.jumps.filter(id=>JUMPS.some(j=>j.id===id)).length} / ${JUMPS.length}.</div>`;}
function raceWaypoint(id){const s=startOf(id);if(s){setWaypointAt(s.at[0],s.at[1],s.r.name);flash('WAYPOINT SET',1.4);}}
function mapPins(){return STARTS.map(s=>({n:'🏁 '+s.r.name,at:s.at,area:'Street races',css:'#f4f4f4'}))
  .concat(JUMPS.map(j=>({n:(SAVE.jumps.includes(j.id)?'✓ ':'⤴ ')+'Jump on '+j.street,at:[j.x,j.z],area:'Stunt jumps',css:'#f2c21b'})));}

/* ============================== stunt jumps ==============================
   Ten ramps at the start of long straight streets (src/races.js picks them, nearest downtown first). Hit one square
   at 72 km/h or more and you fly: the game slows down while you're in the air, and landing it the right way up after
   a long enough flight counts the jump (and pays the first time). */
const RAMP={L:7,W:3.6,H:1.5};
const JUMPS=RC.pickJumps(MAP,{box:{x0:-2900,x1:4500,z0:-7000,z1:1300},centre:[0,300],
  ok:(x,z,th)=>!onIsland(x,z)&&[0,10,25,40].every(d=>!solidAt(x+sin(th)*d,1,z+cos(th)*d))});
const rampGeo=(()=>{const{L,W,H}=RAMP,g=new THREE.BufferGeometry(),w=W/2,l=L/2;
  // a wedge: low edge at -l, high edge at +l
  const v=[[-w,0,-l],[w,0,-l],[w,H,l],[-w,H,l],[-w,0,l],[w,0,l]];
  const f=[[0,2,1],[0,3,2],[1,2,5],[0,4,3],[4,5,2],[4,2,3],[0,1,5],[0,5,4]];
  const pos=[];for(const t of f)for(const i of t)pos.push(...v[i]);g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.computeVertexNormals();return g;})();
const rampTex=(()=>{const c=document.createElement('canvas');c.width=64;c.height=256;const x=c.getContext('2d');x.fillStyle='#f2c21b';x.fillRect(0,0,64,256);x.fillStyle='#16161a';
  for(let i=0;i<8;i++){x.beginPath();x.moveTo(0,i*32);x.lineTo(64,i*32+20);x.lineTo(64,i*32+34);x.lineTo(0,i*32+14);x.fill();}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;})();
const rampMat=new THREE.MeshStandardMaterial({color:0xffffff,map:rampTex,roughness:.7,metalness:.1});
{const uv=[];const p=rampGeo.attributes.position;for(let i=0;i<p.count;i++)uv.push(p.getX(i)/RAMP.W+.5,p.getZ(i)/RAMP.L+.5);rampGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));}
for(const j of JUMPS){const m=new THREE.Mesh(rampGeo,rampMat);m.position.set(j.x,0,j.z);m.rotation.y=j.th;m.castShadow=m.receiveShadow=true;scene.add(m);j.mesh=m;}
const JP={air:null};
function rampLocal(j,x,z){const dx=x-j.x,dz=z-j.z,fx=sin(j.th),fz=cos(j.th);return{a:dx*fx+dz*fz,l:dx*fz-dz*fx};}
function stepJumps(dt){const c=G.car;
  if(JP.air){const A=JP.air;
    if(c!==A.car||!c){JP.air=null;__gs.slow=false;return;}
    A.vy-=13*dt;c.y+=A.vy*dt;c.vx=A.vx;c.vz=A.vz;c.th=A.th;c.w=0;c.pitch=clamp(-A.vy*.035,-.35,.4);
    if(c.y<=0){c.y=0;c.pitch=0;__gs.slow=false;JP.air=null;const dist=hypot(c.x-A.x0,c.z-A.z0);__late.thud(.3);
      const ok=A.ok&&c.hp>0&&RC.jumpLanded({dist,pitch:0,roll:c.roll});
      if(!ok){flash(A.ok?'STUNT JUMP FAILED':'NOT FAST ENOUGH',1.6);return;}
      const first=!SAVE.jumps.includes(A.j.id);if(first){SAVE.jumps.push(A.j.id);G.cash+=RC.JUMP_PAY;}
      SAVE.stats.jumps=(SAVE.stats.jumps||0)+1;
      flash(`STUNT JUMP${first?'  +$'+RC.JUMP_PAY:''} · ${dist|0} m`,2.6);
      if(first){G.note=`Stunt jumps: ${SAVE.jumps.filter(id=>JUMPS.some(q=>q.id===id)).length} of ${JUMPS.length}`;G.noteT=5;__gs.saveGame();}}
    return;}
  if(!okCar(c))return;
  for(const j of JUMPS){if(abs(c.x-j.x)>12||abs(c.z-j.z)>12)continue;
    const p=rampLocal(j,c.x,c.z);if(abs(p.l)>RAMP.W/2+.3||p.a<-RAMP.L/2-1||p.a>RAMP.L/2+3)continue;
    const fwd=c.vx*sin(j.th)+c.vz*cos(j.th);if(fwd<4)continue;
    if(p.a>=RAMP.L/2&&c.y<RAMP.H*.5)continue; // past the top without coming up it
    if(p.a<RAMP.L/2){const h=clamp((p.a+RAMP.L/2)/RAMP.L,0,1)*RAMP.H;c.y=h;c.pitch=-atan2(RAMP.H,RAMP.L);return;} // rolling up it
    const sp=hypot(c.vx,c.vz),ok=fwd>=RC.JUMP_SPEED&&abs(atan2(sin(c.th-j.th),cos(c.th-j.th)))<.35;
    JP.air={car:c,j,x0:c.x,z0:c.z,vy:sp*(ok?.3:.15)+1,vx:c.vx,vz:c.vz,th:c.th,ok};c.y=RAMP.H;__gs.slow=ok;return;}
  if(c.y>0&&!c.boat)c.y=max(0,c.y-dt*6);} // rolled off the side of a ramp

// --- each frame
function stepRaces(dt){
  stepJumps(dt);
  const c=G.car,free=!MS&&!G.busy&&!PANEL&&!__late.CUT&&!G.uiOpen&&G.heat<=0;
  for(const s of STARTS){const d=hypot(s.at[0]-__gs.FX,s.at[1]-__gs.FZ);s.b.visible=!MS&&d<600;
    if(RS.away===s.r.id&&d>25)RS.away=null;
    if(d<16&&!MS)G.missionHint=okCar(c)?`🏁 ${s.r.name} — drive into the marker to race`:`🏁 ${s.r.name} — you need a car to race`;
    if(free&&okCar(c)&&d<9&&hypot(c.vx,c.vz)<9&&RS.away!==s.r.id&&RS.cool<=0){RS.cool=2;offerRace(s);}}
  if(RS.cool>0)RS.cool-=dt;}
const raceTotals=()=>({races:{won:STARTS.filter(s=>SAVE.races[s.r.id]&&SAVE.races[s.r.id].won).length,total:STARTS.length},
  jumps:{done:SAVE.jumps.filter(id=>JUMPS.some(j=>j.id===id)).length,total:JUMPS.length}});

if(TEST){window.__races=()=>({starts:STARTS.map(s=>[s.r.id,s.at.map(v=>v|0)]),jumps:JUMPS.map(j=>[j.id,j.street,j.x|0,j.z|0])});
  window.__track=id=>{const t=trackFor(RC.race(id));return t&&{len:t.len|0,cps:t.cps.length,pts:t.pts.length};};
  window.__raceGo=(id,bet=0)=>{const s=startOf(id);if(!s)return 'no race';beginRace(s.r,bet);return MS&&MS.def.title;};
  window.__rs=()=>MS&&MS.def.race?{i:MS.i,ci:MS.ci,me:MS.me|0,place:MS.place,t:MS.t,riv:(MS.refs.rivals||[]).map(c=>[c.x|0,c.z|0,c.speed|0,c.mode])}:null;
  window.__jumpTo=k=>{const j=JUMPS[k],c=G.car;if(!j||!c)return 'need a car';const b=RC.JUMP_SPEED*1.4;c.x=j.x-sin(j.th)*40;c.z=j.z-cos(j.th)*40;c.th=j.th;c.vx=sin(j.th)*b;c.vz=cos(j.th)*b;c.speed=b;return j.street;};
  window.__jp=()=>({air:!!JP.air,y:G.car&&G.car.y,jumps:SAVE.jumps});}
export { mapPins, raceTotals, racesHTML, stepRaces };
