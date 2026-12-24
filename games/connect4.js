export const connect4={
 init:(n,starter=0)=>({board:Array(42).fill(-1),turn:starter,winner:null,draw:false}),
 move(s,p,a){if(s.winner!==null||s.turn!==p)return s;let r=5;while(r>=0&&s.board[r*7+a.c]!==-1)r--;if(r<0)return s;s.board[r*7+a.c]=p;
  const dirs=[[0,1],[1,0],[1,1],[1,-1]];
  for(const[dr,dc]of dirs){let n=1;for(const sg of[1,-1]){let rr=r+dr*sg,cc=a.c+dc*sg;while(rr>=0&&rr<6&&cc>=0&&cc<7&&s.board[rr*7+cc]===p){n++;rr+=dr*sg;cc+=dc*sg}}if(n>=4)s.winner=p}
  if(s.winner===null&&s.board.every(v=>v!==-1))s.draw=true;if(s.winner===null&&!s.draw)s.turn=1-p;return s},
 render(s){return `<div class="c4">${s.board.map((v,i)=>`<div class="disc ${v>=0?'p'+v:''}" data-move="${i%7}"></div>`).join('')}</div><p class="small">Tap a column</p>`}
};
