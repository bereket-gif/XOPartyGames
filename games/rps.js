const beats={rock:'scissors',paper:'rock',scissors:'paper'};
export const rps={
 init:n=>({choices:Array(n).fill(null),winner:null,draw:false,turn:0,msg:'Everyone pick — hidden until all picked',reveal:false}),
 move(s,p,a){if(s.reveal||s.choices[p])return s;s.choices[p]=a.choice;
  if(s.choices.every(Boolean)){s.reveal=true;const uniq=[...new Set(s.choices)];
   if(uniq.length===1||uniq.length===3){s.draw=true;s.msg='Draw!'}
   else{const w=uniq.find(x=>beats[x]===uniq.find(y=>y!==x));const winners=s.choices.map((c,i)=>c===w?i:-1).filter(i=>i>=0);
    if(winners.length===1){s.winner=winners[0];s.msg='Winner!'}else{s.draw=true;s.msg='Draw between winners'}}}
  else s.turn=s.choices.findIndex(c=>!c);return s},
 // hide other players' choices before reveal (online sanitising + same-phone pass screen handled in screen)
 sanitize(s,me){const c=structuredClone(s);if(!c.reveal)c.choices=c.choices.map((v,i)=>i===me?v:(v?'hidden':null));return c},
 render(s,ctx){const icons={rock:'✊',paper:'✋',scissors:'✌️'};
  if(s.reveal)return `<div class="big">${s.choices.map(c=>icons[c]).join(' ')}</div><p>${s.choices.map((c,i)=>ctx.players[i].name+': '+c).join(' · ')}</p>`;
  return `<div class="row" style="justify-content:center">${Object.keys(icons).map(c=>`<button data-move="${c}" style="font-size:34px">${icons[c]}<br><span class="small">${c}</span></button>`).join('')}</div>
  <p>${s.choices.map((c,i)=>ctx.players[i].name+(c?' ✅':' ⏳')).join(' · ')}</p>`}
};
