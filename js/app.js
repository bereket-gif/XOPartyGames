import {GAMES,partyCode,esc} from './config.js';
import {Transport} from './peer.js';
import {homeScreen} from '../screens/home.js';
import {lobbyScreen,gamePicker} from '../screens/lobby.js';
import {gameScreen} from '../screens/game.js';
import {xo} from '../games/xo.js';
import {connect4} from '../games/connect4.js';
import {rps} from '../games/rps.js';
import {dice} from '../games/dice.js';
import {ludo} from '../games/ludo.js';
import {CallManager} from '../call/call.js';

const ENGINES={xo,connect4,rps,dice,ludo};
const app=document.getElementById('app');
let party=null,myIdx=0,isHost=false,mode='online',transport=null,callMgr=null,localPass=false,scored=false;

const savedName=localStorage.getItem('xo-name')||'';
function renderHome(){party=null;app.innerHTML=homeScreen(savedName);
 const lm=document.getElementById('local-max');
 lm.onchange=()=>document.querySelectorAll('.local-name').forEach((el,i)=>el.style.display=i<+lm.value?'':'none');
 const params=new URLSearchParams(location.search);const code=params.get('party');
 if(code)document.getElementById('join-code').value=code;
}
function newParty(game,max,code){return{code,game,max,players:[],phase:'lobby',scores:[],round:1,starter:0,gs:null}}
function startGame(){const e=ENGINES[party.game];
 party.gs=e.init(party.players.length,party.starter%party.players.length);
 party.phase='playing';scored=false;localPass=false;callMgr?.minimise();sync();render()}
function applyMove(p,action){if(!party.gs)return;
 const before=party.gs.winner;ENGINES[party.game].move(party.gs,p,action);
 if(before==null&&party.gs.winner!=null&&!scored){party.scores[party.gs.winner]=(party.scores[party.gs.winner]||0)+1;scored=true}
 if(mode==='local'&&party.game==='rps'&&!party.gs.reveal)localPass=true;
 sync();render()}
function sanitizedFor(idx){const c=structuredClone(party);
 if(c.gs&&ENGINES[c.game].sanitize)c.gs=ENGINES[c.game].sanitize(c.gs,idx);return c}
function sync(){if(mode!=='online'||!isHost||!transport)return;
 party.players.forEach((pl,i)=>{if(i!==myIdx&&pl.peerId)
   transport.send(pl.peerId,{type:'state',party:sanitizedFor(i),myIdx:i})})}
