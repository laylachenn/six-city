// Six City — seasons and winter. One of the game's modules; they load in numbered order (src/game/index.js).
import './31-races.js';
import * as THREE from 'three';
import { __gs, __late, later } from './shared.js';
import { PI, TEST, abs, atan2, clamp, cos, cv, groundH, hypot, max, min, rnd, scene, sin, wrap } from './01-core.js';
import { SEASON, WX, night } from './02-sky.js';
import { solidAt } from './04-world.js';
import { RINKS } from './05-landmarks.js';
import { emit, peds } from './07-people.js';
import { G, K, flash, logical, player } from './08-input.js';
import { SAVE } from './11-missions.js';
import * as WI from '../winter.js';
later({stepWinter:()=>stepWinter,skateStep:()=>skateStep,seasonTag:()=>seasonTag});

/* ============================== seasons ==============================
   The calendar and the rules are in src/winter.js: 16-day years, four days a season, starting from today's real date.
   SAVE.day counts in-game days (a new one each time the clock goes past midnight, or you sleep through to morning).
   The start screen picks whether seasons change, or it's always winter (or summer); that's kept in this browser like
   the graphics choice. 02-sky.js turns SEASON into weather, snow on the ground and slippery roads; 01-core.js's shaders
   draw the snow, the slush and the trees. */
if(typeof SAVE.day!=='number'||!isFinite(SAVE.day))SAVE.day=WI.dayFromDate(new Date());
if(!SAVE.stats)SAVE.stats={};
if(!SEASON.fixed){try{const m=localStorage.getItem('sixcity-season');if(WI.MODES.includes(m))SEASON.mode=m;}catch(e){}}
window.__seasonSet=m=>{if(!WI.MODES.includes(m))return;SEASON.mode=m;SEASON.fixed=0;try{localStorage.setItem('sixcity-season',m);}catch(e){}};
window.__seasonShow?.(SEASON.mode);
const SS={prevT:null,name:null,laps:0,rink:null,skate:null,hintT:0,breath:0,ball:0};
SEASON.day=SAVE.day+G.time/24;
const stat=(k,v=1)=>{SAVE.stats[k]=(SAVE.stats[k]||0)+v;};
const seasonTag=()=>WI.SEASON_ICON[SEASON.name]||'';
const ANNOUNCE={Winter:'Winter is here. Snow on the way, ice on the rinks, slow down on the roads',Spring:'Spring. The snow is melting and the trees are coming back',
  Summer:'Summer in the six. Patio season',Fall:'Fall. The leaves are turning'};
function stepCalendar(){
  if(SS.prevT!==null&&G.time<SS.prevT-12)SAVE.day++; // past midnight (or slept through to morning)
  SS.prevT=G.time;SEASON.day=SAVE.day+G.time/24;
  const n=WI.seasonOf(SEASON.day,SEASON.mode);
  if(SS.name&&n!==SS.name&&G.started&&!__late.CUT){flash(WI.SEASON_ICON[n]+' '+n.toUpperCase(),2.6);G.note=ANNOUNCE[n];G.noteT=9;}
  SS.name=n;}

/* ============================== rinks ==============================
   Nathan Phillips Square and Mel Lastman Square: the reflecting pools freeze over when it's properly cold. Walk onto
   the ice and you're skating: you build up speed and glide, and turn wide. Every full lap around the rink counts. */
const iceTex=(()=>{const c=cv(512,512),g=c.getContext('2d');g.fillStyle='#e9f1f7';g.fillRect(0,0,512,512);
  for(let k=0;k<260;k++){const x=rnd()*512,y=rnd()*512,a=rnd()*PI,l=20+rnd()*120;g.strokeStyle=`rgba(${150+rnd()*60|0},${170+rnd()*50|0},${190+rnd()*40|0},${.15+rnd()*.25})`;g.lineWidth=.5+rnd()*1.4;
    g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+cos(a)*l*.5+rnd()*20,y+sin(a)*l*.5+rnd()*20,x+cos(a)*l,y+sin(a)*l);g.stroke();}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return t;})();
for(const r of RINKS){r.water=r.pool.material;const t=iceTex.clone();t.needsUpdate=true;t.repeat.set(r.w/14,r.d/14);
  r.ice=new THREE.MeshStandardMaterial({map:t,color:0xf4f9ff,roughness:.12,metalness:.05,envMapIntensity:1.4});r.ice.defines.NO_SNOW='';r.frozen=false;}
