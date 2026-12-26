/* Telegram-style group voice/video call — preview call/CallUI.tsx + icons.tsx
   + tones.ts, native WebRTC mesh, SDP/ICE signalled via Firestore.
   Slow-connection tuning kept:
   Opus FEC/DTX + 32kbps audio cap, adaptive video bitrate, low-res camera. */
import {esc} from '../js/config.js';

const GRADIENTS = [
  'linear-gradient(145deg,#ff7a7e,#e63b47)',
  'linear-gradient(145deg,#2aabee,#1b7fbf)',
  'linear-gradient(145deg,#3ecf7a,#12805c)',
  'linear-gradient(145deg,#ffc44d,#e07b00)',
];
const svg = (path, extra = '') =>
  `<svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" ${extra}><path d="${path}"/></svg>`;
const phoneIcon = hangup => svg(
  'M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.4 21 3 13.6 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2Z',
  hangup ? 'style="transform:rotate(135deg)"' : '');
const micIcon = off => off
  ? `<svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path transform="scale(0.92) translate(1 1)" d="M19 11h-1.7c0 3.41-2.72 6.23-6.1 6.33L8.56 14.7A6.66 6.66 0 0 0 12 18c3.31 0 6-2.69 6-6h1.7l-.7-.71V11Zm-4-4.17L13.17 5H12a3 3 0 0 0-3 3v4.17l2.17 2.16A3 3 0 0 0 15 11V6.83ZM4.27 3 3 4.27l6 6V11c0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08L19.73 21 21 19.73 4.27 3ZM11 19.93A7.94 7.94 0 0 1 4.05 12H5.7c0 3.41 2.72 6.23 6.1 6.33l1.13 1.13V22h-2v-2.07Z"/></svg>`
  : svg('M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z');
const videoIcon = off => svg(off
  ? 'M21 6.5v11a1 1 0 0 1-1.45.89L15 16.12V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8.83l-1.27-1.27L3 6.27 17.73 21 19 19.73l-2-2V9.5l2.55-1.27A1 1 0 0 1 21 6.5ZM13 8V6H7.83l2 2H13Z'
  : 'M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4Z');
const chevronIcon = `<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41Z"/></svg>`;
const flipIcon = svg('M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8Z');
const pipIcon = svg('M19 7h-8v6h8V7ZM21 5H3a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 12H3V7h18v10Z');
function signalIcon(quality) {
  const lit = quality === 'good' ? 4 : quality === 'fair' ? 3 : quality === 'poor' ? 1 : 0;
  return `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${
    [0,1,2,3].map(i => `<rect x="${2 + i * 5.5}" y="${16 - i * 4}" width="4" height="${4 + i * 4}" rx="1" opacity="${i < lit ? 1 : 0.3}"/>`).join('')
  }</svg>`;
}
export function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60), s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
/* Ringtone / ringback, Telegram style (preview tones.ts). */
function startTone(kind) {
  let ctx = null, timer = null;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return () => {};
    ctx = new AC();
    ctx.resume().catch(() => {});
    const beep = (freq, at, dur) => {
      if (!ctx) return;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      const t = ctx.currentTime + at;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.03);
      gain.gain.setValueAtTime(0.12, t + dur - 0.03);
      gain.gain.linearRampToValueAtTime(0, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + dur + 0.05);
    };
    const pattern = () => {
      if (kind === 'incoming') { beep(880, 0, 0.35); beep(660, 0.45, 0.35); beep(880, 0.9, 0.35); }
      else beep(440, 0, 1.0);
    };
    pattern();
    timer = setInterval(pattern, kind === 'incoming' ? 2000 : 3000);
  } catch { /* sound is best-effort */ }
  return () => { if (timer) clearInterval(timer); if (ctx) ctx.close().catch(() => {}); };
}

