import {GAMES,esc,COLORS} from '../js/config.js';
export function gameScreen(party,myIdx,boardHtml){
 const g=GAMES.find(x=>x.id===party.game),s=party.gs;
 const turnName=s.turn!==undefined?party.players[s.turn]?.name:'';
 const status=s.winner!==null&&s.winner!==undefined?`🏆 ${esc(party.players[s.winner].name)} wins!`
   :s.draw?'🤝 Draw':`Turn: <b>${esc(turnName||'')}</b>`;
 return `<div class="row"><h2 class="grow">${g.name}</h2>
 <button data-action="call-voice" class="green">📞</button><button data-action="call-video" class="green">📹</button></div>
 <div class="score">${party.players.map((p,i)=>`<div class="${s.turn===i?'turn':''}" style="border:2px solid ${COLORS[i]}">${esc(p.name)}: <b>${party.scores[i]||0}</b></div>`).join('')}</div>
 <p class="${s.winner!==null&&s.winner!==undefined?'win':''}">${status} · Round ${party.round}</p>
 <div class="card">${boardHtml}</div>
 <div class="row"><button data-action="rematch" class="green">Rematch</button>
 <button data-action="change-game">🎮 Change game</button>
 <button data-action="lobby" class="alt">Lobby</button>
 <button data-action="leave" class="red">Leave</button></div>`;
}
