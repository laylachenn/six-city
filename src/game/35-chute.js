// Six City — parachutes and BASE jumps. One of the game's modules; they load in numbered order (src/game/index.js).
import './34-heli.js';
import * as THREE from 'three';
import * as CH from '../chute.js';
import { __gs, __late, later } from './shared.js';
import { $, MAP, PI, TEST, abs, atan2, camera, cos, groundH, hypot, max, min, rnd, scene, sin, wrap } from './01-core.js';
import { night } from './02-sky.js';
import { inPoly, onIsland, onWater, polyArea, solidAt, walkable } from './04-world.js';
import { curbSpot } from './05-landmarks.js';
import { emit } from './07-people.js';
import { G, K, flash, player } from './08-input.js';
import { SAVE } from './11-missions.js';
import { DOOR, exitInterior } from './14-interiors.js';
import { spiral } from './19-harbour.js';
import { surfAt } from './34-heli.js';
later({bailOut:()=>bailOut,chuteActive:()=>!!CH_.mode,chutePins:()=>chutePins,chuteReset:()=>reset,chuteStep:()=>chuteStep,chuteTotals:()=>chuteTotals,syncChute:()=>syncChute});

/* ============================== parachutes & BASE jumps ==============================
   The fall, the canopy, landings and scoring are in src/chute.js (unit-tested). Eight BASE jumps off real towers:
   take the service elevator at street level (E) up to the roof, or from the CN Tower's LookOut level step out onto
   the EdgeWalk. Space jumps; Space again pulls the chute. Each tower has a target on a real square or park below:
   land close to the centre for bronze, silver, gold or a bullseye (paid the first time, and again when you beat your
   best). You can also bail out of any helicopter in the air (F) and parachute down; the helicopter carries on without
   you. Hit the ground in freefall and you wake up in hospital. */
if(!SAVE.chutes||typeof SAVE.chutes!=='object')SAVE.chutes={};
if(!SAVE.stats)SAVE.stats={};
const stat=(k,v)=>{SAVE.stats[k]=(SAVE.stats[k]||0)+v;};
const WATER_Y=-.9,CNR=30; // near the CN Tower its footprint isn't a roof to land on
const CN=MAP.landmarks.cn;
const nearCN=(x,z)=>CN&&hypot(x-CN.c[0],z-CN.c[1])<CNR;
const surf=(x,z)=>nearCN(x,z)?groundH(x,z):surfAt(x,z);
const wall=(x,y,z)=>!nearCN(x,z)&&solidAt(x,y,z);

// --- the jumps: a ledge up top, a door at street level and a target on the ground
const openGround=(x,z)=>(walkable(x,z)||onIsland(x,z))&&!onWater(x,z)&&!solidAt(x,1,z)&&surf(x,z)<groundH(x,z)+.5;
const ringOK=(x,z,r)=>{for(let k=0;k<8;k++){const a=k/8*2*PI;if(!openGround(x+cos(a)*r,z+sin(a)*r))return false;}return true;};
const SITES=[];
for(const j of CH.JUMPS){
  const tg=spiral(j.at[0],j.at[1],(x,z)=>openGround(x,z)&&ringOK(x,z,4)&&ringOK(x,z,8),90,2)||spiral(j.at[0],j.at[1],openGround,90,2);if(!tg)continue;
  let ledge,door;
  if(j.edgewalk){if(!CN||!DOOR.cn)continue;const a=atan2(tg.z-CN.c[1],tg.x-CN.c[0]),r=22.3;
    ledge={x:CN.c[0]+cos(a)*r,z:CN.c[1]+sin(a)*r,y:j.edgewalk-2.4,th:atan2(cos(a),sin(a))};
    door={x:CN.c[0]+cos(.3+PI)*16.5,z:CN.c[1]+sin(.3+PI)*16.5,deck:true};} // on the LookOut level, across from the elevators
  else{ // the biggest roof near the top (the very tallest parts can be fins or a spire)
    const vs=MAP.vols.filter(q=>q.n===j.tower);if(!vs.length)continue;const H=max(...vs.map(q=>q.h));let v=null;
    for(const q of vs)if(q.h>=H-40&&(!v||abs(polyArea(q.p))>abs(polyArea(v.p))))v=q;
    const flatP=v.p.flat(),roof=(x,z)=>max(surfAt(x,z),inPoly(x,z,flatP)?v.h:0),l=CH.ledgeOn(v.p,tg.x,tg.z,.9),y=max(v.h,roof(l.x,l.z));
    // the tallest part can be a box on a bigger roof: walk on towards the target until the roof really drops away
    const fx=sin(l.th),fz=cos(l.th);let k=0;while(k<80&&roof(l.x+fx*(k+.5),l.z+fz*(k+.5))>y-25)k+=.5;
    if(k>=80)continue;const h=roof(l.x+fx*max(0,k-.6),l.z+fz*max(0,k-.6));
    ledge={x:l.x+fx*max(0,k-.6),z:l.z+fz*max(0,k-.6),y:h,th:l.th};
    let cx=0,cz=0;for(const p of v.p){cx+=p[0]/v.p.length;cz+=p[1]/v.p.length;}
    const d=curbSpot(cx,cz,'walk');if(!d||hypot(d.x-cx,d.z-cz)>160)continue;door={x:d.x,z:d.z};}
  SITES.push({...j,ledge,door,tg:{x:tg.x,z:tg.z,y:groundH(tg.x,tg.z)}});}

