/* Nearby transport — APK ONLY (v11 multi-transport).
   One GW code, every local path at once, no internet, no QR.
   Host: Wi-Fi Direct group DIRECT-GW-<CODE> + Bluetooth RFCOMM/BLE
   + local hotspot (delayed fallback), all feeding one relay store;
   lobby shows the big GW code.
   Guest: Scan nearby -> tap the host GW code -> automatic sequence
   Bluetooth -> join DIRECT-GW access point -> Wi-Fi Direct ->
   hotspot (credentials read over BLE) until one connects.
   Host JS is authoritative, same as online. Guest polling
   reconnects by itself if the link drops mid-game.
   The public website has no bridge, so this mode never shows there. */
import {sanitizeParty} from './firebase.js';

const bridge = () => window.GwadegnayeNearby || null;

/** True only inside the APK (bridge present). */
export function nearbyAvailable() {
  return Boolean(bridge());
}

const newPeerId = () =>
  'nb-' + (crypto.randomUUID?.() || Math.random().toString(36).slice(2));
const sleep = ms => new Promise(r => setTimeout(r, ms));

export class NearbyTransport {
  constructor() {
    this.uid = newPeerId();
    this.info = null;          // host diagnostics (bridge infoJson)
    this.base = null;          // guest: http://<go-ip>:8765
    this.onState = null; this.onAction = null; this.onClosed = null;
    this.onInfo = null; this.onStatus = null;
    this._timer = null; this._since = 0; this._version = -1;
    this._closing = false;
    this._guestName = null; this._guestAddress = null;
    this._guestCode = null;
    this._reconnecting = false;
    this._mode = null;        // 'bt' | 'wifi' | 'p2p'
    this._peer = null;        // merged peer {code,address,btAddress,bleAddress}
    this._apSsid = null; this._apPass = null;
  }

  /* Host: start relay + Nearby group/code. Enters the lobby as soon
     as the GW code exists; diagnostics keep updating live (group
     ready, guest hits). Permission/Wi-Fi/Location problems narrate
     in-app instead of failing silently. */
  async createHost(onStatus = () => {}) {
    const b = bridge();
    if (!b) throw new Error('Nearby hosting needs the ጓደኛዬ APK.');
    let info = JSON.parse(b.start());
    if (!info.serverRunning && info.bindError)
      throw new Error('Local relay could not start (' + info.bindError +
        '). Close the app fully, reopen, and try again.');
    const deadline = Date.now() + 45000;
    for (;;) {
      const nb = info.nearby || {};
      if (nb.code && info.permGranted && info.locationOn) break;
      if (Date.now() > deadline) break;
      onStatus(!info.permGranted || info.btPerm === false
        ? '📡 Tap Allow…'
        : !info.wifiOn
          ? '📶 Turn Wi-Fi ON'
          : !info.locationOn
            ? '📍 Turn Location ON'
            : info.btOn === false
              ? '🔵 Turn Bluetooth ON'
              : '📡 Starting…');
      await sleep(700);
      try { info = {...info, ...JSON.parse(b.hostInfo())}; } catch {}
    }
    const nb = info.nearby || {};
    if (!nb.code || !info.permGranted || !info.locationOn) {
      try { b.stop(); } catch {}
      throw new Error(!info.permGranted
        ? 'Tap Host again and tap Allow.'
        : !info.wifiOn
          ? 'Turn Wi-Fi ON, then tap Host again.'
          : !info.locationOn
            ? 'Turn Location ON, then tap Host again.'
            : 'Nearby could not start. Try again.');
    }
    info.code = 'GW-' + nb.code;
    info.ok = true;
    this.info = info;
    this._timer = setInterval(() => {
      try {
        const items = JSON.parse(b.pollActions(this._since));
        for (const it of items) {
          this._since = Math.max(this._since, it.seq);
          this.onAction?.(it.payload, it.payload.peerId);
        }
      } catch { /* keep polling */ }
    }, 200);
    // Live lobby diagnostics: group ready / GO IP / guest hits.
    this._infoTimer = setInterval(() => {
      try {
        const next = JSON.parse(b.hostInfo());
        const changed = JSON.stringify(next.nearby) !==
              JSON.stringify(this.info.nearby) ||
            JSON.stringify(next.bluetooth) !==
              JSON.stringify(this.info.bluetooth) ||
            JSON.stringify(next.hotspot) !==
              JSON.stringify(this.info.hotspot) ||
            next.guestHits !== this.info.guestHits ||
            next.ip !== this.info.ip;
        this.info = {...this.info, ...next,
          code: next.nearby?.code ? 'GW-' + next.nearby.code : this.info.code};
        if (changed) this.onInfo?.(this.info);
      } catch {}
    }, 1500);
    return info;
  }