export class CallManager {
  constructor(root, transport, getPlayers, myIdx, sendSignal, onChange) {
    this.root = root; this.t = transport; this.getPlayers = getPlayers;
    this.myIdx = myIdx; this.sendSignal = sendSignal; this.onChange = onChange;
    this.stream = null; this.calls = new Map(); this.remoteStreams = new Map();
    this.participants = new Set(); this.state = 'idle'; // idle|calling|ringing|active
    this.video = false; this.startedAt = null; this.min = false;
    this.muted = false; this.camOn = true; this.facing = 'user';
    this.callerIdx = null; this.flash = ''; this.stopTone = null;
    this.timer = null; this.speakTimer = null; this.analysers = new Map();
    this.pendingOffers = new Map(); this.iceQueue = new Map();
    this.available = null; this.inGame = false;
    this.remoteFacing = new Map(); this.pipFloating = false; this.nativePip = false;
    this.audioEls = new Map(); this.audioSink = null; this.iceRestarts = new Map();
    window.__xoPipMode = on => { this.nativePip = !!on; document.body.classList.toggle('xo-native-pip', !!on); };
    // Autoplay policy: any tap (accept/start/mute/game) retries remote audio.
    try { document.addEventListener('pointerdown', () => this._playRemote(), true); } catch {}
  }
  get busy() { return this.state !== 'idle'; }
  _changed() { this.onChange?.(); }
  async _media(video) {
    return navigator.mediaDevices.getUserMedia({
      audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true},
      video: video ? {facingMode: this.facing, width: {ideal: 640}, height: {ideal: 360},
        frameRate: {ideal: 20, max: 24}} : false,
    });
  }
  /* Cap bitrates so calls stay clear on slow networks instead of freezing. */
  _cap(call) {
    try {
      (call.pc || call.peerConnection)?.getSenders().forEach(sender => {
        const p = sender.getParameters();
        p.encodings = p.encodings?.length ? p.encodings : [{}];
        if (sender.track?.kind === 'audio') p.encodings[0].maxBitrate = 32000;
        else if (sender.track?.kind === 'video') {
          p.encodings[0].maxBitrate = 350000;
          p.encodings[0].maxFramerate = 20;
        }
        sender.setParameters(p).catch(() => {});
      });
    } catch { /* best-effort */ }
  }
  setInGame(v) { this.inGame = v; if (v && this.state === 'active' && !this.min) { this.min = true; this.render(); } }
  async start(video) {
    this.video = video; this.state = 'calling'; this.min = this.inGame; this.available = null;
    this.participants = new Set([this.myIdx]);
    this.render(); this._changed();
    this.stream = await this._media(video);
    this.camOn = video; this.muted = false;
    this.stream.getAudioTracks().forEach(t => { t.enabled = true; });
    this.stopTone = startTone('ringback');
    this.sendSignal({type: 'call-invite', video, from: this.myIdx, facing: this.facing});
    this.state = 'active'; this.startedAt = Date.now();
    this.render(); this._tick(); this._changed();
  }
  async accept(video) {
    this.video = video;
    this.stream = await this._media(video);
    this.camOn = video; this.muted = false;
    this.stream.getAudioTracks().forEach(t => { t.enabled = true; });
    this.state = 'active'; this.startedAt = Date.now(); this.min = this.inGame; this.available = null;
    this.participants.add(this.myIdx);
    if (this.callerIdx !== null) this.participants.add(this.callerIdx);
    this.render(); this._tick(); this._changed();
    for (const [uid, sdp] of this.pendingOffers) await this._answerOffer(uid, sdp, this.getPlayers().findIndex(p => p.peerId === uid)).catch(() => {});
    this.pendingOffers.clear();
    // ONE offerer per pair (lower player index) — if both sides offer at
    // once (glare) both PCs stick in have-local-offer and NO audio flows.
    // Lower participants dial me when they see my call-accepted; I dial
    // only higher-index participants already in the call.
    for (const idx of this.participants) {
      if (idx <= this.myIdx) continue;
      const pl = this.getPlayers()[idx];
      if (pl?.peerId && !this.calls.has(pl.peerId)) this._dial(pl.peerId);
    }
    this._playRemote();
  }
  _pc(peerId) {
    let entry = this.calls.get(peerId);
    if (entry) return entry;
    const pc = new RTCPeerConnection({iceCandidatePoolSize: 4, iceServers: [
      {urls: 'stun:stun.l.google.com:19302'},
      {urls: 'stun:stun1.l.google.com:19302'},
      {urls: 'stun:stun.cloudflare.com:3478'},
      // TURN fallback: STUN-only fails (silent call) behind carrier-grade
      // NAT on many mobile networks. Replace with own TURN for production.
      {urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443',
              'turn:openrelay.metered.ca:443?transport=tcp'],
       username: 'openrelayproject', credential: 'openrelayproject'},
    ]});
    entry = {pc, peerConnection: pc, peer: peerId, close: () => pc.close()};
    this.calls.set(peerId, entry);
    this.stream?.getTracks().forEach(t => {
      if (t.kind === 'audio' && !this.muted) t.enabled = true;
      pc.addTrack(t, this.stream);
    });
    // e.streams[0] can be empty — accumulate tracks into our own stream.
    pc.ontrack = e => {
      let stream = this.remoteStreams.get(peerId);
      if (!stream) { stream = new MediaStream(); this.remoteStreams.set(peerId, stream); }
      const tracks = e.streams?.[0]?.getTracks() ?? [e.track];
      for (const t of tracks)
        if (t && !stream.getTracks().includes(t)) stream.addTrack(t);
      e.track.onunmute = () => this._playRemote();
      this._remote(peerId, stream);
    };
    pc.onicecandidate = e => {
      if (e.candidate) this.sendSignal({type: 'rtc-ice', to: peerId,
        from: this.myIdx, candidate: e.candidate.toJSON()});
    };
    pc.onconnectionstatechange = () => {
      // 'disconnected' is transient — deleting here killed live audio.
      if (pc.connectionState === 'failed') this._iceRestart(peerId);
      if (pc.connectionState === 'closed') {
        this.calls.delete(peerId); this.remoteStreams.delete(peerId);
        this._syncAudio(); this.render();
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') this._iceRestart(peerId);
    };
    this._cap(entry);
    return entry;
  }
  async _dial(peerId, opts = {}) {
    if (!this.stream) return;
    const entry = this._pc(peerId);
    if (entry.makingOffer || entry.pc.signalingState !== 'stable') return;
    entry.makingOffer = true;
    try {
      const offer = await entry.pc.createOffer(opts);
      if (entry.pc.signalingState !== 'stable') return;
      await entry.pc.setLocalDescription(offer);
      this.sendSignal({type: 'rtc-offer', to: peerId, from: this.myIdx,
        sdp: entry.pc.localDescription.toJSON()});
    } catch { /* renegotiation retried on ICE failure / next accept */ }
    finally { entry.makingOffer = false; }
  }
  async _iceRestart(peerId) {
    const idx = this.getPlayers().findIndex(p => p.peerId === peerId);
    const tries = this.iceRestarts.get(peerId) ?? 0;
    if (tries >= 3 || this.state !== 'active') return;
    this.iceRestarts.set(peerId, tries + 1);
    // Only the designated offerer (lower idx) re-offers, avoiding glare.
    if (idx > this.myIdx) { this.calls.get(peerId) && (this.calls.get(peerId).pc.signalingState === 'stable'
      ? this._dial(peerId, {iceRestart: true})
      : this.calls.get(peerId).pc.restartIce?.()); }
  }
  async _answerOffer(peerId, sdp, fromIdx) {
    const entry = this._pc(peerId);
    // Perfect negotiation: offer collision (both offered). Polite peer
    // (higher idx) rolls back its offer and answers; impolite ignores.
    if (entry.pc.signalingState !== 'stable') {
      if (fromIdx !== undefined && this.myIdx < fromIdx) return;
      await entry.pc.setLocalDescription({type: 'rollback'}).catch(() => {});
    }
    await entry.pc.setRemoteDescription(sdp);
    for (const c of this.iceQueue.get(peerId) ?? [])
      await entry.pc.addIceCandidate(c).catch(() => {});
    this.iceQueue.delete(peerId);
    const answer = await entry.pc.createAnswer();
    await entry.pc.setLocalDescription(answer);
    this.sendSignal({type: 'rtc-answer', to: peerId, from: this.myIdx,
      sdp: entry.pc.localDescription.toJSON()});
  }
  _remote(peerId, stream) {
    this.remoteStreams.set(peerId, stream);
    const idx = this.getPlayers().findIndex(p => p.peerId === peerId);
    if (idx >= 0) this.participants.add(idx);
    if (stream?.getAudioTracks().length) { this.stopTone?.(); this.stopTone = null; }
    this._syncAudio();
    this.render();
  }
  /* Persistent remote-audio sink OUTSIDE the re-rendered call root.
     Recreating <audio> on every render() (and display:none) dropped /
     blocked playback — connected call, silence both sides. One element
     per peer, unmuted, volume 1, never destroyed by renders. */
  _syncAudio() {
    try {
      if (!this.audioSink) {
        this.audioSink = document.createElement('div');
        this.audioSink.className = 'call-audio-sink';
        this.audioSink.setAttribute('aria-hidden', 'true');
        document.body.appendChild(this.audioSink);
      }
      for (const [peerId, stream] of this.remoteStreams) {
        if (!stream?.getAudioTracks().length) continue;
        let el = this.audioEls.get(peerId);
        if (!el) {
          el = document.createElement('audio');
          el.autoplay = true; el.playsInline = true;
          el.setAttribute('playsinline', '');
          this.audioEls.set(peerId, el);
          this.audioSink.appendChild(el);
        }
        el.muted = false; el.volume = 1;
        if (el.srcObject !== stream) el.srcObject = stream;
      }
      for (const [peerId, el] of this.audioEls)
        if (!this.remoteStreams.has(peerId)) { el.srcObject = null; el.remove(); this.audioEls.delete(peerId); }
      this._playRemote();
    } catch { /* best-effort */ }
  }
  _playRemote() {
    this.audioCtx?.resume?.().catch(() => {});
    for (const el of this.audioEls.values()) {
      el.muted = false; el.volume = 1;
      if (el.paused) el.play().catch(() => {});
    }
  }
  onSignal(msg) {
    if (msg.facing && msg.from !== undefined) { const pl=this.getPlayers()[msg.from]; if(pl?.peerId) this.remoteFacing.set(pl.peerId,msg.facing); }
    if (msg.type === 'call-facing') { this.render(); return; }
    if (msg.type === 'rtc-offer' && msg.to === this.t.myPeerId) {
      const fromUid = this.getPlayers()[msg.from]?.peerId;
      if (!fromUid) return;
      if (this.stream && this.state === 'active') this._answerOffer(fromUid, msg.sdp, msg.from);
      else this.pendingOffers.set(fromUid, msg.sdp);
      return;
    }
    if (msg.type === 'rtc-answer' && msg.to === this.t.myPeerId) {
      const fromUid = this.getPlayers()[msg.from]?.peerId;
      const entry = fromUid && this.calls.get(fromUid);
      if (entry) entry.pc.setRemoteDescription(msg.sdp).then(async () => {
        for (const c of this.iceQueue.get(fromUid) ?? [])
          await entry.pc.addIceCandidate(c).catch(() => {});
        this.iceQueue.delete(fromUid);
      }).catch(() => {});
      return;
    }
    if (msg.type === 'rtc-ice' && msg.to === this.t.myPeerId) {
      const fromUid = this.getPlayers()[msg.from]?.peerId;
      if (!fromUid) return;
      const entry = this.calls.get(fromUid);
      if (entry?.pc.remoteDescription) entry.pc.addIceCandidate(msg.candidate).catch(() => {});
      else this.iceQueue.set(fromUid,
        [...(this.iceQueue.get(fromUid) ?? []), msg.candidate]);
      return;
    }
    if (msg.type === 'call-invite' && msg.from !== this.myIdx && this.state === 'idle') {
      if (this.available) { this.available.participants.add(msg.from); this.render(); }
      else this._ring(msg);
    }
    else if (msg.type === 'call-invite' && this.state === 'active') {
      this.participants.add(msg.from); this.render();
    }
    if (msg.type === 'call-accepted' && this.state === 'idle' && this.available) {
      this.available.participants.add(msg.from); this.render();
    }
    if (msg.type === 'call-accepted' && this.state === 'active') {
      this.participants.add(msg.from);
      const pl = this.getPlayers()[msg.from];
      // Single-offerer rule: only lower index dials (see accept()).
      if (pl?.peerId && this.myIdx < msg.from) this._dial(pl.peerId);
      this.render();
    }
    if (msg.type === 'call-declined') this._flash('Call declined');
    if (msg.type === 'call-left') {
      this.available?.participants.delete(msg.from);
      if (this.available && this.available.participants.size === 0) this.available = null;
      this.participants.delete(msg.from);
      const pl = this.getPlayers()[msg.from];
      if (pl?.peerId) {
        this.calls.get(pl.peerId)?.close();
        this.calls.delete(pl.peerId); this.remoteStreams.delete(pl.peerId);
        this._syncAudio();
      }
      if (this.participants.size <= 1 && this.state === 'active') this._flash('Call ended');
      this.render();
    }
  }
  _ring(msg) {
    this.state = 'ringing'; this.video = msg.video; this.callerIdx = msg.from;
    this.participants = new Set([msg.from]);
    try { navigator.vibrate?.([300, 150, 300, 150, 300]); } catch { /* best-effort */ }
    this.stopTone = startTone('incoming');
    try {
      if (window.Notification?.permission === 'granted') {
        const names = this._names();
        new Notification(`${names[msg.from] ?? 'Friend'} is calling`, {body: `Incoming ${msg.video ? 'video' : 'voice'} call — tap to join`, tag: 'xo-call'});
      }
    } catch {}
    this.render(); this._changed();
  }
  _flash(text) {
    this.flash = text;
    if (this.state === 'active' && this.participants.size <= 1) this._teardown();
    this.render();
    setTimeout(() => { this.flash = ''; this.render(); }, 3000);
  }
  _teardown() {
    this.calls.forEach(c => c.close()); this.calls.clear();
    this.remoteStreams.clear(); this.participants.clear();
    this.pendingOffers.clear(); this.iceQueue.clear(); this.iceRestarts.clear();
    this._syncAudio();
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    this.state = 'idle'; this.startedAt = null; this.min = false; this.pipFloating=false;
    try { window.GwadegnayeApp?.setCallActive?.(false); } catch {}
    clearInterval(this.timer); clearInterval(this.speakTimer);
    this.stopTone?.(); this.stopTone = null;
    this._changed();
  }
  /* End locally without signalling — party is closing/gone. */
  stop() {
    this.available = null; this.flash = '';
    this._teardown();
    this.root.innerHTML = '';
  }
  end() {
    if (this.state === 'idle') { this.root.innerHTML = ''; return; }
    this.sendSignal({type: 'call-left', from: this.myIdx});
    this._teardown();
    this.root.innerHTML = '';
  }
  minimise() { if (this.state === 'active') { this.min = true; this.render(); } }
  _tick() {
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      const el = this.root.querySelector('[data-call-time]');
      if (el && this.startedAt)
        el.textContent = formatTime(Math.floor((Date.now() - this.startedAt) / 1000)) +
          (this.muted && !this.min ? ' · muted' : '');
    }, 1000);
    clearInterval(this.speakTimer);
    this.speakTimer = setInterval(() => this._speaking(), 250);
  }
  _speaking() {
    /* Speaking rings via analyser RMS, best-effort. */
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.audioCtx ??= new AC();
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
      const check = (key, stream) => {
        if (!stream?.getAudioTracks().length) return false;
        let a = this.analysers.get(key);
        if (!a) {
          const src = this.audioCtx.createMediaStreamSource(stream);
          const analyser = this.audioCtx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          const silent = this.audioCtx.createGain(); silent.gain.value = 0;
          analyser.connect(silent).connect(this.audioCtx.destination);
          a = {analyser, data: new Uint8Array(analyser.frequencyBinCount)};
          this.analysers.set(key, a);
        }
        a.analyser.getByteTimeDomainData(a.data);
        let sum = 0;
        for (const v of a.data) sum += (v - 128) * (v - 128);
        return Math.sqrt(sum / a.data.length) > 8;
      };
      this.root.querySelectorAll('[data-tile-idx]').forEach(el => {
        const idx = +el.dataset.tileIdx;
        const pl = this.getPlayers()[idx];
        const stream = idx === this.myIdx ? this.stream : this.remoteStreams.get(pl?.peerId);
        el.classList.toggle('speaking', Boolean(stream) && check(idx, stream) &&
          !(idx === this.myIdx && this.muted));
      });
    } catch { /* best-effort */ }
  }
  _names() { return this.getPlayers().map(p => p.name); }
  _tile(idx, isLocal, names) {
    const name = isLocal ? `${names[idx] ?? 'You'} (you)` : names[idx] ?? 'Player';
    const pl = this.getPlayers()[idx];
    const hasRemote = !isLocal && this.remoteStreams.has(pl?.peerId);
    const showVideo = this.video && (isLocal ? (this.stream && this.camOn) : hasRemote);
    const mirror = isLocal ? this.facing === 'user' : (this.remoteFacing.get(pl?.peerId) ?? 'user') === 'user';
    const ringing = this.state === 'ringing' || this.state === 'calling';
    return `<div class="call-tile" data-tile-idx="${idx}">
      ${showVideo
        ? `<video autoplay playsinline muted ${isLocal ? `class="${mirror ? 'mirror' : ''}" data-local-video` : `class="${mirror ? 'mirror' : ''}" data-remote-video="${esc(pl.peerId)}"`}
             aria-label="${isLocal ? 'Your camera preview' : `${esc(name)} camera`}"></video>`
        : `<div class="call-avatar${ringing ? ' call-ring' : ''}" style="background:${GRADIENTS[idx % 4]}" aria-hidden="true">${esc((names[idx] ?? '?').trim()[0]?.toUpperCase() ?? '?')}</div>`}
      <span class="call-tile-name">${isLocal && this.muted ? '<span aria-label="You are muted">🔇</span>' : ''}${esc(name)}</span>
    </div>`;
  }
  render() {
    try { window.GwadegnayeApp?.setCallActive?.(this.state === 'active' && this.video); } catch {}
    if (this.state === 'idle') {
      if (this.available?.participants.size) {
        const names = this._names();
        const inCall = [...this.available.participants].sort((a,b)=>a-b);
        this.root.innerHTML = `<div class="call-join-wrap"><div class="call-join" role="status">
          <span>📞 ${inCall.length}/${names.length} in the call — join everyone in one call</span>
          <button type="button" id="call-join" class="call-join-btn">Join call</button></div></div>`;
        this.root.querySelector('#call-join')?.addEventListener('click', async () => {
          try { await this.accept(this.available.video);
            this.sendSignal({type: 'call-accepted', from: this.myIdx, facing: this.facing});
          } catch { this._flash('Allow microphone/camera'); this._teardown(); this.render(); }
        });
        return;
      }
      this.root.innerHTML = this.flash
        ? `<div class="call-flash" role="status"><p>📞 ${esc(this.flash)}</p></div>` : '';
      return;
    }
    const names = this._names();
    const participants = [...this.participants].sort((a, b) => a - b);
    const others = participants.filter(i => i !== this.myIdx);
    const callerName = names[this.callerIdx] ?? 'Friend';
    const title = this.state === 'ringing' ? callerName
      : others.length === 1 ? names[others[0]] ?? 'Friend'
      : others.length > 1 ? `Group call · ${participants.length}` : 'Calling…';
    const secs = this.startedAt ? Math.floor((Date.now() - this.startedAt) / 1000) : 0;
    const statusText = this.state === 'calling'
      ? `calling ${names.filter((_, i) => i !== this.myIdx).join(', ')}…`
      : this.state === 'ringing' ? `incoming ${this.video ? 'video' : 'voice'} call`
      : formatTime(secs);
    const audioEls = ''; // remote audio lives in persistent sink (_syncAudio)
    this._syncAudio();

    if (this.state === 'ringing') {
      const inCall = participants;
      const group = names.length > 2;
      this.root.innerHTML = `<div class="call-notify-wrap"><div class="call-notify" role="alertdialog" aria-label="Incoming call">
        <div class="call-notify-main">
          <span class="call-bar-avatar" style="background:${GRADIENTS[(this.callerIdx ?? 0) % 4]}">${esc((callerName).trim()[0]?.toUpperCase() ?? '?')}</span>
          <span class="call-bar-text"><span class="call-bar-title">${group ? `Group ${this.video ? 'video' : 'voice'} call` : esc(callerName)}</span>
          <span class="call-bar-sub">${inCall.map(i=>esc(names[i] ?? 'Player')).join(', ')} ${inCall.length===1?'is':'are'} in the call · ${inCall.length}/${names.length}</span></span>
          ${window.Notification && Notification.permission === 'default'
            ? '<button type="button" id="call-bell" class="call-bell" aria-label="Turn on call notifications">🔔</button>' : ''}
        </div>
        <div class="call-notify-btns">
          <button type="button" id="call-decline" class="call-notify-decline">Decline</button>
          <button type="button" id="call-accept" class="call-notify-accept call-pulse">${group ? 'Join call' : 'Accept'}</button>
        </div></div></div>`;
      this._wire();
      return;
    }
    if (this.min) {
      this.root.innerHTML = `${audioEls}<div class="call-bar-wrap"><div class="call-bar">
        <button type="button" id="call-open" class="call-bar-main" aria-label="Return to call with ${esc(title)}">
          <span class="call-bar-avatars" aria-hidden="true">${(others.length ? others : [this.myIdx]).slice(0, 3)
            .map(i => `<span class="call-bar-avatar" style="background:${GRADIENTS[i % 4]}">${esc((names[i] ?? '?').trim()[0]?.toUpperCase() ?? '?')}</span>`).join('')}</span>
          <span class="call-bar-text">
            <span class="call-bar-title">${esc(title)}</span>
            <span class="call-bar-sub"><span data-call-time>${this.state === 'active' ? formatTime(secs) : 'calling…'}</span>${this.muted ? ' · muted' : ''} · tap to return</span>
          </span>
        </button>
        ${signalIcon('good')}
        <button type="button" id="call-mute" class="call-bar-mute" aria-label="${this.muted ? 'Unmute' : 'Mute'}">${micIcon(this.muted)}</button>
        <button type="button" id="call-end" class="call-bar-end" aria-label="End call">${phoneIcon(true)}</button>
      </div></div>`;
    } else {
      const showLocalTile = others.length !== 1;
      const tileCount = others.length + (showLocalTile ? 1 : 0);
      const gridClass = tileCount <= 1 ? 'g1' : tileCount === 2 ? 'g2' : 'g4';
      const waiting = this.state === 'active' && participants.length < names.length
        ? `<p class="call-waiting">Waiting for ${names.filter((_, i) => !participants.includes(i)).map(esc).join(', ')} to join…</p>` : '';
      const controls = this.state === 'ringing'
        ? `<div class="call-controls-row incoming">
            <div class="call-ctl">
              <button type="button" id="call-decline" class="call-ctl-btn big end" aria-label="Decline call">${phoneIcon(true)}</button>
              <span class="call-ctl-label">Decline</span></div>
            <div class="call-ctl">
              <button type="button" id="call-accept" class="call-ctl-btn big accept call-pulse" aria-label="Accept call">${this.video ? videoIcon(false) : phoneIcon(false)}</button>
              <span class="call-ctl-label">Accept</span></div>
          </div>`
        : `<div class="call-controls-row">
            <div class="call-ctl">
              <button type="button" id="call-mute" class="call-ctl-btn${this.muted ? ' off' : ''}"
                aria-label="${this.muted ? 'Unmute microphone' : 'Mute microphone'}" aria-pressed="${this.muted}">${micIcon(this.muted)}</button>
              <span class="call-ctl-label">${this.muted ? 'Unmute' : 'Mute'}</span></div>
            ${this.video ? `
            <div class="call-ctl">
              <button type="button" id="call-cam" class="call-ctl-btn${!this.camOn ? ' off' : ''}"
                aria-label="${this.camOn ? 'Turn camera off' : 'Turn camera on'}" aria-pressed="${!this.camOn}">${videoIcon(!this.camOn)}</button>
              <span class="call-ctl-label">${this.camOn ? 'Camera' : 'Camera off'}</span></div>
            <div class="call-ctl">
              <button type="button" id="call-flip" class="call-ctl-btn" aria-label="Flip camera">${flipIcon}</button>
              <span class="call-ctl-label">Flip</span></div>
            <div class="call-ctl">
              <button type="button" id="call-pip" class="call-ctl-btn" aria-label="Picture in picture">${pipIcon}</button>
              <span class="call-ctl-label">PiP</span></div>` : ''}
            <div class="call-ctl">
              <button type="button" id="call-end" class="call-ctl-btn end" aria-label="End call">${phoneIcon(true)}</button>
              <span class="call-ctl-label">End</span></div>
          </div>`;
      this.root.innerHTML = `<div class="call-screen" role="dialog"
          aria-label="${this.video ? 'Video' : 'Voice'} call with ${esc(title)}">
        ${audioEls}
        <div class="call-top">
          ${this.state !== 'ringing'
            ? `<button type="button" id="call-min" class="call-min-btn" aria-label="Minimize call">${chevronIcon}</button>`
            : '<span class="call-top-spacer"></span>'}
          <span class="call-encrypted">${this.video ? '📹 Video call' : '📞 Voice call'} · 🔒 Encrypted ${signalIcon('good')}</span>
          <span class="call-top-spacer"></span>
        </div>
        <div class="call-title-wrap">
          <p class="call-title">${esc(title)}</p>
          <p class="call-status" role="status" ${this.state === 'active' ? 'data-call-time' : ''}>${esc(statusText)}${this.state === 'active' && this.muted ? ' · muted' : ''}</p>
          ${waiting}
        </div>
        <div class="call-grid ${gridClass}">
          ${others.map(i => this._tile(i, false, names)).join('')}
          ${showLocalTile && this.state !== 'ringing' ? this._tile(this.myIdx, true, names) : ''}
          ${others.length === 0 && this.state !== 'ringing' ? this._tile(this.myIdx, true, names) : ''}
        </div>
        ${this.video && this.stream && this.state !== 'ringing' && !showLocalTile && this.camOn
          ? `<video autoplay playsinline muted data-local-video class="call-pip${this.facing === 'user' ? ' mirror' : ''}" aria-label="Your camera preview"></video>` : ''}
        ${this.pipFloating && others.length ? `<div class="call-float-pip" id="call-float-pip"><video autoplay playsinline muted data-remote-video="${esc(this.getPlayers()[others[0]]?.peerId)}" class="${(this.remoteFacing.get(this.getPlayers()[others[0]]?.peerId) ?? 'user') === 'user' ? 'mirror' : ''}"></video><button type="button" id="call-float-close" aria-label="Close picture in picture">×</button></div>` : ''}
        <div class="call-controls">${controls}</div>
      </div>`;
    }
    this._attach();
    this._wire();
  }
  _attach() {
    const local = this.root.querySelector('[data-local-video]');
    if (local && this.stream && local.srcObject !== this.stream) {
      local.srcObject = this.stream; local.play().catch(() => {});
    }
    this.root.querySelectorAll('[data-remote-video]').forEach(el => {
      const stream = this.remoteStreams.get(el.dataset.remoteVideo);
      el.muted = true; // audio comes from persistent sink, avoid double echo
      if (stream && el.srcObject !== stream) { el.srcObject = stream; el.play().catch(() => {}); }
    });
    this._syncAudio();
  }
  _wire() {
    const q = id => this.root.querySelector(id);
    q('#call-end')?.addEventListener('click', () => this.end());
    q('#call-bell')?.addEventListener('click', async () => {
      try { await Notification.requestPermission(); } catch {}
      this.render();
    });
    q('#call-min')?.addEventListener('click', () => { this.min = true; this.render(); });
    q('#call-open')?.addEventListener('click', () => { this.min = false; this.render(); });
    q('#call-mute')?.addEventListener('click', () => {
      const t = this.stream?.getAudioTracks()[0];
      if (t) { t.enabled = !t.enabled; this.muted = !t.enabled; }
      this.render();
    });
    q('#call-cam')?.addEventListener('click', () => {
      const t = this.stream?.getVideoTracks()[0];
      if (t) { t.enabled = !t.enabled; this.camOn = t.enabled; }
      this.render();
    });
    q('#call-flip')?.addEventListener('click', async () => {
      this.facing = this.facing === 'user' ? 'environment' : 'user';
      try {
        const fresh = await navigator.mediaDevices.getUserMedia({
          video: {facingMode: this.facing, width: {ideal: 640}, height: {ideal: 360},
            frameRate: {ideal: 20, max: 24}}});
        const track = fresh.getVideoTracks()[0];
        const old = this.stream.getVideoTracks()[0];
        this.calls.forEach(c => (c.pc || c.peerConnection)?.getSenders()
          .find(s => s.track?.kind === 'video')?.replaceTrack(track).catch(() => {}));
        if (old) { this.stream.removeTrack(old); old.stop(); }
        this.stream.addTrack(track);
        this.sendSignal({type:'call-facing', from:this.myIdx, facing:this.facing});
        this.render();
      } catch { /* flip is best-effort */ }
    });
    q('#call-float-close')?.addEventListener('click', () => { this.pipFloating=false; this.render(); });
    q('#call-pip')?.addEventListener('click', async () => {
      // APK: native Android PiP (WebView has no element PiP). Web: element
      // PiP. Fallback: in-app floating video so the button always works,
      // including on 1.1.1 APKs that only sync these website files.
      try {
        if (window.GwadegnayeApp?.enterPictureInPicture) {
          window.GwadegnayeApp.setCallActive?.(true);
          if (window.GwadegnayeApp.enterPictureInPicture()) return;
        }
      } catch {}
      const el = this.root.querySelector('.call-tile [data-remote-video]');
      try {
        if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return; }
        if (el?.requestPictureInPicture && document.pictureInPictureEnabled) { await el.requestPictureInPicture(); return; }
      } catch {}
      this.pipFloating = !this.pipFloating; this.render();
    });
    q('#call-accept')?.addEventListener('click', async () => {
      this.stopTone?.(); this.stopTone = null;
      try {
        await this.accept(this.video);
        this.sendSignal({type: 'call-accepted', from: this.myIdx, facing: this.facing});
      } catch { this._flash('Allow microphone/camera'); this._teardown(); this.render(); }
    });
    q('#call-decline')?.addEventListener('click', () => {
      this.stopTone?.(); this.stopTone = null;
      this.available = {video: this.video, participants: new Set(this.participants)};
      this.state = 'idle'; this.render();
      this.sendSignal({type: 'call-declined', from: this.myIdx});
      this._changed();
    });
  }
}
