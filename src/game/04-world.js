// Six City — world. One of the game's modules; they load in numbered order (src/game/index.js).
import './03-textures.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyFixes, findFixes } from '../mapfix.js';
import { __gs, __late, later } from './shared.js';
import { C3, EDGES, MAP, MAXANISO, NODES, PI, PLAY, R, REAL, REAL_SIZE, TEST, abs, camera, ceil, clamp, cos, cv, floor, hypot, lerp, max, min, mkRng, realGround, realTex, realWall, round, rr, scene, sin, sqrt, stage } from './01-core.js';
import { night } from './02-sky.js';
import { FVAR, SHOPS, SHOPV, facadeSets, noiseTexture, normalFromHeight, paverTexture, shopTextures, speckle, strH, tex, waterNormal } from './03-textures.js';
later({onIsland:()=>onIsland}); // for earlier modules, read when called

/* ============================== world (built from OpenStreetMap data) ============================== */
const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_e=new THREE.Euler(),_v=new THREE.Vector3(),_s=new THREE.Vector3(),ONE=new THREE.Vector3(1,1,1),YAX=new THREE.Vector3(0,1,0),XAX=new THREE.Vector3(1,0,0);
const WHITE=C3(1,1,1),UP=[0,1,0];
const _mp=new THREE.Vector3(),_mq=new THREE.Quaternion(),_ms=new THREE.Vector3(); // scratch: mat4 runs ~a million times at load
const mat4=(x,y,z,ry,sx,sy,sz)=>new THREE.Matrix4().compose(_mp.set(x,y,z),_mq.setFromAxisAngle(YAX,ry||0),_ms.set(sx||1,sy||sx||1,sz||sx||1));
// the same matrix as mat4, packed straight into 16 floats for chunkedInstanced: three's compose (Quaternion.setFromAxisAngle about Y,
// then Matrix4.compose) spelled out, so it comes out bit for bit the same, without a Matrix4, a Quaternion and a 16-number array per prop
function pm4(x,y,z,ry,sx,sy,sz){return pm4Into(new Float32Array(16),0,x,y,z,ry,sx,sy,sz);}
// the same, written into te at offset o (straight into a chunk's matrices, see packChunks)
function pm4Into(te,o,x,y,z,ry,sx,sy,sz){sx=sx||1;sy=sy||sx;sz=sz||sx;const h=(ry||0)/2,s=Math.sin(h),qx=YAX.x*s,qy=YAX.y*s,qz=YAX.z*s,qw=Math.cos(h);
  const x2=qx+qx,y2=qy+qy,z2=qz+qz,xx=qx*x2,xy=qx*y2,xz=qx*z2,yy=qy*y2,yz=qy*z2,zz=qz*z2,wx=qw*x2,wy=qw*y2,wz=qw*z2;
  te[o]=(1-(yy+zz))*sx;te[o+1]=(xy+wz)*sx;te[o+2]=(xz-wy)*sx;te[o+3]=0;te[o+4]=(xy-wz)*sy;te[o+5]=(1-(xx+zz))*sy;te[o+6]=(yz+wx)*sy;te[o+7]=0;
  te[o+8]=(xz+wy)*sz;te[o+9]=(yz-wx)*sz;te[o+10]=(1-(xx+yy))*sz;te[o+11]=0;te[o+12]=x;te[o+13]=y;te[o+14]=z;te[o+15]=1;return te;}
function instanced(geo,mat,mats,cols,shadow){
  const im=new THREE.InstancedMesh(geo,mat,max(1,mats.length));im.count=mats.length;
  mats.forEach((m,k)=>{im.setMatrixAt(k,m);if(cols)im.setColorAt(k,cols[k]);});
  im.castShadow=!!shadow;im.receiveShadow=true;im.computeBoundingSphere();scene.add(im);return im;
}
// an instanced mesh straight from packed matrices (16 floats each) and colours (3 floats each, or null)
function packedInstanced(geo,mat,mf,cf,shadow){
  const im=new THREE.InstancedMesh(geo,mat,0);im.instanceMatrix=new THREE.InstancedBufferAttribute(mf,16);im.count=mf.length/16;
  if(cf)im.instanceColor=new THREE.InstancedBufferAttribute(cf,3);
  im.castShadow=!!shadow;im.receiveShadow=true;im.computeBoundingSphere();scene.add(im);return im;
}
/* Shadow-only materials: coarse stand-ins (cars, wheels, distant people, trees) drawn into the sun's shadow map in place of the detailed
   meshes, but never in the view. three.js builds the view's draw list (skipping invisible materials) before it renders the shadow map,
   so the materials are hidden as each render starts and switched on by the first object the shadow pass visits. */
const SHADOW_MATS=[];
const shadowOnly=m=>{m.colorWrite=false;m.depthWrite=false;m.visible=false;SHADOW_MATS.push(m);return m;};
scene.onBeforeRender=()=>{for(const m of SHADOW_MATS)m.visible=false;};
{const s=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,0,0,0,0,0,0],3)),new THREE.MeshBasicMaterial());
 s.castShadow=true;s.frustumCulled=false;s.geometry.setDrawRange(0,0);s.onBeforeShadow=()=>{for(const m of SHADOW_MATS)m.visible=true;};
 s.parent=scene;scene.children.unshift(s);} // first in the scene, so the shadow pass reaches it before any stand-in
// things drawn only within a radius of the camera (rmin2: only beyond that). An entry with make and no o yet is built the first
// time it comes into range: most of the props' 27,000 chunk meshes are never near the camera in a session, so they aren't built at load
const CULL=[];
function cullTick(){const cx=camera.position.x,cz=camera.position.z;for(const q of CULL){const dx=q.x-cx,dz=q.z-cz,d2=dx*dx+dz*dz,on=d2<q.r2&&d2>=(q.rmin2||0);
  if(q.o)q.o.visible=on;else if(on){q.o=q.make();q.make=null;}}}
const CH_SIZE=300;
// items grouped into 300 m chunks, with matrices and colours packed as the meshes will hold them. Kept per items array: the same list
// often goes through several times (a tree's bark, its leaves' shadow and its bark's shadow), and the chunk meshes only read the arrays
const PACKED=new WeakMap();
function packChunks(items){let P=PACKED.get(items);if(P)return P;
  const n=items.length,gi=new Int32Array(n),groups=new Map(),list=[]; // number keys: ~1.3M items go through here at load
  for(let k=0;k<n;k++){const it=items[k],i=floor(it.x/CH_SIZE),j=floor(it.z/CH_SIZE),key=(i+32768)*65536+j+32768;let G=groups.get(key);
    if(!G){groups.set(key,G={i,j,n:0,col:!!it.c,id:list.length});list.push(G);}G.n++;gi[k]=G.id;}
  for(const G of list){G.mf=new Float32Array(G.n*16);G.cf=G.col?new Float32Array(G.n*3):null;G.n=0;}
  for(let k=0;k<n;k++){const it=items[k],G=list[gi[k]];if(it.m)G.mf.set(it.m.elements||it.m,G.n*16);else pm4Into(G.mf,G.n*16,it.x,it.y||0,it.z,it.ry,it.sx,it.sy,it.sz);if(G.cf){const c=it.c,o=G.n*3;G.cf[o]=c.r;G.cf[o+1]=c.g;G.cf[o+2]=c.b;}G.n++;}
  PACKED.set(items,list);return list;}
function chunkedInstanced(geo,mat,items,shadow,radius,rmin,init){ // items: {x,z,m,c}, m a Matrix4 or 16 floats (pm4), or instead of m the numbers pm4 takes ({x,z,y,ry,sx,sy,sz}: no matrix per item); rmin: only drawn beyond this (far level of detail); init(mesh) for each chunk
  let first=true;
  for(const G of packChunks(items)){const make=()=>{const im=packedInstanced(geo,mat,G.mf,G.cf,shadow);if(init)init(im);return im;};
    // without a radius it's always drawn; otherwise build on demand, except the first chunk, so the shader warm-up sees this material
    if(!radius){make();continue;}
    CULL.push({o:first?make():null,make,x:(G.i+.5)*CH_SIZE,z:(G.j+.5)*CH_SIZE,r2:radius*radius,rmin2:(rmin||0)**2});first=false;}
}

/* --- geometry helpers --- */
function inPoly(px,pz,p){let c=false;const n=p.length>>1;for(let i=0,j=n-1;i<n;j=i++){const ax=p[i*2],az=p[i*2+1],bx=p[j*2],bz=p[j*2+1];if((az>pz)!==(bz>pz)&&px<(bx-ax)*(pz-az)/(bz-az)+ax)c=!c;}return c;}
const flat=p=>{const a=new Float32Array(p.length*2);p.forEach((q,i)=>{a[i*2]=q[0];a[i*2+1]=q[1];});return a;};
const polyArea=p=>{let a=0;for(let i=0;i<p.length;i++){const q=p[i],r=p[(i+1)%p.length];a+=q[0]*r[1]-r[0]*q[1];}return a/2;};
const polyCen=p=>{let x=0,z=0;for(const q of p){x+=q[0];z+=q[1];}return[x/p.length,z/p.length];};
const hsh=(x,z)=>{const s=sin(x*12.9898+z*78.233)*43758.5453;return s-floor(s);};
const cumOf=p=>{const c=[0];for(let k=1;k<p.length;k++)c.push(c[k-1]+hypot(p[k][0]-p[k-1][0],p[k][1]-p[k-1][1]));return c;};
function cutLine(p,cum,a,b){
  const at=s=>{let k=1;while(k<cum.length-1&&cum[k]<s)k++;const t=(s-cum[k-1])/((cum[k]-cum[k-1])||1);return[p[k-1][0]+(p[k][0]-p[k-1][0])*t,p[k-1][1]+(p[k][1]-p[k-1][1])*t];};
  const out=[at(a)];for(let k=1;k<p.length-1;k++)if(cum[k]>a&&cum[k]<b)out.push(p[k]);out.push(at(b));return out;}
function offsetLine(p,off){ // mitred parallel polyline, positive = right of travel direction
  const n=p.length,out=[];
  for(let i=0;i<n;i++){let tx=0,tz=0;
    if(i>0){const dx=p[i][0]-p[i-1][0],dz=p[i][1]-p[i-1][1],l=hypot(dx,dz)||1;tx+=dx/l;tz+=dz/l;}
    if(i<n-1){const dx=p[i+1][0]-p[i][0],dz=p[i+1][1]-p[i][1],l=hypot(dx,dz)||1;tx+=dx/l;tz+=dz/l;}
    const tl=hypot(tx,tz)||1;tx/=tl;tz/=tl;const rx=-tz,rz=tx;let sc=1;
    if(i>0&&i<n-1){const dx=p[i+1][0]-p[i][0],dz=p[i+1][1]-p[i][1],l=hypot(dx,dz)||1;sc=1/max(.5,(-dz/l)*rx+(dx/l)*rz);}
    out.push([p[i][0]+rx*off*sc,p[i][1]+rz*off*sc]);}
  return out;}
function hull(pts){pts=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const lo=[],up=[];
  for(const p of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);}
  for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p);}
  up.pop();lo.pop();return lo.concat(up);}
function nrmOf(a,b,c,ref){ // unit normal of triangle, flipped to agree with ref
  const e1x=b[0]-a[0],e1y=b[1]-a[1],e1z=b[2]-a[2],e2x=c[0]-a[0],e2y=c[1]-a[1],e2z=c[2]-a[2];
  let x=e1y*e2z-e1z*e2y,y=e1z*e2x-e1x*e2z,z=e1x*e2y-e1y*e2x;const l=hypot(x,y,z)||1;x/=l;y/=l;z/=l;
  if(x*ref[0]+y*ref[1]+z*ref[2]<0){x=-x;y=-y;z=-z;}return[x,y,z];}
class GB{ // simple non-indexed geometry builder: writes straight into Float32Arrays that double when full (plain arrays cost a copy into typed arrays and a lot of garbage at load)
  constructor(){this.k=0;this.cap=0;this.P=this.N=this.U=this.C=null;}
  grow(){const cap=max(96,this.cap*2),k=this.k,g=(A,w)=>{const B=new Float32Array(cap*w);if(A)B.set(A.subarray(0,k*w));return B;};
    this.P=g(this.P,3);this.N=g(this.N,3);this.U=g(this.U,2);this.C=g(this.C,3);this.cap=cap;}
  tri(a,b,c,n,col,ua,ub,uc){
    const e1x=b[0]-a[0],e1y=b[1]-a[1],e1z=b[2]-a[2],e2x=c[0]-a[0],e2y=c[1]-a[1],e2z=c[2]-a[2];
    if((e1y*e2z-e1z*e2y)*n[0]+(e1z*e2x-e1x*e2z)*n[1]+(e1x*e2y-e1y*e2x)*n[2]<0){let t=b;b=c;c=t;t=ub;ub=uc;uc=t;}
    if(this.k+3>this.cap)this.grow();
    const P=this.P,N=this.N,U=this.U,C=this.C,i3=this.k*3,i2=this.k*2,nx=n[0],ny=n[1],nz=n[2],r=col.r,g=col.g,bl=col.b;
    P[i3]=a[0];P[i3+1]=a[1];P[i3+2]=a[2];P[i3+3]=b[0];P[i3+4]=b[1];P[i3+5]=b[2];P[i3+6]=c[0];P[i3+7]=c[1];P[i3+8]=c[2];
    for(let k=0;k<9;k+=3){N[i3+k]=nx;N[i3+k+1]=ny;N[i3+k+2]=nz;C[i3+k]=r;C[i3+k+1]=g;C[i3+k+2]=bl;}
    U[i2]=ua?ua[0]:0;U[i2+1]=ua?ua[1]:0;U[i2+2]=ub?ub[0]:0;U[i2+3]=ub?ub[1]:0;U[i2+4]=uc?uc[0]:0;U[i2+5]=uc?uc[1]:0;
    this.k+=3;}
  quad(a,b,c,d,n,col,ua,ub,uc,ud){this.tri(a,b,c,n,col,ua,ub,uc);this.tri(a,c,d,n,col,ua,uc,ud);}
  get empty(){return this.k===0;}
  append(o){while(this.k+o.k>this.cap)this.grow();const k=this.k,n=o.k;this.P.set(o.P.subarray(0,n*3),k*3);this.N.set(o.N.subarray(0,n*3),k*3);this.U.set(o.U.subarray(0,n*2),k*2);this.C.set(o.C.subarray(0,n*3),k*3);this.k+=n;}
  geo(){const g=new THREE.BufferGeometry(),k=this.k,A=(X,w)=>new THREE.BufferAttribute(X?X.slice(0,k*w):new Float32Array(0),w);
    g.setAttribute('position',A(this.P,3));g.setAttribute('normal',A(this.N,3));g.setAttribute('uv',A(this.U,2));g.setAttribute('color',A(this.C,3));g.computeBoundingSphere();return g;}
}
function polyInto(gb,p,y,uvs,col){ // flat polygon, facing up
  if(p.length<3)return;let faces;
  try{faces=THREE.ShapeUtils.triangulateShape(p.map(q=>new THREE.Vector2(q[0],q[1])),[]);}catch(e){return;}
  for(const f of faces){const a=p[f[0]],b=p[f[1]],c=p[f[2]];
    gb.tri([a[0],y,a[1]],[b[0],y,b[1]],[c[0],y,c[1]],UP,col||WHITE,[a[0]*uvs,a[1]*uvs],[b[0]*uvs,b[1]*uvs],[c[0]*uvs,c[1]*uvs]);}}
function stripInto(gb,p,hw,y,v0,col){ // road-like ribbon; u: 0 left .. 1 right, v: metres/12
  if(p.length<2)return;const cum=cumOf(p),L=offsetLine(p,-hw),Rr=offsetLine(p,hw);
  for(let i=0;i<p.length-1;i++){const va=(v0+cum[i])/12,vb=(v0+cum[i+1])/12;
    gb.quad([L[i][0],y,L[i][1]],[Rr[i][0],y,Rr[i][1]],[Rr[i+1][0],y,Rr[i+1][1]],[L[i+1][0],y,L[i+1][1]],UP,col||WHITE,[0,va],[1,va],[1,vb],[0,vb]);}}
// flat ground layers are drawn as decals: no depth writes, pulled toward the camera so they never flicker
function decalMat(o,layer){return new THREE.MeshStandardMaterial(Object.assign({roughness:.9,polygonOffset:true,polygonOffsetFactor:-layer,polygonOffsetUnits:-4*layer,depthWrite:false},o));}
const roadMat=m=>{m.defines.SNOW_ROAD='';return m;}; // in winter roads get slush, not a white blanket (src/game/01-core.js)
function addDecal(geo,mat,layer){const m=new THREE.Mesh(geo,mat);m.renderOrder=layer*10;m.receiveShadow=true;scene.add(m);return m;}

