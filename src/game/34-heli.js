// Six City — helicopters. One of the game's modules; they load in numbered order (src/game/index.js).
import './33-custody.js';
import * as THREE from 'three';
import * as HL from '../heli.js';
import { __gs, __late, later } from './shared.js';
import { $, MAP, PI, TEST, abs, camera, clamp, cos, floor, groundH, hypot, max, min, rnd, scene, sin } from './01-core.js';
import { night } from './02-sky.js';
import { HK, SH, hkey, inPoly, onIsland, onWater, solidAt, walkable } from './04-world.js';
import { curbSpot } from './05-landmarks.js';
import { cars } from './06-cars.js';
import { emit, peds } from './07-people.js';
import { G, K, flash, player } from './08-input.js';
import { HELI, addHeat, crime, hitHeli } from './10-police.js';
import { SAVE } from './11-missions.js';
import { spiral } from './19-harbour.js';
later({HELIS:()=>HELIS,HPADS:()=>PADS,boardHeli:()=>boardHeli,flyHeli:()=>flyHeli,heliFlying:()=>heliFlying,heliPins:()=>heliPins,heliTotals:()=>heliTotals,
  leaveHeli:()=>leaveHeli,nearHeli:()=>nearHeli,placeHeli:()=>placeHeli,stepHelis:()=>stepHelis,syncHelis:()=>syncHelis});

/* ============================== helicopters ==============================
   The flight model, landing rules and helipads are in src/heli.js (unit-tested). Sightseeing helicopters wait at
   Billy Bishop Airport and Ornge air ambulances on the real hospital pads: SickKids and St. Michael's up on the roof
   (walk up to the front door and press F to take the stairs), Sunnybrook at street level. Take one (F) and it's
   theft: the police notice. Space climbs, Shift sinks, W/S fly forward and back, A/D turn. Land on any roof or
   street; get out on a roof and you take the stairs down. Touch down too hard and it's damaged, hit a tower at speed
   or come down in the lake and it's gone. Flying with stars brings the police chopper up after you sooner. */
if(!Array.isArray(SAVE.heliPads))SAVE.heliPads=[];
if(!SAVE.stats)SAVE.stats={};
const WATER_Y=-.9,stat=(k,v)=>{SAVE.stats[k]=(SAVE.stats[k]||0)+v;};

// --- what's under you: the street, an island or the top of a building
function surfAt(x,z){let h=groundH(x,z);const L=SH.get(hkey(floor(x/HK),floor(z/HK)));
  if(L)for(const o of L){if(o.c||o.h<=h||x<o.x0||x>o.x1||z<o.z0||z>o.z1)continue;if(inPoly(x,z,o.p))h=o.h;}return h;}
const onRoof=(x,z,y)=>y>groundH(x,z)+HL.AIRBORNE;

// --- the pads, from real coordinates
const geoXZ=(lat,lon)=>{const F=MAP.frame,KX=111320*cos(F.lat0*PI/180),KY=110540,r=F.rotDeg*PI/180,c=cos(r),s=sin(r),x=(lon-F.lon0)*KX,z=-(lat-F.lat0)*KY;return[x*c-z*s,x*s+z*c];};
const ring=(x,z,r,f)=>{for(let k=0;k<8;k++){const a=k/8*2*PI;if(!f(x+cos(a)*r,z+sin(a)*r))return false;}return true;};
function roofSpot(x,z){let y=0;const s=spiral(x,z,(px,pz)=>{const h=surfAt(px,pz);if(h<12)return false;
  if(!ring(px,pz,6.5,(qx,qz)=>abs(surfAt(qx,qz)-h)<.6))return false;y=h;return true;},70,2);return s?{x:s.x,z:s.z,y}:null;}