function render(){
 if(!party)return renderHome();
 if(party.phase==='lobby'){app.innerHTML=lobbyScreen(party,myIdx,mode==='local'||isHost);return}
 let board;
 if(localPass&&mode==='local'){
   const next=party.gs.choices.findIndex(c=>!c);
   board=`<div style="text-align:center"><div class="big">📱</div><p>Pass phone to <b>${esc(party.players[next].name)}</b></p>
   <button data-action="pass-ready">I'm ${esc(party.players[next].name)} — ready</button></div>`;
 }else board=ENGINES[party.game].render(party.gs,{players:party.players,myIdx});
 app.innerHTML=gameScreen(party,myIdx,board);
}
function setupCall(){
 callMgr=new CallManager(document.getElementById('call-root'),transport,
  ()=>party.players,myIdx,
  msg=>{if(isHost)transport.broadcast({type:'call-signal',msg});
        else transport.sendToHost({type:'call-signal',msg})});
}
async function createParty(){
 const name=document.getElementById('name').value.trim()||'Player 1';
 localStorage.setItem('xo-name',name);
 const game=document.getElementById('game').value;
 let max=+document.getElementById('max').value;
 const g=GAMES.find(x=>x.id===game);max=Math.min(g.max,Math.max(g.min,max));
 mode='online';isHost=true;myIdx=0;
 const code=partyCode();party=newParty(game,max,code);
 transport=new Transport();
 try{const pid=await transport.host(code);
  party.players=[{name,peerId:pid}];party.scores=[0];setupCall();
  transport.onMsg=(msg,peerId)=>hostMsg(msg,peerId);
  render();
 }catch(e){alert('Could not create party: '+e.message);renderHome()}
}
function hostMsg(msg,peerId){
 if(msg.type==='join'){
   if(party.players.length>=party.max){transport.send(peerId,{type:'full'});return}
   if(!party.players.some(p=>p.peerId===peerId)){
     party.players.push({name:msg.name||'Player',peerId});party.scores.push(0)}
   sync();render();return}
 const idx=party.players.findIndex(p=>p.peerId===peerId);if(idx<0)return;
 if(msg.type==='move')applyMove(idx,msg.action);
 if(msg.type==='call-signal'){callMgr?.onSignal(msg.msg);
   transport.broadcast({type:'call-signal',msg:msg.msg},peerId)}
 if(msg.type==='leave'){party.players.splice(idx,1);party.scores.splice(idx,1);sync();render()}
}
async function joinParty(){
 const name=document.getElementById('name').value.trim()||'Player';
 localStorage.setItem('xo-name',name);
 let code=document.getElementById('join-code').value.trim().toUpperCase();
 if(!code.startsWith('XO-'))code='XO-'+code;
 mode='online';isHost=false;transport=new Transport();
 app.innerHTML='<div class="card"><h2>Joining '+esc(code)+'…</h2></div>';
 try{await transport.join(code);setupCall();
  transport.onMsg=msg=>{
    if(msg.type==='state'){party=msg.party;myIdx=msg.myIdx;render()}
    if(msg.type==='full')alert('Party is full');
    if(msg.type==='call-signal')callMgr?.onSignal(msg.msg)};
  transport.sendToHost({type:'join',name});
 }catch(e){alert('Party not found. Check the code.');renderHome()}
}
function localGame(){
 const game=document.getElementById('local-game').value;
 let max=+document.getElementById('local-max').value;
 const g=GAMES.find(x=>x.id===game);max=Math.min(g.max,Math.max(g.min,max));
 mode='local';isHost=true;myIdx=0;
 party=newParty(game,max,null);
 party.players=[...document.querySelectorAll('.local-name')].slice(0,max)
   .map((el,i)=>({name:el.value.trim()||'Player '+(i+1)}));
 party.scores=party.players.map(()=>0);startGame();
}
function doAction(action){
 if(mode==='local'||isHost){const p=mode==='local'?(party.gs?.turn??0):myIdx;applyMove(p,action)}
 else transport.sendToHost({type:'move',action});
}
app.addEventListener('click',async e=>{
 const moveEl=e.target.closest('[data-move]'),pawnEl=e.target.closest('[data-pawn]');
 if(pawnEl){doAction({type:'pawn',i:+pawnEl.dataset.pawn});return}
 if(moveEl){const v=moveEl.dataset.move;
   if(party.game==='xo')doAction({i:+v});
   else if(party.game==='connect4')doAction({c:+v});
   else if(party.game==='rps')doAction({choice:v});
   else if(party.game==='dice')doAction({type:'roll'});
   else if(party.game==='ludo')doAction({type:'roll'});
   return}
 const b=e.target.closest('[data-action]');if(!b)return;
 const a=b.dataset.action;
 if(a==='create')createParty();
 else if(a==='join')joinParty();
 else if(a==='local')localGame();
 else if(a==='copy')navigator.clipboard?.writeText(party.code);
 else if(a==='share'){const url=location.origin+location.pathname+'?party='+party.code;
   navigator.share?navigator.share({title:'XO Party Games',text:'Join my party '+party.code,url}):navigator.clipboard?.writeText(url)}
 else if(a==='start'){const sel=document.getElementById('lobby-game');
   if(sel){party.game=sel.value;const g=GAMES.find(x=>x.id===party.game);
     party.max=Math.min(g.max,Math.max(party.players.length,g.min))}startGame()}
 else if(a==='rematch'){if(mode==='local'||isHost){party.round++;party.starter++;startGame()}}
 else if(a==='change-game'){app.insertAdjacentHTML('beforeend',gamePicker(party.game))}
 else if(a==='close-picker')render();
 else if(a==='pick-game'){if(mode==='local'||isHost){party.game=b.dataset.game;
   const g=GAMES.find(x=>x.id===party.game);
   if(party.players.length>g.max){alert(g.name+' is '+g.max+' players max');render();return}
   party.round++;startGame()}else alert('Host changes the game')}
 else if(a==='lobby'){if(mode==='local'||isHost){party.phase='lobby';sync();render()}}
 else if(a==='pass-ready'){localPass=false;render()}
 else if(a==='call-voice'||a==='call-video'){
   if(mode==='local'){alert('Call is for online party — create a party and share the code');return}
   try{await callMgr.start(a==='call-video')}catch(err){alert('Allow microphone/camera: '+err.message)}}
 else if(a==='leave'){if(mode==='online'&&!isHost)transport.sendToHost({type:'leave'});
   callMgr?.end();location.href=location.pathname}
});
renderHome();