// --- what's going on. mode: null, 'ledge' (standing at the edge), or a fall ('free', 'opening', 'canopy')
const CH_={mode:null,s:null,site:null,lx:0,lz:0,spaceWas:false,collapse:0,from:null};

// --- the canopy: a curved wing of cells over your head and the lines down to your shoulders
const canopy=new THREE.Group(),wing=new THREE.Group();canopy.add(wing);scene.add(canopy);canopy.visible=false;
{const R=7.5,N=7,top=6.6,mA=new THREE.MeshStandardMaterial({color:0xf2a6c2,roughness:.7,side:THREE.DoubleSide}),mB=new THREE.MeshStandardMaterial({color:0xf7f4ef,roughness:.7,side:THREE.DoubleSide});
  const pts=[];
  for(let i=0;i<N;i++){const a=(i-(N-1)/2)*.15,x=sin(a)*R,y=cos(a)*R-R+top,cell=new THREE.Mesh(new THREE.BoxGeometry(1.14,.32,3.1),i%2?mB:mA);
    cell.position.set(x,y,0);cell.rotation.z=-a;cell.castShadow=true;wing.add(cell);
    for(const zz of[1.2,-.9]){const ex=x+sin(a)*-.16,ey=y-cos(a)*.16;pts.push(ex,ey,zz,(i<N/2?-.2:.2),1.45,0);}}
  const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
  wing.add(new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:0x2a2a2a,transparent:true,opacity:.7})));}

// --- targets: rings on the ground and a beam you can see from the top, only while you're jumping
const tgTex=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=512;const g=cv.getContext('2d'),c=256,k=c/25;
  for(const [r,col] of[[25,'rgba(176,112,60,.75)'],[12,'rgba(200,204,212,.8)'],[6,'rgba(242,194,48,.85)'],[2.5,'rgba(230,40,60,.95)']]){g.fillStyle=col;g.beginPath();g.arc(c,c,r*k,0,7);g.fill();g.strokeStyle='rgba(255,255,255,.9)';g.lineWidth=6;g.stroke();}
  g.fillStyle='#fff';g.fillRect(c-2,c-60,4,120);g.fillRect(c-60,c-2,120,4);const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t;})();
const tgMat=new THREE.MeshBasicMaterial({map:tgTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,fog:false});
const beamMat=new THREE.MeshBasicMaterial({color:0xff5a7a,transparent:true,opacity:.35,blending:THREE.AdditiveBlending,depthWrite:false,fog:false});
for(const s of SITES){const m=new THREE.Mesh(new THREE.CircleGeometry(25,48).rotateX(-PI/2),tgMat);m.position.set(s.tg.x,s.tg.y+.06,s.tg.z);m.renderOrder=2;m.visible=false;scene.add(m);
  const b=new THREE.Mesh(new THREE.CylinderGeometry(.9,.9,320,10,1,true),beamMat);b.position.set(s.tg.x,s.tg.y+160,s.tg.z);b.visible=false;scene.add(b);s.mk={m,b};}
