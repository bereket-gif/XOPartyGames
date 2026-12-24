import {COLORS,esc} from '../js/config.js';
// 52-cell main track (row,col), starts at indices 0/13/26/39
export const TRACK=[[6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],[8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0]];
export const SAFE=new Set([0,8,13,21,26,34,39,47]); // ⭐ starts + gold stars — no capture here
const HOME=[[[7,1],[7,2],[7,3],[7,4],[7,5]],[[1,7],[2,7],[3,7],[4,7],[5,7]],[[7,13],[7,12],[7,11],[7,10],[7,9]],[[13,7],[12,7],[11,7],[10,7],[9,7]]];
const BASE=[[[2,2],[2,3],[3,2],[3,3]],[[2,11],[2,12],[3,11],[3,12]],[[11,11],[11,12],[12,11],[12,12]],[[11,2],[11,3],[12,2],[12,3]]];
const globalIdx=(p,prog)=>(p*13+prog)%52;
function movable(s,p,r){return s.pawns[p].map((prog,i)=>({i,prog})).filter(({prog})=>
  prog===-1 ? r===6 : prog<56 && prog+r<=56).map(x=>x.i)}
function applyMove(s,p,i,r){
  let prog=s.pawns[p][i]; prog = prog===-1?0:prog+r; s.pawns[p][i]=prog; let extra=(r===6);
  if(prog>=0&&prog<=50){const g=globalIdx(p,prog);
    if(SAFE.has(g))s.msg='⭐ Safe star — protected!';
    else for(let q=0;q<s.pawns.length;q++){if(q===p)continue;
      s.pawns[q]=s.pawns[q].map(op=>{if(op>=0&&op<=50&&globalIdx(q,op)===g){extra=true;s.msg='💥 Captured! Extra roll';return -1}return op})}}
  if(prog===56){extra=true;s.msg='🏠 Pawn home! Extra roll'}
  if(s.pawns[p].every(v=>v===56)){s.winner=p;return}
  if(!extra)s.turn=(p+1)%s.pawns.length;
}
export const ludo={
 init:(n,starter=0)=>({pawns:Array.from({length:n},()=>Array(4).fill(-1)),turn:starter,winner:null,
   dice:null,awaitMove:false,sixes:0,openingRolls:Array(n).fill(0),msg:'⭐ Safe Mode: star squares protect pawns. Roll 6 to come out'}),
 move(s,p,a){
  if(s.winner!==null||s.turn!==p)return s;
  if(a.type==='roll'&&!s.awaitMove){
    // opening help: guaranteed 6 by 4th opening roll until first pawn out, then fully random
    const noneOut=s.pawns[p].every(v=>v===-1);
    let r=1+Math.floor(Math.random()*6);
    if(noneOut){s.openingRolls[p]++;if(s.openingRolls[p]>=4&&r!==6){r=6;s.msg='🎲 Opening help — 6!'} }
    s.dice=r;
    if(r===6){s.sixes++;if(s.sixes>=3){s.msg='Three 6s in a row — turn skipped!';s.sixes=0;s.dice=null;s.turn=(p+1)%s.pawns.length;return s}
      if(s.sixes===2)s.msg='⚠️ Two 6s — one more and turn is skipped!'} else s.sixes=0;
    const mv=movable(s,p,r);
    if(mv.length===0){s.msg='No move — auto pass';s.dice=null;s.turn=(p+1)%s.pawns.length;return s}
    if(mv.length===1){applyMove(s,p,mv[0],r);s.dice=null;s.awaitMove=false;return s} // auto-play single coin
    s.awaitMove=true;s.msg='Tap a glowing pawn';return s;
  }
  if(a.type==='pawn'&&s.awaitMove){
    if(!movable(s,p,s.dice).includes(a.i))return s;
    applyMove(s,p,a.i,s.dice);s.dice=null;s.awaitMove=false;return s;
  }
  return s},
 render(s,ctx){
  const cellMap={};TRACK.forEach(([r,c],gi)=>cellMap[r+','+c]={safe:SAFE.has(gi)});
  HOME.forEach((h,p)=>h.forEach(([r,c])=>cellMap[r+','+c]={home:p}));
  const pawnsAt={};
  s.pawns.forEach((list,p)=>list.forEach((prog,i)=>{
    let rc; if(prog===-1)rc=BASE[p][i]; else if(prog<=50)rc=TRACK[globalIdx(p,prog)];
    else if(prog<=55)rc=HOME[p][prog-51]; else rc=[7,7];
    (pawnsAt[rc[0]+','+rc[1]]??=[]).push({p,i,prog})}));
  const mv=s.awaitMove?movable(s,s.turn,s.dice):[];
  let html='<div class="ludo">';
  for(let r=0;r<15;r++)for(let c=0;c<15;c++){
    const info=cellMap[r+','+c]||{};const here=pawnsAt[r+','+c]||[];
    const baseP=BASE.findIndex(b=>b.some(([br,bc])=>br===r&&bc===c));
    html+=`<div class="lc ${info.safe?'safe':''} ${info.home!==undefined?'home'+info.home:''}" ${baseP>=0&&r<6||baseP>=0?`style="background:${COLORS[baseP]}33"`:''}>${info.safe&&!here.length?'⭐':''}${here.map(({p,i})=>`<div class="pawn ${p===s.turn&&mv.includes(i)?'movable':''}" data-pawn="${i}" style="background:${COLORS[p]}">${i+1}</div>`).join('')}</div>`;
  }
  html+='</div>';
  html+=`<p>${esc(s.msg||'')}</p><div class="big">${s.dice?'🎲 '+s.dice:''}</div>`;
  if(!s.awaitMove&&s.winner===null)html+=`<button data-move="roll">Roll — ${esc(ctx.players[s.turn].name)}</button>`;
  return html;
 }
};