const groundOK=(x,z)=>(walkable(x,z)||onIsland(x,z))&&!onWater(x,z)&&!solidAt(x,1,z)&&ring(x,z,9,(qx,qz)=>!solidAt(qx,1,qz)&&!onWater(qx,qz));
function groundSpot(x,z,avoid){const s=spiral(x,z,(px,pz)=>groundOK(px,pz)&&!(avoid||[]).some(a=>hypot(a.x-px,a.z-pz)<24),220,3);return s?{x:s.x,z:s.z,y:groundH(s.x,s.z)}:null;}
const padTex=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=256;const g=cv.getContext('2d');
  g.fillStyle='#3a3d42';g.beginPath();g.arc(128,128,126,0,7);g.fill();g.strokeStyle='#f2c230';g.lineWidth=12;g.beginPath();g.arc(128,128,104,0,7);g.stroke();
  g.fillStyle='#f4f4f0';g.fillRect(78,64,24,128);g.fillRect(154,64,24,128);g.fillRect(78,116,100,24);const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t;})();
const padMat=new THREE.MeshStandardMaterial({map:padTex,roughness:.9,transparent:true,polygonOffset:true,polygonOffsetFactor:-2});
const lampMat=new THREE.MeshBasicMaterial({color:0x332600});
function padMesh(x,y,z){const m=new THREE.Mesh(new THREE.CircleGeometry(8,40).rotateX(-PI/2),padMat);m.position.set(x,y+.04,z);m.receiveShadow=true;scene.add(m);
  const L=new THREE.InstancedMesh(new THREE.SphereGeometry(.16,6,4),lampMat,10);for(let k=0;k<10;k++){const a=k/10*2*PI,mm=new THREE.Matrix4().makeTranslation(x+cos(a)*8.3,y+.12,z+sin(a)*8.3);L.setMatrixAt(k,mm);}scene.add(L);}
const PADS=[];
for(const p of HL.PADS){const[gx,gz]=geoXZ(p.lat,p.lon),slots=[];
  if(p.kind==='roof'){const s=roofSpot(gx,gz);if(s)slots.push(s);}
  else for(let k=0;k<p.n;k++){const s=groundSpot(slots[0]?slots[0].x:gx,slots[0]?slots[0].z:gz,slots);if(s)slots.push(s);}
  if(!slots.length)continue;const s0=slots[0],door=p.kind==='roof'?curbSpot(s0.x,s0.z,'walk'):null;
  if(p.kind==='roof'&&(!door||hypot(door.x-s0.x,door.z-s0.z)>120))continue;
  for(const s of slots)padMesh(s.x,s.y,s.z);
  PADS.push({...p,x:s0.x,z:s0.z,y:s0.y,slots,door});}

// --- the helicopters: a rounded cabin, a tail boom and fin, skids, a main and a tail rotor
const HELIS=[];
function heliMesh(T){const g=new THREE.Group(),inner=new THREE.Group(),std=(c,r=.45,m=.3)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});
  const body=std(T.body),stripe=std(T.stripe,.5,.1),glass=std(0x0c1420,.08,.6),dark=std(0x16181c,.6,.4),mats=[body,stripe];
  const add=(geo,m,x,y,z,par)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=true;(par||inner).add(o);return o;};
  add(new THREE.SphereGeometry(1,24,16).scale(1.15,1.05,2.1),body,0,0,.2);
  add(new THREE.SphereGeometry(1,20,14).scale(.95,.78,1.15),glass,0,.12,1.25);
  add(new THREE.BoxGeometry(2.34,.24,3.1),stripe,0,-.25,.1);
  add(new THREE.CylinderGeometry(.16,.36,5,10).rotateX(PI/2),body,0,.3,-3.7);
  add(new THREE.BoxGeometry(.1,1.4,.85),stripe,0,.9,-6);add(new THREE.BoxGeometry(1.8,.07,.5),body,0,.32,-5.3);
  for(const sd of[1,-1]){add(new THREE.CylinderGeometry(.06,.06,3.9,8).rotateX(PI/2),dark,sd*.95,-1.38,.25);for(const zz of[-.8,1])add(new THREE.BoxGeometry(.06,.55,.07),dark,sd*.85,-1.1,zz);}
  add(new THREE.CylinderGeometry(.13,.13,.42,10),dark,0,1.15,.1);
  const rotor=new THREE.Group(),tail=new THREE.Group();
  for(const r of[0,PI/2])add(new THREE.BoxGeometry(10.5,.04,.3).rotateY(r),dark,0,0,0,rotor);rotor.position.set(0,1.38,.1);inner.add(rotor);
  for(const r of[0,PI/2])add(new THREE.BoxGeometry(.04,1.5,.13).rotateX(r),dark,0,0,0,tail);tail.position.set(.14,.9,-6);inner.add(tail);
  const nav=(c,x)=>add(new THREE.SphereGeometry(.07,8,6),new THREE.MeshBasicMaterial({color:c}),x,-.15,.3);nav(0xff2030,-1.18);nav(0x20ff60,1.18);
  const beacon=add(new THREE.SphereGeometry(.1,8,6),new THREE.MeshBasicMaterial({color:0x300000}),0,1.05,-1.4);
  const sc=T.L/10;inner.scale.setScalar(sc);inner.position.y=1.44*sc;g.add(inner);scene.add(g);return{g,rotor,tail,beacon,mats};}
