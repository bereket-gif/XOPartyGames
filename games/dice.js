export const dice={
 init:(n,starter=0)=>({pos:Array(n).fill(0),turn:starter,winner:null,last:null,msg:'First to 30. Roll 6 = roll again'}),
 move(s,p){if(s.winner!==null||s.turn!==p)return s;const r=1+Math.floor(Math.random()*6);s.last=r;s.pos[p]+=r;
  if(s.pos[p]>=30)s.winner=p;else if(r!==6)s.turn=(p+1)%s.pos.length;s.msg=r===6?'🎲 6 — roll again!':'Rolled '+r;return s},
 render(s,ctx){return `${s.pos.map((v,i)=>`<p><b>${ctx.players[i].name}</b> ${v}/30</p><div style="height:14px;background:#ffffff22;border-radius:99px"><div style="height:100%;width:${Math.min(100,v/30*100)}%;background:#facc15;border-radius:99px"></div></div>`).join('')}
 <div class="big">${s.last?'🎲 '+s.last:'🎲'}</div><button data-move="roll">Roll — ${ctx.players[s.turn].name}</button>`}
};
