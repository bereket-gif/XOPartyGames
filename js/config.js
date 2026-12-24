// No Firebase/backend needed: online parties + calls are peer-to-peer (WebRTC via PeerJS cloud signalling).
// Party code = host peer id suffix. Works on GitHub Pages static hosting.
export const PEER_PREFIX = 'xo-party-';
/* Same order, symbols and blurbs as the preview (types.ts GAMES). */
export const GAMES = [
  {id:'ludo',name:'Ludo',symbol:'🎲⭐',blurb:'Race 4 pawns home · ⭐ safe stars protect you',min:2,max:4},
  {id:'xo',name:'XO',symbol:'✕○',blurb:'Tic-tac-toe, three in a row',min:2,max:2},
  {id:'connect4',name:'Connect 4',symbol:'●●●●',blurb:'Drop discs, connect four',min:2,max:2},
  {id:'rps',name:'Rock Paper Scissors',symbol:'✊✋✌',blurb:'Throw at the same time',min:2,max:4},
  {id:'dice',name:'Dice Race',symbol:'⚄',blurb:'Roll to 30 first, 6 rolls again',min:2,max:4},
];
export const gameOf = id => GAMES.find(g => g.id === id) || GAMES[0];
export const gameName = id => gameOf(id).name;
export const gameMax = id => gameOf(id).max;
/* Preview PLAYER_COLORS. */
export const PLAYER_COLORS = ['var(--host)','var(--guest)','#1d9e57','#f0a202'];
export const playerColor = i => PLAYER_COLORS[i % PLAYER_COLORS.length];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function partyCode(){const a='ABCDEFGHJKMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<4;i++)s+=a[Math.floor(Math.random()*a.length)];return 'XO-'+s}