  writeState(party) {
    if (this._closing || !bridge()) return;
    try { bridge().setState(JSON.stringify(sanitizeParty(party))); } catch {}
  }

  /* Guest scan: peers update every 1.5s; native side re-discovers
     every 8s and auto-starts after permission is granted. */
  nearbyScan(onUpdate) {
    const b = bridge();
    if (!b?.nearbyScan) throw new Error('Nearby scan needs the ጓደኛዬ APK.');
    let info = JSON.parse(b.nearbyScan());
    onUpdate?.(info);
    if (this._nearbyTimer) clearInterval(this._nearbyTimer);
    this._nearbyTimer = setInterval(() => {
      try {
        info = JSON.parse(b.nearbyInfo());
        onUpdate?.(info);
      } catch {}
    }, 1500);
    return info;
  }

  stopNearbyScan() {
    if (this._nearbyTimer) clearInterval(this._nearbyTimer);
    this._nearbyTimer = null;
  }

  /* Guest: tap host GW code -> try every transport automatically
     until one connects: Bluetooth, DIRECT-GW access point,
     Wi-Fi Direct, then local hotspot via BLE credentials. */
  async joinNearby(peerOrAddress, name, onStatus = () => {}, codeArg = null) {
    const b = bridge();
    if (!b?.nearbyConnect) throw new Error('Nearby join needs the ጓደኛዬ APK.');
    this.stopNearbyScan();
    const peer = typeof peerOrAddress === 'object' && peerOrAddress
      ? peerOrAddress
      : {address: peerOrAddress, code: codeArg || ''};
    this._peer = peer;
    this._guestName = name;
    this._guestAddress = peer.address || null;
    this._guestCode = peer.code || codeArg || null;
    const attempts = [];
    if (peer.btAddress && b.btConnect)
      attempts.push(() => this._joinBluetooth(peer.btAddress, name, onStatus));
    if (this._guestCode && b.wifiJoin)
      attempts.push(() => this._joinAp(
        'DIRECT-GW-' + this._guestCode,
        'GW' + this._guestCode + '-play-together', name, onStatus));
    if (peer.address)
      attempts.push(() => this._joinP2p(peer.address, name, onStatus));
    if (peer.bleAddress && b.btCreds && b.wifiJoin)
      attempts.push(() => this._joinHotspot(peer.bleAddress, name, onStatus));
    if (peer.btAddress && b.btConnect)
      attempts.push(() => this._joinBluetooth(peer.btAddress, name, onStatus));
    let lastErr = null;
    for (const attempt of attempts) {
      try {
        onStatus('📡 Connecting…');
        return await attempt();
      } catch (e) {
        if (e.code === 'closed' || e.code === 'full') throw e;
        lastErr = e;
        try { b.btDisconnect?.(); } catch {}
        try { b.wifiLeave?.(); } catch {}
        try { b.nearbyCancel?.(); } catch {}
        await sleep(1200);
      }
    }
    throw new Error('Could not connect. Keep phones close and try again.');
  }

  /* Path 1: Bluetooth RFCOMM — no Wi-Fi negotiation at all. */
  async _joinBluetooth(address, name, onStatus) {
    const b = bridge();
    b.btConnect(address);
    const deadline = Date.now() + 20000;
    for (;;) {
      await sleep(700);
      let info = {};
      try { info = JSON.parse(b.btInfo()); } catch {}
      if (info.btConnected) break;
      if (info.btState === 'failed')
        throw new Error('Bluetooth could not connect.');
      if (Date.now() > deadline)
        throw new Error('Bluetooth could not connect.');
    }
    this._mode = 'bt';
    onStatus('✅ Connected — joining…');
    if (!b.btSend(JSON.stringify({type: 'join', name, peerId: this.uid})))
      throw new Error('Bluetooth join failed.');
    return this._waitJoined(name, async () => {
      b.btSend(JSON.stringify({type: 'join', name, peerId: this.uid}));
    });
  }