/* --- street graph --- */
const abbrev=n=>(n||'').replace(/\bStreet\b/,'St').replace(/\bAvenue\b/,'Ave').replace(/\bBoulevard\b/,'Blvd').replace(/\bRoad\b/,'Rd').replace(/\bDrive\b/,'Dr').replace(/\bCrescent\b/,'Cres').replace(/\bPlace\b/,'Pl').replace(/\bLane\b/,'Ln').replace(/\bSquare\b/,'Sq').replace(/\bTerrace\b/,'Terr').replace(/\bCourt\b/,'Ct').replace(/\bCircle\b/,'Cir').replace(/ East$/,' E').replace(/ West$/,' W').replace(/ North$/,' N').replace(/ South$/,' S');
const hkey=(i,j)=>i*65536+j;
const NK=100,nodeHash=new Map();
NODES.forEach((n,i)=>{n.i=i;const k=hkey(floor(n.x/NK),floor(n.z/NK));let L=nodeHash.get(k);if(!L)nodeHash.set(k,L=[]);L.push(n);});
for(const e of EDGES){
  e.cum=cumOf(e.p);e.L=e.cum[e.cum.length-1];
  const per=e.ow?e.l:max(1,e.l/2);
  e.lo=e.ow?max(0,e.l*3.3/2-1.65):max(1.65,per*3.3-1.65);if(e.lo>e.hw-1.1)e.lo=max(0,e.hw-1.7);
  e.tlo=e.ow?0:min(1.65,e.hw-1.2);e.pk=(2*e.hw-e.l*3.3)/2;e.short=abbrev(e.n);
}
for(const n of NODES){
  n.deg=n.e.length;
  n.trim=n.deg>=3?max(...n.e.map(i=>EDGES[i].hw))+1.2:0;
  n.sig=n.deg>=3&&n.e.filter(i=>/primary|secondary|tertiary|trunk/.test(EDGES[i].c)&&EDGES[i].ai).length>=2;
}
function edgePt(e,s,o){s=clamp(s,0,e.L);const c=e.cum,p=e.p;let k=1;while(k<c.length-1&&c[k]<s)k++;
  const a=p[k-1],b=p[k],l=(c[k]-c[k-1])||1,t=(s-c[k-1])/l;o.x=a[0]+(b[0]-a[0])*t;o.z=a[1]+(b[1]-a[1])*t;o.tx=(b[0]-a[0])/l;o.tz=(b[1]-a[1])/l;return o;}
const _lp={x:0,z:0,tx:0,tz:0},_lq={x:0,z:0,tx:0,tz:0};
const EK=50,EH=new Map();
EDGES.forEach((e,ei)=>{for(let k=1;k<e.p.length;k++){const a=e.p[k-1],b=e.p[k];
  for(let i=floor((min(a[0],b[0])-25)/EK);i<=floor((max(a[0],b[0])+25)/EK);i++)for(let j=floor((min(a[1],b[1])-25)/EK);j<=floor((max(a[1],b[1])+25)/EK);j++){const kk=hkey(i,j);let L=EH.get(kk);if(!L)EH.set(kk,L=[]);L.push(ei,k);}}});
function nearestEdge(x,z,maxd,only){ // only: optional edge filter
  maxd=maxd||40;const rc=max(0,ceil((maxd-25)/EK)),ci=floor(x/EK),cj=floor(z/EK);let best=null,bd=maxd;
  for(let di=-rc;di<=rc;di++)for(let dj=-rc;dj<=rc;dj++){const L=EH.get(hkey(ci+di,cj+dj));
  if(L)for(let q=0;q<L.length;q+=2){const e=EDGES[L[q]],k=L[q+1];if(only&&!only(e))continue;const a=e.p[k-1],b=e.p[k],dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz||1;
    const t=clamp(((x-a[0])*dx+(z-a[1])*dz)/l2,0,1),px=a[0]+dx*t,pz=a[1]+dz*t,d=hypot(x-px,z-pz);
    if(d<bd){bd=d;const l=sqrt(l2);best={e,s:e.cum[k-1]+t*l,d,x:px,z:pz,tx:dx/l,tz:dz/l};}}}
  return best;}
function nodesNear(x,z,r){const out=[];for(let i=floor((x-r)/NK);i<=floor((x+r)/NK);i++)for(let j=floor((z-r)/NK);j<=floor((z+r)/NK);j++){const L=nodeHash.get(hkey(i,j));if(L)for(const n of L)if(hypot(n.x-x,n.z-z)<=r)out.push(n);}return out;}

/* --- fixes to the building parts: floating parts stood on the ground, tower bases streamed with their towers, walls two parts
   share pulled apart (src/mapfix.js). tools/build-map.mjs works them out and keeps them in the map; an older map without
   them has them worked out here (~0.3 s) --- */
{const fix=MAP.fix||findFixes(MAP);applyFixes(MAP,fix);
 if(TEST)console.log('floating building parts grounded:',fix.ground.length,'· coplanar walls pulled in:',fix.inset.length/2);}

/* --- collision: building footprints + round props, in a spatial hash --- */
const HK=40,SH=new Map();
function hAdd(o,x0,z0,x1,z1){for(let i=floor(x0/HK);i<=floor(x1/HK);i++)for(let j=floor(z0/HK);j<=floor(z1/HK);j++){const k=hkey(i,j);let L=SH.get(k);if(!L)SH.set(k,L=[]);L.push(o);}}
for(const s of MAP.solids){if(!s.p)s.p=MAP.vols[s.v].p;const p=flat(s.p);let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const q of s.p){x0=min(x0,q[0]);x1=max(x1,q[0]);z0=min(z0,q[1]);z1=max(z1,q[1]);}
  hAdd({p,x0,x1,z0,z1,h:s.h},x0-3,z0-3,x1+3,z1+3);}
function addCircle(x,z,r){hAdd({c:1,x,z,r},x-r-3,z-r-3,x+r+3,z+r+3);}
function solidAt(x,y,z){const L=SH.get(hkey(floor(x/HK),floor(z/HK)));if(!L)return false;
  for(const o of L){if(o.c||y>o.h||x<o.x0||x>o.x1||z<o.z0||z>o.z1||(__gs.IN&&__gs.IN.real&&!o.ins))continue;if(inPoly(x,z,o.p))return true;}return false;}
const PO={x:0,z:0,nx:0,nz:0};
function pushOut(px,pz,r){
  const L=SH.get(hkey(floor(px/HK),floor(pz/HK)));let hit=false;
  if(L)for(const o of L){
    if(__gs.IN&&__gs.IN.real&&!o.ins)continue; // up on the CN Tower deck only the deck's own walls count
    if(o.c){const dx=px-o.x,dz=pz-o.z,rs=r+o.r,d2=dx*dx+dz*dz;if(d2<rs*rs&&d2>1e-8){const d=sqrt(d2);PO.nx=dx/d;PO.nz=dz/d;px+=PO.nx*(rs-d);pz+=PO.nz*(rs-d);hit=true;}continue;}
    if(px<o.x0-r||px>o.x1+r||pz<o.z0-r||pz>o.z1+r)continue;
    const p=o.p,n=p.length>>1;let best=1e18,bx=0,bz=0;
    for(let i=0;i<n;i++){const ax=p[i*2],az=p[i*2+1],j=(i+1)%n,dx=p[j*2]-ax,dz=p[j*2+1]-az,l2=dx*dx+dz*dz||1;
      let t=((px-ax)*dx+(pz-az)*dz)/l2;t=t<0?0:t>1?1:t;const qx=ax+dx*t,qz=az+dz*t,d2=(px-qx)*(px-qx)+(pz-qz)*(pz-qz);if(d2<best){best=d2;bx=qx;bz=qz;}}
    const ins=inPoly(px,pz,p),d=sqrt(best);if(!ins&&d>=r)continue;
    let nx=(px-bx)/(d||1),nz=(pz-bz)/(d||1);if(ins){nx=-nx;nz=-nz;}
    const pen=ins?d+r:r-d;px+=nx*pen;pz+=nz*pen;PO.nx=nx;PO.nz=nz;hit=true;
  }
  PO.x=px;PO.z=pz;return hit;
}

await stage(.38,'Mapping sidewalks');
/* --- where you can stand: land minus harbour slips, inside the play area --- */
const WR=4,WX0=PLAY.x0-40,WZ0=PLAY.z0-40,WW=ceil((PLAY.x1-PLAY.x0+80)/WR),WHh=ceil((PLAY.z1-PLAY.z0+80)/WR),WALK=new Uint8Array(WW*WHh);
// fill a polygon into a grid of R-metre cells (even-odd, cell centres). Each edge is bucketed into the rows it crosses, so a row
// only tests its own edges instead of every row testing every edge of the polygon (the land outline has thousands)
function scanFill(g,p,val,X0,Z0,R,W,H){const rows=new Map();
  for(let i=0,k=p.length-1;i<p.length;k=i++){const a=p[i],b=p[k],lo=min(a[1],b[1]),hi=max(a[1],b[1]);
    for(let j=max(0,ceil((lo-Z0)/R-.5)-1),j1=min(H-1,ceil((hi-Z0)/R-.5));j<=j1;j++){const z=Z0+(j+.5)*R; // ±1 row of slack, then the exact test
      if((a[1]>z)!==(b[1]>z)){let xs=rows.get(j);if(!xs)rows.set(j,xs=[]);xs.push(a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]));}}}
  for(const[j,xs]of rows){xs.sort((a,b)=>a-b);for(let q=0;q+1<xs.length;q+=2){const i0=max(0,ceil((xs[q]-X0)/R-.5)),i1=min(W-1,floor((xs[q+1]-X0)/R-.5));for(let i=i0;i<=i1;i++)g[j*W+i]=val;}}}
function rasterPoly(p,val){scanFill(WALK,p,val,WX0,WZ0,WR,WW,WHh);}
rasterPoly(MAP.land,1);for(const p of MAP.landExtra||[])rasterPoly(p,1);
/* --- the harbour: a 4 m grid over the lake, islands (walkable) and mainland (with the slips cut out later), for boats --- */
const LK={x0:-3000,z0:700,x1:3100,z1:4400,R:4};LK.W=ceil((LK.x1-LK.x0)/LK.R);LK.H=ceil((LK.z1-LK.z0)/LK.R);
const ISLE=new Uint8Array(LK.W*LK.H),LAND=new Uint8Array(LK.W*LK.H);
function lkRaster(g,p,val){scanFill(g,p,val,LK.x0,LK.z0,LK.R,LK.W,LK.H);}
for(const p of MAP.islands)lkRaster(ISLE,p,1);lkRaster(LAND,MAP.land,1);for(const p of MAP.landExtra||[])lkRaster(LAND,p,1);__gs.ISLE_ON=true;
const lkI=(x,z)=>x<LK.x0||x>=LK.x1||z<LK.z0||z>=LK.z1?-1:floor((z-LK.z0)/LK.R)*LK.W+floor((x-LK.x0)/LK.R);
function onIsland(x,z){const i=lkI(x,z);return i>=0&&ISLE[i]===1;}
function onWater(x,z){if(x<LK.x0+30||x>LK.x1-30||z>LK.z1-30)return false;const i=lkI(x,z);return i>=0&&!ISLE[i]&&!LAND[i];}
const ZONES=MAP.zones||[{id:'downtown',name:'Downtown',...PLAY}];
const zoneAt=(x,z,m=0)=>ZONES.find(Z=>x>Z.x0-m&&x<Z.x1+m&&z>Z.z0-m&&z<Z.z1+m);
function walkable(x,z){if(__gs.IN)return __late.inWalk(x,z); // inside a building: its own floor plan
  if(z>1560&&onIsland(x,z))return true;
  if(x<PLAY.x0||x>PLAY.x1||z<PLAY.z0||z>PLAY.z1)return false;const i=floor((x-WX0)/WR),j=floor((z-WZ0)/WR);return WALK[j*WW+i]===1;}
const BASINS=MAP.basins.filter(b=>{const c=polyCen(b);return walkable(c[0],c[1]);});
for(const b of BASINS){rasterPoly(b,0);lkRaster(LAND,b,0);lkRaster(ISLE,b,0);} // slips and the island lagoons are water

/* --- ground, lake, islands --- */
const PV=REAL?{map:realTex('concrete_pavement',3/REAL_SIZE.concrete_pavement),nrm:realTex('concrete_pavement',3/REAL_SIZE.concrete_pavement,'nor')}:paverTexture();PV.map.repeat.set(REAL?3/1.8:1,REAL?3/1.8:1);PV.nrm.repeat.copy(PV.map.repeat);
// Water: one wave normal map read four times in world space, at 6.5 to 140 m, each turned and drifting its own way, so the lake has no
// visible tile (one 57 m tile repeated was a blue grid to the horizon from the air). Waves too small to resolve at a pixel fade out and
// become roughness instead (lost), so far water turns to a soft sheen rather than sparkle. It reflects like water, not metal: untinted,
// faint looking down and a mirror toward the horizon (the sky, the sunset, a glitter path under the sun), over a dark green-blue body.
// Every clone (harbour slips, fountains, pools) gets the same shader. WT is its clock (src/game/28-main.js)
const WT={value:0};
function waterFX(m){m.onBeforeCompile=sh=>{sh.uniforms.uWT=WT;
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float uWT;').replace('#include <normal_fragment_maps>',`#ifdef USE_FOG
{vec2 p=vFogW.xz,s=vec2(0.);float lost=0.;
#define WL(L,a,v,amp) {vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p/L+v*uWT;vec2 f=fwidth(q);float k=smoothstep(.012,.09,max(f.x,f.y));s+=(texture2D(normalMap,q).xy*2.-1.)*amp*(1.-k);lost+=amp*k;}
 WL(140.,0.,vec2(.0016,.0011),.5) WL(57.,1.1,vec2(-.0021,.0035),.42) WL(19.,2.3,vec2(.006,-.004),.32) WL(6.5,4.,vec2(-.012,-.009),.22)
 // seen at a low angle the steep faces hide behind the crests: flatten the slopes as the view gets shallower. And no wave reflects
 // below the horizon: the sky map's underside is dark ground, which showed as dark blobs ringed by the horizon band, where a real
 // wave would show more water out toward the horizon
 vec3 V=normalize(cameraPosition-vFogW);s*=mix(.3,1.,smoothstep(.03,.3,V.y));
 vec3 wn=normalize(vec3(s.x*normalScale.x,1.,s.y*normalScale.y)),rf=reflect(-V,wn);
 if(rf.y<.04){rf.y=.04;wn=normalize(V+normalize(rf));}
 normal=normalize((viewMatrix*vec4(wn,0.)).xyz);
 roughnessFactor=clamp(roughnessFactor+lost*.075,.045,.22);}
#else
#include <normal_fragment_maps>
#endif`);};return m;}
// the wave normal map: 48 waves in every direction (a little stronger along the wind), amplitude falling with frequency as real wind
// waves do, so no lattice shows when the layers are seen from far off. Its own random numbers: the game's seeded stream is untouched
const WAVES=(()=>{const S=256,d=new Uint8Array(S*S*4),W=[];let st=90210;const rn=()=>((st=Math.imul(st^(st>>>15),2246822519)+1013904223|0)>>>0)/4294967296;
  while(W.length<48){const fx=Math.round((rn()*2-1)*18),fy=Math.round((rn()*2-1)*18),k=Math.hypot(fx,fy);if(k<2||k>18)continue;
    const along=Math.abs(fx*.8+fy*.6)/k;W.push([fx,fy,(.5+.5*along)*Math.pow(k,-1.5)*(.6+.8*rn()),rn()*6.2832]);}
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){let dx=0,dy=0;for(const[fx,fy,am,ph]of W){const q=Math.cos(6.2832*(fx*x+fy*y)/S+ph)*am*6.2832;dx+=q*fx;dy+=q*fy;}
    dx*=.08;dy*=.08;const l=Math.hypot(dx,dy,1),i=(y*S+x)*4;d[i]=(-dx/l*.5+.5)*255;d[i+1]=(-dy/l*.5+.5)*255;d[i+2]=(1/l*.5+.5)*255;d[i+3]=255;}
  const t=new THREE.DataTexture(d,S,S);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=MAXANISO;t.needsUpdate=true;return t;})();
waterNormal(); // still made, unused: it draws from the seeded random stream, and everything placed after it must stay where it is
const waterMat=waterFX(new THREE.MeshStandardMaterial({color:0x0b2c34,roughness:.05,metalness:0,normalMap:WAVES,normalScale:new THREE.Vector2(.45,.45)}));
waterMat.clone=function(){return waterFX(THREE.MeshStandardMaterial.prototype.clone.call(this));};
// the lake is one plane under the whole city: drawn after the rest of the opaque scene, the depth test skips it wherever ground,
// streets or buildings already cover it, instead of running the wave shader there and painting over it
{const m=new THREE.Mesh(new THREE.PlaneGeometry(24000,24000).rotateX(-PI/2),waterMat);m.position.y=-.9;m.renderOrder=1;scene.add(m);}
// open ground is lawn; the dense cores (Financial District to the Annex, Yonge & Eglinton, North York Centre) are paved
const PAVED=[[-1250,-2350,1250,1400],[350,-6450,850,-5850],[1050,-13300,1800,-12100]];
let landMat=null;
{ // seawall along the shoreline
  const gb=new GB(),p=MAP.land,sgn=polyArea(p)>0?1:-1,col=C3(.55,.54,.5),S0=MAP.scene;
  for(let i=0;i<p.length;i++){const a=p[i],c=p[(i+1)%p.length];if(a[1]<=S0.z0+1&&c[1]<=S0.z0+1)continue;if(abs(a[0]-c[0])<.01&&(abs(a[0]-S0.x0)<1||abs(a[0]-S0.x1)<1))continue;
    const dx=c[0]-a[0],dz=c[1]-a[1],L=hypot(dx,dz)||1,n=[sgn*dz/L,0,-sgn*dx/L];gb.quad([a[0],-1.8,a[1]],[c[0],-1.8,c[1]],[c[0],.02,c[1]],[a[0],.02,a[1]],n,col);}
  const m=new THREE.Mesh(gb.geo(),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9}));scene.add(m);}