// street-level doors: a sky-blue ring with a little beam
const doorMat=new THREE.MeshBasicMaterial({color:0x5fd0ff,transparent:true,opacity:.85,side:THREE.DoubleSide,depthWrite:false});
const doorBeam=new THREE.MeshBasicMaterial({color:0x5fd0ff,transparent:true,opacity:.22,blending:THREE.AdditiveBlending,depthWrite:false});
for(const s of SITES){const g=new THREE.Group();g.add(new THREE.Mesh(new THREE.RingGeometry(.85,1.15,32).rotateX(-PI/2),doorMat));
  const b=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,4,12,1,true),doorBeam);b.position.y=2;g.add(b);g.visible=false;scene.add(g);s.dm=g;}

// --- the wind: filtered noise that rises with your speed
let wind=null;
function windOn(){if(wind||!__late.AC||!__late.master)return;const AC=__late.AC;try{
  const nb=AC.createBuffer(1,AC.sampleRate,AC.sampleRate),nd=nb.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=rnd()*2-1;
  const ns=AC.createBufferSource(),bp=AC.createBiquadFilter(),g=AC.createGain();ns.buffer=nb;ns.loop=true;bp.type='bandpass';bp.frequency.value=500;bp.Q.value=.6;g.gain.value=0;
  ns.connect(bp);bp.connect(g);g.connect(__late.master);ns.start();wind={g,bp};}catch(e){wind=null;}}
function windTo(v,f){if(!wind)windOn();if(!wind)return;const t=__late.AC.currentTime;wind.g.gain.setTargetAtTime(v,t,.25);wind.bp.frequency.setTargetAtTime(f,t,.3);}

// --- poses: spread out face down in freefall, hands up on the toggles under the canopy
const POSE_FREE={legs:[{hip:.35,knee:1.1},{hip:.35,knee:1.1}],arms:[{sw:-.55,el:-1.1,spl:1.35},{sw:-.55,el:-1.1,spl:-1.35}]};
const POSE_TRACK={legs:[{hip:.05,knee:.15},{hip:.05,knee:.15}],arms:[{sw:.25,el:-.1,spl:.35},{sw:.25,el:-.1,spl:-.35}]};
const poseCanopy=(l,r)=>({legs:[{hip:-.2,knee:.35},{hip:-.12,knee:.25}],arms:[{sw:-2.7+l*1.1,el:-.35,spl:.3},{sw:-2.7+r*1.1,el:-.35,spl:-.3}]});

function clearPose(){player.chute=null;player.lie=0;player.fb=undefined;player.roll=0;}
function reset(){if(!CH_.mode)return;CH_.mode=null;CH_.s=null;CH_.site=null;clearPose();__gs.zoomOv=0;canopy.visible=false;CH_.collapse=0;windTo(0,400);}

// --- getting up there
function goUp(site){if(G.busy)return;G.busy=true;$('fade').style.opacity=1;
  setTimeout(()=>{if(__gs.IN)exitInterior(true);const L=site.ledge;
    CH_.mode='ledge';CH_.site=site;CH_.s=null;CH_.spaceWas=true;
    Object.assign(player,{x:L.x,z:L.z,y:L.y,vy:0,th:L.th,amp:0,hidden:false,onGround:true});clearPose();
    __gs.FX=L.x;__gs.FZ=L.z;__gs.camYaw=L.th;__gs.camPitch=.42;__gs.zoomOv=6.5;__late.camT.set(L.x,L.y+1.6,L.z);
    flash(site.edgewalk?`THE EDGEWALK · ${round1(L.y)} m`:`${site.name.toUpperCase()} · ${round1(L.y)} m`,2.6);
    if(!SAVE.stats.baseJumps)G.note=`Aim for the target at ${site.target}. Space to jump, then Space again to pull your chute.`,G.noteT=8;
    $('fade').style.opacity=0;G.busy=false;},650);}
