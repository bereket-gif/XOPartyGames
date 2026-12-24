// No Firebase/backend needed: online parties + calls are peer-to-peer (WebRTC via PeerJS cloud signalling).
// Party code = host peer id suffix. Works on GitHub Pages static hosting.
export const PEER_PREFIX = 'xo-party-';
export const GAMES = [
  {id:'xo',name:'❌⭕ XO',min:2,max:2},
  {id:'connect4',name:'🔴 Connect 4',min:2,max:2},
  {id:'rps',name:'✊ Rock Paper Scissors',min:2,max:4},
  {id:'dice',name:'🎲 Dice Race',min:2,max:4},
  {id:'ludo',name:'🎲 Ludo',min:2,max:4},
];
export const COLORS=['#ef4444','#22c55e','#eab308','#3b82f6'];
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const uid=()=>Math.random().toString(36).slice(2,9);
export function partyCode(){const a='ABCDEFGHJKMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<4;i++)s+=a[Math.floor(Math.random()*a.length)];return 'XO-'+s}