function mkHeli(fleet,slot,pad){const T=HL.TYPES[fleet],m=heliMesh(T),th=rnd()*2*PI;
  const c={heli:true,T,fleet,x:slot.x,y:slot.y,z:slot.z,vx:0,vy:0,vz:0,th,w:0,rpm:0,pitch:0,roll:0,speed:0,thr:0,hp:T.hp,mode:'parked',grounded:true,dead:false,
    surf:slot.y,home:{...slot,th,pad},door:pad.door,color:new THREE.Color(T.body),...m,rot:0,seed:rnd()*9};
  HELIS.push(c);return c;}
for(const p of PADS)for(const s of p.slots)mkHeli(p.fleet,s,p);

// --- getting in and out
function doorOf(c){if(!onRoof(c.x,c.z,c.y))return null;if(!c.door||hypot(c.door.x-c.x,c.door.z-c.z)>120){const s=curbSpot(c.x,c.z,'walk');c.door=s&&hypot(s.x-c.x,s.z-c.z)<120?s:null;}return c.door;}
function nearHeli(){if(G.car||__gs.IN)return null;let best=null,bd=1e9;
  for(const c of HELIS){if(c.mode==='sunk'||!c.grounded)continue;const dr=doorOf(c),d=dr?hypot(dr.x-player.x,dr.z-player.z):hypot(c.x-player.x,c.z-player.z);
    if(d<(dr?4.5:c.T.L*.45)&&d<bd){bd=d;best={c,d,roof:!!dr};}}
  return best;}
function boardHeli(c){
  if(c.dead||c.mode==='wreck'){flash("It's wrecked",1.4);return;}
  const roof=!!doorOf(c);G.lastShore={x:player.x,z:player.z};
  const go=()=>{if(!c.stolen){c.stolen=1;addHeat(c.T.heat);}c.mode='player';G.car=c;player.hidden=true;player.x=c.x;player.z=c.z;__gs.FX=c.x;__gs.FZ=c.z;__gs.camYaw=c.th;__gs.camPitch=.34;
    if(!SAVE.stats.heliFlights)flash('Space to lift off · W/S fly · A/D turn · Shift to descend',4);else flash(c.T.name.toUpperCase(),1.6);};
  if(!roof){go();return;}
  G.busy=true;$('fade').style.opacity=1;setTimeout(()=>{go();__late.camT.set(c.x,c.y+1.6,c.z);$('fade').style.opacity=0;G.busy=false;},600);}
