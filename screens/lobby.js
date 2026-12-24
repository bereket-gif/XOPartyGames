import {GAMES,esc,COLORS} from '../js/config.js';
export function lobbyScreen(party,myIdx,isHost){
 const g=GAMES.find(x=>x.id===party.game);
 return `<h1>Lobby</h1>
 ${party.code?`<div class="card"><p style="text-align:center">Share this code</p><div class="code">${esc(party.code)}</div>
 <div class="row" style="justify-content:center"><button data-action="copy">Copy code</button>
 <button data-action="share" class="alt">Share link</button></div></div>`:''}
 <div class="card"><h2>${g.name}</h2>
 <p>${party.players.length}/${party.max} players</p>
 ${party.players.map((p,i)=>`<span class="pill" style="border:2px solid ${COLORS[i]}">${esc(p.name)}${i===myIdx?' (you)':''}${i===0?' 👑':''}</span>`).join('')}
 ${party.players.length<party.max?'<p class="sub">Waiting for players…</p>':''}
 <div class="row"><button data-action="call-voice" class="green">📞 Voice call</button>
 <button data-action="call-video" class="green">📹 Video call</button></div>
 ${isHost?`<label>Change game</label><select id="lobby-game">${GAMES.map(x=>`<option value="${x.id}" ${x.id===party.game?'selected':''}>${x.name}</option>`).join('')}</select>
 <button data-action="start" class="green" style="width:100%" ${party.players.length<2?'disabled':''}>Start Game</button>`
 :'<p class="sub">Waiting for host to start…</p>'}
 <button data-action="leave" class="red">Leave</button></div>`;
}
export function gamePicker(current){
 return `<div class="overlay"><h2>🎮 Change game</h2>
 ${GAMES.map(g=>`<button data-action="pick-game" data-game="${g.id}" style="width:min(340px,90%)">${g.name}</button>`).join('')}
 <button data-action="close-picker" class="alt">Keep playing</button></div>`;
}