const round1=v=>Math.round(v);
function goDown(){const site=CH_.site;if(G.busy||!site)return;G.busy=true;$('fade').style.opacity=1;
  setTimeout(()=>{reset();const d=site.edgewalk?{x:DOOR.cn.at[0]+DOOR.cn.n[0]*1.2,z:DOOR.cn.at[1]+DOOR.cn.n[1]*1.2}:site.door;
    Object.assign(player,{x:d.x,z:d.z,y:groundH(d.x,d.z),vy:0,onGround:true});__gs.FX=d.x;__gs.FZ=d.z;__late.camT.set(d.x,1.6,d.z);
    flash(site.edgewalk?'You take the elevator down':'You take the service elevator down',1.8);$('fade').style.opacity=0;G.busy=false;},650);}

// --- going over the edge, or out of a helicopter
function startFall(s,site,from){CH_.mode=s.mode;CH_.s=s;CH_.site=site;CH_.from=from;CH_.spaceWas=true;CH_.lx=player.x;CH_.lz=player.z;CH_.collapse=0;
  player.onGround=false;player.amp=0;player.hidden=false;__gs.zoomOv=9;}
function jumpOff(){const L=CH_.site.ledge,th=player.th;
  startFall(CH.jumpState({vx:sin(th)*5,vz:cos(th)*5,vy:3,th}),CH_.site,'base');player.y=L.y+.05;stat('baseJumps',1);}
function bailOut(c){const agl=c.y-(c.surf??c.y);
  if(!CH.canBail(agl)){flash(c.dead?'Too low to bail out — brace for impact!':'Too low to bail out — land first',1.4);return true;}
  const fx=sin(c.th),fz=cos(c.th),o=c.T.W/2+1.6;
  c.mode='free';G.car=null;
  Object.assign(player,{x:c.x+fz*o,z:c.z-fx*o,y:c.y+.4,vy:0,th:c.th});
  startFall(CH.jumpState({vx:c.vx+fz*2,vz:c.vz-fx*2,vy:min(c.vy,0)-1,th:c.th}),null,'heli');
  flash(c.dead?'BAILED OUT!':'GERONIMO!',1.6);stat('bails',1);__gs.saveGame?.();return true;}

// --- each frame you're up there (8-input.js hands the player over to this instead of walking)
function chuteStep(dt){
  if(!CH_.mode)return false;
  const sp=!!K.Space,press=sp&&!CH_.spaceWas;CH_.spaceWas=sp;
  const fwd=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0),turn=(K.KeyA||K.ArrowLeft?1:0)-(K.KeyD||K.ArrowRight?1:0);
  if(CH_.mode==='ledge'){
    player.th+=turn*dt*1.3;player.amp*=.8;G.focusSpeed=0;
    if(performance.now()-__gs.lastMouse>1300)__gs.camYaw+=wrap(player.th-__gs.camYaw)*min(1,dt*3);
    if(press||(fwd>0&&K.ShiftLeft))jumpOff();
    return true;}
  const s=CH_.s;
  if(press&&s.mode==='free'&&s.t>.35){CH.deploy(s);__late.thud?.(.25);}
  CH.fall(s,{fwd,turn},dt);CH_.mode=s.mode;
  const px=player.x,pz=player.z;let nx=px+s.vx*dt,nz=pz+s.vz*dt,ny=player.y+s.vy*dt;
  // walls
  if(wall(nx,ny+.9,nz)||wall(nx,ny+1.6,nz)){const h=hypot(s.vx,s.vz),d=CH.wallHit(h);if(d>0){__late.hurt?.(d);G.shake=max(G.shake,min(.8,d*.02));__late.thud?.(min(.8,d*.03));if(d>8)flash('OOF',.8);}
    s.vx*=-.25;s.vz*=-.25;nx=px;nz=pz;if(G.hp<=0){splat('You hit the side of a building');return true;}}
  player.x=nx;player.z=nz;
  // the ground, a roof, or the lake
  const fl=surf(nx,nz),wet=fl<=.5&&onWater(nx,nz);
  if(ny<=(wet?WATER_Y:fl)){player.y=wet?WATER_Y:fl;if(wet)splash(s);else touchdown(s,fl);return true;}
  player.y=ny;player.vy=s.vy;
  // pose and camera
  const can=CH.flying(s)||s.mode==='opening';
  if(can){player.chute=poseCanopy(turn>0?1:fwd<0?.6:0,turn<0?1:fwd<0?.6:0);player.lie+=(0-player.lie)*min(1,dt*3);player.fb=-1;}
  else{player.chute=fwd>0?POSE_TRACK:POSE_FREE;player.lie+=((fwd>0?1.45:1.3)-player.lie)*min(1,dt*4);player.fb=-1;}
  player.th=s.th;player.roll=s.roll;player.amp=0;
  __gs.zoomOv=can?11:9;
  if(performance.now()-__gs.lastMouse>1300){__gs.camYaw+=wrap(s.th-__gs.camYaw)*min(1,dt*2.2);__gs.camPitch+=((can?.32:.5)-__gs.camPitch)*min(1,dt*1.5);}
  const v=hypot(s.vx,s.vy,s.vz);G.focusSpeed=v;windTo(min(.32,v/170),300+v*14);
  if(!can&&v>30&&G.frame%2===0)emit(player.x+(rnd()-.5)*2,player.y+(rnd()-.5)*2+1,player.z+(rnd()-.5)*2,0,v*.5,0,.05,.35,.95,.08);
  CH_.lx=player.x;CH_.lz=player.z;
  return true;}

