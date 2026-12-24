import {esc} from '../js/config.js';
// Telegram-style group voice/video call (mesh WebRTC), tuned for slow connections:
// low-res/low-fps video, echo-cancelled audio, bitrate caps, minimise-to-bar during game.
export class CallManager{
 constructor(root,transport,getPlayers,myIdx,sendSignal){
  this.root=root;this.t=transport;this.getPlayers=getPlayers;this.myIdx=myIdx;this.sendSignal=sendSignal;
  this.stream=null;this.calls=new Map();this.state='idle';this.video=false;this.startedAt=null;this.min=false;this.timer=null;
  transport.onIncomingCall=call=>this._incoming(call);
 }
 async _media(video){
  return navigator.mediaDevices.getUserMedia({
   audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
   video:video?{width:{ideal:320},height:{ideal:240},frameRate:{ideal:15,max:20}}:false});
 }
 _cap(call){try{call.peerConnection?.getSenders().forEach(s=>{
   const p=s.getParameters();p.encodings=p.encodings?.length?p.encodings:[{}];
   p.encodings[0].maxBitrate=s.track?.kind==='video'?150000:32000;s.setParameters(p).catch(()=>{})})}catch{}}
 async start(video){
  this.video=video;this.state='calling';this.render();
  this.stream=await this._media(video);
  this.sendSignal({type:'call-invite',video,from:this.myIdx});
  this.state='active';this.startedAt=Date.now();this.render();this._tick();
 }
 async accept(video){
  this.video=video;this.stream=await this._media(video);
  this.state='active';this.startedAt=Date.now();this.render();this._tick();
  // call everyone already in party (mesh)
  for(const pl of this.getPlayers())if(pl.peerId&&pl.peerId!==this.t.myPeerId)this._dial(pl.peerId);
 }
 _dial(peerId){if(this.calls.has(peerId)||!this.stream)return;
  const call=this.t.call(peerId,this.stream);if(!call)return;this.calls.set(peerId,call);
  call.on('stream',s=>this._tile(peerId,s));call.on('close',()=>this.calls.delete(peerId));this._cap(call)}
 async _incoming(call){
  if(!this.stream){ // ringing UI handled by signal; auto-answer once accepted via accept()
    this.pending=call;return}
  call.answer(this.stream);this.calls.set(call.peer,call);
  call.on('stream',s=>this._tile(call.peer,s));this._cap(call);
 }
 onSignal(msg){
  if(msg.type==='call-invite'&&msg.from!==this.myIdx&&this.state==='idle')this._ring(msg);
  if(msg.type==='call-accepted'&&this.state==='active'){
    const pl=this.getPlayers()[msg.from];if(pl?.peerId)this._dial(pl.peerId)}
  if(msg.type==='call-declined')this._note('Call declined');
  if(msg.type==='call-ended')this._note('Call ended');
 }
 _ring(msg){this.state='ringing';this.ringVideo=msg.video;
  try{navigator.vibrate?.([300,150,300,150,300])}catch{}
  const name=this.getPlayers()[msg.from]?.name||'Friend';
  this.root.innerHTML=`<div class="overlay"><div class="avatar">${esc(name[0]||'?')}</div>
   <h2>${esc(name)}</h2><p>${msg.video?'📹 Video':'📞 Voice'} call…</p>
   <div class="row"><button class="green" id="call-accept" style="font-size:22px">📞 Accept</button>
   <button class="red" id="call-decline" style="font-size:22px">Decline</button></div></div>`;
  this.root.querySelector('#call-accept').onclick=async()=>{
    await this.accept(msg.video);
    if(this.pending){this.pending.answer(this.stream);
      this.calls.set(this.pending.peer,this.pending);
      this.pending.on('stream',s=>this._tile(this.pending.peer,s));this.pending=null}
    this.sendSignal({type:'call-accepted',from:this.myIdx})};
  this.root.querySelector('#call-decline').onclick=()=>{
    this.state='idle';this.root.innerHTML='';
    this.sendSignal({type:'call-declined',from:this.myIdx})};
 }
 _tile(peerId,stream){const el=this.root.querySelector(`[data-tile="${CSS.escape(peerId)}"] video`);
  if(el){el.srcObject=stream;el.play().catch(()=>{})}else this.render()}
 _tick(){clearInterval(this.timer);this.timer=setInterval(()=>this.render(),1000)}
 _note(t){const el=this.root.querySelector('#call-note');if(el)el.textContent=t}
 end(){this.calls.forEach(c=>c.close());this.calls.clear();
  this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;
  this.state='idle';clearInterval(this.timer);this.root.innerHTML='';
  this.sendSignal({type:'call-ended',from:this.myIdx})}
 render(){
  if(this.state==='idle'||this.state==='ringing')return;
  const secs=this.startedAt?Math.floor((Date.now()-this.startedAt)/1000):0;
  const mm=String(Math.floor(secs/60)).padStart(2,'0'),ss=String(secs%60).padStart(2,'0');
  if(this.min){this.root.innerHTML=`<div class="callbar"><span>📞 ${mm}:${ss} · in call</span>
    <span><button class="alt" id="call-open">Open</button><button class="red" id="call-end">End</button></span></div>`;
  }else{
   const players=this.getPlayers();
   this.root.innerHTML=`<div class="overlay"><h2>${this.video?'📹 Video':'📞 Voice'} call</h2>
    <p>${this.state==='calling'?'calling…':mm+':'+ss}</p><p id="call-note"></p>
    <div class="tiles">${players.map(pl=>`<div class="tile" data-tile="${esc(pl.peerId||pl.name)}">
      ${this.video?'<video autoplay playsinline muted></video>':`<div class="avatar" style="margin:auto">${esc(pl.name[0]||'?')}</div>`}
      <p>${esc(pl.name)}</p></div>`).join('')}</div>
    <div class="row" style="justify-content:center">
     <button class="alt" id="call-mute">Mute</button>
     ${this.video?'<button class="alt" id="call-cam">Camera</button>':''}
     <button class="alt" id="call-min">⌄ Minimise</button>
     <button class="red" id="call-end">End call</button></div></div>`;
   const me=this.root.querySelector('.tile video');if(me&&this.stream)me.srcObject=this.stream;
  }
  this.root.querySelector('#call-end')?.addEventListener('click',()=>this.end());
  this.root.querySelector('#call-min')?.addEventListener('click',()=>{this.min=true;this.render()});
  this.root.querySelector('#call-open')?.addEventListener('click',()=>{this.min=false;this.render()});
  this.root.querySelector('#call-mute')?.addEventListener('click',e=>{
    const t=this.stream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;e.target.textContent=t.enabled?'Mute':'Unmute'}});
  this.root.querySelector('#call-cam')?.addEventListener('click',e=>{
    const t=this.stream?.getVideoTracks()[0];if(t)t.enabled=!t.enabled});
 }
 minimise(){if(this.state==='active'){this.min=true;this.render()}}
}