function leaveHeli(){const c=G.car;
  if(!c.grounded){if(!__late.bailOut?.(c))flash(c.dead?'Brace for impact!':'Land first to get out',1.4);return;} // in the air: bail out with a parachute (35-chute.js)
  if(hypot(c.vx,c.vz)>3){flash('Slow down to get out',1.2);return;}
  const out=(x,z,th)=>{player.x=x;player.z=z;player.y=groundH(x,z);player.vy=0;player.th=th;player.hidden=false;__gs.FX=x;__gs.FZ=z;c.mode=c.dead?'wreck':'parked';G.car=null;};
  const dr=doorOf(c);
  if(dr){G.busy=true;$('fade').style.opacity=1;setTimeout(()=>{out(dr.x,dr.z,dr.th||0);__late.camT.set(dr.x,1.6,dr.z);flash('You take the stairs down',1.8);$('fade').style.opacity=0;G.busy=false;},600);return;}
  const fx=sin(c.th),fz=cos(c.th),o=c.T.W/2+1.4;
  for(const sd of[1,-1]){const x=c.x+fz*o*sd,z=c.z-fx*o*sd;if((walkable(x,z)||onIsland(x,z))&&!solidAt(x,1,z)){out(x,z,c.th);return;}}
  const s=spiral(c.x,c.z,(x,z)=>(walkable(x,z)||onIsland(x,z))&&!solidAt(x,1,z),14,1);
  if(s){out(s.x,s.z,c.th);return;}flash('Nowhere to step out here',1.4);}

// --- damage, crashes and the lake
function damage(c,d){if(d<=0)return;if(d===Infinity){crashHeli(c);return;}
  c.hp=max(0,c.hp-d);if(c===G.car){__late.thud?.(min(.8,d*.03));G.shake=max(G.shake,min(.7,d*.025));}
  if(c.hp<=0&&!c.dead){c.dead=true;if(c===G.car)flash('ENGINE FAILURE',2);}}
function boom(x,y,z){
  for(let i=0;i<46;i++)emit(x+(rnd()-.5)*3,y+rnd(),z+(rnd()-.5)*3,(rnd()-.5)*10,2+rnd()*7,(rnd()-.5)*10,.9+rnd()*1.3,1.5+rnd(),i<18?2.4:.12,.85);
  __late.thud?.(1);__late.bang?.(1.5);G.shake=max(G.shake,hypot(__gs.FX-x,__gs.FZ-z)<50?.9:.3);crime(1.2,x,z,{loud:1});
  for(let k=1;k<peds.length;k++){const p=peds[k];if(p.hidden||p.state==='dead')continue;const dx=p.x-x,dz=p.z-z,dd=hypot(dx,dz);
    if(dd<8&&abs(p.y-y)<6){__late.killPed?.(p,dx/(dd||1),dz/(dd||1));p.vy=4;}else if(dd<40&&!p.copPed){p.state='flee';p.timer=12;}}
  for(const o of cars)if(!o.boom&&hypot(o.x-x,o.z-z)<7&&abs((o.y||0)-y)<5){o.hp-=50;if(o.hp<=0&&o!==G.car)setTimeout(()=>__late.explode?.(o),200+rnd()*400);}}
function crashHeli(c){if(c.mode==='wreck'&&c.burnt)return;
  boom(c.x,c.y+1,c.z);c.burnt=1;c.dead=true;c.hp=0;c.rpm=0;c.vx*=.2;c.vz*=.2;for(const m of c.mats)m.color.setRGB(.05,.05,.05);c.color.setRGB(.05,.05,.05);
  if(c===G.car){flash('CRASHED',2);G.hp=0;} // knocked out: you wake up at the nearest hospital (10-police.js)
  else c.mode='wreck';}
function ditch(c){c.mode='sunk';c.g.visible=false;c.vx=c.vz=c.vy=0;
  for(let i=0;i<30;i++)emit(c.x+(rnd()-.5)*4,WATER_Y+.2,c.z+(rnd()-.5)*4,(rnd()-.5)*5,2+rnd()*4,(rnd()-.5)*5,.5+rnd()*.6,1.2,.95,.4);__late.thud?.(.6);
  if(c!==G.car)return;G.busy=true;G.car=null;$('fade').style.opacity=1;
  setTimeout(()=>{const s=spiral(c.x,c.z,(x,z)=>walkable(x,z)&&!solidAt(x,1,z),900,4)||G.lastShore||{x:player.x,z:player.z};
    player.x=s.x;player.z=s.z;player.y=groundH(s.x,s.z);player.vy=0;player.hidden=false;__gs.FX=s.x;__gs.FZ=s.z;__late.camT.set(s.x,1.6,s.z);G.hp=max(10,G.hp-25);
    flash('DITCHED IN THE LAKE · you swam ashore',2.6);$('fade').style.opacity=0;G.busy=false;},900);}