function touchdown(s,fl){const t=CH.land(s),site=CH_.site,roof=fl>groundH(player.x,player.z)+2.5;
  if(t.kind==='splat'){splat(site?'You hit the ground at '+Math.round(-s.vy*3.6)+' km/h':'Your chute never opened');return;}
  end(true);
  if(t.dmg>0){__late.hurt?.(t.dmg);G.shake=max(G.shake,min(.9,t.dmg*.02));}
  __late.thud?.(t.kind==='soft'?.25:.6);
  for(let i=0;i<10;i++)emit(player.x+(rnd()-.5)*2,fl+.1,player.z+(rnd()-.5)*2,(rnd()-.5)*3,.5+rnd(),(rnd()-.5)*3,.25,.8,.62,.3);
  if(G.hp<=0){G.hp=0;return;}
  const msg=t.kind==='soft'?'':t.kind==='hard'?'HARD LANDING':'THAT HURT';
  if(roof){flash((msg?msg+' · ':'')+'You take the stairs down',2);stairsDown();return;}
  // on target?
  if(site&&CH_.from==='base'){const d=hypot(player.x-site.tg.x,player.z-site.tg.z),rk=CH.rank(d);
    if(!rk){flash((msg?msg+' · ':'')+`MISSED THE TARGET · ${Math.round(d)} m out`,2.6);return;}
    const r=CH.score(SAVE.chutes,site.id,rk.id);SAVE.chutes=r.best;G.cash+=r.pay;if(rk.id==='bull')stat('bullseyes',1);
    flash(`${rk.name} · ${d.toFixed(1)} m${r.pay?'  +$'+r.pay.toLocaleString():''}`+(r.improved?' · NEW BEST':''),3);
    if(r.first||r.improved){const T=chuteTotals();G.note=`BASE jumps on target: ${T.done} of ${T.total}`+(T.bulls?` · ${T.bulls} bullseye${T.bulls>1?'s':''}`:'');G.noteT=5;__gs.saveGame?.();}
    if(rk.id==='bull'&&r.pay)__late.feedPost?.(`bullseye off ${site.name.toLowerCase()} 🪂🎯`,'@you',null,false);
    return;}
  if(msg)flash(msg,1.4);}

// stop falling: back on your feet. Leaves the canopy to collapse behind you.
function end(collapse){const s=CH_.s;CH_.collapse=collapse&&s&&(CH.flying(s)||s.mode==='opening')?1:0;
  CH_.mode=null;clearPose();player.vy=0;player.onGround=true;__gs.zoomOv=0;windTo(0,400);if(!CH_.collapse)canopy.visible=false;}
function splat(why){end(false);CH_.site=null;flash('SPLAT',2);G.armor=0;G.hp=0;G.note=why;G.noteT=6;stat('splats',1);
  player.y=groundH(player.x,player.z);} // knocked out: you wake up at the nearest hospital (10-police.js)
