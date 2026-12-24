export const xo={
 init:(n,starter=0)=>({board:Array(9).fill(''),turn:starter,winner:null,draw:false,msg:''}),
 move(s,p,a){if(s.winner!==null||s.draw||s.turn!==p||s.board[a.i])return s;s.board[a.i]=p===0?'X':'O';
  const L=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  if(L.some(l=>l.every(i=>s.board[i]===s.board[a.i])))s.winner=p;
  else if(s.board.every(Boolean))s.draw=true; else s.turn=1-p; return s},
 render(s,ctx){return `<div class="grid3">${s.board.map((v,i)=>`<div class="cell" data-move="${i}">${v}</div>`).join('')}</div>`}
};