// --- the hull's probe points: the cabin, nose and tail, and the rotor tips (a rotor strike on a wall counts)
function hitsWall(c,x,y,z){const fx=sin(c.th),fz=cos(c.th),L=c.T.L,R=L*.46;
  if(solidAt(x,y+.7,z)||solidAt(x+fx*L*.25,y+1,z+fz*L*.25)||solidAt(x-fx*L*.55,y+1.3,z-fz*L*.55))return true;
  for(let k=0;k<4;k++){const a=c.th+k*PI/2+.4;if(solidAt(x+sin(a)*R,y+2.4,z+cos(a)*R))return true;}return false;}

// --- one step of physics for any helicopter
function heliStep(c,dt,inp){const wasG=c.grounded,ox=c.x,oz=c.z;
  inp.agl=c.y-(c.surf??c.y);HL.fly(c,inp,dt);
  let nx=c.x+c.vx*dt,nz=c.z+c.vz*dt;
  if(hitsWall(c,nx,c.y,nz)){const sp=hypot(c.vx,c.vz);damage(c,HL.wallHit(sp));c.vx*=-.3;c.vz*=-.3;c.w*=-.3;nx=ox;nz=oz;}
  c.x=nx;c.z=nz;
  let ny=HL.ceiling(c,c.y+c.vy*dt);
  const s=surfAt(c.x,c.z),wet=s<=.5&&onWater(c.x,c.z),fl=wet?WATER_Y:s;c.surf=fl;
  if(ny<=fl){
    if(!wasG){
      if(wet){c.y=fl;ditch(c);return;}
      const t=HL.touchdown(c.vy,hypot(c.vx,c.vz));
      if(c.dead&&-c.vy>6)crashHeli(c);
      else if(t.kind==='crash')crashHeli(c);
      else{damage(c,t.dmg);if(t.kind==='hard'&&c===G.car&&c.hp>0)flash('HARD LANDING',1.4);landed(c);}}
    ny=fl;if(c.vy<0)c.vy=0;c.grounded=true;const k=Math.exp(-dt*5);c.vx*=k;c.vz*=k;
  }else if(ny>fl+.05)c.grounded=false;
  c.y=ny;c.speed=c.vx*sin(c.th)+c.vz*cos(c.th);
  if(c.dead&&!c.grounded&&G.frame%2===0)emit(c.x,c.y+2,c.z,rnd()-.5,1+rnd(),rnd()-.5,.9,1.6,.12,.7);
}
function landed(c){if(c!==G.car)return;c.door=null;
  const p=HL.padAt(PADS.flatMap(q=>q.slots.map(s=>({...s,id:q.id,name:q.name}))),c.x,c.z);
  if(p&&abs(p.y-c.y)<3&&!SAVE.heliPads.includes(p.id)){SAVE.heliPads=HL.markPad(SAVE.heliPads,p.id);const t=heliTotals();flash(`HELIPAD ${t.done}/${t.total} · ${p.name}`,2.4);__gs.saveGame?.();}}

