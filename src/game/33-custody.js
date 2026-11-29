// Six City — hospitals and police divisions. One of the game's modules; they load in numbered order (src/game/index.js).
import './32-winter.js';
import { __gs, __late, later } from './shared.js';
import { hypot } from './01-core.js';
import { SPOTS } from './05-landmarks.js';
import { G, flash, player } from './08-input.js';
import { SAVE } from './11-missions.js';
import { PANEL, money, openPanel } from './13-homes.js';
import * as CU from '../custody.js';
later({stepCustody:()=>stepCustody});

/* ============================== the front desk ==============================
   Getting knocked out or arrested is handled in 10-police.js (respawn) with the rules in src/custody.js: you come round
   at the nearest real hospital or police division. At 3★ and up the police keep guns as evidence; they wait at the
   front desk of the division that booked you. Walk up to the door and press E to pay the release fee and take them
   back. Buy the same gun again at Bullet Barn and the desk stops holding it. */
if(!SAVE.seized||typeof SAVE.seized!=='object')SAVE.seized={};
const ARM=()=>__late.ARM;
let tidyT=0;

function deskHere(){if(G.car||__gs.IN)return null;
  for(const d of SPOTS.stations){const k=SAVE.seized[d.id];if(k&&k.length&&hypot(player.x-d.x,player.z-d.z)<4)return{d,k};}return null;}
const names=k=>k.map(i=>__late.WEAPONS[i].n).join(', ');

function deskPanel({d,k}){const fee=CU.releaseFee(k);
  openPanel(d.name.toUpperCase()+' · FRONT DESK',`"Property release? Sign here." They're holding your ${names(k)}. You have ${money(G.cash)}.`,[
    {label:`Pay the release fee — ${money(fee)}`,off:G.cash<fee,fn:()=>{G.cash-=fee;const A=ARM();for(const i of k)A.own[i]=true;
      SAVE.guns=A.own.map((v,j)=>v?j:-1).filter(j=>j>=0);delete SAVE.seized[d.id];__late.selectWeapon(k[k.length-1]);
      flash('GUNS RELEASED',1.8);__late.click();__gs.saveGame();}},
    {label:'Not today',fn:()=>{}}]);}

const interact0=__gs.interact;
__gs.interact=function(){if(!PANEL&&!G.busy){const h=deskHere();if(h){deskPanel(h);return;}}interact0();};

function stepCustody(dt){
  G.custodyHint='';
  if((tidyT-=dt)<=0){tidyT=2;const A=ARM();if(A){const s=CU.dropOwned(SAVE.seized,A.own);if(JSON.stringify(s)!==JSON.stringify(SAVE.seized))SAVE.seized=s;}}
  const h=deskHere();if(h)G.custodyHint=`Press E to collect your ${names(h.k)} from the front desk (${money(CU.releaseFee(h.k))})`;}

export { stepCustody };
