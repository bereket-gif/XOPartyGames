import {PEER_PREFIX} from './config.js';
// PeerJS cloud signalling + WebRTC data. Host is authoritative for party state.
export class Transport{
 constructor(){this.peer=null;this.conns=new Map();this.onMsg=null;this.onPeerJoin=null;this.myPeerId=null}
 host(code){return new Promise((res,rej)=>{
   this.peer=new Peer(PEER_PREFIX+code.toLowerCase(),{debug:0});
   this.peer.on('open',id=>{this.myPeerId=id;res(id)});
   this.peer.on('error',rej);
   this.peer.on('connection',conn=>this._wire(conn));
   this.peer.on('call',call=>this.onIncomingCall?.(call));
 })}
 join(code){return new Promise((res,rej)=>{
   this.peer=new Peer({debug:0});
   this.peer.on('open',id=>{this.myPeerId=id;
     const conn=this.peer.connect(PEER_PREFIX+code.toLowerCase(),{reliable:true});
     conn.on('open',()=>{this._wire(conn);res(id)});
     conn.on('error',rej); setTimeout(()=>rej(new Error('Party not found')),12000);
   });
   this.peer.on('error',rej);
   this.peer.on('call',call=>this.onIncomingCall?.(call));
 })}
 _wire(conn){this.conns.set(conn.peer,conn);
   conn.on('data',d=>this.onMsg?.(d,conn.peer));
   conn.on('close',()=>{this.conns.delete(conn.peer);this.onPeerJoin?.(conn.peer,false)});
   this.onPeerJoin?.(conn.peer,true);
 }
 send(peerId,msg){this.conns.get(peerId)?.send(msg)}
 broadcast(msg,except){for(const[id,c]of this.conns)if(id!==except)c.send(msg)}
 sendToHost(msg){const c=[...this.conns.values()][0];c?.send(msg)}
 call(peerId,stream){return this.peer.call(peerId,stream)}
}