// grass: blades, clover, dry patches and worn soil, 8 m tile (the big parks are further broken up by a low-frequency patch map)
const grassTex=(()=>{const S=512,c=cv(S),g=c.getContext('2d');/*lawn*/g.fillStyle='#4f6e33';g.fillRect(0,0,S,S);
  for(let k=0;k<40;k++){const x=R()*S,y=R()*S,r=rr(30,140),gr=g.createRadialGradient(x,y,0,x,y,r),dry=R()<.4;gr.addColorStop(0,dry?'rgba(140,130,70,.28)':'rgba(40,70,25,.3)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;for(const dx of[-S,0,S])for(const dy of[-S,0,S]){g.save();g.translate(dx,dy);g.fillRect(x-r,y-r,2*r,2*r);g.restore();}}
  for(let k=0;k<52000;k++){const v=R(),x=R()*S,y=R()*S;g.strokeStyle=`rgba(${60+v*70|0},${90+v*70|0},${35+v*35|0},${.35+R()*.4})`;g.lineWidth=1;g.beginPath();g.moveTo(x,y);g.lineTo(x+rr(-1.5,1.5),y-rr(2,5));g.stroke();}
  for(let k=0;k<500;k++){g.fillStyle=R()<.5?'rgba(235,235,215,.5)':'rgba(240,220,90,.45)';g.fillRect(R()*S,R()*S,1.6,1.6);}
  return tex(c,true,1);})(),grassMat=realGround(decalMat({map:grassTex,vertexColors:true,roughness:.95},1),'leafy_grass',.85,false,true);
{const gb=new GB();polyInto(gb,MAP.land,0,1/8);for(const p of MAP.landExtra||[])polyInto(gb,p,0,1/8);
  landMat=new THREE.MeshStandardMaterial({map:grassTex,roughness:.95,color:0xe6ecdc});
  landMat.onBeforeCompile=sh=>{sh.uniforms.pav={value:PV.map};sh.uniforms.rects={value:PAVED.map(r=>new THREE.Vector4(...r))};
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vWp;').replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xz;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
varying vec2 vWp;uniform sampler2D pav;uniform vec4 rects[3];
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}`)
      .replace('#include <map_fragment>',`float pv=0.,dm=1e9;for(int k=0;k<3;k++){vec4 r=rects[k];vec2 d=max(r.xy-vWp,vWp-r.zw);dm=min(dm,max(d.x,d.y));}if(dm<90.)pv=1.-smoothstep(-40.,40.,dm+(vn(vWp/55.)-.5)*90.);
vec4 gC=texture2D(map,vMapUv);vec4 pC=texture2D(pav,vWp/${REAL?'1.8':'4.'})*vec4(1.05,1.03,1.,1.)*1.25;diffuseColor*=mix(gC,pC,pv);`);};
  realGround(landMat,'leafy_grass',.85,false,true);const m=new THREE.Mesh(gb.geo(),landMat);m.receiveShadow=true;scene.add(m);}
// sidewalks along every street: wide paving on main streets, a grass boulevard between kerb and walk on residential ones
{const tiles=new Map(),T=600,gbAt=p=>{const i=floor(p[0][0]/T),j=floor(p[0][1]/T),k=i+','+j;let g=tiles.get(k);if(!g)tiles.set(k,g={gb:new GB(),x:(i+.5)*T,z:(j+.5)*T});return g.gb;},col=C3(1,1,1);const walk=(p,hw,res)=>{const gb=gbAt(p);const off=res?hw+1.4:hw+.05,w=res?1.7:max(2.8,min(4.5,hw*.45+1.5));
    for(const sd of[1,-1]){const q=offsetLine(p,sd*(off+w/2)),L=offsetLine(p,sd*off),Rr=offsetLine(p,sd*(off+w)),cum=cumOf(q);
      for(let i=0;i<q.length-1;i++){const va=cum[i]/3,vb=cum[i+1]/3,ua=0,ub=w/3;gb.quad([L[i][0],0,L[i][1]],[Rr[i][0],0,Rr[i][1]],[Rr[i+1][0],0,Rr[i+1][1]],[L[i+1][0],0,L[i+1][1]],UP,col,[ua,va],[ub,va],[ub,vb],[ua,vb]);}}};
  for(const e of EDGES){if(/^motorway|_link$/.test(e.c))continue;walk(e.p,e.hw,/^(residential|unclassified|living_street)$/.test(e.c));}
  for(const r of MAP.sceneRoads)if(r.hw<8)walk(r.p,r.hw,r.l<=2);
  const wm=decalMat({map:PV.map,normalMap:PV.nrm,color:0xe8e5de,roughness:.8},1.2);if(REAL)wm.color.setScalar(1.45);for(const t of tiles.values()){const m=addDecal(t.gb.geo(),wm,1.2);CULL.push({o:m,x:t.x,z:t.z,r2:1300*1300});}}
{const gb=new GB(),sand=new GB(),S=C3(.86,.78,.6);
  for(const p of MAP.islands){polyInto(gb,p,.45,1/8,C3(.95,1,.9));const sg=polyArea(p)>0?1:-1;
    for(let i=0;i<p.length;i++){const a=p[i],c=p[(i+1)%p.length],dx=c[0]-a[0],dz=c[1]-a[1],L=hypot(dx,dz)||1;sand.quad([a[0],-1.4,a[1]],[c[0],-1.4,c[1]],[c[0],.46,c[1]],[a[0],.46,a[1]],[sg*dz/L,0,-sg*dx/L],S);}}
  scene.add(new THREE.Mesh(gb.geo(),new THREE.MeshStandardMaterial({map:grassTex,vertexColors:true,roughness:1})));
  scene.add(new THREE.Mesh(sand.geo(),new THREE.MeshStandardMaterial({vertexColors:true,roughness:1})));}
{const gb=new GB(),cols=[C3(1.05,1.05,1),C3(.95,1,.92),C3(1.1,1.18,.95)];for(const g of MAP.green)polyInto(gb,g.p,0,1/8,cols[g.k]);addDecal(gb.geo(),grassMat,1);}
{const gb=new GB();for(const p of MAP.railLand)polyInto(gb,p,0,1/4);addDecal(gb.geo(),decalMat({map:noiseTexture('#6f665b',70,140,1,[1,.95,.85])},1),1);}
{const gb=new GB();for(const z of MAP.plazas)polyInto(gb,z.p,0,1/3);addDecal(gb.geo(),decalMat({map:PV.map,normalMap:PV.nrm,color:0xf0ece4,roughness:.75},1.5),1.5);}
{const gb=new GB();for(const b of BASINS)polyInto(gb,b,0,1);const wm=waterMat.clone();Object.assign(wm,{polygonOffset:true,polygonOffsetFactor:-1.5,polygonOffsetUnits:-6,depthWrite:false});addDecal(gb.geo(),wm,1.5);}

/* --- roads --- */
// speckled asphalt: ~13k specks a texture, ~4 ms each. Drawn once per size and copied into the rest (the 23 road textures look
// alike anyway); a copy still takes the random numbers drawing it would have, so everything built after comes out the same
const ASPH=new Map();
function asphaltBase(g,W,H,dens){const key=W+'|'+H+'|'+dens,done=ASPH.get(key);
  if(done){g.drawImage(done.c,0,0);for(let i=0;i<done.draws;i++)R();return;}
  g.fillStyle='#2c2d30';g.fillRect(0,0,W,H);let n=0;
  for(let k=0;k<W*H/dens;k++){const v=24+R()*48|0;g.fillStyle=`rgba(${v},${v},${v},.3)`;g.fillRect(R()*W,R()*H,1+R()*1.5,1+R()*1.5);n+=5;}
  for(let k=0;k<8;k++){g.fillStyle=`rgba(20,20,22,${.04+R()*.08})`;g.beginPath();g.ellipse(R()*W,R()*H,10+R()*40,6+R()*24,R()*3,0,7);g.fill();n+=6;}
  const c=cv(W,H);c.getContext('2d').drawImage(g.canvas,0,0);ASPH.set(key,{c,draws:n});}
const RTX=new Map();
function roadTex(ow,lanes,Wm){
  const key=ow+'|'+lanes+'|'+Wm;if(RTX.has(key))return RTX.get(key);
  const W=256,H=512,c=cv(W,H),g=c.getContext('2d'),px=W/Wm,py=H/12;
  asphaltBase(g,W,H,10);
  const lanesW=min(Wm,lanes*3.3),st=(Wm-lanesW)/2;
  g.fillStyle='rgba(16,16,18,.18)';for(let k=0;k<lanes;k++){const c0=(st+k*3.3+.6)*px,c1=(st+k*3.3+2.2)*px;g.fillRect(c0,0,.6*px,H);g.fillRect(c1,0,.6*px,H);}
  g.fillStyle='rgba(12,12,14,.5)';g.fillRect(0,0,.3*px,H);g.fillRect(W-.3*px,0,.3*px,H);
  const lw=max(2,.12*px),dash=x=>{g.fillStyle='rgba(236,236,230,.88)';g.fillRect(x-lw/2,0,lw,3*py);g.fillRect(x-lw/2,6*py,lw,3*py);},line=(x,col)=>{g.fillStyle=col;g.fillRect(x-lw/2,0,lw,H);};
  if(!ow&&lanes>=2){const cx=W/2;line(cx-.13*px,'#d9b23c');line(cx+.13*px,'#d9b23c');for(let k=1;k<lanes/2;k++){dash(cx-k*3.3*px);dash(cx+k*3.3*px);}}
  else for(let k=1;k<lanes;k++)dash((st+k*3.3)*px);
  const t=tex(c,true);t.wrapS=THREE.ClampToEdgeWrapping;RTX.set(key,t);return t;}
{
  const groups=new Map(),gbFor=k=>{let g=groups.get(k);if(!g)groups.set(k,g=new GB());return g;},keyOf=(ow,l,hw)=>ow+'|'+l+'|'+max(4,round(hw*2));
  for(const e of EDGES){const A=NODES[e.a],B=NODES[e.b],ta=min(A.trim,e.L*.5),tb=min(B.trim,e.L*.5);if(e.L-ta-tb<.4)continue;
    stripInto(gbFor(keyOf(e.ow,e.l,e.hw)),(ta||tb)?cutLine(e.p,e.cum,ta,e.L-tb):e.p,e.hw,0,ta);}
  for(const r of MAP.sceneRoads)stripInto(gbFor(keyOf(r.ow,r.l,r.hw)),r.p,r.hw,0,0);
  for(const [k,gb] of groups){const [ow,l,W]=k.split('|').map(Number);addDecal(gb.geo(),roadMat(realGround(decalMat({map:roadTex(ow,l,W),roughness:.88},2),'asphalt_02',.9,true)),2);}
}
const plainAsphalt=(()=>{const c=cv(256,256);asphaltBase(c.getContext('2d'),256,256,8);return tex(c,true);})();
{ // intersections
  const gb=new GB();
  for(const n of NODES){if(!n.trim)continue;const pts=[[n.x,n.z]];
    for(const i of n.e){const e=EDGES[i],s=e.a===n.i?min(n.trim,e.L):max(0,e.L-n.trim);edgePt(e,s,_lp);
      pts.push([_lp.x-_lp.tz*e.hw,_lp.z+_lp.tx*e.hw],[_lp.x+_lp.tz*e.hw,_lp.z-_lp.tx*e.hw]);}
    const h=hull(pts);for(let k=1;k<h.length-1;k++){const a=h[0],b=h[k],c=h[k+1];gb.tri([a[0],0,a[1]],[b[0],0,b[1]],[c[0],0,c[1]],UP,WHITE,[a[0]/10,a[1]/10],[b[0]/10,b[1]/10],[c[0]/10,c[1]/10]);}}
  addDecal(gb.geo(),roadMat(realGround(decalMat({map:plainAsphalt,roughness:.9},3),'asphalt_02',.9,true)),3);
}
// ground kept clear of made-up park trees: lots, playgrounds, pools, track fields
const NT=new Map(),NTK=100;
function ntAdd(p){let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const q of p){x0=min(x0,q[0]);x1=max(x1,q[0]);z0=min(z0,q[1]);z1=max(z1,q[1]);}const o={fp:flat(p),x0:x0-2,x1:x1+2,z0:z0-2,z1:z1+2};
  for(let i=floor(o.x0/NTK);i<=floor(o.x1/NTK);i++)for(let j=floor(o.z0/NTK);j<=floor(o.z1/NTK);j++){const k=i+','+j;let L=NT.get(k);if(!L)NT.set(k,L=[]);L.push(o);}}
function ntHit(x,z){for(const o of NT.get(floor(x/NTK)+','+floor(z/NTK))||[])if(x>o.x0&&x<o.x1&&z>o.z0&&z<o.z1&&inPoly(x,z,o.fp))return true;return false;}
// parking lots (OpenStreetMap): asphalt, painted stall lines where the lot is laid out, wheel stops at the head of each stall
{const tiles=new Map(),T=600,at=(x,z)=>{const i=floor(x/T),j=floor(z/T),k=i+','+j;let g=tiles.get(k);if(!g)tiles.set(k,g={a:new GB(),l:new GB(),x:(i+.5)*T,z:(j+.5)*T});return g;};
  const W=C3(.92,.92,.88),Y=C3(.9,.75,.2),SW=2.7,SD=5.4,lw=.11;
  for(const L of MAP.lots||[]){const [cx,cz]=polyCen(L.p),g=at(cx,cz);ntAdd(L.p);polyInto(g.a,L.p,0,1/10,C3(1.12,1.12,1.1));if(!L.s)continue;
    for(const [x,z,th] of L.s){const fx=sin(th),fz=cos(th),sx=fz,sz=-fx; // forward (into the aisle) and sideways
      for(const sd of[-1,1]){const ox=x+sx*sd*SW/2,oz=z+sz*sd*SW/2,a=[ox-fx*SD/2,oz-fz*SD/2],b=[ox+fx*SD/2,oz+fz*SD/2];
        g.l.quad([a[0]-sx*lw,0,a[1]-sz*lw],[a[0]+sx*lw,0,a[1]+sz*lw],[b[0]+sx*lw,0,b[1]+sz*lw],[b[0]-sx*lw,0,b[1]-sz*lw],UP,W);}
      const bx=x-fx*(SD/2-.45),bz=z-fz*(SD/2-.45);g.l.quad([bx-sx*.8-fx*.1,0,bz-sz*.8-fz*.1],[bx+sx*.8-fx*.1,0,bz+sz*.8-fz*.1],[bx+sx*.8+fx*.1,0,bz+sz*.8+fz*.1],[bx-sx*.8+fx*.1,0,bz-sz*.8+fz*.1],UP,Y);}}
  const am=roadMat(realGround(decalMat({map:plainAsphalt,vertexColors:true,roughness:.9},1.15),'asphalt_02',.9,true)),lm=decalMat({vertexColors:true,roughness:.7},1.17);
  for(const t of tiles.values()){const m=addDecal(t.a.geo(),am,1.15);CULL.push({o:m,x:t.x,z:t.z,r2:2400*2400});if(!t.l.empty){const n=addDecal(t.l.geo(),lm,1.17);CULL.push({o:n,x:t.x,z:t.z,r2:700*700});}}}
{ // zebra crosswalks + stop lines at signalised intersections
  const zc=cv(64,8),zg=zc.getContext('2d');zg.fillStyle='#f2f2ee';zg.fillRect(0,0,30,8);
  const zt=new THREE.CanvasTexture(zc);zt.wrapS=zt.wrapT=THREE.RepeatWrapping;zt.colorSpace=THREE.SRGBColorSpace;
  const gb=new GB(),o0={},o1={},W=[.2,.5];
  for(const n of NODES){if(!n.sig)continue;for(const i of n.e){const e=EDGES[i];if(e.hw<3.5||e.L<n.trim+9)continue;
    const fa=e.a===n.i,s0=fa?n.trim+.3:e.L-n.trim-.3,s1=fa?n.trim+3.3:e.L-n.trim-3.3;edgePt(e,s0,o0);edgePt(e,s1,o1);const hw=e.hw-.3,w=hw*2;
    gb.quad([o0.x-o0.tz*hw,0,o0.z+o0.tx*hw],[o0.x+o0.tz*hw,0,o0.z-o0.tx*hw],[o1.x+o1.tz*hw,0,o1.z-o1.tx*hw],[o1.x-o1.tz*hw,0,o1.z+o1.tx*hw],UP,WHITE,[0,0],[w,0],[w,1],[0,1]);
    if(!fa&&e.ow)continue;if(fa&&e.ow)continue; // one-way streets: skip the stop line on the exit side
    const sA=fa?n.trim+3.9:e.L-n.trim-3.9,sB=fa?n.trim+4.4:e.L-n.trim-4.4;edgePt(e,sA,o0);edgePt(e,sB,o1);
    const sd=fa?-1:1; // incoming lanes are right of travel toward the node
    const q=(o,f)=>[o.x-o.tz*f*sd,0,o.z+o.tx*f*sd];gb.quad(q(o0,0),q(o0,hw),q(o1,hw),q(o1,0),UP,WHITE,W,W,W,W);}}
  addDecal(gb.geo(),decalMat({map:zt,alphaTest:.5,roughness:.6},4),4);
}
{ // streetcar and railway tracks, overhead wires
  // Each track is one 2 m ribbon with its two rails painted into a texture, not two 7-8 cm strips: beyond ~50 m a strip is thinner than a
  // pixel and broke into dots that crawled as the camera moved. The texture's mipmaps fade the rails into a faint even line instead
  const wire=[],railMat=(off,hw)=>{const c=cv(128,4),g=c.getContext('2d');g.fillStyle='#55585c';for(const s of[-1,1])g.fillRect((.5+s*off/2)*128-hw*64,0,hw*128,4);
    return roadMat(decalMat({map:tex(c,true),transparent:true,metalness:.6,roughness:.45,envMapIntensity:.4},5));};
  const tgb=new GB(),rgb=new GB();
  for(const l of MAP.tram){stripInto(tgb,l,1,0,0);for(let k=1;k<l.length;k++)wire.push(l[k-1][0],5.9,l[k-1][1],l[k][0],5.9,l[k][1]);}
  for(const l of MAP.rail)stripInto(rgb,l,1,0,0);
  if(!tgb.empty)addDecal(tgb.geo(),railMat(.75,.035),5);if(!rgb.empty)addDecal(rgb.geo(),railMat(.72,.04),5);
  const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.Float32BufferAttribute(wire,3));
  scene.add(new THREE.LineSegments(wg,new THREE.LineBasicMaterial({color:0x111214,transparent:true,opacity:.75})));
}

/* --- Gardiner Expressway (elevated) --- */
{
  const deck=new GB(),top=new Map(),cols=[],C=C3(.62,.61,.58);
  for(const g of MAP.gardiner){if(!g.el||g.p.length<2)continue;const hw=max(5.2,g.l*3.5/2+.9),y=11,L=offsetLine(g.p,-hw),Rr=offsetLine(g.p,hw);
    const key=g.l+'|'+round(hw*2);let tg=top.get(key);if(!tg)top.set(key,tg=new GB());stripInto(tg,g.p,hw,y+.03,0);
    for(let i=0;i<g.p.length-1;i++){const a=L[i],b=L[i+1],c=Rr[i],d=Rr[i+1];
      deck.quad([a[0],y-1.4,a[1]],[c[0],y-1.4,c[1]],[d[0],y-1.4,d[1]],[b[0],y-1.4,b[1]],[0,-1,0],C);
      for(const [p0,p1] of[[a,b],[c,d]]){const dx=p1[0]-p0[0],dz=p1[1]-p0[1],l=hypot(dx,dz)||1,mx=(p0[0]+p1[0])/2,mz=(p0[1]+p1[1])/2,cx=(g.p[i][0]+g.p[i+1][0])/2,cz=(g.p[i][1]+g.p[i+1][1])/2;
        let n=[dz/l,0,-dx/l];if(n[0]*(mx-cx)+n[2]*(mz-cz)<0)n=[-n[0],0,-n[2]];deck.quad([p0[0],y-1.4,p0[1]],[p1[0],y-1.4,p1[1]],[p1[0],y+1.05,p1[1]],[p0[0],y+1.05,p0[1]],n,C);}}
    const cum=cumOf(g.p);for(let s=14;s<cum[cum.length-1]-5;s+=32){let k=1;while(k<cum.length-1&&cum[k]<s)k++;const t=(s-cum[k-1])/((cum[k]-cum[k-1])||1),x=g.p[k-1][0]+(g.p[k][0]-g.p[k-1][0])*t,z=g.p[k-1][1]+(g.p[k][1]-g.p[k-1][1])*t;
      cols.push(mat4(x,0,z,0,1,1,1));if(x>PLAY.x0&&x<PLAY.x1&&z>PLAY.z0&&z<PLAY.z1)addCircle(x,z,1.1);}}
  const dm=new THREE.Mesh(deck.geo(),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85}));dm.castShadow=dm.receiveShadow=true;scene.add(dm);
  for(const [k,gb] of top){const [l,W]=k.split('|').map(Number);const m=new THREE.Mesh(gb.geo(),new THREE.MeshStandardMaterial({map:roadTex(1,l,W),roughness:.88}));m.receiveShadow=true;scene.add(m);}
  instanced(new THREE.CylinderGeometry(.9,1.05,9.6,12).translate(0,4.8,0),new THREE.MeshStandardMaterial({color:0x9c9a94,roughness:.85}),cols,null,true);
}

/* --- buildings: every OpenStreetMap footprint / 3D part, extruded with its real height and roof shape --- */
const STY={GLASS:0,STONE:1,BRICK:2,CONDO:3,DARK:4,GOLD:5,SHOP:6,PLAIN:7,CN:8,AWN:9,
  ARCH:10,CRYS:11,RIB:12,CHGL:13,SHARP:14,RTH:15,TITAN:16,GALL:17,BRUT:18,ROOF:19,STAD:20}; // 10+: landmark facades (see landmarkTextures)
// texture tile size in metres [width, height] for the facade styles that carry a window texture
const FTILE={0:[48,62.4],1:[48,57.6],2:[48,52.8],3:[48,47.2],4:[48,62.4],5:[48,62.4],10:[48,67.2],11:[40,40],12:[24,24],13:[48,59.2],16:[24,24],17:[48,24],18:[48,48],19:[8,8],20:[32,40]};
const AWNPAL=[0x2f5d46,0xc9853a,0x6f9a58,0x5b1f24,0xb3261e,0x1d2b45,0x161616,0x7d1f2f,0x2f5e5e,0xd8cfb8,0x8a2b2b,0x3b6e8f];
function addAwnings(key,a,c,tx,tz,n,b,L,typeAt,nb,awnAt){ // 3D fabric awnings over the bays whose shop has one
  const g=bgb(key,STY.AWN),bw=L/nb;
  for(let j=0;j<nb;j++){if(typeAt(j)<0)continue;const ac=awnAt?awnAt(j):SHOPS[typeAt(j)].awn;if(!ac)continue;const s0=j*bw+.35,s1=(j+1)*bw-.35;if(s1-s0<2.4)continue;
    const col=new THREE.Color(ac),P=(s,o,y)=>[a[0]+tx*s+n[0]*o,b+y,a[1]+tz*s+n[2]*o],y0=3.25,y1=2.72,out=1.35,sl=[n[0]*.37,.93,n[2]*.37];
    const A=P(s0,.02,y0),B=P(s1,.02,y0),C=P(s1,out,y1),D=P(s0,out,y1),u1=(s1-s0)/.5;
    g.quad(A,B,C,D,sl,col,[0,0],[u1,0],[u1,1],[0,1]);g.quad(D,C,P(s1,out,y1-.28),P(s0,out,y1-.28),n,col,[0,0],[u1,0],[u1,.3],[0,.3]);
    g.tri(A,D,P(s0,out,y1-.28),[-tx,0,-tz],col,[0,0],[1,1],[1,.7]);g.tri(B,C,P(s1,out,y1-.28),[tx,0,tz],col,[0,0],[1,1],[1,.7]);}}
const FH=[3.9,3.6,3.3,2.95,3.9,3.9];
const TINTS=[[C3(.86,.93,.98),C3(.86,.96,.92),C3(.95,.95,.97),C3(.76,.82,.9),C3(.8,.82,.85),C3(1,.97,.92)],
  [C3(1,1,1),C3(.92,.86,.78),C3(.8,.83,.87),C3(.97,.92,.82),C3(.72,.72,.74),C3(1.08,1.02,.92)],
  [C3(1,1,1),C3(.82,.7,.62),C3(1.15,.98,.82),C3(1.45,1.28,.92),C3(1.75,1.72,1.66),C3(.72,.76,.86),C3(1.1,1.05,.95),C3(.95,.8,.75)],
  [C3(1,1,1),C3(.9,1,1.05),C3(1,1,.95),C3(.85,.92,1)],[C3(1,1,1),C3(.9,.85,.8)],[C3(1,1,1)]];
const HOUSEK=new Set(['house','semidetached_house','terrace','detached','residential_house','bungalow']);
const parseCol=s=>{if(!s)return null;const c=new THREE.Color();if(/^[0-9a-f]{6}$/.test(s))s='#'+s;if(/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(s))return c.setStyle(s);const k=s.replace(/grey/g,'gray');return THREE.Color.NAMES[k]!==undefined?c.setHex(THREE.Color.NAMES[k]).convertSRGBToLinear():null;};
// named buildings whose real materials the generic rules would get wrong: [style, wall tint, roof colour, {rs, lean}]
const COPPER=C3(.1,.24,.17),SLATE=C3(.06,.065,.07),SANDST=C3(1.02,.8,.7);
function lmStyle(v){
  const n=v.n;if(!n)return null;
  if(n==='Old City Hall')return[STY.ARCH,SANDST,v.b>=70?COPPER:C3(.09,.12,.11)];
  if(n==='Ontario Legislative Building')return[STY.ARCH,C3(1.02,.74,.66),SLATE,{rs:v.rs===4?3:v.rs}];
  if(/^(University College|Hart House|Knox College|Trinity College|Victoria College|Wycliffe College|Soldiers' Tower)$/.test(n))return[STY.ARCH,C3(.98,.95,.88),SLATE];
  if(n==='Royal Ontario Museum')return v.col==='#c0c0c0'?[STY.CRYS,C3(1.05,1.05,1.06),C3(.62,.64,.66),{lean:.1}]:[STY.ARCH,C3(1.08,.95,.8),null];
  if(n==='Art Gallery of Ontario')return v.col==='#add8e6'?[STY.GALL,WHITE,C3(.5,.6,.68)]:v.col==='#1e90ff'?[STY.TITAN,WHITE,C3(.12,.3,.62)]:[STY.STONE,C3(1.3,1.3,1.28),null];
  if(/Royal York/.test(n))return[STY.STONE,C3(1.18,1.08,.94),COPPER];
  if(/^St\.? Lawrence (Market|Hall)/.test(n))return v.col==='#4169e1'||v.col==='#ff8c00'?[STY.BRICK,null,C3(.33,.35,.37)]:null;
  if(n==='Rogers Centre')return[STY.STAD,WHITE,C3(.72,.73,.75)];
  if(n==='Toronto City Hall')return[STY.STONE,C3(1.3,1.3,1.27),C3(.42,.43,.42)];
  if(n==='Ontario Science Centre')return[STY.BRUT,C3(1.05,1.03,.98),C3(.42,.42,.4),{h:v.p.length>40?14:max(v.h,9)}]; // Moriyama's board-formed concrete
  if(n==='Robarts Library')return[STY.BRUT,C3(.98,.96,.92),C3(.4,.4,.38)];
  if(n==='Hockey Hall of Fame'||n==='Bank of Montreal (old building)')return[STY.ARCH,C3(.9,.9,.88),COPPER];
  if(n==='John Street Roundhouse')return[STY.ARCH,C3(1.1,.62,.5),C3(.25,.22,.2),{h:9}];
  if(n==='Massey Hall')return[STY.ARCH,C3(1.15,.68,.58),SLATE,{h:22,rs:0}];
  if(n==='Osgoode Hall')return[STY.ARCH,C3(1.05,1.02,.95),SLATE];
  if(n==='Maple Leaf Gardens')return[STY.BRICK,C3(1.6,1.45,1.05),C3(.5,.5,.48)];
  if(n==="Ripley's Aquarium of Canada")return[STY.PLAIN,C3(.85,.88,.9),C3(.15,.32,.55)];
  if(n==='Kiln Building'||/^Gooderham (Court|Condominiums)$|^The Cooperage$/.test(n))return[STY.ARCH,C3(1.08,.66,.52),SLATE];
  if(/church|cathedral|chapel/.test(v.k||''))return[STY.ARCH,(parseCol(v.col)||C3(.85,.8,.74)).clone().multiplyScalar(1.15),SLATE];
  return null;
}
// the Distillery District's Victorian brick industrial buildings (mostly unnamed in the data)
const distillery=(v,cx,cz)=>cx>1650&&cx<1870&&cz>655&&cz<805&&v.h<26?[STY.ARCH,C3(1.08,.64,.5).multiplyScalar(.9+hsh(cx,cz)*.2),SLATE]:null;
// OpenStreetMap colours are often pure web colours ("blue", "red"): pull them most of the way to grey so they read as glass / brick / stone
function desat(c,k){const l=c.r*.3+c.g*.59+c.b*.11;return new THREE.Color(lerp(l,c.r,1-k),lerp(l,c.g,1-k),lerp(l,c.b,1-k));}
// roughly when a building went up: its mapped start date, else by district — the old city is Victorian / Edwardian,
// south East York and Leaside interwar, Don Mills, Thorncliffe and North York postwar. 0 pre-1915 · 1 interwar · 2 postwar · 3 recent
function eraOf(v,cx,cz){if(v.yr)return v.yr<1915?0:v.yr<1946?1:v.yr<1986?2:3;
  if(cx>-2900&&cx<3050&&cz>-3150&&cz<1560)return 0;return cx>1500&&cz>-5200&&cz<-1500?1:2;}
// a 1960s-70s slab apartment block: a long thin plain box, 8 to 40 storeys, standing on the ground (newer condos sit on podiums and have busier footprints)
function slabOf(v,p,ar,cz){
  if(v.b>1||v.h<24||v.h>125||p.length>8||ar<450||ar>4500||(v.yr&&v.yr>1990)||(!v.yr&&cz>700))return false;
  const k=v.k||'yes';if(!/^(apartments|residential|dormitory|yes)$/.test(k)||(k==='yes'&&cz>-1200))return false;
  let el=0,ei=0;for(let i=0;i<p.length;i++){const l=hypot(p[(i+1)%p.length][0]-p[i][0],p[(i+1)%p.length][1]-p[i][1]);if(l>el){el=l;ei=i;}}
  const A=p[ei],B=p[(ei+1)%p.length],tx=(B[0]-A[0])/el,tz=(B[1]-A[1])/el;let u0=1e9,u1=-1e9,w0=1e9,w1=-1e9;
  for(const q of p){const u=(q[0]-A[0])*tx+(q[1]-A[1])*tz,w=(q[0]-A[0])*tz-(q[1]-A[1])*tx;u0=min(u0,u);u1=max(u1,u);w0=min(w0,w);w1=max(w1,w);}
  return(u1-u0)/max(1,w1-w0)>2.1;}
// the kind of Toronto building this is: vict / inter / post / modern houses, main-street shop rows, slab blocks, old / post / modern low-rise
function archOf(v,p,ar,cx,cz){const era=eraOf(v,cx,cz),low=v.h-v.b<25;
  if(HOUSEK.has(v.k))return['vict','inter','post','modern'][era];
  if(slabOf(v,p,ar,cz))return'slab';
  if(low&&v.sf&&v.b<.5&&era<=1)return'main';
  return low?['old','old','post','modern'][era]:'';}
// [style, wall tint, facade variant]: a variant left undefined is picked at random among the style's designs
function pickStyle(v,ar,hx,arch){
  const n=v.n||'',k=v.k||'',h=v.h;
  if(n==='CN Tower')return[STY.CN,null];
  if(v.part==='column'||ar<22||(h-v.b)<2.5)return[STY.PLAIN,null];
  const col=parseCol(v.col);
  if(/Toronto[- ]Dominion|^TD |TD Centre|TD Bank|TD North|TD South|TD West/.test(n))return[STY.DARK,null];
  if(/Royal Bank Plaza/.test(n))return[STY.GOLD,null];
  if(/Ontario Science Cent/.test(n))return[STY.STONE,C3(1.02,1,.95)]; // Moriyama's raw concrete
  if(/Aga Khan Museum|Ismaili Cent/.test(n))return[STY.STONE,C3(1.55,1.55,1.52)]; // white granite
  if(/First Canadian Place/.test(n))return[STY.STONE,C3(1.4,1.4,1.38)];
  if(/^Scotia Plaza/.test(n))return[STY.DARK,C3(3.2,1.1,1)]; // red granite with dark glass
  const old=arch==='vict'||arch==='main'||arch==='old',low=h-v.b<25,resi=/apartments|residential|hotel|dormitory/.test(k);
  const wallT=()=>{if(!col)return null;const c=desat(col,.55),l=c.r*.3+c.g*.59+c.b*.11;return c.multiplyScalar(min(2.6,.75/max(l,.08)));};
  // the mapped wall material wins over every guess
  switch(v.m){
    case'brick':return arch==='slab'?[STY.CONDO,null,3]:[STY.BRICK,wallT(),arch==='post'?3:old?(/industrial|warehouse|commercial/.test(k)?2:1):arch==='inter'?0:undefined];
    case'stone':return[STY.STONE,wallT(),old||arch==='inter'||h<30?1:0];
    case'concrete':return arch==='slab'?[STY.CONDO,wallT(),3]:[STY.STONE,wallT(),2];
    case'glass':{let t=null;if(col){const c=desat(col,.93),l=c.r*.3+c.g*.59+c.b*.11;t=c.multiplyScalar(min(2.6,.55/max(l,.08)));}
      return h>=35&&resi?[STY.CONDO,null]:[h>=35&&hx>.78?STY.DARK:STY.GLASS,t];}
    case'metal':return[STY.GLASS,wallT(),2];
    case'plaster':case'wood':return[STY.STONE,wallT()||C3(1.22,1.2,1.12),0];
  }
  if(arch==='slab')return[STY.CONDO,null,3];
  if(col){const c=desat(col,h>=35?.93:.55),l=c.r*.3+c.g*.59+c.b*.11;return[h>=35?STY.GLASS:STY.STONE,c.multiplyScalar(min(2.6,(h>=35?.55:.75)/max(l,.08)))];}
  if(arch==='vict')return[STY.BRICK,null,hx<.85?1:0];   // bay-and-gable: red brick, tall arched windows
  if(arch==='inter')return[STY.BRICK,null,hx<.8?0:1];   // 1920s-40s: plain red brick
  if(arch==='post')return HOUSEK.has(k)?[STY.BRICK,null,hx<.7?3:0]:hx<.6?[STY.BRICK,null,3]:[STY.STONE,null,2]; // buff brick, aluminium sliders, precast
  if(HOUSEK.has(k))return[STY.BRICK,null,0];
  if(arch==='main')return hx<.5?[STY.BRICK,null,1]:hx<.75?[STY.BRICK,null,hx<.62?2:0]:[STY.STONE,null,1]; // Queen / College / Danforth shop rows
  if(/university|school|college|civic|public|government|townhall|train_station|hospital|museum/.test(k))return[STY.STONE,null,old?1:undefined];
  if(arch==='old'&&!/office/.test(k))return hx<.42?[STY.BRICK,null,/industrial|warehouse|commercial/.test(k)?2:1]:hx<.6?[STY.BRICK,null,0]:hx<.8?[STY.STONE,null,1]:[STY.STONE,null,0];
  if(h>=40){if(resi||hx<.45)return[STY.CONDO,null];return[hx<.72?STY.GLASS:STY.DARK,null];}
  if(h>=18){if(/apartments|residential/.test(k))return[hx<.5?STY.CONDO:STY.STONE,null];if(/office|commercial/.test(k))return[hx<.55?STY.GLASS:STY.STONE,null];return[hx<.45?STY.BRICK:STY.STONE,null];}
  return[hx<.68?STY.BRICK:STY.STONE,null];
}
// one wall of shopfronts, 6.5 m bays; bays with a real (OpenStreetMap) shop show its window display and its name
function shopWall(key,v,i,a,c,tx,tz,nrm,b,L){const nb=max(1,round(L/6.5)),bw=L/nb,bays=new Array(nb).fill(null);
  if(v.sh)for(const s of v.sh.filter(s=>s[0]===i).sort((p,q)=>p[1]-q[1])){let j=min(nb-1,floor(s[1]*nb));for(let k=0;k<nb&&bays[j];k++)j=(j+1)%nb;if(!bays[j])bays[j]=s;}
  const span=v.sh&&v.sh.find(s=>s[0]===i&&s[5]);if(span)bays.fill(span);
  const typeAt=j=>bays[j]?bays[j][3]:-1;addAwnings(key,a,c,tx,tz,nrm,b,L,typeAt,nb,j=>{const S=bays[j];if(!S)return null;const h=strH((S[2]||'')+'awn');const base=SHOPS[S[3]].awn;if(!base&&h<.6)return null;if(h<.18)return null;return AWNPAL[floor(h*97)%AWNPAL.length];});const g=bgb(key,STY.SHOP),empty=[];
  for(let j=0;j<nb;j++){const s0=j*bw,s1=s0+bw,P=(s,y,o=0)=>[a[0]+tx*s+nrm[0]*o,b+y,a[1]+tz*s+nrm[2]*o],t=typeAt(j),u1=(t+1)/8,u0=t/8;
    if(t<0){empty.push([s0,s1]);continue;}
    {const rt=bays[j]?floor(strH(bays[j][2]||'')*SHOPV):0,v0=1-(rt+1)/SHOPV,v1=v0+SHOPH/4.4/SHOPV;g.quad(P(s0,0),P(s1,0),P(s1,SHOPH),P(s0,SHOPH),nrm,WHITE,[u1,v0],[u0,v0],[u0,v1],[u1,v1]);}
    const S=bays[j];if(!S)continue;if(!span||j===0){const r=signCell(S[2],S[4],t);let m=bw*.06,q0=s0,q1=s1;if(span){const sw=min(L*.9,9);q0=(L-sw)/2;q1=q0+sw;m=0;}const s0_=s0,s1_=s1;{const s0=q0,s1=q1;
    bgb(key,'sg'+r.pg).quad(P(s0+m,SHOPH-.96,.03),P(s1-m,SHOPH-.96,.03),P(s1-m,SHOPH-.18,.03),P(s0+m,SHOPH-.18,.03),nrm,WHITE,[r.u1,r.v0],[r.u0,r.v0],[r.u0,r.v1],[r.u1,r.v1]);}}
    (__gs.BCH.shops||(__gs.BCH.shops=[])).push({x:a[0]+tx*(s0+bw/2)+nrm[0]*1.3,z:a[1]+tz*(s0+bw/2)+nrm[2]*1.3,ax:a[0]+tx*s0,az:a[1]+tz*s0,bx:a[0]+tx*s1,bz:a[1]+tz*s1,n:S[2],k:t,sub:S[4],nx:nrm[0],nz:nrm[2]});}
  return empty;}
// shop names are painted into per-tile sign atlases: 1024x1024 pages of 2 x 16 signs
const BRAND=[[/^Tim Hortons/i,'#c8102e','#fff'],[/^Starbucks/i,'#00704a','#fff'],[/^McDonald/i,'#da291c','#ffc72c'],[/^Shoppers Drug Mart/i,'#e31837','#fff'],[/^LCBO/i,'#1c4f3a','#fff'],[/^Subway/i,'#008c15','#ffc600'],
  [/^Pizza Pizza/i,'#f26b21','#fff'],[/^Rexall/i,'#0c4da2','#fff'],[/^Second Cup/i,'#5c1f2b','#fff'],[/^A&W/i,'#f47a20','#4b2a14'],[/^Popeyes/i,'#f25c05','#fff'],[/^Metro$/i,'#d6001c','#fff'],[/^No Frills/i,'#ffe600','#d71920'],
  [/^Loblaws/i,'#d6001c','#fff'],[/^Winners/i,'#1d1d1b','#e2001a'],[/^Indigo/i,'#2b2a29','#fff'],[/^Uniqlo/i,'#e60012','#fff'],[/^lululemon/i,'#d22030','#fff'],[/^Apple/i,'#f4f4f4','#111'],[/^Dollarama/i,'#00a14b','#ffde00'],
  [/^TD|^Toronto-Dominion/i,'#00a650','#fff'],[/^RBC|^Royal Bank/i,'#005daa','#ffd200'],[/^Scotiabank/i,'#ec111a','#fff'],[/^CIBC/i,'#c41f3e','#fff'],[/^BMO|^Bank of Montreal/i,'#0079c1','#fff'],[/^Circle K|^Mac's/i,'#e4002b','#fff'],[/^7-Eleven/i,'#008163','#fff'],
  [/^Burger King/i,'#f5ebdc','#d62300'],[/^Wendy/i,'#e2203d','#fff'],[/^KFC/i,'#a3080c','#fff'],[/^Chipotle/i,'#441500','#fff'],[/^Booster Juice/i,'#f7a600','#fff'],[/^The Beer Store/i,'#00438f','#ffd200'],[/^Sobeys/i,'#00843d','#fff'],[/^FreshCo/i,'#7ab51d','#fff']];
const SIGNPAL=[['#1f3b2e','#f3e7c9'],['#f2e6cf','#7a4a1e'],['#f7f1ea','#3e6b3a'],['#121214','#e8d9b0'],['#5b1f24','#f1e4c8'],['#ffffff','#1b6b3a'],['#1a1a1c','#ffffff'],['#1f4e8c','#ffffff']];
function signCell(name,sub,kind){const S=__gs.BCH.signs||(__gs.BCH.signs=[]);let pg=S[S.length-1];if(!pg||pg.n>=32){pg={c:cv(1024,1024),n:0};S.push(pg);}
  const k=pg.n++,col=k&1,row=k>>1,x=col*512,y=row*64,g=pg.c.getContext('2d'),br=BRAND.find(q=>q[0].test(name)),hx=hsh(name.length*3.1,name.charCodeAt(0)||1),pal=SIGNPAL[kind];
  const bg=br?br[1]:hx<.5?pal[0]:['#14204a','#2b2b2b','#7a1f1f','#f4efe6','#0f4c45','#3d2b52'][floor(hx*12)%6],fg=br?br[2]:hx<.5?pal[1]:(bg==='#f4efe6'?'#222':'#fff');
  g.fillStyle=bg;g.fillRect(x+2,y+2,508,60);g.strokeStyle='rgba(0,0,0,.35)';g.lineWidth=3;g.strokeRect(x+3,y+3,506,58);g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';
  const serif=kind===1||kind===3||kind===4;let fs=sub?34:40;const font=()=>`${serif?'700':'800'} ${fs}px ${serif?'Georgia, "Times New Roman", serif':'Inter, Helvetica, Arial, sans-serif'}`;g.font=font();
  while(g.measureText(name).width>480&&fs>18){fs-=2;g.font=font();}g.fillText(name,x+256,y+(sub?25:33),488);if(sub){g.font='700 12px Inter, Arial, sans-serif';g.globalAlpha=.85;g.fillText(sub,x+256,y+51);g.globalAlpha=1;}
  return{pg:S.length-1,u0:x/1024+.002,u1:(x+512)/1024-.002,v1:1-y/1024-.002,v0:1-(y+64)/1024+.002};}
__gs.BCH=new Map();__gs.LODF=false;let SHOPH=4.4; // BCH: geometry being built (one tile / landmark at a time); LODF: building the lighter far version
function bgb(key,st){let m=__gs.BCH.get(key);if(!m)__gs.BCH.set(key,m=new Map());let g=m.get(st);if(!g)m.set(st,g=new GB());return g;}
// miter-offset a closed footprint ring: d > 0 pushes it outward (the footprints wind so that [dz,-dx] is the outward normal)
function ringOff(p,d){const n=p.length,N=[];for(let i=0;i<n;i++){const a=p[i],c=p[(i+1)%n],L=hypot(c[0]-a[0],c[1]-a[1])||1;N.push([(c[1]-a[1])/L,-(c[0]-a[0])/L]);}
  return p.map((q,i)=>{const n1=N[(i+n-1)%n],n2=N[i];let mx=n1[0]+n2[0],mz=n1[1]+n2[1];const ml=hypot(mx,mz);if(ml<1e-3)return[q[0]+n2[0]*d,q[1]+n2[1]*d];mx/=ml;mz/=ml;const k=min(3,1/max(.33,mx*n2[0]+mz*n2[1]));return[q[0]+mx*d*k,q[1]+mz*d*k];});}
// a vertical band between two rings (y0..y1), facing outward when out=true
function band(g,A,B,y0,y1,col,out){const n=A.length;for(let i=0;i<n;i++){const j=(i+1)%n,a=A[i],c=A[j],L=hypot(c[0]-a[0],c[1]-a[1]);if(L<.05)continue;const nx=(c[1]-a[1])/L,nz=-(c[0]-a[0])/L,s=out?1:-1;
  g.quad([a[0],y0,a[1]],[c[0],y0,c[1]],[(B||A)[j][0],y1,(B||A)[j][1]],[(B||A)[i][0],y1,(B||A)[i][1]],[nx*s,0,nz*s],col);}}
function capRing(g,O,I,y,col,down){const n=O.length;for(let i=0;i<n;i++){const j=(i+1)%n;g.quad([O[i][0],y,O[i][1]],[O[j][0],y,O[j][1]],[I[j][0],y,I[j][1]],[I[i][0],y,I[i][1]],down?[0,-1,0]:UP,col);}}
const CAPS=[C3(.42,.43,.45),C3(.78,.75,.7),C3(.72,.66,.58),C3(.85,.86,.86),C3(.12,.12,.13),C3(.4,.36,.28)];
// the things that make a box read as a building: parapet, cornice, base course, rooftop plant
function roofDetail(key,v,p,b,h,ar,st,tint,hx,cx,cz,shopF){
  if(p.length>48)return;const g=bgb(key,STY.PLAIN),old=st===STY.BRICK||st===STY.STONE||st===STY.ARCH,tall=h-b>40;
  const cap=(st<6?CAPS[st]:st===STY.ARCH?C3(.8,.74,.64):C3(.6,.6,.6)).clone().multiply(tint.clone().lerp(WHITE,.5)).multiplyScalar(.8);
  const wallC=st===STY.BRICK?C3(.42,.22,.16).multiply(tint):st===STY.GLASS||st===STY.DARK||st===STY.GOLD||st===STY.CONDO?C3(.26,.27,.29):cap.clone().multiplyScalar(.9);
  const pH=tall?1.2:old?.9:.8,O=ringOff(p,0),I=ringOff(p,-.25),Ot=ringOff(p,.06);
  band(g,O,null,h,h+pH,wallC,true);band(g,I,null,h,h+pH,wallC.clone().multiplyScalar(.75),false);band(g,Ot,null,h+pH,h+pH+.12,cap,true);capRing(g,Ot,I,h+pH+.12,cap);
  if(old&&h-b<45){const C=ringOff(p,.3),y0=h-.5;band(g,O,C,y0-.22,y0,cap.clone().multiplyScalar(.85),true);band(g,C,null,y0,y0+.4,cap,true);capRing(g,C,O,y0+.4,cap,false);}
  if(!shopF&&h-b>8){const B0=ringOff(p,.07);band(g,B0,null,b,b+.75,cap.clone().multiplyScalar(.55),true);capRing(g,B0,p,b+.75,cap.clone().multiplyScalar(.6));}
  // What's on the roof, by kind of building, laid out along its longest wall and kept apart and off the parapet: air-conditioning units
  // with fan grilles (some ducted), a stair / lift penthouse on mid-rises; newer condos and towers get a green roof of sedum beds or a
  // residents' patio (deck, planters, umbrellas, loungers); big low commercial roofs get skylights and some a south-facing solar array;
  // old brick gets chimneys, vent stacks, sometimes a little roof deck (Kensington) and, on some, a timber water tank
  const fp=flat(I),r=mkRng(floor(hx*1e6));
  let ei=0,el=0;for(let i=0;i<p.length;i++){const a=p[i],c=p[(i+1)%p.length],l=hypot(c[0]-a[0],c[1]-a[1]);if(l>el){el=l;ei=i;}}
  const ea=p[ei],eb=p[(ei+1)%p.length],ry=Math.atan2(-(eb[1]-ea[1]),eb[0]-ea[0]),C=cos(ry),S=sin(ry);
  const W=(u,w)=>[cx+u*C+w*S,cz-u*S+w*C];let u0=1e9,u1=-1e9,w0=1e9,w1=-1e9;
  for(const q of I){const u=(q[0]-cx)*C-(q[1]-cz)*S,w=(q[0]-cx)*S+(q[1]-cz)*C;u0=min(u0,u);u1=max(u1,u);w0=min(w0,w);w1=max(w1,w);}
  const used=[],free=(u,w,hu,hw)=>{for(const [a,b2,c,d] of used)if(abs(u-a)<hu+c+.6&&abs(w-b2)<hw+d+.6)return false;
      for(const [du,dw] of[[0,0],[-hu,-hw],[hu,-hw],[hu,hw],[-hu,hw],[0,-hw],[0,hw],[-hu,0],[hu,0]]){const q=W(u+du*1.15,w+dw*1.15);if(!inPoly(q[0],q[1],fp))return false;}return true;},
    place=(hu,hw,near)=>{for(let t=0;t<14;t++){const u=near&&t<4?(r()-.5)*2:u0+hu+r()*max(0,u1-u0-2*hu),w=near&&t<4?(r()-.5)*2:w0+hw+r()*max(0,w1-w0-2*hw);
      if(free(u,w,hu,hw)){used.push([u,w,hu,hw]);return[u,w];}}return null;},
    box=(u,w,y,du,h2,dw,col)=>{const q=W(u,w);__late.gbBox(g,q[0],y,q[1],du,h2,dw,ry,col);},
    disc=(u,w,y,rad,col,k=8)=>polyInto(g,Array.from({length:k},(_,j)=>{const a=-j/k*2*PI;return W(u+cos(a)*rad,w+sin(a)*rad);}),y,0,col);
  const steel=C3(.4,.41,.42),dark=C3(.09,.095,.1),glassC=C3(.1,.14,.18),newer=st===STY.CONDO||st===STY.GLASS||st===STY.DARK||st===STY.GOLD;
  if(h-b>14&&ar>250&&r()<.75){const pu=1.5+r()*1.3,pw=1.5+r()*1,o=place(pu,pw,true);if(o){box(o[0],o[1],h,pu*2,2.8,pw*2,cap.clone().multiplyScalar(.92));box(o[0],o[1],h+2.8,pu*2+.2,.18,pw*2+.2,cap);}}
  const kind=r(),big=ar>500&&h-b<30;
  if(newer&&h-b>10&&ar>220&&kind<.45){ // green roof: sedum beds, a gravel margin left round them
    const nb=1+floor(r()*3);for(let k=0;k<nb;k++){const hu=min(9,(u1-u0)*(.15+r()*.2)),hw=min(7,(w1-w0)*(.15+r()*.2));if(hu<1.2||hw<1.2)continue;const o=place(hu,hw);if(!o)continue;
      const gc=[C3(.2,.28,.1),C3(.28,.32,.12),C3(.3,.24,.13),C3(.16,.24,.12)][floor(r()*4)];box(o[0],o[1],h,hu*2+.3,.12,hw*2+.3,C3(.45,.44,.41));
      const nu=max(1,round(hu/1.6)),nw=max(1,round(hw/1.6)),su=hu*2/nu,sw=hw*2/nw; // laid in trays: mottled greens and reds, gaps between
      for(let i=0;i<nu;i++)for(let j=0;j<nw;j++){const m=r();box(o[0]-hu+(i+.5)*su,o[1]-hw+(j+.5)*sw,h,su-.12,.2+m*.06,sw-.12,gc.clone().lerp(m<.2?C3(.4,.16,.1):C3(.3,.4,.12),m<.2?.35:m*.25).multiplyScalar(.9+r()*.2));}}}
  else if(newer&&h-b>10&&ar>180&&kind<.75||st===STY.BRICK&&h-b<16&&ar>90&&kind<.22){ // a patio: deck, planters, umbrellas, loungers
    const hu=min(7,(u1-u0)*.3),hw=min(4.5,(w1-w0)*.3),o=hu>2&&hw>1.6?place(hu,hw):null;
    if(o){const [u,w]=o;box(u,w,h,hu*2,.16,hw*2,C3(.4,.29,.2).multiplyScalar(.85+r()*.3));
      for(const s of[-1,1])box(u,w+s*(hw-.3),h+.16,hu*2-.4,.55,.5,C3(.3,.29,.27));
      for(let k=0;k<hu/2.2;k++)disc(u-hu+1.2+k*2.2,w+hw-.3,h+.72,.22,C3(.14,.26,.1),6);
      const ucol=[C3(.85,.84,.8),C3(.15,.45,.5),C3(.65,.16,.12),C3(.2,.22,.25)][floor(r()*4)],nu=hu>4?2:1;
      for(let k=0;k<nu;k++){const uu=u+(nu>1?(k?1:-1)*hu*.45:0);box(uu,w,h+.16,.06,2.1,.06,dark);disc(uu,w,h+2.26,1.25,ucol);
        box(uu+.9,w-hw*.55,h+.16,1.8,.32,.6,C3(.78,.77,.73));}}}
  if(big&&kind>.55){ // skylights in rows
    const nr=min(4,floor((w1-w0)/7)),nc=min(6,floor((u1-u0)/6));for(let i=0;i<nr;i++)for(let j=0;j<nc;j++){if(r()<.25)continue;
      const u=u0+(j+.5)*(u1-u0)/nc,w=w0+(i+.5)*(w1-w0)/nr;if(free(u,w,1.6,.8)){used.push([u,w,1.6,.8]);box(u,w,h,3.2,.5,1.6,cap.clone().multiplyScalar(.8));box(u,w,h+.5,2.9,.06,1.3,glassC);}}}
  if(ar>300&&h-b<40&&r()<.2){ // solar: an array of panel rows tilted to the south (+z), on frames
    const t=C>=0?1:-1,rows=min(8,floor((w1-w0)*.6/2.2)),L=min(22,(u1-u0)*.6),ar0=rows>1&&L>4?place(L/2,rows*1.1):null;
    for(let i=0;ar0&&i<rows;i++){const u=ar0[0],w=ar0[1]-rows*1.1+1.1+i*2.2,y0=h+.35,y1=h+1.1,lo=w+t*.8,hi=w-t*.8,col=C3(.05,.07,.15);
      const a=W(u-L/2,lo),b2=W(u+L/2,lo),c=W(u+L/2,hi),d=W(u-L/2,hi),A=[a[0],y0,a[1]],B=[b2[0],y0,b2[1]],Cc=[c[0],y1,c[1]],D=[d[0],y1,d[1]];
      g.quad(A,B,Cc,D,nrmOf(A,B,Cc,UP),col);for(const s2 of[-.45,0,.45])box(u+s2*L,hi,h,.08,1.15,.08,steel);}}
  if(big&&r()<.6){const o=place(2.2,1.3);if(o){box(o[0],o[1],h,4.4,2.1,2.6,C3(.55,.56,.55));for(const s2 of[-1,1])disc(o[0]+s2*1.1,o[1],h+2.11,.75,dark);}} // an air handler
  let n=ar>120?min(14,1+floor(ar/200)):0; // air-conditioning: a box, one or two dark fan grilles on top, some with a duct
  for(let k=0;k<n;k++){const du=.7+r()*.9,dw=.5+r()*.5,uh=.9+r()*.6,o=place(du,dw);if(!o)continue;const [u,w]=o,uc=r()<.3?C3(.62,.6,.55):steel;
    box(u,w,h,du*2,uh,dw*2,uc);const nf=du>1.1?2:1;for(let j=0;j<nf;j++)disc(u+(nf>1?(j?1:-1)*du*.48:0),w,h+uh+.01,min(dw,du/nf)*.78,dark);
    if(r()<.45){const L=2+r()*4,s2=r()<.5?-1:1,cu=u+s2*(du+L/2);if(free(cu,w,L/2,.3)){used.push([cu,w,L/2,.3]);box(cu,w,h+.35,L,.55,.55,C3(.56,.57,.58));}}}
  if(old&&h-b<30){const nc=1+floor(r()*2.2);for(let k=0;k<nc;k++){const o=place(.4,.3);if(o){box(o[0],o[1],h,.8,1.3+r()*.8,.6,wallC);box(o[0],o[1],h+1.3,.9,.1,.7,cap.clone().multiplyScalar(.7));}}}
  for(let k=0,nv=floor(r()*3);k<nv;k++){const o=place(.12,.12);if(o)box(o[0],o[1],h,.16,.6+r()*.6,.16,dark);}
  if(st===STY.BRICK&&h>12&&h<45&&ar>200&&r()<.18){const x=cx+(r()-.5)*4,z=cz+(r()-.5)*4;if(inPoly(x,z,fp)&&inPoly(x+2.6,z,fp)&&inPoly(x-2.6,z,fp)&&inPoly(x,z+2.6,fp)&&inPoly(x,z-2.6,fp)){const wood=C3(.36,.25,.17);
    for(let k=0;k<4;k++){const a=k*PI/2+PI/4;__late.gbBox(g,x+cos(a)*1.4,h,z+sin(a)*1.4,.18,3.2,.18,0,dark);}
    const R0=1.9,K=12;for(let k=0;k<K;k++){const a0=k/K*2*PI,a1=(k+1)/K*2*PI,P=(a,y)=>[x+cos(a)*R0,y,z+sin(a)*R0],m=(a0+a1)/2;g.quad(P(a0,h+3.2),P(a1,h+3.2),P(a1,h+6.4),P(a0,h+6.4),[cos(m),0,sin(m)],wood);
      g.tri(P(a0,h+6.4),P(a1,h+6.4),[x,h+7.6,z],[cos(m),.8,sin(m)],wood.clone().multiplyScalar(.8));}}}
}
// one textured wall quad from a to c (2D points) between heights y0a..y1a at a and y0c..y1c at c; T = [tile w, tile h] or none
function wallQ(g,a,c,y0,y1a,y1c,nrm,tint,T,dist,u0,v0,ta,tc){
  const A=[a[0],y0,a[1]],B=[c[0],y0,c[1]],Cc=tc||[c[0],y1c,c[1]],D=ta||[a[0],y1a,a[1]];
  if(!T){g.quad(A,B,Cc,D,nrm,tint);return;}
  const L=hypot(c[0]-a[0],c[1]-a[1]),ua=u0+dist/T[0],ub=u0+(dist+L)/T[0];
  g.quad(A,B,Cc,D,nrm,tint,[ua,v0+y0/T[1]],[ub,v0+y0/T[1]],[ub,v0+y1c/T[1]],[ua,v0+y1a/T[1]]);}
// --- street-level detail (near tiles only): what makes a wall read as a particular kind of Toronto building up close.
// Houses get a front door, a porch and (Victorian ones) a two-storey bay window on the wall that faces their street; old brick gets
// downspouts and a fire escape round the back; postwar walk-ups get window air conditioners; condos and slab blocks get balcony slabs.
// Window-aligned pieces follow the facade's cell grid (T, u0, vF: the same mapping wallQ used for this building's walls).
const DOORC=[C3(.05,.16,.09),C3(.3,.05,.05),C3(.04,.04,.05),C3(.06,.09,.19),C3(.28,.17,.1),C3(.5,.48,.44)];
const METAL=C3(.07,.07,.075),CONC=C3(.56,.55,.52),TRIM=C3(.82,.8,.75),ACC=C3(.78,.78,.76);
function wallDetail(key,v,D){
  const {p,b,wt,st,vsel,wst,wtint,rc,hx,shopF,T,vF,u0,fh,nfl,fbase,arch}=D,n=p.length,g=bgb(key,STY.PLAIN),r=mkRng(floor(hx*1e6)+7),house=HOUSEK.has(v.k),H=wt-b;
  const E=[];let dist=hx*40;
  for(let i=0;i<n;i++){const a=p[i],c=p[(i+1)%n],dx=c[0]-a[0],dz=c[1]-a[1],L=hypot(dx,dz);if(L<.01)continue;E.push({i,a,L,tx:dx/L,tz:dz/L,nx:dz/L,nz:-dx/L,dist,shop:!!shopF&&shopF[i]==='1'});dist+=L;}
  const P=(e,s,o,y)=>[e.a[0]+e.tx*s+e.nx*o,y,e.a[1]+e.tz*s+e.nz*o];
  // a box against wall e: s0..s1 along it, o0..o1 out from it, y0..y1 (the face against the wall is left out)
  const slab=(e,s0,s1,o0,o1,y0,y1,col)=>{const A=(s,o,y)=>P(e,s,o,y),N=[e.nx,0,e.nz],Tn=[e.tx,0,e.tz];
    g.quad(A(s0,o0,y1),A(s1,o0,y1),A(s1,o1,y1),A(s0,o1,y1),UP,col);g.quad(A(s0,o0,y0),A(s1,o0,y0),A(s1,o1,y0),A(s0,o1,y0),[0,-1,0],col);
    g.quad(A(s0,o1,y0),A(s1,o1,y0),A(s1,o1,y1),A(s0,o1,y1),N,col);
    g.quad(A(s0,o0,y0),A(s0,o1,y0),A(s0,o1,y1),A(s0,o0,y1),[-Tn[0],0,-Tn[2]],col);g.quad(A(s1,o0,y0),A(s1,o1,y0),A(s1,o1,y1),A(s1,o0,y1),Tn,col);
    if(o0>.01)g.quad(A(s0,o0,y0),A(s1,o0,y0),A(s1,o0,y1),A(s0,o0,y1),[-N[0],0,-N[2]],col);};
  const onWall=(e,s0,s1,y0,y1,o,col)=>g.quad(P(e,s0,o,y0),P(e,s1,o,y0),P(e,s1,o,y1),P(e,s0,o,y1),[e.nx,0,e.nz],col);
  const fr=v.fr!==undefined?E.find(e=>e.i===v.fr):null;
  // ---- houses: door, porch or stoop, bay window
  if(house&&fr&&!fr.shop&&fr.L>=4&&H>=2.6){const e=fr,L=e.L,side=hsh(cx0(p),2.7)<.5,ds=L<5.5?L*.5:side?L*.27:L*.73,old=arch==='vict'||arch==='inter';
    const porch=old&&L>=4.5&&r()<.8,y0=b+(porch?.45:.28),dw=.95,dh=2.15;
    onWall(e,ds-dw/2-.12,ds+dw/2+.12,y0,y0+dh+(arch==='vict'?.55:.12),.025,TRIM);
    onWall(e,ds-dw/2,ds+dw/2,y0,y0+dh,.04,DOORC[floor(hsh(hx*91,3.3)*DOORC.length)]);
    if(arch==='vict')onWall(e,ds-dw/2,ds+dw/2,y0+dh+.08,y0+dh+.45,.04,C3(.1,.12,.14)); // transom light
    if(porch){const pw=min(3.4,L*.46),pd=1.9,s0=clamp(ds,pw/2+.1,L-pw/2-.1),ph=b+2.95,post=TRIM;
      slab(e,s0-pw/2,s0+pw/2,0,pd,b,b+.45,C3(.4,.37,.33));
      for(const k of[-1,1]){const sp=s0+k*(pw/2-.1);slab(e,sp-.07,sp+.07,pd-.17,pd-.03,b+.45,ph,post);
        const a0=min(sp,s0+k*.6),a1=max(sp,s0+k*.6);slab(e,a0,a1,pd-.13,pd-.07,b+1.3,b+1.36,post);slab(e,a0,a1,pd-.13,pd-.07,b+.5,b+.55,post);}
      slab(e,s0-pw/2-.12,s0+pw/2+.12,0,pd+.12,ph,ph+.16,rc.clone().multiplyScalar(.9));
      slab(e,s0-.55,s0+.55,pd,pd+.5,b,b+.22,CONC);}
    else slab(e,ds-.7,ds+.7,0,.55,b,b+.25,CONC);
    if(arch==='vict'&&L>=5.5&&H>=fh*1.2){const bw=min(3.2,L*.42),bs=clamp(side?L*.73:L*.27,bw/2+.15,L-bw/2-.15),dep=.75,bh=min(H-.35,fh*min(2,nfl)),a1=bs-bw/2,a2=bs+bw/2,ch=.55;
      const pts=[[a1,0],[a1+ch,dep],[a2-ch,dep],[a2,0]].map(([s_,o])=>{const q=P(e,s_,o,0);return[q[0],q[2]];}),gw=bgb(key,wst);let du=e.dist+a1;
      for(let k=0;k<3;k++){const A=pts[k],C=pts[k+1],dx=C[0]-A[0],dz=C[1]-A[1],l=hypot(dx,dz);wallQ(gw,A,C,b,b+bh,b+bh,[dz/l,0,-dx/l],wtint,T,du,u0,vF);du+=l;}
      slab(e,a1-.08,a2+.08,0,dep+.1,b+bh,b+bh+.16,TRIM.clone().multiplyScalar(.85));}}
  // ---- downspouts at the ends of the walls of low brick and stone buildings
  if(H>3&&H<26&&(st===STY.BRICK||st===STY.STONE)&&n<=12){const dc=[C3(.22,.22,.23),C3(.7,.69,.66),C3(.28,.2,.15)][floor(hx*31)%3];let k=0;
    for(const e of house&&fr?[fr]:E){if(e.L<3||e.shop)continue;for(const s_ of house?[.16,e.L-.16]:[e.L-.25]){if(k>=(house?2:4))break;slab(e,s_-.05,s_+.05,.02,.12,b,wt-.05,dc);k++;}}}
  // ---- fire escape on old brick: on the back wall (or the longest wall when the street side is unknown)
  if(!house&&st===STY.BRICK&&(vsel===1||vsel===2||arch==='main')&&H>=7&&H<=30&&nfl>=2&&r()<.6){
    let e=null;if(fr){let bd=.2;for(const q of E){const d=q.nx*fr.nx+q.nz*fr.nz;if(!q.shop&&q.L>=5&&d<bd){bd=d;e=q;}}}else for(const q of E)if(!q.shop&&q.L>=5&&(!e||q.L>e.L))e=q;
    if(e){const fw=2.6,s0=clamp(e.L*(.3+.4*r()),fw/2+.3,e.L-fw/2-.3),od=.95,ys=[];for(let k=fbase>b+.5?0:1;k<nfl;k++)ys.push(fbase+k*fh);
      for(let k=0;k<ys.length;k++){const y=ys[k],l=s0-fw/2,rt=s0+fw/2;
        slab(e,l,rt,0,od,y-.06,y,METAL);slab(e,l,rt,od-.04,od,y+.88,y+.93,METAL);slab(e,l,l+.04,0,od,y+.88,y+.93,METAL);slab(e,rt-.04,rt,0,od,y+.88,y+.93,METAL);
        for(let q=0;q<=5;q++){const x=l+q*fw/5;slab(e,max(l,x-.015),min(rt,x+.015),od-.03,od,y,y+.9,METAL);}
        if(k>0){const y1=ys[k-1],d=k%2?1:-1,sA=s0-d*(fw/2-.25),sB=s0+d*(fw/2-.25),q1=P(e,sA,.12,y),q2=P(e,sA,.72,y),q3=P(e,sB,.72,y1),q4=P(e,sB,.12,y1),nn=nrmOf(q1,q2,q3,UP);
          g.quad(q1,q2,q3,q4,nn,METAL);g.quad(q1,q2,q3,q4,[-nn[0],-nn[1],-nn[2]],METAL);}
        else for(const d of[-.22,.22]){const x=rt-.45+d;slab(e,x-.02,x+.02,.55,.62,max(b,y-2.1),y,METAL);}}}}
  // ---- window air conditioners on buff-brick walk-ups (and some old brick), sitting on a window sill
  const sill=st===STY.BRICK&&vsel===3?.25:st===STY.BRICK&&vsel===1?.19:-1;
  if(sill>0&&(arch==='post'||arch==='old'||arch==='main')&&!house&&H<40){let left=14;
    for(const e of E){if(e.shop||e.L<4)continue;const c0=ceil((u0+e.dist/T[0])*16-1e-6);
      for(let j=0;j<64;j++){const ci=c0+j,sx=((ci+.5)/16-u0)*T[0]-e.dist;if(sx>e.L-1.4)break;if(sx<1.4||(vsel===1&&((ci%16)+16)%16%4===3))continue;
        for(let k=0;k<nfl;k++){if(left<=0||r()>.07)continue;left--;const y=fbase+k*fh+fh*sill;slab(e,sx-.35,sx+.35,.01,.48,y,y+.44,ACC);onWall(e,sx-.3,sx+.3,y+.06,y+.38,.485,C3(.35,.35,.35));}}}}
  // ---- balconies: continuous concrete slabs with solid parapets on slab blocks, slabs with a thin glass-rail top on newer condos
  if(st===STY.CONDO&&H>9&&H<=110){const old=arch==='slab'||vsel===3;
    for(const e of E.filter(e=>!e.shop&&e.L>=10).sort((x,y)=>y.L-x.L).slice(0,2)){
      const w=min(6.5,e.L*.32),spans=old?[[e.L*.07,e.L*.93]]:hsh(e.a[0],e.a[1])<.5?[[e.L*.08,e.L*.08+w],[e.L*.92-w,e.L*.92]]:[[e.L/2-w/2,e.L/2+w/2]];
      for(let k=fbase>b+.5?0:1;k<nfl&&k<36;k++){const y=fbase+k*fh;if(y>wt-1.2)break;
        for(const [s0,s1] of spans){if(old){slab(e,s0,s1,0,1.4,y-.16,y,C3(.5,.49,.46));slab(e,s0,s1,1.3,1.4,y,y+1,C3(.47,.46,.43));}
          else{slab(e,s0,s1,0,1.5,y-.15,y,C3(.55,.55,.54));slab(e,s0,s1,1.46,1.5,y+1,y+1.05,METAL);}}}}}
}
// flat roofs with no colour in the map: mostly gravel grey, white membrane on a share of big low buildings, some dark tar
function roofTone(hx,ar,H){const k=(hx*7919.3)%1;return k<(ar>600&&H<30?.4:.2)?C3(.48,.48,.47):k>.82?C3(.15,.15,.16):C3(.3,.3,.31).multiplyScalar(.8+hx*.5);}
const cx0=p=>{let x=0;for(const q of p)x+=q[0];return x/p.length;};
function addVol(v){
  const p=v.p,n=p.length;if(n<3||v.n==='CN Tower'||v.skip)return;
  const ar=abs(polyArea(p)),[cx,cz]=polyCen(p),hx=hsh(cx,cz);
  const far=!!v.f;
  if(far&&v.h<26)return;
  if(__gs.LODF&&!v.n&&!v.tb&&(v.h<8||ar<40))return; // far tiles leave out (unnamed) sheds, garages and kiosks, but never the base under a tower
  const LS=lmStyle(v)||distillery(v,cx,cz),opt=(LS&&LS[3])||{},arch=LS?'':archOf(v,p,ar,cx,cz);
  let [st,tint,vr]=LS?[LS[0],LS[1]]:pickStyle(v,ar,hx,arch);
  if(!tint)tint=st<6?TINTS[st][floor(hx*997)%TINTS[st].length]:st>=10?WHITE:st===STY.CN?C3(.92,.92,.9):(parseCol(v.col)||C3(.62,.6,.57));
  const key='k';
  let rs=opt.rs!==undefined?opt.rs:v.rs,b=v.b,h=opt.h||v.h,rh=v.rh||0;
  if(b>.3&&st!==STY.CN){ // raised parts (skyways, archways over a street, overhangs) get an underside so they read as solid, not loose walls
    let faces;try{faces=THREE.ShapeUtils.triangulateShape(p.map(q=>new THREE.Vector2(q[0],q[1])),[]);}catch(e){faces=[];}
    const ug=bgb(key,STY.PLAIN),uc=(parseCol(v.col)||C3(.5,.49,.47)).clone().multiplyScalar(.55);
    for(const f of faces){const a=p[f[0]],b2=p[f[1]],c=p[f[2]];ug.tri([a[0],b,a[1]],[b2[0],b,b2[1]],[c[0],b,c[1]],[0,-1,0],uc);}}
  if((rs===1||rs===2)&&n!==4)rs=3;
  if(!rs&&HOUSEK.has(v.k)&&n===4&&h<16&&!far)rs=1;
  let rmax=0;for(const q of p)rmax=max(rmax,hypot(q[0]-cx,q[1]-cz));
  let sh=0;if(n===4)sh=min(hypot(p[1][0]-p[0][0],p[1][1]-p[0][1]),hypot(p[2][0]-p[1][0],p[2][1]-p[1][1]));
  // v.rr: colour sampled from the city's aerial photo, which is sunlit and hazy; halving it and restoring some saturation gives the roof's own colour
  const rc=(LS&&LS[2])||(v.rr?desat(parseCol(v.rcol),-.4).multiplyScalar(.5):parseCol(v.rcol))||(HOUSEK.has(v.k)?C3(.17,.16,.16):st===STY.CN?C3(.85,.85,.85):roofTone(hx,ar,h-b));
  const T=FTILE[st],u0=floor(hx*16)/16,v0=floor((hx*7.31)%1*16)/16;
  const nv=!LS&&FVAR[st]?FVAR[st]:0,vsel=nv?(vr!==undefined?min(vr,nv):floor(hsh(cz*1.37+3.1,cx*.71)*(nv+1))):0,wst=vsel?st+100*vsel:st,wtint=vsel?tint.clone().lerp(WHITE,.6):tint; // one of several facade designs per style
  if(rs===6&&h-b>1){ // skillion: the longest edge is the eave and the roof rises away from it (OSM gives no direction here)
    let ei=0,el=0;for(let i=0;i<n;i++){const l=hypot(p[(i+1)%n][0]-p[i][0],p[(i+1)%n][1]-p[i][1]);if(l>el){el=l;ei=i;}}
    const A=p[ei],ex=(p[(ei+1)%n][0]-A[0])/el,ez=(p[(ei+1)%n][1]-A[1])/el,dl=q=>abs((q[0]-A[0])*ez-(q[1]-A[1])*ex);
    let dm=0;for(const q of p)dm=max(dm,dl(q));
    rh=min(rh||min((h-b)*.4,dm*.5),(h-b)*.95);
    const lean=opt.lean||0,yt=q=>h-rh+rh*(dm>.01?dl(q)/dm:1),top=q=>{const y=yt(q),f=lean*(y-b)/max(1,h-b);return[q[0]+(q[0]-cx)*f,y,q[1]+(q[1]-cz)*f];};
    const g=bgb(key,wst),tops=p.map(top);let dist=hx*40;
    for(let i=0;i<n;i++){const a=p[i],c=p[(i+1)%n],L=hypot(c[0]-a[0],c[1]-a[1]);if(L<.01)continue;
      const ta=tops[i],tc=tops[(i+1)%n],nrm=nrmOf([a[0],b,a[1]],[c[0],b,c[1]],tc,[(c[1]-a[1])/L,0,-(c[0]-a[0])/L]);
      wallQ(g,a,c,b,ta[1],tc[1],nrm,tint,T,dist,u0,v0,ta,tc);dist+=L;}
    let faces;try{faces=THREE.ShapeUtils.triangulateShape(p.map(q=>new THREE.Vector2(q[0],q[1])),[]);}catch(e){faces=[];}
    const rg=bgb(key,lean?st:STY.PLAIN);
    const tu=T?T[0]:1,tv=T?T[1]:1;
    for(const f of faces){const a=tops[f[0]],b2=tops[f[1]],c=tops[f[2]];rg.tri(a,b2,c,nrmOf(a,b2,c,UP),lean?tint:rc,[a[0]/tu,a[2]/tv],[b2[0]/tu,b2[2]/tv],[c[0]/tu,c[2]/tv]);}
    return;}
  if(rs===1||rs===2)rh=rh||sh*.42;else if(rs===3)rh=rh||rmax*.8;else if(rs===4||rs===5)rh=rh||rmax*(rs===4?.9:.55);else rh=0;
  rh=min(rh,(h-b)*(rs===3?.95:1));
  const wt=h-rh,shopF=(!far&&!__gs.LODF&&v.sf&&b<.5&&wt>3.6&&st!==STY.PLAIN&&st!==STY.CN)?v.sf:'';
  if(st===STY.CN&&b<1&&h>250){ // CN Tower shaft: taper the Y-shaped legs and core toward the top
    const C=MAP.landmarks.cn?MAP.landmarks.cn.c:[cx,cz],K=12,f=y=>1-.64*min(1,y/440),sp=(q,y)=>[C[0]+(q[0]-C[0])*f(y),y,C[1]+(q[1]-C[1])*f(y)],g=bgb(key,STY.CN);
    for(let k=0;k<K;k++){const y0=b+(h-b)*k/K,y1=b+(h-b)*(k+1)/K;
      for(let i=0;i<n;i++){const a0=sp(p[i],y0),c0=sp(p[(i+1)%n],y0),c1=sp(p[(i+1)%n],y1),a1=sp(p[i],y1),dx=c0[0]-a0[0],dz=c0[2]-a0[2],L=hypot(dx,dz)||1;g.quad(a0,c0,c1,a1,[dz/L,.08,-dx/L],tint);}}
    polyInto(g,p.map(q=>{const t=sp(q,h);return[t[0],t[2]];}),h,0,tint);return;}
  // whole storeys: stretch the window grid a little so the floors start on the shopfronts (or the ground) and the top one isn't cut off;
  // with a mapped storey count, exactly that many floors
  const shopAny=!!shopF&&shopF.includes('1'),fbase=b+(shopAny?min(4.4,wt-b):0);let TF=T,vF=v0,fh=T?T[1]/16:3.3,nfl=max(1,round((wt-b)/fh));
  if(T&&st<6&&wt-fbase>2){const fh0=T[1]/16,H=wt-fbase;nfl=v.lv?max(1,v.lv-(shopAny?1:0)):max(1,round(H/fh0));fh=H/nfl;
    if(fh<fh0*.8||fh>fh0*1.3){nfl=max(1,round(H/fh0));fh=clamp(H/nfl,fh0*.8,fh0*1.3);}TF=[T[0],fh*16];vF=v0-fbase/TF[1];}
  let dist=hx*40;
  for(let i=0;i<n;i++){
    const a=p[i],c=p[(i+1)%n],dx=c[0]-a[0],dz=c[1]-a[1],L=hypot(dx,dz);if(L<.01)continue;
    const SH_=min(4.4,wt-b),nrm=[dz/L,0,-dx/L],shop=shopF&&shopF[i]==='1',y0=shop?b+SH_:b;SHOPH=SH_;
    if(shop){const E=shopWall(key,v,i,a,c,dx/L,dz/L,nrm,b,L),tx_=dx/L,tz_=dz/L;for(const [s0,s1] of E)wallQ(bgb(key,wst),[a[0]+tx_*s0,a[1]+tz_*s0],[a[0]+tx_*s1,a[1]+tz_*s1],b,b+SH_,b+SH_,nrm,wtint,TF,dist+s0,u0,vF);}
    if(wt>y0+.05)wallQ(bgb(key,wst),a,c,y0,wt,wt,nrm,wtint,TF,dist,u0,vF);
    dist+=L;
  }
  if(!far&&!__gs.LODF&&!LS&&st<6&&TF)wallDetail(key,v,{p,b,wt,st,vsel,wst,wtint,rc,hx,shopF,T:TF,vF,u0,fh,nfl,fbase,arch});
  const rg=bgb(key,st===STY.CN?STY.CN:STY.PLAIN);
  if(!rs||rs===6||rh<.3){
    const flatOK=st!==STY.CN&&st!==STY.PLAIN&&!LS&&(h-b)>4&&ar>30;
    if(flatOK){polyInto(bgb(key,STY.ROOF),p,h,1/8,rc.clone().multiplyScalar(1.6));if(!far&&!__gs.LODF)roofDetail(key,v,p,b,h,ar,st,tint,hx,cx,cz,shopF);}
    else polyInto(rg,p,h,0,rc);return;}
  if(rs===3){for(let i=0;i<n;i++){const a=[p[i][0],wt,p[i][1]],c=[p[(i+1)%n][0],wt,p[(i+1)%n][1]],t=[cx,h,cz],m=[(a[0]+c[0])/2-cx,1,(a[2]+c[2])/2-cz];rg.tri(a,c,t,nrmOf(a,c,t,m),rc);}return;}
  if(rs===4||rs===5){const K=__gs.LODF?3:6;let prev=p.map(q=>[q[0],wt,q[1]]);
    for(let k=1;k<=K;k++){const t=k/K*PI/2,s=cos(t),y=wt+rh*sin(t),cur=p.map(q=>[cx+(q[0]-cx)*s,y,cz+(q[1]-cz)*s]);
      for(let i=0;i<n;i++){const a=prev[i],b2=prev[(i+1)%n],c=cur[(i+1)%n],d=cur[i],m=[(a[0]+b2[0])/2-cx,(1-s)*2+.1,(a[2]+b2[2])/2-cz],nm=nrmOf(a,b2,c,m);rg.quad(a,b2,c,d,nm,rc);}
      prev=cur;}return;}
  // gabled / hipped 4-corner roof: ridge along the long axis
  let q=p;if(hypot(p[1][0]-p[0][0],p[1][1]-p[0][1])<hypot(p[2][0]-p[1][0],p[2][1]-p[1][1]))q=[p[1],p[2],p[3],p[0]];
  const P=q.map(t=>[t[0],wt,t[1]]),mid=(a,b2)=>[(a[0]+b2[0])/2,h,(a[2]+b2[2])/2];
  let m1=mid(P[1],P[2]),m3=mid(P[3],P[0]);
  if(rs===2){const dx=m1[0]-m3[0],dz=m1[2]-m3[2],l=hypot(dx,dz)||1,ins=min(sh*.5,l*.45);m1=[m1[0]-dx/l*ins,h,m1[2]-dz/l*ins];m3=[m3[0]+dx/l*ins,h,m3[2]+dz/l*ins];}
  const ctr=[cx,0,cz],out=(a,b2)=>[(a[0]+b2[0])/2-ctr[0],.6,(a[2]+b2[2])/2-ctr[2]];
  rg.quad(P[0],P[1],m1,m3,nrmOf(P[0],P[1],m1,out(P[0],P[1])),rc);rg.quad(P[2],P[3],m3,m1,nrmOf(P[2],P[3],m3,out(P[2],P[3])),rc);
  const endG=rs===2?rg:bgb(key,STY.PLAIN),endC=rs===2?rc:C3(.5,.32,.25).multiply(tint);
  endG.tri(P[1],P[2],m1,nrmOf(P[1],P[2],m1,out(P[1],P[2])),endC);endG.tri(P[3],P[0],m3,nrmOf(P[3],P[0],m3,out(P[3],P[0])),endC);
}
const FS=await facadeSets(),FT=[0,1,2,3,4,5].map(s=>FS.get('f'+s)),STX=shopTextures(),LT={};
for(let st=10;st<=20;st++)LT[st]=FS.get('l'+st); // landmark facades, drawn in the facade workers too (src/texgen.js)
const facMat=T=>new THREE.MeshStandardMaterial({map:T.map,normalMap:T.nrm,roughnessMap:T.orm,metalnessMap:T.orm,roughness:1,metalness:.85,envMapIntensity:.75,emissive:0xffffff,emissiveMap:T.emis,emissiveIntensity:0,vertexColors:true});
const facMats=[...FT,STX].map(facMat);
const lmMats={};for(const k in LT)lmMats[k]=facMat(LT[k]);
// windows with rooms behind them ("interior mapping"): every 3 m x 1-floor window cell gets a box room traced in the shader — floor, ceiling,
// side walls, a back wall with furniture, some blinds half down. Office curtain walls stay mirror-ish; brick/stone/condo windows are clear glass.
// Glass reflects like glass, not like metal: an untinted reflectance (4.5% for clear windows, up to ~20% and faintly tinted for coated
// office glass) that rises to a mirror at grazing angles, so towers seen side-on pick up the sky and the sunset; the room behind dims by
// what's reflected. Each panel is a touch more or less smooth, as real curtain-wall panels are never quite flat.
// Window reveals: on brick, stone and slab-block walls the glass sits uRev metres back. A ray that would reach the glass plane outside the
// opening has hit the side of the opening first, so it shows wall (shaded: dark soffit above, lit sill below). Weathering: dirt splashed up
// near the ground, streaks running down from the window sills, a broad mottle so big walls aren't one flat colour.
function facadeFX(mat,st,rev){const prev=mat.onBeforeCompile,tile=FTILE[st],vis=[.5,1,1,1,.32,.32][st],gm=[.55,0,0,.15,.7,.7][st],wx=[.35,1,1,.6,.25,.25][st];
  if(rev===undefined)rev=[0,.2,.22,.1,0,0][st];
  mat.onBeforeCompile=sh=>{if(prev)prev.call(mat,sh);sh.uniforms.uCell={value:new THREE.Vector4(tile[0]/16,tile[1]/16,vis,gm)};sh.uniforms.uRev={value:new THREE.Vector2(rev,wx)};
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
uniform vec4 uCell;uniform vec2 uRev;float fxH(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5453);}
float fxN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fxH(i),fxH(i+vec2(1,0)),f.x),mix(fxH(i+vec2(0,1)),fxH(i+vec2(1,1)),f.x),f.y);}
vec3 roomRad=vec3(0.),roomAlb=vec3(0.),glassF0=vec3(.045);float glassK=0.,roomShape=1.,revK=0.,glassR=.06;`)
    .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
{float gmask=1.-texture2D(roughnessMap,vRoughnessMapUv).r;
 float bl=smoothstep(.3,.45,dot(diffuseColor.rgb,vec3(.3,.59,.11)));
 vec3 dpx=dFdx(vFogW),dpy=dFdy(vFogW);vec3 wN=normalize(cross(dpx,dpy));if(dot(wN,cameraPosition-vFogW)<0.)wN=-wN;
 float camD=length(vFogW-cameraPosition),nearK=1.-smoothstep(90.,220.,camD);
 if(abs(wN.y)<.5&&uRev.y>0.){
  vec2 m=vMapUv*uCell.xy*16.;float tC=1./(uCell.y*16.);
  float mott=fxN(m*.17)*.6+fxN(m*.55+3.1)*.4;
  float streak=0.;
  if(nearK>0.){float g1=1.-texture2D(roughnessMap,vRoughnessMapUv+vec2(0.,.45*tC)).r,g2=1.-texture2D(roughnessMap,vRoughnessMapUv+vec2(0.,1.1*tC)).r;
   streak=(1.-gmask)*max(g1,g2*.6)*(.45+.55*fxN(vec2(m.x*2.6,m.y*.35)))*nearK;}
  float grime=(1.-smoothstep(.05,2.3,vFogW.y))*(.6+.4*fxN(vec2(m.x*.8,0.)));
  diffuseColor.rgb*=1.-uRev.y*clamp(.26*grime+.2*streak+(mott-.5)*.14,-.06,.4);}
 float rv=0.;
 if(gmask>.02&&abs(wN.y)<.5){
  vec3 T=normalize(cross(vec3(0.,1.,0.),wN));float sg=dot(dpx,T)*dFdx(vMapUv.x)+dot(dpy,T)*dFdy(vMapUv.x);T*=sg<0.?-1.:1.;
  vec2 cell=vMapUv*16.,id=floor(cell),f=fract(cell);float cw=uCell.x,ch=uCell.y,D=4.2;
  float h1=fxH(id),h2=fxH(id+17.3),h3=fxH(id+5.1),h4=fxH(id.yx+2.9);
  // Each window picks its own room, blinds and tint from a hash of its cell. Once a window is under ~2 px the pixels next to each other
  // land on different windows and those picks sparkle as the camera moves (light blinds against dark glass on distant towers), so they
  // fade to their average there (aaK, from how many windows one pixel spans), the way mipmapping averages a texture
  vec2 cpp=fwidth(cell);float aaK=smoothstep(.22,.55,max(cpp.x,cpp.y));
  // beyond 420 m, or where windows are that small, the room has faded to a flat dark interior: skip tracing it (same result)
  float far=max(smoothstep(140.,420.,camD),aaK);vec3 alb;float shp,depthF;
  if(far<1.){
  vec3 V=normalize(vFogW-cameraPosition),r=vec3(dot(V,T),V.y,max(-dot(V,wN),1e-3)),p0=vec3(f.x*cw,f.y*ch,0.);
  if(uRev.x>0.&&nearK>0.){vec2 off=clamp(r.xy*(uRev.x/max(r.z,.15)),-1.2,1.2)/(vec2(cw,ch)*16.);
   if(1.-texture2D(roughnessMap,vRoughnessMapUv+off).r<.5){rv=nearK;
    vec3 wc=texture2D(map,vMapUv+off).rgb;
    #ifdef USE_COLOR
    wc*=vColor.rgb;
    #endif
    float vy=abs(r.y)/(abs(r.x)+abs(r.y)+1e-3);diffuseColor.rgb=mix(diffuseColor.rgb,wc*mix(.55,r.y>0.?.36:.85,vy),rv);roughnessFactor=mix(roughnessFactor,.9,rv);}}
  float tx=abs(r.x)>1e-4?((r.x>0.?cw:0.)-p0.x)/r.x:1e5,ty=abs(r.y)>1e-4?((r.y>0.?ch:0.)-p0.y)/r.y:1e5,tz=D/r.z,t=min(min(tx,ty),tz);vec3 hp=p0+r*t;
  vec3 wall=mix(vec3(.62,.58,.52),vec3(.55,.6,.62),h2)*(.75+.35*h3),flr=mix(vec3(.32,.22,.15),vec3(.3,.3,.33),step(.5,h4)),ceil_=vec3(.78,.78,.76);
  if(t==tz){alb=wall*.85;shp=.9;
    float fw=cw*(.2+.25*h1),fh=.55+.9*h2*h2;if(abs(hp.x-cw*(.3+.4*h3))<fw&&hp.y<fh)alb=mix(vec3(.12,.1,.09),vec3(.35,.28,.22),h4); // furniture against the back wall
    if(h1>.7&&hp.y>1.&&hp.y<1.9&&abs(hp.x-cw*.5)<.45)alb=vec3(.15,.2,.25)+h2*.3;}   // a picture / screen
  else if(t==ty){if(r.y<0.){alb=flr;shp=.8;}else{alb=ceil_;float lp=length(vec2(hp.x-cw*.5,(hp.z-D*.45)*.6));shp=1.+2.6*smoothstep(.55,.15,lp);}}
  else{alb=wall;shp=1.;}
  depthF=mix(1.,.38,hp.z/D);
  alb=mix(alb,vec3(.22,.21,.2),far);depthF=mix(depthF,.6,far);shp=mix(shp,1.,far);}
  else{alb=vec3(.22,.21,.2);depthF=.6;shp=1.;}
  float blind=h3<.3?.25+h2*.6:0.;float bnd=clamp((f.y-(1.-blind))/max(cpp.y,1e-4)+.5,0.,1.)*step(.02,blind);   // blinds lowered from the top of the window, the edge one pixel soft
  bnd=mix(bnd,.165,aaK);h1=mix(h1,.5,aaK);   // on average 30% of windows have blinds, down 55%: .165 of the glass
  glassK=gmask*(1.-bl)*(1.-bnd)*(1.-rv);revK=rv;roomAlb=alb*depthF;roomShape=shp;
  {float cg=clamp(uCell.w/.7,0.,1.),lg=dot(diffuseColor.rgb,vec3(.3,.59,.11));
   glassF0=mix(vec3(.045),clamp(diffuseColor.rgb/max(lg,.08)*.2,0.,.4),cg);glassR=.05+.07*mix(h2,.5,aaK);}
  metalnessFactor=mix(metalnessFactor,0.,glassK);
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.12*(1.-uCell.w*.75),glassK);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.76,.7)*(.85+.2*h1),gmask*bnd*(1.-bl)*(1.-rv));}}`)
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
totalEmissiveRadiance*=1.-revK;
if(glassK>0.){float day=uAtB.z*(1.-.45*uAtB.w);
  vec3 lit=totalEmissiveRadiance;
  float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.),fr=max(pow(1.-nv,5.),dot(glassF0,vec3(.3,.59,.11)));
  roomRad=roomAlb*(day*vec3(.085,.085,.09)*mix(1.,roomShape,.3)+lit*roomShape*1.05+vec3(.003,.003,.004))*(1.-fr);
  totalEmissiveRadiance=mix(totalEmissiveRadiance,roomRad*uCell.z,glassK);}`)
    .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