const frozen=()=>SEASON.cold>=.75;
function inRink(r,x,z,pad=0){return abs(x-r.cx)<r.w/2-.4+pad&&abs(z-r.cz)<r.d/2-.4+pad;}
function stepRinks(){const fz=frozen();for(const r of RINKS)if(r.frozen!==fz){r.frozen=fz;r.pool.material=fz?r.ice:r.water;}}
// called from stepPlayer (08-input.js) before walking: returns true while it's handling the player on the ice
function skateStep(dt){
  const p=player,r=SS.rink;
  if(!r){if(!frozen()||G.uiOpen||p.y>groundH(p.x,p.z)+.3)return false;const q=RINKS.find(o=>inRink(o,p.x,p.z));if(!q)return false;
    SS.rink=q;SS.skate={vx:0,vz:0,lap:{}};SS.laps=0;flash('⛸️ SKATING',1.4);return skateStep(dt);}
  const S=SS.skate,fw=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0),rt=(K.KeyD||K.ArrowRight?1:0)-(K.KeyA||K.ArrowLeft?1:0);
  const fx=sin(__gs.camYaw),fz=cos(__gs.camYaw);let dx=fx*fw-fz*rt,dz=fz*fw+fx*rt;const l=hypot(dx,dz),sp0=hypot(S.vx,S.vz);
  const top=(K.ShiftLeft||K.ShiftRight)?9.5:6.2;
  if(l>0){dx/=l;dz/=l;const a=sp0<top?5.5:0;S.vx+=dx*a*dt;S.vz+=dz*a*dt;
    // blades bite sideways: the part of your speed across where you're pushing bleeds off, so turns are wide arcs
    const along=S.vx*dx+S.vz*dz,cx=S.vx-dx*along,cz=S.vz-dz*along,k=Math.exp(-1.6*dt);S.vx=dx*along+cx*k;S.vz=dz*along+cz*k;}
  const fr=Math.exp(-(l>0?.15:.35)*dt);S.vx*=fr;S.vz*=fr;
  const sp=hypot(S.vx,S.vz);if(sp>top*1.05){S.vx*=top*1.05/sp;S.vz*=top*1.05/sp;}
  const nx=p.x+S.vx*dt,nz=p.z+S.vz*dt;
  // the rink boards: bounce off, unless you're slow and pushing out, then you step off the ice
  const hx=r.w/2-.4,hz=r.d/2-.4,ox=nx-r.cx,oz=nz-r.cz;
  if(abs(ox)>hx||abs(oz)>hz){
    if(sp<2.2&&l>0){SS.rink=null;SS.skate=null;p.x=nx;p.z=nz;if(SS.laps)flash(`${SS.laps} LAP${SS.laps>1?'S':''}`,1.6);return false;}
    if(abs(ox)>hx){S.vx*=-.45;}if(abs(oz)>hz){S.vz*=-.45;}if(sp>5)G.shake=max(G.shake,.12);
  }else{p.x=nx;p.z=nz;}
  p.y=groundH(p.x,p.z);p.vy=0;p.onGround=true;
  if(sp>.4){const tg=l>0?atan2(dx,dz):atan2(S.vx,S.vz);p.th+=clamp(wrap(tg-p.th),-dt*7,dt*7);}
  // a slow, long stride while pushing; legs together while gliding
  p.phase+=(l>0?sp*.55:0)*dt;p.amp+=((l>0?.75:.12)-p.amp)*min(1,dt*5);G.focusSpeed=sp;
  if(sp>1.5){const n=WI.lapStep(S.lap,p.x,p.z,r.cx,r.cz);if(n){SS.laps+=n;stat('skateLaps',n);flash(`LAP ${SS.laps}`,1);__late.thud?.(.08);}}
  else S.lap.a=undefined;
  if(sp>3&&G.frame%4===0)emit(p.x-S.vx*.05,.05,p.z-S.vz*.05,(rnd()-.5)*.6,.4,(rnd()-.5)*.6,.08,.4,.95,.5); // ice spray
  return true;}