  /* Path 2/4: join an access point (DIRECT-GW group or the host
     local hotspot) with the system approval dialog, then the
     normal HTTP relay at the gateway. */
  async _joinAp(ssid, pass, name, onStatus) {
    const b = bridge();
    this._apSsid = ssid; this._apPass = pass;
    b.wifiJoin(ssid, pass);
    const deadline = Date.now() + 45000;
    let gateway = null;
    for (;;) {
      await sleep(900);
      let info = {};
      try { info = JSON.parse(b.wifiInfo()); } catch {}
      if (info.wifiJoinState === 'connected') {
        gateway = info.gatewayIp;
        break;
      }
      if (info.wifiJoinState === 'failed')
        throw new Error('Wi-Fi join failed.');
      if (Date.now() > deadline)
        throw new Error('Wi-Fi join failed.');
    }
    this._mode = 'wifi';
    onStatus('✅ Connected — joining…');
    return this._joinRelay(gateway, name);
  }

  /* Path 4: read hotspot credentials from the host over BLE, then
     join that hotspot. The host starts its hotspot automatically
     when nobody has arrived yet, so creds may appear a bit late. */
  async _joinHotspot(bleAddress, name, onStatus) {
    const b = bridge();
    const deadline = Date.now() + 40000;
    let creds = null;
    while (Date.now() < deadline && !creds?.ssid) {
      b.btCreds(bleAddress);
      const readDeadline = Date.now() + 12000;
      while (Date.now() < readDeadline) {
        await sleep(800);
        try {
          const info = JSON.parse(b.btInfo());
          if (info.creds) { creds = JSON.parse(info.creds); break; }
        } catch {}
      }
      if (!creds?.ssid) await sleep(3000);
    }
    if (!creds?.ssid) throw new Error('Hotspot not ready.');
    return this._joinAp(creds.ssid, creds.pass || '', name, onStatus);
  }

  /* Path 3: classic Wi-Fi Direct connect (join group, then PBC). */
  async _joinP2p(address, name, onStatus) {
    const b = bridge();
    const modes = this._guestCode ? [0, 1] : [1];
    let lastErr = null;
    for (const mode of modes) {
      try {
        b.nearbyConnect(address, this._guestCode, mode);
        const goIp = await this._waitGroupOwner(onStatus, 30000, mode);
        this._mode = 'p2p';
        onStatus('✅ Connected — joining…');
        return await this._joinRelay(goIp, name);
      } catch (e) {
        if (e.code === 'closed' || e.code === 'full') throw e;
        lastErr = e;
        try { b.nearbyCancel?.(); } catch {}
        await sleep(1500);
      }
    }
    throw lastErr || new Error('Could not connect.');
  }

  /* Shared join wait: state arrives via _fetchState (Bluetooth
     snapshot or HTTP relay) until our peerId appears in players. */
  async _waitJoined(name, resendJoin) {
    const deadline = Date.now() + 25000;
    let rejoined = false;
    for (;;) {
      const s = await this._fetchState().catch(() => null);
      if (s?.closed || s?.state?.closed) {
        const e = new Error('The host closed that game.'); e.code = 'closed'; throw e;
      }
      const party = s?.state;
      if (party) {
        const idx = party.players.findIndex(p => p.peerId === this.uid);
        if (idx >= 0) {
          this._version = s.v;
          this._startGuestPolling();
          return {idx, party};
        }
        if ((party.rejected || []).includes(this.uid)) {
          const e = new Error('That party is full or already started.');
          e.code = 'full'; throw e;
        }
      }
      if (Date.now() > deadline) {
        if (!rejoined) {
          rejoined = true;
          await resendJoin().catch(() => {});
          await sleep(3000);
          continue;
        }
        throw new Error('Host did not answer. Try again.');
      }
      await sleep(700);
    }
  }

  async _waitGroupOwner(onStatus, timeoutMs, mode = 0) {
    const b = bridge();
    const started = Date.now();
    const deadline = started + timeoutMs;
    for (;;) {
      await sleep(900);
      let info = {};
      try { info = JSON.parse(b.nearbyInfo()); } catch {}
      if (info.state === 'failed')
        throw new Error('Could not connect. Try again.');
      if (info.groupOwnerIp && !info.isGroupOwner) return info.groupOwnerIp;
      if (info.groupOwnerIp && info.isGroupOwner)
        throw new Error('Could not connect. Try again.');
      if (!info.wifiOn)
        onStatus('📶 Turn Wi-Fi ON');
      else if (!info.locationOn)
        onStatus('📍 Turn Location ON');
      else if (mode === 1 && Date.now() - started > 8000)
        onStatus('📡 Tap Accept on the host phone…');
      if (Date.now() > deadline)
        throw new Error('Could not connect. Try again.');
    }
  }

