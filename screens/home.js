import {GAMES,esc} from '../js/config.js';
export function homeScreen(savedName){
 return `<h1>🎮 XO Party Games</h1><p class="sub">Username only. Create a party, share the code, play + call from anywhere.</p>
 <div class="card"><h2>🌐 Online party</h2>
  <input id="name" placeholder="Your username" value="${esc(savedName||'')}" maxlength="20">
  <label>Game</label><select id="game">${GAMES.map(g=>`<option value="${g.id}">${g.name} (${g.min===g.max?g.min:g.min+'–'+g.max} players)</option>`).join('')}</select>
  <label>How many players?</label><select id="max"><option>2</option><option>3</option><option>4</option></select>
  <button data-action="create" class="green" style="width:100%">Create Party</button>
  <hr style="opacity:.2"><input id="join-code" placeholder="Party code e.g. XO-4821" style="text-transform:uppercase">
  <button data-action="join" style="width:100%">Join Party</button></div>
 <div class="card"><h2>👥 Same phone</h2>
  <label>Game</label><select id="local-game">${GAMES.map(g=>`<option value="${g.id}">${g.name}</option>`).join('')}</select>
  <label>How many players?</label><select id="local-max"><option>2</option><option>3</option><option>4</option></select>
  <div id="local-names">${[1,2,3,4].map(i=>`<input class="local-name" placeholder="Player ${i} username" style="${i>2?'display:none':''}">`).join('')}</div>
  <button data-action="local" class="green" style="width:100%">Start Same-Phone Game</button></div>
 <p class="small">Calls are peer-to-peer WebRTC, tuned for slow connections. Allow microphone/camera when asked.</p>`;
}