/* --- the Nathan Phillips Square tree: up for the winter, lit at night, beside the rink --- */
let TREE=null;
function buildTree(r){const g=new THREE.Group(),x=r.cx+r.w/2+min(10,max(5,(r.side||12)/2)),z=r.cz;if(solidAt(x,1,z))return null;
  const needle=new THREE.MeshStandardMaterial({color:0x1f4a2a,roughness:.9,flatShading:true});
  for(const [rad,h,y] of[[4.6,6,3.2],[3.7,5.4,6.4],[2.7,4.6,9.4],[1.6,3.6,12]]){const c=new THREE.Mesh(new THREE.ConeGeometry(rad,h,10),needle);c.position.y=y;c.castShadow=true;g.add(c);}
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.4,.5,1.4,8),new THREE.MeshStandardMaterial({color:0x4a3322,roughness:1}));trunk.position.y=.7;g.add(trunk);
  const star=new THREE.Mesh(new THREE.OctahedronGeometry(.75),new THREE.MeshStandardMaterial({color:0xffd75a,emissive:0xffc430,emissiveIntensity:2}));star.position.y=14.4;g.add(star);
  // fairy lights in a spiral, each bulb its own colour, twinkling at night
  const N=170,bulbs=new THREE.InstancedMesh(new THREE.SphereGeometry(.13,6,4),new THREE.MeshBasicMaterial({toneMapped:false}),N),m=new THREE.Matrix4(),cols=[0xff4040,0x40ff70,0x4a80ff,0xffd040,0xff60e0,0xffffff];
  for(let k=0;k<N;k++){const t=k/N,y=.9+t*12.6,rad=4.7*(1-t*.88)+.05,a=t*PI*2*9;m.makeTranslation(cos(a)*rad,y,sin(a)*rad);bulbs.setMatrixAt(k,m);bulbs.setColorAt(k,new THREE.Color(cols[k%cols.length]));}
  g.add(bulbs);g.position.set(x,groundH(x,z),z);scene.add(g);return{g,bulbs,star,base:[...Array(N)].map((_,k)=>new THREE.Color(cols[k%cols.length])),tw:[...Array(N)].map(()=>rnd()*6)};}
const _c=new THREE.Color();
function stepTree(t){const show=SEASON.name==='Winter'&&!__gs.IN;
  if(show&&!TEST&&!TREE){const r=RINKS.find(o=>o.tree);if(r)TREE=buildTree(r)||{g:null};}
  if(!TREE||!TREE.g)return;TREE.g.visible=show;if(!show||G.frame%3)return;
  const on=.15+night*.85;for(let k=0;k<TREE.base.length;k++){const f=.55+.45*sin(t*2.3+TREE.tw[k]);TREE.bulbs.setColorAt(k,_c.copy(TREE.base[k]).multiplyScalar(on*(.4+f*1.4)));}
  TREE.bulbs.instanceColor.needsUpdate=true;TREE.star.material.emissiveIntensity=.6+night*2.4;}

/* --- snowmen: a few appear around the rinks once there's snow on the ground --- */
const SNOWMEN=[];
{const white=new THREE.MeshStandardMaterial({color:0xf4f7fb,roughness:.85}),coal=new THREE.MeshStandardMaterial({color:0x151515,roughness:.6}),carrot=new THREE.MeshStandardMaterial({color:0xf07a1a,roughness:.6});
  white.defines.NO_SNOW='';
  const mk=(x,z,th,s)=>{if(solidAt(x,1,z))return;const g=new THREE.Group();
    for(const [r,y] of[[.55,.5],[.4,1.2],[.28,1.75]]){const b=new THREE.Mesh(new THREE.SphereGeometry(r,14,10),white);b.position.y=y;b.castShadow=true;g.add(b);}
    for(const sx of[-.1,.1]){const e=new THREE.Mesh(new THREE.SphereGeometry(.035,6,4),coal);e.position.set(sx,1.82,.25);g.add(e);}
    for(const y of[1.05,1.25,1.45]){const b=new THREE.Mesh(new THREE.SphereGeometry(.04,6,4),coal);b.position.set(0,y,.39-abs(y-1.25)*.25);g.add(b);}
    const n=new THREE.Mesh(new THREE.ConeGeometry(.05,.3,8).rotateX(PI/2),carrot);n.position.set(0,1.76,.38);g.add(n);
    const hat=new THREE.Mesh(new THREE.CylinderGeometry(.2,.2,.3,12),coal);hat.position.y=2.08;g.add(hat);const brim=new THREE.Mesh(new THREE.CylinderGeometry(.3,.3,.03,14),coal);brim.position.y=1.94;g.add(brim);
    g.position.set(x,groundH(x,z),z);g.rotation.y=th;g.scale.setScalar(s);g.visible=false;scene.add(g);SNOWMEN.push(g);};
  for(const r of RINKS){const e=r.d/2+3.5;mk(r.cx-r.w*.3,r.cz+e,0,1);mk(r.cx+r.w*.15,r.cz+e+.6,-.3,.85);if(r.tree)mk(r.cx-r.w/2-3,r.cz-r.d*.2,PI/2,1.1);}}