function splash(s){const t=CH.land(s);end(false);CH_.site=null;
  for(let i=0;i<30;i++)emit(player.x+(rnd()-.5)*3,WATER_Y+.2,player.z+(rnd()-.5)*3,(rnd()-.5)*5,2+rnd()*5,(rnd()-.5)*5,.5+rnd()*.6,1.2,.95,.4);__late.thud?.(.6);
  G.busy=true;player.hidden=true;$('fade').style.opacity=1;
  setTimeout(()=>{const p=spiral(player.x,player.z,(x,z)=>walkable(x,z)&&!solidAt(x,1,z),900,4)||G.lastShore||{x:0,z:0};
    Object.assign(player,{x:p.x,z:p.z,y:groundH(p.x,p.z),vy:0,hidden:false});__gs.FX=p.x;__gs.FZ=p.z;__late.camT.set(p.x,1.6,p.z);
    if(t.dmg>0)G.hp=max(10,G.hp-min(60,t.dmg===Infinity?60:t.dmg));
    flash('SPLASHDOWN · you swam ashore',2.4);$('fade').style.opacity=0;G.busy=false;},900);}
function stairsDown(){G.busy=true;$('fade').style.opacity=1;
  setTimeout(()=>{const d=curbSpot(player.x,player.z,'walk')||{x:player.x,z:player.z};
    Object.assign(player,{x:d.x,z:d.z,y:groundH(d.x,d.z),vy:0});__gs.FX=d.x;__gs.FZ=d.z;__late.camT.set(d.x,1.6,d.z);$('fade').style.opacity=0;G.busy=false;},700);}

// --- E: up the elevator at street level or onto the EdgeWalk from the LookOut; back down from a ledge
const atDoor=()=>{if(G.car||G.ride||CH_.mode)return null;
  for(const s of SITES){const d=s.door;if(d.deck){if(__gs.IN&&__gs.IN.door&&__gs.IN.door.id==='cn'&&hypot(player.x-d.x,player.z-d.z)<2.4)return s;continue;}
    if(!__gs.IN&&hypot(player.x-d.x,player.z-d.z)<2.4)return s;}
  return null;};
const interact0=__gs.interact;
__gs.interact=function(){if(G.busy)return;
  if(CH_.mode==='ledge'){goDown();return;}
  if(CH_.mode)return;
  const s=atDoor();if(s&&!__late.PANEL){goUp(s);return;}
  return interact0.apply(this,arguments);};

