// Facade textures (the six base styles and their variants), drawn on 2D canvases. Pure: no page and no three.js, so the game can
// build them on the main thread (src/game/03-textures.js) or in background workers (src/texworker.js, started by src/facades.js)
// while the rest of the city loads. Each set draws from its own seeded random stream, so it comes out the same on either.
export function mkRng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

// normal map from a height map (red channel), into d (RGBA bytes); neighbours wrap around since the textures tile
export function normalPixels(src,S,H,str,d){const sqrt=Math.sqrt;
  for(let y=0;y<H;y++){const r0=y*S,up=((y+H-1)%H)*S,dn=((y+1)%H)*S;
    for(let x=0;x<S;x++){const xl=x?x-1:S-1,xr=x+1<S?x+1:0,dx=(src[(r0+xr)*4]-src[(r0+xl)*4])/255*str,dy=(src[(dn+x)*4]-src[(up+x)*4])/255*str,l=sqrt(dx*dx+dy*dy+1),i=(r0+x)*4;
      d[i]=(-dx/l*.5+.5)*255;d[i+1]=(dy/l*.5+.5)*255;d[i+2]=(1/l*.5+.5)*255;d[i+3]=255;}}}

export const FVAR={0:2,1:2,2:3,3:3}; // variants per base style
// every set to build: 'f2' is base style 2, 'v21' its first variant
export const FACADE_KEYS=[...[0,1,2,3,4,5].map(s=>'f'+s),...Object.entries(FVAR).flatMap(([s,n])=>Array.from({length:n},(_,k)=>'v'+s+(k+1)))];