// --- the one you're flying (28-main.js calls this instead of driving)
function flyHeli(c,dt){
  const inp={on:c.hp>0&&!G.busy,fwd:(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0),turn:(K.KeyA||K.ArrowLeft?1:0)-(K.KeyD||K.ArrowRight?1:0),
    lift:(K.Space?1:0)-(K.ShiftLeft||K.ShiftRight?1:0)};
  if(G.busy)inp.fwd=inp.turn=inp.lift=0;c.thr=inp.fwd;
  const wasG=c.grounded,px=c.x,pz=c.z;heliStep(c,dt,inp);
  if(G.car!==c)return; // ditched
  if(wasG&&!c.grounded)stat('heliFlights',1);
  if(!c.grounded)stat('heliDist',hypot(c.x-px,c.z-pz));
  // bumping into the police chopper
  c.bumpCd=(c.bumpCd||0)-dt;
  if(HELI.on&&HELI.state!=='down'&&c.bumpCd<=0){const dx=c.x-HELI.x,dy=c.y+1.5-HELI.y,dz=c.z-HELI.z,d=hypot(dx,dy,dz);
    if(d<8){c.bumpCd=1;const rv=hypot(c.vx-HELI.vx,c.vz-HELI.vz);damage(c,10+HL.wallHit(rv));hitHeli(30+rv*2,{x:HELI.x,y:HELI.y,z:HELI.z});
      const n=d||1;c.vx+=dx/n*8;c.vz+=dz/n*8;c.vy+=dy/n*4;HELI.vx-=dx/n*6;HELI.vz-=dz/n*6;}}
  // downwash: dust off the street, spray off the lake
  if(c.rpm>.5&&G.frame%3===0){const h=c.y-c.surf;if(h<14){const k=1-h/14,wet=c.surf<0;
    for(let i=0;i<2;i++){const a=rnd()*2*PI,r=2+rnd()*4;emit(c.x+cos(a)*r,c.surf+.2,c.z+sin(a)*r,cos(a)*6*k,.4+rnd(),sin(a)*6*k,.3+k*.5,.9,wet?.95:.62,.3*k);}}}
}
const heliFlying=()=>{const c=G.car;return !!(c&&c.heli&&!c.grounded&&HL.airborne(c.y,c.surf));};

// --- everyone else's: spool down, settle, and drift back to the pad once you're far away
let homeT=0;
function stepHelis(dt){
  for(const c of HELIS){if(c===G.car||c.mode==='sunk')continue;
    if(c.mode==='free'||c.mode==='parked'||c.mode==='wreck'){
      if(!c.grounded||c.rpm>0){heliStep(c,dt,{on:false});if(c.mode==='free'&&c.grounded&&c.rpm<.05)c.mode=c.dead?'wreck':'parked';}
      if(c.mode==='wreck'&&G.frame%4===0&&hypot(c.x-__gs.FX,c.z-__gs.FZ)<300)emit(c.x,c.y+1.2,c.z,(rnd()-.5)*.5,1.2+rnd(),(rnd()-.5)*.5,.8,2,.1,.55);}
    // a car driving into a parked one stops against it
    if(c.grounded)for(const o of cars){const dx=o.x-c.x,dz=o.z-c.z,d=hypot(dx,dz),R=c.T.L*.38+1.2;if(d<R&&d>.01&&abs((o.y||0)-c.y)<2){o.x=c.x+dx/d*R;o.z=c.z+dz/d*R;const vn=(o.vx*dx+o.vz*dz)/d;if(vn<0){o.vx-=dx/d*vn*1.4;o.vz-=dz/d*vn*1.4;}}}}
  if((homeT-=dt)>0)return;homeT=3;
  for(const c of HELIS){if(c===G.car)continue;const h=c.home,away=hypot(c.x-h.x,c.z-h.z)>25||c.dead||c.mode==='sunk';
    if(!away||hypot(__gs.FX-h.x,__gs.FZ-h.z)<350||hypot(__gs.FX-c.x,__gs.FZ-c.z)<350)continue;
    Object.assign(c,{x:h.x,y:h.y,z:h.z,th:h.th,vx:0,vy:0,vz:0,w:0,rpm:0,hp:c.T.hp,dead:false,burnt:0,stolen:0,mode:'parked',grounded:true,surf:h.y,door:h.pad.door});
    c.mats[0].color.set(c.T.body);c.mats[1].color.set(c.T.stripe);c.color.set(c.T.body);c.g.visible=true;}}