function stepSnowmen(){const v=WX.cover>.45&&!__gs.IN;if(SNOWMEN[0]&&SNOWMEN[0].visible!==v)for(const s of SNOWMEN)s.visible=v;}

/* ============================== snowballs ==============================
   With snow on the ground, press G on foot to scoop one up and throw it where you're looking. Most people laugh it
   off, some throw one back, a few run, and the odd one wants to fight about it (src/winter.js snowballReaction). */
const BALLS=[],BMAX=24,ballIM=new THREE.InstancedMesh(new THREE.SphereGeometry(.09,8,6),(()=>{const m=new THREE.MeshStandardMaterial({color:0xf6f8fc,roughness:.8});m.defines.NO_SNOW='';return m;})(),BMAX);
ballIM.count=0;ballIM.frustumCulled=false;ballIM.castShadow=true;scene.add(ballIM);
const splat=document.createElement('div');splat.id='splat';document.body.appendChild(splat);
const LAUGH=['Oh, it is ON.','Ha! Nice arm.','Really? REALLY?','Okay, okay, you got me.','Not the face!','Every winter, man.'];
function throwBall(x,y,z,vx,vy,vz,from){if(BALLS.length>=BMAX)BALLS.shift();BALLS.push({x,y,z,vx,vy,vz,from,t:0});}
function puff(x,y,z,n=10){for(let k=0;k<n;k++)emit(x,y,z,(rnd()-.5)*2.4,rnd()*2,(rnd()-.5)*2.4,.12,.5,.97,.85);}
function canThrow(){return G.running&&G.started&&!G.car&&!G.ride&&!G.tram&&!G.busy&&!G.uiOpen&&!__late.CUT&&!__late.BM?.open&&!SS.rink&&player.state!=='dead'&&!__gs.IN&&WX.cover>.25;}
addEventListener('keydown',e=>{if(logical(e.code)!=='KeyG'||e.target.tagName==='INPUT'||e.repeat||!G.ready)return;
  if(!canThrow()){if(G.running&&!G.car&&!__gs.IN&&WX.cover<=.25&&SEASON.name==='Winter'){G.note='Not enough snow on the ground for a snowball yet';G.noteT=3;}return;}
  if(SS.ball>0)return;SS.ball=.45;
  const yaw=__gs.camYaw,pit=-(__gs.camPitch||0)*.6+.18,s=19,fx=sin(yaw),fz=cos(yaw);
  player.th=yaw;player.punchT=.28;
  throwBall(player.x+fx*.5,player.y+1.55,player.z+fz*.5,fx*s*cos(pit),s*sin(pit)+1.5,fz*s*cos(pit),'me');});
function hitPed(p){stat('snowballs');puff(p.x,p.y+1.4,p.z,14);__late.thud?.(.06);
  const r=WI.snowballReaction();p.th=atan2(player.x-p.x,player.z-p.z);
  if(r==='laugh'){G.note=`“${LAUGH[(rnd()*LAUGH.length)|0]}”`;G.noteT=2.5;}
  else if(r==='throw'){p.sbT=.7;}
  else if(r==='flee'){p.state='flee';p.timer=6;}
  else{p.state='fight';p.timer=10;p.hitCd=.8;}}