// build one set. env: cv(w,h) makes a canvas, tex(canvas,srgb,repeat) wraps one up, REAL is the realistic graphics mode.
// Returns {map,orm,emis,nrm}, each whatever tex returned.
export function buildFacade(key,{cv,tex,REAL}){
  if(key[0]==='l')return buildLandmark(key,{cv,tex});
  const R=mkRng(key.split('').reduce((h,c)=>h*31+c.charCodeAt(0)|0,9173)),rr=(a,b)=>a+R()*(b-a),floor=Math.floor,PI=Math.PI;
  const speckle=(g,S,n,lo,hi,a)=>{for(let k=0;k<n;k++){const v=lo+R()*(hi-lo)|0;g.fillStyle=`rgba(${v},${v},${v},${a})`;g.fillRect(R()*S,R()*S,1+R()*1.5,1+R()*1.5);}};
  const normalFromHeight=(c,str,rep)=>{const S=c.width,H=c.height,src=c.getContext('2d').getImageData(0,0,S,H).data,oc=cv(S,H),g=oc.getContext('2d'),im=g.createImageData(S,H);
    normalPixels(src,S,H,str,im.data);g.putImageData(im,0,0);return tex(oc,false,rep);};
  // facade styles: 0 blue office glass, 1 stone/concrete, 2 brick, 3 condo glass with balconies, 4 black curtain wall, 5 gold glass
  function facadeTextures(style){
    const S=1024,N=16,cs=S/N;
    const ca=cv(S),co=cv(S),ce=cv(S),ch=cv(S),a=ca.getContext('2d'),o=co.getContext('2d'),e=ce.getContext('2d'),hh=ch.getContext('2d');
    const glassy=style===0||style>=3;
    e.fillStyle='#000';e.fillRect(0,0,S,S);hh.fillStyle=glassy?'#eee':'#c8c8c8';hh.fillRect(0,0,S,S);
    const orm=(r,m)=>`rgb(255,${r*255|0},${m*255|0})`;
    a.fillStyle=['#7d858c','#bdb8ae','#8a5642','#e3e6e6','#141518','#6e5622'][style];a.fillRect(0,0,S,S);
    if(style===1&&!REAL)speckle(a,S,30000,150,200,.2);
    if(style===2&&!REAL){
      for(let y=0;y<S;y+=8){a.fillStyle='rgba(50,30,24,.5)';a.fillRect(0,y,S,1.5);for(let x=(y/8%2)*8;x<S;x+=16){a.fillRect(x,y,1.5,8);
        if(R()<.3){a.fillStyle=`rgba(${R()<.5?170:60},${R()<.5?110:40},70,.18)`;a.fillRect(x,y,16,8);a.fillStyle='rgba(50,30,24,.5)';}}}
      for(let y=0;y<S;y+=8){hh.fillStyle='#9a9a9a';hh.fillRect(0,y,S,1.5);}
    }
    o.fillStyle=style===3?orm(.75,0):glassy?orm(.45,.7):orm(style===2?.95:.92,0);o.fillRect(0,0,S,S);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const x=i*cs,y=j*cs;let wx,wy,ww,wh;
      if(style===0||style===4||style===5){wx=x+2;wy=y+2;ww=cs-4;wh=cs-14;}
      else if(style===3){wx=x+1;wy=y+11;ww=cs-2;wh=cs-12;}
      else if(style===1){wx=x+9;wy=y+12;ww=cs-18;wh=cs-26;}
      else{wx=x+17;wy=y+13;ww=cs-34;wh=cs-26;a.fillStyle='#e6e1d6';a.fillRect(wx-3,wy-3,ww+6,wh+7);}
      const v=R();
      a.fillStyle=style===0?`rgb(${120+v*30|0},${140+v*30|0},${165+v*30|0})`:
        style===3?`rgb(${92+v*28|0},${126+v*24|0},${138+v*24|0})`:
        style===4?`rgb(${30+v*14|0},${29+v*12|0},${28+v*10|0})`:
        style===5?`rgb(${186+v*34|0},${146+v*26|0},${64+v*22|0})`:
        `rgb(${70+v*30|0},${82+v*30|0},${96+v*30|0})`;
      a.fillRect(wx,wy,ww,wh);
      if(!glassy&&R()<.3){a.fillStyle='rgba(215,205,185,.75)';a.fillRect(wx,wy,ww,wh*rr(.25,.7));}
      if(style===0){a.fillStyle='#4d555c';a.fillRect(x,y+cs-12,cs,10);}
      if(style===4){a.fillStyle='#0a0a0b';a.fillRect(x,y+cs-12,cs,10);a.fillRect(x,y,3,cs);}
      if(style===5){a.fillStyle='#4f3d12';a.fillRect(x,y+cs-12,cs,10);}
      if(style===2){a.fillStyle='#e6e1d6';a.fillRect(wx+ww/2-1,wy,2,wh);}
      o.fillStyle=`rgb(0,${(glassy?.06:.1)*255|0},${(glassy?1:.9)*255|0})`;o.fillRect(wx,wy,ww,wh);
      if(style===3){ // concrete floor slab + glass balcony rail on most bays
        a.fillStyle='#eef0ef';a.fillRect(x,y,cs,10);o.fillStyle=orm(.8,0);o.fillRect(x,y,cs,10);hh.fillStyle='#fff';hh.fillRect(x,y,cs,10);
        if((i+j*3)%5<3){a.fillStyle='rgba(205,228,232,.5)';a.fillRect(wx,wy+wh*.56,ww,wh*.44);a.fillStyle='rgba(255,255,255,.8)';a.fillRect(wx,wy+wh*.56,ww,2);}
      }
      if(style===2){hh.fillStyle='#f4f4f4';hh.fillRect(wx-3,wy-3,ww+6,wh+7);}
      hh.fillStyle=glassy?'#9c9c9c':'#3c3c3c';hh.fillRect(wx,wy,ww,wh);if(style===0){hh.fillStyle='#c4c4c4';hh.fillRect(x,y+cs-12,cs,10);}
      if(!glassy){const gr=a.createLinearGradient(0,wy+wh,0,wy+wh+22);gr.addColorStop(0,'rgba(35,30,26,.28)');gr.addColorStop(1,'rgba(35,30,26,0)');a.fillStyle=gr;a.fillRect(wx+R()*6,wy+wh+3,ww*rr(.3,.9),22);}
      if(R()<(glassy?.3:.38)){
        const warm=R()<.7,b=rr(.45,1);
        e.fillStyle=warm?`rgb(${255*b|0},${205*b|0},${135*b|0})`:`rgb(${200*b|0},${225*b|0},${255*b|0})`;
        e.fillRect(wx,wy,ww,wh);
      }
    }
    return{map:tex(ca,true),orm:tex(co,false),emis:tex(ce,true),nrm:normalFromHeight(ch,glassy?1.6:2.6)};
  }
  // extra facade designs for the realistic mode, each on the same 16 x 16 window grid as its base style (so floor heights and window rooms still line up).
  // 2·1 Victorian bay-and-gable brick · 2·2 warehouse loft · 2·3 buff-brick 1950s walk-up · 1·1 Beaux-Arts limestone · 1·2 precast concrete with fins
  // 3·1 condo with black & white spandrels · 3·2 condo with terracotta accents · 3·3 1970s slab block · 0·1 green glass with white fins · 0·2 silver ribbon windows
  // (pickStyle chooses one from the building's material, age and type; buildings with nothing to go on get one at random)
  function facadeVariant(style,vr){
    const S=1024,N=16,cs=S/N,ca=cv(S),co=cv(S),ce=cv(S),ch=cv(S),a=ca.getContext('2d'),o=co.getContext('2d'),e=ce.getContext('2d'),hh=ch.getContext('2d');
    const r=mkRng(style*31+vr*7+5),rr2=(x,y)=>x+r()*(y-x),orm=(ro,m)=>`rgb(255,${ro*255|0},${m*255|0})`;
    e.fillStyle='#000';e.fillRect(0,0,S,S);hh.fillStyle='#c8c8c8';hh.fillRect(0,0,S,S);o.fillStyle=orm(.9,0);o.fillRect(0,0,S,S);
    const glass=(x,y,w,h,col,ro,me)=>{a.fillStyle=col||`rgb(${60+r()*25|0},${72+r()*25|0},${84+r()*25|0})`;a.fillRect(x,y,w,h);o.fillStyle=`rgb(0,${(ro||.08)*255|0},${(me||.9)*255|0})`;o.fillRect(x,y,w,h);
      hh.fillStyle='#3c3c3c';hh.fillRect(x,y,w,h);if(r()<.34){const b=rr2(.45,1),warm=r()<.72;e.fillStyle=warm?`rgb(${255*b|0},${205*b|0},${135*b|0})`:`rgb(${200*b|0},${225*b|0},${255*b|0})`;e.fillRect(x,y,w,h);}};
    const bar=(x,y,w,h,col,hv)=>{a.fillStyle=col;a.fillRect(x,y,w,h);o.fillStyle=orm(.85,0);o.fillRect(x,y,w,h);hh.fillStyle=hv||'#f0f0f0';hh.fillRect(x,y,w,h);};
    const brick=(base,mortar,bh,bw)=>{a.fillStyle=base;a.fillRect(0,0,S,S);for(let y=0,k=0;y<S;y+=bh,k++){a.fillStyle=mortar;a.fillRect(0,y,S,1.3);hh.fillStyle='#9a9a9a';hh.fillRect(0,y,S,1.3);
      for(let x=(k%2)*bw/2;x<S;x+=bw){a.fillStyle=mortar;a.fillRect(x,y,1.3,bh);if(r()<.3){a.fillStyle=`rgba(${r()<.5?170:50},${r()<.5?100:35},60,.16)`;a.fillRect(x+1,y+1,bw-1,bh-1);}}}};
    const sill=(x,y,w)=>{bar(x-3,y,w+6,4,'#d9d2c2');a.fillStyle='rgba(30,25,20,.25)';a.fillRect(x-3,y+4,w+6,3);};
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){const x=i*cs,y=j*cs;
      if(j===0&&i===0){ // backgrounds, drawn once
        if(style===2&&vr===1)brick('#8e4e3a','rgba(215,200,180,.55)',8,16);
        if(style===2&&vr===2)brick('#7c3f30','rgba(60,40,32,.6)',8,16);
        if(style===2&&vr===3)brick('#bfa173','rgba(225,215,195,.6)',7,15);
        if(style===1&&vr===1){a.fillStyle='#cfc3a6';a.fillRect(0,0,S,S);for(let k=0;k<26000;k++){const v=150+r()*80|0;a.fillStyle=`rgba(${v},${v-6},${v-20},.18)`;a.fillRect(r()*S,r()*S,2,2);}
          for(let yy=0;yy<S;yy+=16){a.fillStyle='rgba(90,80,60,.35)';a.fillRect(0,yy,S,1.3);hh.fillStyle='#a0a0a0';hh.fillRect(0,yy,S,1.3);}}
        if(style===1&&vr===2){a.fillStyle='#aaa69c';a.fillRect(0,0,S,S);for(let k=0;k<22000;k++){const v=120+r()*90|0;a.fillStyle=`rgba(${v},${v},${v-4},.14)`;a.fillRect(r()*S,r()*S,2,2);}}
        if(style===3){a.fillStyle='#d9dbd9';a.fillRect(0,0,S,S);}
        if(style===0){a.fillStyle=vr===1?'#d6dad8':'#5d646b';a.fillRect(0,0,S,S);}
        o.fillStyle=style===0?orm(.4,.6):orm(style===2?.95:.85,0);o.fillRect(0,0,S,S);}
      if(style===2&&vr===1){ // tall segmental-arched windows, stone sills, a dark brick band each floor, every 4th bay a solid pier
        if(i%4===3){a.fillStyle='rgba(60,25,18,.22)';a.fillRect(x+6,y,cs-12,cs);hh.fillStyle='#e0e0e0';hh.fillRect(x+6,y,cs-12,cs);continue;}
        const wx=x+20,ww=cs-40,wy=y+12,wh=cs-24;a.fillStyle='#a9654b';a.beginPath();a.ellipse(wx+ww/2,wy+4,ww/2+5,8,0,PI,0);a.fill();
        a.fillStyle='rgba(40,20,15,.5)';for(let k=-2;k<=2;k++){a.save();a.translate(wx+ww/2,wy+6);a.rotate(k*.32);a.fillRect(-.6,-12,1.2,8);a.restore();}
        bar(wx-2,wy,ww+4,wh,'#eae4d6');glass(wx+2,wy+3,ww-4,wh-5);bar(wx+ww/2-1,wy+3,2,wh-5,'#eae4d6');bar(wx+2,wy+wh*.45,ww-4,2,'#eae4d6');sill(wx,wy+wh,ww);
        a.fillStyle='rgba(50,22,16,.35)';a.fillRect(x,y+cs-3,cs,3);}
      else if(style===2&&vr===2){ // loft: big multi-pane steel windows, concrete lintels
        const wx=x+6,ww=cs-12,wy=y+9,wh=cs-18;bar(x,wy-6,cs,6,'#b8b2a6');glass(wx,wy,ww,wh,`rgb(${50+r()*20|0},${58+r()*20|0},${62+r()*20|0})`);
        a.fillStyle='#1d1e20';o.fillStyle=orm(.4,.8);for(let k=0;k<=3;k++){a.fillRect(wx+k*(ww/3)-1,wy,2,wh);o.fillRect(wx+k*(ww/3)-1,wy,2,wh);}for(let k=0;k<=4;k++){a.fillRect(wx,wy+k*(wh/4)-1,ww,2);o.fillRect(wx,wy+k*(wh/4)-1,ww,2);}
        if(r()<.25){a.fillStyle='rgba(220,215,200,.75)';a.fillRect(wx+1,wy+1,ww-2,wh*rr2(.2,.5));}}
      else if(style===2&&vr===3){ // buff brick walk-up: wide aluminium sliders, precast sill band
        const wx=x+5,ww=cs-10,wy=y+20,wh=cs-36;bar(x,wy+wh,cs,5,'#e2ddd0');bar(wx-2,wy-2,ww+4,wh+4,'#c9ccce');glass(wx,wy,ww,wh);bar(wx+ww*.5-1,wy,2,wh,'#c9ccce');
        if(r()<.35){a.fillStyle=`rgba(${200+r()*40|0},${190+r()*30|0},${160+r()*30|0},.8)`;a.fillRect(wx,wy,ww*rr2(.3,.5),wh);}}
      else if(style===1&&vr===1){ // limestone: tall windows, projecting cornice heads with shadow, keystone, deep reveals
        const wx=x+14,ww=cs-28,wy=y+12,wh=cs-22;bar(wx-5,wy-7,ww+10,5,'#e6dcc4');a.fillStyle='rgba(40,32,20,.4)';a.fillRect(wx-5,wy-2,ww+10,3);
        bar(wx+ww/2-4,wy-9,8,9,'#ece3cc');a.fillStyle='rgba(50,40,25,.45)';a.fillRect(wx,wy,ww,3);a.fillRect(wx,wy,3,wh);
        glass(wx+3,wy+3,ww-3,wh-3);bar(wx+ww/2,wy+3,2,wh-3,'#e8e0cc');bar(wx+3,wy+wh*.36,ww-3,2,'#e8e0cc');sill(wx,wy+wh,ww);}
      else if(style===1&&vr===2){ // precast concrete: vertical fins throw shadow beside each window
        const wx=x+10,ww=cs-20,wy=y+4,wh=cs-16;glass(wx,wy,ww,wh,`rgb(${46+r()*20|0},${54+r()*20|0},${60+r()*20|0})`);
        bar(x,y,8,cs,'#c3bfb5','#ffffff');a.fillStyle='rgba(30,30,28,.35)';a.fillRect(x+8,y,6,cs);bar(x,y+cs-12,cs,12,'#b3afa5','#eeeeee');}
      else if(style===3&&vr===3){ // 1970s slab block (St. James Town, Thorncliffe): a concrete balcony slab every floor, brown brick piers, sliding doors behind steel pickets
        bar(x,y,cs,8,'#d6d3cb','#ffffff');
        if(i%4===3){a.fillStyle='#7b5441';a.fillRect(x,y+8,cs,cs-8);for(let yy=y+8;yy<y+cs;yy+=6){a.fillStyle='rgba(205,190,170,.45)';a.fillRect(x,yy,cs,1);hh.fillStyle='#a8a8a8';hh.fillRect(x,yy,cs,1);}}
        else{a.fillStyle='#8f897f';a.fillRect(x,y+8,cs,cs-8);hh.fillStyle='#8a8a8a';hh.fillRect(x,y+8,cs,cs-8);
          glass(x+6,y+12,cs-12,cs-14,`rgb(${44+r()*18|0},${52+r()*18|0},${58+r()*18|0})`,.08,.7);bar(x+cs/2-1,y+12,2,cs-14,'#8f9294');
          if(r()<.3){a.fillStyle=`rgba(${190+r()*50|0},${180+r()*40|0},${150+r()*40|0},.8)`;a.fillRect(x+6,y+12,(cs-12)*rr2(.3,.6),cs-14);}
          const ry=y+cs-25;bar(x,ry,cs,3,'#2b2c2e');a.fillStyle='#2b2c2e';o.fillStyle=orm(.5,.8);hh.fillStyle='#d0d0d0';for(let k=2;k<cs;k+=5){a.fillRect(x+k,ry,1.4,y+cs-ry);o.fillRect(x+k,ry,1.4,y+cs-ry);hh.fillRect(x+k,ry,1.4,y+cs-ry);}}}
      else if(style===3){ // condo: floor slabs, full-height glass, spandrel colours stacked in vertical bands
        const band=vr===1?(i%5<2?'#1e2124':'#f1f2f0'):(i%6===0||i%6===1?'#b5582f':'#e9e7e2');const wx=x+2,ww=cs-4,wy=y+10,wh=cs-11;
        bar(x,y,cs,9,'#eeefed','#ffffff');if(vr===1&&i%5<2){bar(wx,wy,ww,wh,band,'#e0e0e0');glass(wx+4,wy+8,ww-8,wh-12,'rgb(38,46,52)',.06,.6);}
        else{glass(wx,wy,ww,wh,vr===2?`rgb(${70+r()*20|0},${104+r()*20|0},${102+r()*20|0})`:`rgb(${80+r()*24|0},${108+r()*24|0},${124+r()*24|0})`,.06,.4);if(vr===2&&i%6<2)bar(wx,wy+wh*.55,ww,wh*.45,band);}
        if((i+j)%3===0){a.fillStyle='rgba(215,232,236,.45)';a.fillRect(wx,wy+wh*.58,ww,wh*.42);a.fillStyle='rgba(255,255,255,.8)';a.fillRect(wx,wy+wh*.58,ww,2);}}
      else if(style===0&&vr===1){ // green glass curtain wall, white vertical fins every module
        glass(x+1,y+1,cs-2,cs-2,`rgb(${78+r()*20|0},${120+r()*22|0},${108+r()*20|0})`,.05,.95);bar(x,y+cs-9,cs,7,'#6f8a80','#dddddd');bar(x,y,5,cs,'#eef0ee','#ffffff');bar(x+cs/2-1,y,2,cs,'#cfd5d2');}
      else if(style===0&&vr===2){ // silver ribbon windows over metal spandrels
        bar(x,y+cs*.55,cs,cs*.45,'#7d858d','#dddddd');a.fillStyle='rgba(255,255,255,.08)';a.fillRect(x,y+cs*.55,cs,3);glass(x,y+2,cs,cs*.55-2,`rgb(${88+r()*20|0},${102+r()*20|0},${116+r()*20|0})`,.05,1);bar(x,y,cs,2,'#adb4ba');bar(x+cs-2,y,2,cs*.55,'#3c4046');}
    }
    const T={map:tex(ca,true),orm:tex(co,false),emis:tex(ce,true),nrm:normalFromHeight(ch,style===0||style===3?1.6:2.6)};return T;}
  return key[0]==='f'?facadeTextures(+key[1]):facadeVariant(+key[1],+key[2]);
}