// --- each frame: the canopy, the markers and the hints
function syncChute(dt){
  // anything that moved you out from under the chute (a cutscene, the map's teleport, a respawn) ends the jump
  if(CH_.mode&&(G.car||G.ride||(__gs.IN&&!G.busy)||(CH_.mode!=='ledge'&&hypot(player.x-CH_.lx,player.z-CH_.lz)>60))){reset();player.y=groundH(player.x,player.z);}
  const s=CH_.s,up=CH_.mode&&CH_.mode!=='ledge';
  // canopy
  if(up&&(s.mode==='opening'||s.mode==='canopy')){canopy.visible=true;const o=s.mode==='canopy'?1:s.open,e=1-(1-o)**3;
    canopy.position.set(player.x,player.y,player.z);canopy.rotation.set(0,s.th,0,'YXZ');wing.rotation.set(-.08,0,s.roll*.7);wing.scale.set(.25+e*.75,.3+e*.7,.4+e*.6);}
  else if(CH_.collapse>0){CH_.collapse-=dt*.8;wing.scale.y=max(.05,CH_.collapse);wing.position.y=-(1-CH_.collapse)*6;wing.rotation.x=-(1-CH_.collapse)*1.2;
    if(CH_.collapse<=0){canopy.visible=false;wing.position.y=0;}}
  else canopy.visible=false;
  // targets (only the one you're jumping at) and street doors
  const active=CH_.mode?CH_.site:null;
  for(const q of SITES){const on=q===active;q.mk.m.visible=on;q.mk.b.visible=on&&player.y-q.tg.y>30;
    q.dm.visible=!q.door.deck&&!__gs.IN&&hypot(q.door.x-__gs.FX,q.door.z-__gs.FZ)<140;if(q.dm.visible)q.dm.position.set(q.door.x,groundH(q.door.x,q.door.z)+.05,q.door.z);}
  {const q=SITES.find(z=>z.door.deck);if(q){const inDeck=__gs.IN&&__gs.IN.door&&__gs.IN.door.id==='cn';q.dm.visible=!!inDeck;if(inDeck)q.dm.position.set(q.door.x,__gs.IN.floorY+.05,q.door.z);}}
  beamMat.opacity=.25+.12*sin(performance.now()/300);doorMat.opacity=.6+.25*sin(performance.now()/350);
  // hints
  G.chuteHint='';G.chuteDoor='';
  if(CH_.mode==='ledge'){const L=CH_.site.ledge;G.chuteHint=`${Math.round(L.y)} m up · target: ${CH_.site.target} · Space to jump · A/D to turn · E to go back down`;}
  else if(up){const agl=player.y-surf(player.x,player.z),site=CH_.site;let tgt='';
    if(site){const dx=site.tg.x-player.x,dz=site.tg.z-player.z,d=hypot(dx,dz),rel=wrap(atan2(dx,dz)-s.th);
      tgt=` · target ${Math.round(d)} m ${d<15?'below':abs(rel)<.4?'ahead':abs(rel)>2.7?'behind':rel>0?'to your left':'to your right'}`;}
    if(s.mode==='free')G.chuteHint=(CH.pullNow(s,agl)?'PULL! ':'')+`FREEFALL · ${Math.round(agl)} m${tgt} · Space to pull your chute · W track · A/D turn`;
    else if(s.mode==='opening')G.chuteHint=`Canopy opening… ${Math.round(agl)} m${tgt}`;
    else G.chuteHint=`${Math.round(agl)} m${tgt} · W dive · S brake · A/D steer`;}
  else{const q=atDoor();if(q){const best=SAVE.chutes[q.id];G.chuteDoor=q.edgewalk?`Press E to step out onto the EdgeWalk and BASE jump`+(best?` (best: ${best})`:''):`Press E to take the service elevator to the roof of ${q.name} (${Math.round(q.ledge.y)} m)`+(best?` · best: ${best}`:'');}}}

// --- map pins and 100%
const chutePins=()=>SITES.map(s=>{const b=SAVE.chutes[s.id],r=b&&CH.RANKS.find(q=>q.id===b);
  return{n:'🪂 '+s.name+(r?' · '+r.name.toLowerCase():''),at:s.door.deck?DOOR.cn.at:[s.door.x,s.door.z],area:'BASE jumps',css:'#5fd0ff'};});
const chuteTotals=()=>CH.totals(SAVE.chutes,SITES.map(s=>s.id));

if(TEST){window.__chute=()=>({sites:SITES.map(s=>({id:s.id,ledge:[s.ledge.x|0,s.ledge.z|0,+s.ledge.y.toFixed(1)],door:[s.door.x|0,s.door.z|0],tg:[s.tg.x|0,s.tg.z|0],tgd:hypot(s.tg.x-s.at[0],s.tg.z-s.at[1])|0,wallAtLedge:wall(s.ledge.x,s.ledge.y+.9,s.ledge.z)})),
    mode:CH_.mode,s:CH_.s&&{m:CH_.s.mode,vy:+CH_.s.vy.toFixed(1),h:+hypot(CH_.s.vx,CH_.s.vz).toFixed(1)},p:[player.x|0,+player.y.toFixed(1),player.z|0],hp:G.hp|0,best:SAVE.chutes,cash:G.cash,hint:G.chuteHint||G.chuteDoor});
  window.__chuteUp=id=>{const s=SITES.find(q=>q.id===id);if(!s)return 'no site';CH_.mode=null;goUp(s);return s.name;};
  window.__chuteJump=()=>{if(CH_.mode!=='ledge')return 'not on a ledge';jumpOff();return CH_.mode;};
  window.__chutePull=()=>CH_.s&&CH.deploy(CH_.s);
  // steer straight at the target under the canopy (for tests)
  window.__chuteAim=()=>{const s=CH_.s,site=CH_.site;if(!s||!site)return;s.th=atan2(site.tg.x-player.x,site.tg.z-player.z);};}

export { bailOut, chutePins, chuteStep, chuteTotals, syncChute };