  /* Guest relay request: native bridge first (socket bound to the
     P2P network — WebView fetch can route over mobile data and
     never reach the host), fetch only as fallback. */
  _relay(method, path, bodyObj = null) {
    const b = bridge();
    const url = `${this.base}${path}`;
    if (b?.relayRequest) {
      return new Promise((resolve, reject) => {
        const id = ++NearbyTransport._relaySeq;
        const timer = setTimeout(() => {
          delete NearbyTransport._relayWaiters[id];
          reject(new Error('host-unreachable'));
        }, 6000);
        NearbyTransport._relayWaiters[id] = (status, text) => {
          clearTimeout(timer);
          if (!status) return reject(new Error('host-unreachable'));
          try { resolve(JSON.parse(text)); }
          catch { reject(new Error('host-unreachable')); }
        };
        if (!window.__nbRelay) {
          window.__nbRelay = (rid, status, text) => {
            const w = NearbyTransport._relayWaiters[rid];
            if (w) { delete NearbyTransport._relayWaiters[rid]; w(status, text); }
          };
        }
        b.relayRequest(id, method, url,
          bodyObj ? JSON.stringify(bodyObj) : '');
      });
    }
    return (async () => {
      const r = await fetch(url, {
        method, cache: 'no-store',
        headers: bodyObj ? {'Content-Type': 'application/json'} : undefined,
        body: bodyObj ? JSON.stringify(bodyObj) : undefined,
      });
      if (!r.ok) throw new Error('host-unreachable');
      return r.json();
    })();
  }

  /* Join the host relay at the group-owner IP (fallback .49.1). */
  async _joinRelay(goIp, name) {
    const ips = [...new Set([goIp, '192.168.49.1', '192.168.43.1'].filter(Boolean))];
    let lastErr = null;
    for (const ip of ips) {
      try {
        return await this._joinAt(ip, name);
      } catch (e) {
        if (e.code === 'closed' || e.code === 'full') throw e;
        lastErr = e;
      }
    }
    throw lastErr || new Error('Could not reach the host game.');
  }

  async _joinAt(ip, name) {
    this.base = `http://${ip}:8765`;
    const post = payload => this._relay('POST', '/api/action', payload);
    // P2P route needs a moment after connect; retry reachability.
    let reached = false;
    for (let i = 0; i < 8 && !reached; i++) {
      try {
        const info = await this._relay('GET', '/api/info');
        reached = Boolean(info.ok);
      } catch { await sleep(1200); }
    }
    if (!reached)
      throw new Error('Connected Nearby but could not reach the host game at ' + ip + '.');
    try { await post({type: 'join', name, peerId: this.uid}); }
    catch { throw new Error('Reached the host but join failed — tap the code again.'); }
    return this._waitJoined(name,
      () => post({type: 'join', name, peerId: this.uid}));
  }

  async _fetchState() {
    if (this._mode === 'bt') {
      const raw = bridge()?.btState?.();
      if (!raw) throw new Error('host-unreachable');
      return JSON.parse(raw);
    }
    return this._relay('GET', '/api/state');
  }

  _startGuestPolling() {
    if (this._timer) clearInterval(this._timer);
    let misses = 0;
    this._timer = setInterval(async () => {
      try {
        const s = await this._fetchState();
        misses = 0;
        if (s.closed || s.state?.closed) { this.onClosed?.(); return; }
        if (s.state && s.v !== this._version) {
          this._version = s.v;
          this.onState?.(s.state);
        }
      } catch {
        misses++;
        // P2P dropped mid-game: reconnect to the same host by
        // itself (same peerId, host dedupes) instead of dying.
        if (misses === 30) this._reconnect(); // ~6s at 200ms poll
        if (misses >= 180) this.onClosed?.(); // ~36s unreachable
      }
    }, 200);
  }