function stepBalls(dt){
  for(let k=BALLS.length-1;k>=0;k--){const b=BALLS[k];b.t+=dt;b.vy-=9.8*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;
    let done=b.t>4||b.y<groundH(b.x,b.z)+.05||(b.y<12&&solidAt(b.x,b.y,b.z));
    if(!done&&b.from==='me'){for(let i=1;i<peds.length;i++){const p=peds[i];if(p.hidden||p.state==='dead'||p.copPed||p.ins)continue;
      if(abs(p.x-b.x)<.5&&abs(p.z-b.z)<.5&&b.y>p.y+.2&&b.y<p.y+2){hitPed(p);done=true;BALLS.splice(k,1);break;}}if(done)continue;}
    if(!done&&b.from!=='me'&&hypot(player.x-b.x,player.z-b.z)<.55&&b.y>player.y+.3&&b.y<player.y+2.1){done=true;splat.classList.remove('on');void splat.offsetWidth;splat.classList.add('on');G.shake=max(G.shake,.15);__late.thud?.(.08);}
    if(done){puff(b.x,max(b.y,groundH(b.x,b.z)+.1),b.z);BALLS.splice(k,1);}}
  // people who decided to throw one back
  if(WX.cover>.2)for(let i=1;i<peds.length;i++){const p=peds[i];if(!(p.sbT>0))continue;p.sbT-=dt;p.th=atan2(player.x-p.x,player.z-p.z);
    if(p.sbT<=0){p.punchT=.28;const dx=player.x-p.x,dz=player.z-p.z,d=hypot(dx,dz)||1,s=min(17,6+d*.9),fly=d/s;
      if(d<30)throwBall(p.x+dx/d*.5,p.y+1.55,p.z+dz/d*.5,dx/d*s,9.8*fly/2+(player.y+1.3-p.y-1.55)/fly,dz/d*s,'ped');}}
  const m=new THREE.Matrix4();ballIM.count=BALLS.length;BALLS.forEach((b,i)=>{m.makeTranslation(b.x,b.y,b.z);ballIM.setMatrixAt(i,m);});ballIM.instanceMatrix.needsUpdate=true;
  if(SS.ball>0)SS.ball-=dt;}

/* ============================== the little things ============================== */
function stepCold(dt){
  const c=G.car,cold=SEASON.cold>.6&&!__gs.IN;
  // your breath in the cold
  if(cold&&!c&&!G.ride&&(SS.breath-=dt)<=0){SS.breath=2.2+rnd()*.8;const fx=sin(player.th),fz=cos(player.th);
    for(let k=0;k<3;k++)emit(player.x+fx*.28,player.y+1.62,player.z+fz*.28,fx*.5+(rnd()-.5)*.2,.15,fz*.5+(rnd()-.5)*.2,.1,1.1,.92,.22);}
  // snow kicked up behind the wheels, and kilometres driven on it
  if(c&&!c.boat&&!c.heli&&WX.cover>.3&&!__gs.IN){const sp=hypot(c.vx,c.vz);if(WX.cover>.4)stat('snowDrive',sp*dt);
    if(sp>6&&G.frame%2===0){const fx=sin(c.th),fz=cos(c.th),bk=c.T.L*.4;for(const sd of[-1,1])emit(c.x-fx*bk+fz*sd*c.T.W*.42,.15,c.z-fz*bk-fx*sd*c.T.W*.42,-c.vx*.12+(rnd()-.5),.8+rnd()*.6,-c.vz*.12+(rnd()-.5),.16,.6,.96,.55*WX.cover);}}
  // hints
  G.winterHint='';
  if(SS.rink)G.winterHint=`⛸️ ${SS.rink.name} · laps ${SS.laps} · hold Shift to skate faster · slow down at the boards to step off`;
  else if(frozen()&&!G.car){const r=RINKS.find(o=>inRink(o,player.x,player.z,6));if(r)G.winterHint=`⛸️ The rink at ${r.name} is open. Walk onto the ice to skate`;}
  if(!G.winterHint&&canThrow()&&(SS.hintT+=dt)<10)G.winterHint='❄️ Press G to throw a snowball';}

let T0=0;
function stepWinter(dt){T0+=dt;stepCalendar();stepRinks();
  if(!G.started||G.menuCam)return;
  stepTree(T0);stepSnowmen();stepBalls(dt);stepCold(dt);
  if(SS.rink&&(G.car||G.ride||__gs.IN||!frozen())){SS.rink=null;SS.skate=null;}}

if(TEST){window.__winter=()=>({day:SAVE.day,season:SEASON.name,mode:SEASON.mode,cold:SEASON.cold,bare:SEASON.bare,weather:WX.mode,cover:+WX.cover.toFixed(2),slick:+WX.slick.toFixed(2),
    rinks:RINKS.map(r=>[r.name,r.frozen,r.cx|0,r.cz|0]),skating:!!SS.rink,laps:SS.laps,balls:BALLS.length,stats:{l:SAVE.stats.skateLaps|0,s:SAVE.stats.snowballs|0,d:SAVE.stats.snowDrive|0}});
  window.__toRink=k=>{const r=RINKS[k||0];if(!r)return 'no rink';player.x=r.cx;player.z=r.cz+r.d/2-2;__gs.FX=player.x;__gs.FZ=player.z;return r.name;};}
export { seasonTag, skateStep, stepWinter };