// landmark facades ('l10' … 'l20', the style numbers of STY in src/game/04-world.js): each a full PBR set (colour, roughness/metal,
// night windows, relief) tiled like the generic facades, drawn here so they come out of the facade workers with the rest
export const LANDMARK_KEYS=Array.from({length:11},(_,k)=>'l'+(10+k));
export function buildLandmark(key,{cv,tex}){
  const R=mkRng(key.split('').reduce((h,c)=>h*31+c.charCodeAt(0)|0,9173)),rr=(a,b)=>a+R()*(b-a),floor=Math.floor,PI=Math.PI,cos=Math.cos,sin=Math.sin;
  const speckle=(g,S,n,lo,hi,a)=>{for(let k=0;k<n;k++){const v=lo+R()*(hi-lo)|0;g.fillStyle=`rgba(${v},${v},${v},${a})`;g.fillRect(R()*S,R()*S,1+R()*1.5,1+R()*1.5);}};
  const normalFromHeight=(c,str,rep)=>{const S=c.width,H=c.height,src=c.getContext('2d').getImageData(0,0,S,H).data,oc=cv(S,H),g=oc.getContext('2d'),im=g.createImageData(S,H);
    normalPixels(src,S,H,str,im.data);g.putImageData(im,0,0);return tex(oc,false,rep);};
  const STY={ARCH:10,CRYS:11,RIB:12,CHGL:13,SHARP:14,RTH:15,TITAN:16,GALL:17,BRUT:18,ROOF:19,STAD:20},st=+key.slice(1),T={};
function texSet(W,H,fn,str){const ca=cv(W,H),ce=cv(W,H),ch=cv(W,H),co=cv(W,H),a=ca.getContext('2d'),e=ce.getContext('2d'),h=ch.getContext('2d'),o=co.getContext('2d');
  e.fillStyle='#000';e.fillRect(0,0,W,H);h.fillStyle='#c8c8c8';h.fillRect(0,0,W,H);o.fillStyle='rgb(255,235,0)';o.fillRect(0,0,W,H);
  fn(a,e,h,o,W,H);return{map:tex(ca,true),orm:tex(co,false),emis:tex(ce,true),nrm:normalFromHeight(ch,str||2.2)};}
const ORM=(r,m)=>`rgb(255,${r*255|0},${m*255|0})`;
const litWin=(e,x,y,w,h,p)=>{if(R()<p){const b=rr(.45,1),warm=R()<.75;e.fillStyle=warm?`rgb(${255*b|0},${200*b|0},${130*b|0})`:`rgb(${200*b|0},${222*b|0},${255*b|0})`;e.fillRect(x,y,w,h);}};
  // 10 · Romanesque / Gothic stone: coursed ashlar, round-arched windows with voussoirs, a string course every floor (cell 3 m x 4.2 m)
  if(st===STY.ARCH)T[st]=texSet(1024,1024,(a,e,h,o)=>{const cs=64;
    a.fillStyle='#c4b49c';a.fillRect(0,0,1024,1024);speckle(a,1024,26000,120,210,.16);
    for(let y=0;y<1024;y+=11){a.fillStyle='rgba(70,55,40,.32)';a.fillRect(0,y,1024,1.4);h.fillStyle='#9a9a9a';h.fillRect(0,y,1024,1.4);
      for(let x=((y/11)%2)*14;x<1024;x+=28){a.fillRect(x,y,1.3,11);if(R()<.35){a.fillStyle=`rgba(${R()<.5?255:60},${R()<.5?220:40},180,.07)`;a.fillRect(x,y,28,11);a.fillStyle='rgba(70,55,40,.32)';}}}
    for(let j=0;j<16;j++)for(let i=0;i<16;i++){const x=i*cs,y=j*cs,ww=26,cx=x+cs/2,top=y+14,bot=y+56,rx=ww/2,ry=rx*3/4.2;
      // string course at the floor line
      a.fillStyle='#d8cbb5';a.fillRect(x,y+cs-5,cs,5);h.fillStyle='#e8e8e8';h.fillRect(x,y+cs-5,cs,5);
      // voussoirs + window
      a.fillStyle='#ddd0b8';a.beginPath();a.ellipse(cx,top+ry,rx+5,ry+5,0,PI,0);a.lineTo(cx+rx+5,bot);a.lineTo(cx-rx-5,bot);a.fill();
      a.fillStyle='rgba(80,62,45,.5)';for(let k=0;k<=8;k++){const t=PI+k/8*PI;a.fillRect(cx+cos(t)*(rx+2.5)-.6,top+ry+sin(t)*(ry+2.5)-.6,1.4,1.4);}
      const v=R();a.fillStyle=`rgb(${38+v*20|0},${44+v*20|0},${52+v*22|0})`;a.beginPath();a.ellipse(cx,top+ry,rx,ry,0,PI,0);a.lineTo(cx+rx,bot);a.lineTo(cx-rx,bot);a.fill();
      a.fillStyle='#cfc2aa';a.fillRect(cx-1,top,2,bot-top);a.fillRect(cx-rx,top+ry+10,ww,2);a.fillRect(cx-rx-4,bot,ww+8,4);
      h.fillStyle='#3a3a3a';h.beginPath();h.ellipse(cx,top+ry,rx,ry,0,PI,0);h.lineTo(cx+rx,bot);h.lineTo(cx-rx,bot);h.fill();
      o.fillStyle=ORM(.08,.9);o.fillRect(cx-rx,top,ww,bot-top);
      if(R()<.36){e.save();e.beginPath();e.ellipse(cx,top+ry,rx,ry,0,PI,0);e.lineTo(cx+rx,bot);e.lineTo(cx-rx,bot);e.clip();litWin(e,cx-rx,top,ww,bot-top,1);e.restore();}}
  },2.4);
  // 11 · ROM Crystal: brushed aluminium bands broken by slanting glass slashes
  if(st===STY.CRYS)T[st]=texSet(1024,1024,(a,e,h,o)=>{
    for(let y=0;y<1024;y+=16){const v=R()*14;a.fillStyle=`rgb(${184+v|0},${188+v|0},${192+v|0})`;a.fillRect(0,y,1024,16);a.fillStyle='rgba(90,95,100,.6)';a.fillRect(0,y,1024,1.5);h.fillStyle='#8a8a8a';h.fillRect(0,y,1024,1.5);}
    o.fillStyle=ORM(.38,.85);o.fillRect(0,0,1024,1024);
    for(let k=0;k<9;k++){const x=R()*1024,y=R()*1024,L=rr(260,620),an=rr(-.7,.7)+(R()<.5?0:PI/2*.0),w=rr(10,26);
      for(const dx of[-1024,0,1024])for(const dy of[-1024,0,1024]){a.save();a.translate(x+dx,y+dy);a.rotate(an);a.fillStyle='#1b232b';a.fillRect(-L/2,-w/2,L,w);a.fillStyle='rgba(140,170,190,.35)';a.fillRect(-L/2,-w/2,L,2);a.restore();
        e.save();e.translate(x+dx,y+dy);e.rotate(an);e.fillStyle='rgb(255,226,170)';e.globalAlpha=.8;e.fillRect(-L/2,-w/2,L,w);e.restore();
        o.save();o.translate(x+dx,y+dy);o.rotate(an);o.fillStyle=ORM(.05,1);o.fillRect(-L/2,-w/2,L,w);o.restore();
        h.save();h.translate(x+dx,y+dy);h.rotate(an);h.fillStyle='#555';h.fillRect(-L/2,-w/2,L,w);h.restore();}}
  },1.6);
  // 12 · City Hall's precast concrete shells: closely spaced vertical ribs, no windows
  if(st===STY.RIB)T[st]=texSet(512,512,(a,e,h,o)=>{a.fillStyle='#dcd9d1';a.fillRect(0,0,512,512);speckle(a,512,9000,150,215,.2);
    for(let x=0;x<512;x+=16){const g=a.createLinearGradient(x,0,x+16,0);g.addColorStop(0,'rgba(60,58,52,.22)');g.addColorStop(.35,'rgba(255,255,255,.12)');g.addColorStop(1,'rgba(60,58,52,.05)');a.fillStyle=g;a.fillRect(x,0,16,512);
      const hg=h.createLinearGradient(x,0,x+16,0);hg.addColorStop(0,'#666');hg.addColorStop(.4,'#eee');hg.addColorStop(1,'#999');h.fillStyle=hg;h.fillRect(x,0,16,512);}
    o.fillStyle=ORM(.9,0);o.fillRect(0,0,512,512);
    for(let y=0;y<512;y+=79){a.fillStyle='rgba(70,66,60,.25)';a.fillRect(0,y,512,1.5);}
  },3);
  // 13 · City Hall's inner faces: tall narrow windows between thin white concrete mullions (1.5 m bays)
  if(st===STY.CHGL)T[st]=texSet(1024,1024,(a,e,h,o)=>{const cw=32,chh=64;a.fillStyle='#e9e7e1';a.fillRect(0,0,1024,1024);o.fillStyle=ORM(.85,0);o.fillRect(0,0,1024,1024);h.fillStyle='#e0e0e0';h.fillRect(0,0,1024,1024);
    for(let j=0;j<16;j++)for(let i=0;i<32;i++){const x=i*cw,y=j*chh,v=R();a.fillStyle=`rgb(${34+v*18|0},${52+v*18|0},${60+v*20|0})`;a.fillRect(x+4,y+6,cw-8,chh-17);
      a.fillStyle='rgba(150,180,190,.3)';a.fillRect(x+4,y+6,cw-8,3);o.fillStyle=ORM(.06,1);o.fillRect(x+4,y+6,cw-8,chh-17);h.fillStyle='#555';h.fillRect(x+4,y+6,cw-8,chh-17);litWin(e,x+4,y+6,cw-8,chh-17,.3);}
  },2);
  // 14 · Sharp Centre "tabletop": white skin with a scatter of black pixels and a few windows (one 9 m storey band, 40 m wide)
  if(st===STY.SHARP)T[st]=texSet(1024,256,(a,e,h,o)=>{a.fillStyle='#f1f1ee';a.fillRect(0,0,1024,256);o.fillStyle=ORM(.55,.1);o.fillRect(0,0,1024,256);
    for(let k=0;k<170;k++){const s=[6,9,13,18,26][floor(R()*5)],x=floor(R()*1024/6)*6,y=floor(R()*256/6)*6,w=s*(R()<.5?1:2);a.fillStyle='#121212';a.fillRect(x,y,w,s);}
    for(let k=0;k<14;k++){const x=R()*980,y=rr(60,170),w=rr(30,90),hh=rr(16,40);a.fillStyle='#29323a';a.fillRect(x,y,w,hh);o.fillStyle=ORM(.06,1);o.fillRect(x,y,w,hh);litWin(e,x,y,w,hh,.7);}
  },.8);
  // 15 · Roy Thomson Hall: diamond lattice of blue-grey glass on a silver frame
  if(st===STY.RTH)T[st]=texSet(512,512,(a,e,h,o)=>{a.fillStyle='#c9ced2';a.fillRect(0,0,512,512);o.fillStyle=ORM(.3,.9);o.fillRect(0,0,512,512);h.fillStyle='#eee';h.fillRect(0,0,512,512);
    const n=4,s=512/n;for(let j=-1;j<=n;j++)for(let i=-1;i<=n;i++)for(const off of[0,.5]){const cx=(i+off)*s,cy=(j+off)*s,r=s/2-4,v=R();
      const path=g=>{g.beginPath();g.moveTo(cx,cy-r);g.lineTo(cx+r,cy);g.lineTo(cx,cy+r);g.lineTo(cx-r,cy);g.closePath();};
      a.fillStyle=`rgb(${78+v*22|0},${90+v*22|0},${104+v*22|0})`;path(a);a.fill();o.fillStyle=ORM(.05,1);path(o);o.fill();h.fillStyle='#888';path(h);h.fill();
      e.fillStyle=`rgba(255,${200+v*30|0},140,${.35+v*.4})`;path(e);e.fill();}
  },1.4);
  // 16 · AGO's blue titanium cladding: overlapping shingles that catch the light differently
  if(st===STY.TITAN)T[st]=texSet(512,512,(a,e,h,o)=>{for(let y=0;y<512;y+=32)for(let x=((y/32)%2)*24;x<560;x+=48){const v=R();a.fillStyle=`rgb(${62+v*22|0},${110+v*30|0},${178+v*30|0})`;a.fillRect(x-24,y,46,30);
      a.fillStyle='rgba(20,40,80,.35)';a.fillRect(x-24,y+28,46,2);h.fillStyle=`rgb(${150+v*80|0},${150+v*80|0},${150+v*80|0})`;h.fillRect(x-24,y,46,30);}
    o.fillStyle=ORM(.3,.95);o.fillRect(0,0,512,512);},1.2);
  // 17 · AGO Galleria Italia: Douglas-fir ribs behind the billowing glass wall on Dundas
  if(st===STY.GALL)T[st]=texSet(1024,512,(a,e,h,o)=>{const g=a.createLinearGradient(0,0,0,512);g.addColorStop(0,'#9fb6c4');g.addColorStop(1,'#5d7282');a.fillStyle=g;a.fillRect(0,0,1024,512);o.fillStyle=ORM(.06,1);o.fillRect(0,0,1024,512);
    for(let x=0;x<1024;x+=43){a.fillStyle='#9a6a3e';a.fillRect(x,0,9,512);a.fillStyle='rgba(255,220,170,.25)';a.fillRect(x,0,2,512);o.fillStyle=ORM(.7,0);o.fillRect(x,0,9,512);h.fillStyle='#fff';h.fillRect(x,0,9,512);e.fillStyle='rgba(255,190,120,.55)';e.fillRect(x+9,0,34,512);}
    for(let y=0;y<512;y+=85){a.fillStyle='rgba(220,225,230,.7)';a.fillRect(0,y,1024,3);}
  },1.2);
  // 18 · board-formed concrete (Moriyama's Science Centre, Robarts): heavy horizontal formwork, deep-set ribbon windows
  if(st===STY.BRUT)T[st]=texSet(1024,1024,(a,e,h,o)=>{a.fillStyle='#a9a59c';a.fillRect(0,0,1024,1024);speckle(a,1024,30000,120,200,.2);o.fillStyle=ORM(.92,0);o.fillRect(0,0,1024,1024);
    for(let y=0;y<1024;y+=16){const v=R()*16;a.fillStyle=`rgba(${80+v|0},${78+v|0},${72+v|0},.18)`;a.fillRect(0,y,1024,2);h.fillStyle='#9a9a9a';h.fillRect(0,y,1024,2);}
    for(let j=0;j<4;j++){const y=j*256+150;a.fillStyle='#1e2328';a.fillRect(0,y,1024,46);a.fillStyle='rgba(0,0,0,.35)';a.fillRect(0,y-10,1024,10);h.fillStyle='#303030';h.fillRect(0,y,1024,46);o.fillStyle=ORM(.08,1);o.fillRect(0,y,1024,46);
      for(let x=0;x<1024;x+=64){a.fillStyle='#6d6a64';a.fillRect(x,y,4,46);litWin(e,x+4,y,60,46,.35);}}
  },2.6);
  // 19 · flat roofs: tar-and-gravel / membrane with seams, drains and weathering streaks (8 m tile)
  if(st===STY.ROOF)T[st]=texSet(512,512,(a,e,h,o)=>{a.fillStyle='#8d8b86';a.fillRect(0,0,512,512);speckle(a,512,26000,90,190,.35);o.fillStyle=ORM(.96,0);o.fillRect(0,0,512,512);
    for(let k=0;k<26;k++){const g=a.createRadialGradient(R()*512,R()*512,0,R()*512,R()*512,rr(30,120));{const v=R()<.5?40:200;g.addColorStop(0,`rgba(${v},${v},${v-4},.12)`);}g.addColorStop(1,'rgba(0,0,0,0)');a.fillStyle=g;a.fillRect(0,0,512,512);}
    for(let y=0;y<512;y+=64){a.fillStyle='rgba(50,48,45,.35)';a.fillRect(0,y,512,2);h.fillStyle='#e6e6e6';h.fillRect(0,y,512,3);}
    a.fillStyle='#3a3a3a';a.beginPath();a.arc(256,256,7,0,7);a.fill();h.fillStyle='#555';h.beginPath();h.arc(256,256,7,0,7);h.fill();},1.2);
  // 20 · Rogers Centre: white precast panels between deep structural ribs, dark concourse openings, a blue band under the roof (32 m x 40 m tile)
  if(st===STY.STAD)T[st]=texSet(1024,1280,(a,e,h,o,W,H)=>{a.fillStyle='#dcdcd8';a.fillRect(0,0,W,H);speckle(a,W,22000,170,235,.18);o.fillStyle=ORM(.8,0);o.fillRect(0,0,W,H);h.fillStyle='#bcbcbc';h.fillRect(0,0,W,H);
    const y=m=>H-m/40*H; // metres up the wall -> pixels
    for(const [m0,m1] of[[4.5,7],[15,17.5],[26,28.5]]){a.fillStyle='#24272b';a.fillRect(0,y(m1),W,y(m0)-y(m1));h.fillStyle='#4a4a4a';h.fillRect(0,y(m1),W,y(m0)-y(m1));o.fillStyle=ORM(.3,.1);o.fillRect(0,y(m1),W,y(m0)-y(m1));
      for(let x=0;x<W;x+=21){a.fillStyle='rgba(255,255,255,.1)';a.fillRect(x,y(m1),2,y(m0)-y(m1));}if(m0===4.5)for(let x=0;x<W;x+=64)litWin(e,x+6,y(m1),52,y(m0)-y(m1),.6);}
    for(let x=0;x<W;x+=256){const g=a.createLinearGradient(x,0,x+64,0);g.addColorStop(0,'#c9c9c4');g.addColorStop(.5,'#f2f2ee');g.addColorStop(1,'#b5b5b0');a.fillStyle=g;a.fillRect(x,0,64,H);
      const hg=h.createLinearGradient(x,0,x+64,0);hg.addColorStop(0,'#888');hg.addColorStop(.5,'#fff');hg.addColorStop(1,'#888');h.fillStyle=hg;h.fillRect(x,0,64,H);}
    for(let m=0;m<40;m+=3.5){a.fillStyle='rgba(90,90,85,.25)';a.fillRect(0,y(m),W,2);}
    a.fillStyle='#1d5fd1';a.fillRect(0,y(33),W,y(31.6)-y(33));e.fillStyle='rgba(60,130,255,.6)';e.fillRect(0,y(33),W,y(31.6)-y(33));},2.4);
  return T[st];
}