function placeHeli(c,x,z){const s=surfAt(x,z);Object.assign(c,{x,z,y:max(c.y,s+40),vx:0,vz:0,vy:0,w:0,grounded:false});__gs.FX=x;__gs.FZ=z;player.x=x;player.z=z;}

// --- each frame: draw them, spin the rotors, and the hints
function syncHelis(dt){
  const t=performance.now();
  for(const c of HELIS){const vis=c.mode!=='sunk'&&hypot(c.x-camera.position.x,c.z-camera.position.z)<1800;c.g.visible=vis;if(!vis)continue;
    c.g.position.set(c.x,c.y,c.z);c.g.rotation.set(c.pitch,c.th,c.roll,'YXZ');
    c.rot+=c.rpm*dt*32;c.rotor.rotation.y=c.rot;c.tail.rotation.x=c.rot*1.6;
    c.beacon.material.color.setRGB(!c.dead&&(c.rpm>.1||night>.05)&&((t/700+c.seed)%1)<.15?3:.2,0,0);}
  lampMat.color.setRGB(night>.05?2.4:.2,night>.05?1.7:.15,0);
  G.heliHint='';const c=G.car;
  if(c&&c.heli){if(c.dead&&!c.grounded)G.heliHint=c.y-c.surf>=25?'Engine failure — press F to bail out!':'Engine failure — going down!';
    else if(c.grounded&&c.rpm<HL.H.LIFT&&c.hp>0)G.heliHint='Rotor spooling up… hold Space to lift off';
    else if(c.grounded&&c.hp>0)G.heliHint=(doorOf(c)?'Press F to get out and take the stairs down':'Press F to get out')+' · Space to lift off';
    else if(c.grounded)G.heliHint='Wrecked — press F to get out';}
  else if(!G.car&&!G.ride&&!G.busy){const n=nearHeli();if(n)G.heliHint=n.c.dead?'Wrecked helicopter':n.roof?`Press F to take the stairs up to the ${n.c.T.name.toLowerCase()}`:`Press F to take the ${n.c.T.name.toLowerCase()}`;}}

// --- map pins and 100%
const heliPins=()=>PADS.map(p=>({n:'🚁 '+p.name+(SAVE.heliPads.includes(p.id)?' ✓':''),at:p.door&&p.kind==='roof'?[p.door.x,p.door.z]:[p.x,p.z],area:'Helipads',css:'#ffd23f'}));
const heliTotals=()=>({done:PADS.filter(p=>SAVE.heliPads.includes(p.id)).length,total:PADS.length});

if(TEST){window.__heli=()=>({pads:PADS.map(p=>({id:p.id,x:p.x|0,z:p.z|0,y:+p.y.toFixed(1),slots:p.slots.length,door:p.door&&[p.door.x|0,p.door.z|0]})),
    helis:HELIS.map(c=>({f:c.fleet,m:c.mode,x:c.x|0,y:+c.y.toFixed(1),z:c.z|0,hp:c.hp|0,rpm:+c.rpm.toFixed(2),g:c.grounded,v:+hypot(c.vx,c.vz).toFixed(1),vy:+c.vy.toFixed(1)})),
    car:G.car&&G.car.heli?HELIS.indexOf(G.car):-1,flying:heliFlying(),police:HELI.on?{x:HELI.x|0,y:HELI.y|0,z:HELI.z|0,s:HELI.state}:null,landed:SAVE.heliPads,stats:{d:SAVE.stats.heliDist|0,n:SAVE.stats.heliFlights|0}});
  window.__heliGo=i=>{const c=HELIS[i],dr=doorOf(c);player.x=dr?dr.x:c.x+3;player.z=dr?dr.z:c.z;player.hidden=false;G.car=null;boardHeli(c);return c.T.name;};}

export { HELIS, boardHeli, surfAt, flyHeli, heliFlying, heliPins, heliTotals, leaveHeli, nearHeli, placeHeli, stepHelis, syncHelis };