  async _reconnect() {
    if (this._reconnecting || this._closing || (!this._guestAddress && !this._peer)) return;
    this._reconnecting = true;
    this.onStatus?.('📡 Reconnecting…');
    try {
      const b = bridge();
      if (this._mode === 'bt' && this._peer?.btAddress) {
        b.btConnect(this._peer.btAddress);
        const deadline = Date.now() + 20000;
        for (;;) {
          await sleep(700);
          let bt = {};
          try { bt = JSON.parse(b.btInfo()); } catch {}
          if (bt.btConnected) break;
          if (Date.now() > deadline) throw new Error('bt-reconnect-failed');
        }
        b.btSend(JSON.stringify(
          {type: 'join', name: this._guestName, peerId: this.uid}));
        this._version = -1;
        this.onStatus?.('✅ Reconnected.');
        this._reconnecting = false;
        return;
      }
      if (this._mode === 'wifi' && this._apSsid) {
        b.wifiJoin(this._apSsid, this._apPass || '');
        const deadline = Date.now() + 45000;
        for (;;) {
          await sleep(900);
          let wi = {};
          try { wi = JSON.parse(b.wifiInfo()); } catch {}
          if (wi.wifiJoinState === 'connected') {
            if (wi.gatewayIp) this.base = `http://${wi.gatewayIp}:8765`;
            break;
          }
          if (Date.now() > deadline) throw new Error('wifi-reconnect-failed');
        }
        await this._relay('POST', '/api/action',
          {type: 'join', name: this._guestName, peerId: this.uid})
          .catch(() => {});
        this._version = -1;
        this.onStatus?.('✅ Reconnected.');
        this._reconnecting = false;
        return;
      }
      // First just re-check: link may already be back.
      let info = {};
      try { info = JSON.parse(b.nearbyInfo()); } catch {}
      if (!(info.groupOwnerIp && !info.isGroupOwner)) {
        try { b.nearbyCancel?.(); } catch {}
        await sleep(1000);
        b.nearbyConnect(this._guestAddress, this._guestCode,
          this._guestCode ? 0 : 1);
        const goIp = await this._waitGroupOwner(() => {}, 45000, 0);
        this.base = `http://${goIp}:8765`;
      }
      // Re-join with the SAME peerId: host keeps our seat/score.
      await this._relay('POST', '/api/action',
        {type: 'join', name: this._guestName, peerId: this.uid})
        .catch(() => {});
      this._version = -1; // force next poll to deliver fresh state
      this.onStatus?.('✅ Reconnected.');
    } catch {
      // Polling keeps trying; next miss window retries reconnect.
      setTimeout(() => { this._reconnecting = false; }, 5000);
      return;
    }
    this._reconnecting = false;
  }

  sendAction(payload) {
    if (this._mode === 'bt') {
      try {
        bridge()?.btSend(JSON.stringify({...payload, peerId: this.uid}));
      } catch {}
      return Promise.resolve();
    }
    if (!this.base) return Promise.resolve();
    return this._relay('POST', '/api/action',
      {...payload, peerId: this.uid}).catch(() => {});
  }

  /* Host closes for everyone: guests poll closed=true and go home;
     relay + P2P group stay up 20s (native stopDelayed). */
  async closeParty(party) {
    this._closing = true;
    const closed = {...structuredClone(party), closed: true};
    try { bridge()?.closeParty(JSON.stringify(sanitizeParty(closed))); } catch {}
  }

  close() {
    const wasClosing = this._closing; // closeParty already sent
    this._closing = true;
    this.stopNearbyScan();
    if (this._timer) clearInterval(this._timer);
    if (this._infoTimer) clearInterval(this._infoTimer);
    this._timer = null; this._infoTimer = null;
    if (this.info && !wasClosing) {
      // Host leaving without closeParty stops everything; after
      // closeParty native side stops itself in 20s for guests, so
      // do NOT stop() here or guests never see "closed".
      try { bridge()?.stop(); } catch {}
    } else if (!this.info && (this._guestAddress || this._peer)) {
      // Guest leaving: drop every local link cleanly.
      try { bridge()?.nearbyCancel?.(); } catch {}
      try { bridge()?.btDisconnect?.(); } catch {}
      try { bridge()?.wifiLeave?.(); } catch {}
    }
  }
}

NearbyTransport._relaySeq = 0;
NearbyTransport._relayWaiters = {};