if(glassK>0.){material.specularColor=mix(material.specularColor,glassF0,glassK);material.roughness=mix(material.roughness,glassR,glassK);}`);};
  mat.customProgramCacheKey=()=>'fx'+st+(prev?prev.toString().length:0);return mat;}
realWall(facMats[1],'white_sandstone_blocks_02',FTILE[1],.85);realWall(facMats[2],'red_brick_03',FTILE[2],1);realWall(facMats[3],'concrete_wall_008',FTILE[3],.45);
realWall(lmMats[STY.ARCH],'large_sandstone_blocks',FTILE[STY.ARCH],.8);for(const s of[STY.RIB,STY.BRUT,STY.STAD])realWall(lmMats[s],'concrete_wall_008',FTILE[s],.6);
for(let k=0;k<6;k++)facadeFX(facMats[k],k);
const facVar={};for(const st in FVAR)for(let vr=1;vr<=FVAR[st];vr++){const k=+st,m=facMat(FS.get('v'+k+vr));
  if(k===2)realWall(m,'red_brick_03',FTILE[2],vr===3?.7:1);if(k===1)realWall(m,vr===1?'white_sandstone_blocks_02':'concrete_wall_008',FTILE[1],vr===1?.75:.5);if(k===3&&vr===3)realWall(m,'concrete_wall_008',FTILE[3],.4);
  facadeFX(m,k,k===3&&vr===3?.3:k===0?0:undefined);facVar[k+100*vr]=m;}
const plainMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:.05});
const awnMat=(()=>{const c=cv(64,8),g=c.getContext('2d');for(let k=0;k<4;k++){g.fillStyle=k%2?'#ffffff':'#d9d9d9';g.fillRect(k*16,0,16,8);}const t=tex(c,true);
  return new THREE.MeshStandardMaterial({map:t,vertexColors:true,roughness:.88,side:THREE.DoubleSide});})();
const cnMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.5,metalness:.15,emissive:0x000000});
const roofMat=REAL?new THREE.MeshStandardMaterial({map:realTex('gravel_concrete',8/REAL_SIZE.gravel_concrete),normalMap:realTex('gravel_concrete',8/REAL_SIZE.gravel_concrete,'nor'),roughness:.95,metalness:0,vertexColors:true}):new THREE.MeshStandardMaterial({map:LT[19].map,normalMap:LT[19].nrm,roughness:.95,metalness:0,vertexColors:true});
const STMAT=st=>st>=100?facVar[st]:st===19?roofMat:st<7?facMats[st]:st===7?plainMat:st===8?cnMat:st===9?awnMat:lmMats[st];
function meshesOf(bch,shadow){const out=[];
  if(bch.signs)for(const pg of bch.signs){const t=new THREE.CanvasTexture(pg.c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;pg.mat=new THREE.MeshStandardMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:night*1.1+.08,roughness:.55,vertexColors:true});pg.c=null;SIGNMATS.add(pg.mat);}
  for(const m of bch.values())for(const [st,gb] of m){if(gb.empty)continue;const mat=typeof st==='string'?bch.signs[+st.slice(2)].mat:STMAT(st);const mesh=new THREE.Mesh(gb.geo(),mat);mesh.castShadow=shadow&&typeof st!=='string';mesh.receiveShadow=true;out.push(mesh);}return out;}
const SIGNMATS=new Set();
// build a landmark's GB geometry (through bgb / addVol) into its own group
function lmMeshes(fn,g){const save=__gs.BCH;__gs.BCH=new Map();fn();const ms=meshesOf(__gs.BCH,true);__gs.BCH=save;g=g||new THREE.Group();for(const m of ms)g.add(m);return g;}
class MeshBag{ // merges three.js primitives per material so a landmark costs a handful of draw calls
  constructor(){this.m=new Map();}
  add(geo,mat,x,y,z,ry,sx,sy,sz){if(geo.index)geo=geo.toNonIndexed();for(const k of Object.keys(geo.attributes))if(k!=='position'&&k!=='normal'&&k!=='uv')geo.deleteAttribute(k);
    if(!geo.attributes.uv)geo.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count*2),2));
    if(x!==undefined)geo.applyMatrix4(mat4(x,y,z,ry,sx,sy,sz));let L=this.m.get(mat);if(!L)this.m.set(mat,L=[]);L.push(geo);return this;}
  into(g,shadow=true){for(const [mat,L] of this.m){const m=new THREE.Mesh(mergeGeometries(L),mat);m.castShadow=shadow;m.receiveShadow=true;g.add(m);}return g;}
}

await stage(.5,'Raising landmarks');
export { WT, BASINS, BRAND, CULL, shadowOnly, FTILE, GB, HK, MeshBag, ONE, PO, PV, SH, SIGNMATS, STX, STY, UP, WHITE, XAX, YAX, ZONES, _e, _lp, _lq, _m, _q, _s, _v, addCircle, addDecal, addVol, archOf, bgb, capRing, chunkedInstanced, cnMat, cullTick, cumOf, cutLine, decalMat, edgePt, facMats, facVar, flat, grassTex, hAdd, hkey, hsh, inPoly, landMat, lmMats, lmMeshes, mat4, pm4, meshesOf, nearestEdge, nodesNear, nrmOf, ntAdd, ntHit, offsetLine, onIsland, onWater, parseCol, pickStyle, plainMat, polyArea, polyCen, polyInto, pushOut, ringOff, solidAt, walkable, wallQ, waterMat, zoneAt };
