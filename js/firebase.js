/* Firestore transport — replaces fragile PeerJS host-only signalling.
   Party doc: xoParties/{CODE} {code, hostUid, state(JSON), updatedAt}
   Subcollections: actions/ (guest moves), signals/ (call invite + WebRTC SDP/ICE).
   State is a JSON string so nested game boards never hit Firestore array limits.
   Auth: anonymous if enabled, else a silent per-device email account stored
   locally (username-only UI unchanged). Requires xoParties rules — see
   firestore.rules.xo in repo root. */
import {FIREBASE_CONFIG} from './firebase-config.js';

const V = '10.12.2';
const CDN = `https://www.gstatic.com/firebasejs/${V}`;

/* Pure helpers (unit-tested locally). */
export function sanitizeParty(party) {
  const c = structuredClone(party);
  if (c.game === 'rps' && c.gs && !c.gs.reveal)
    c.gs.choices = c.gs.choices.map(v => (v ? 'hidden' : null));
  return c;
}
export function joinPartyState(state, player) {
  const party = structuredClone(state);
  if (party.closed) return {party, idx: -1, joined: false, closed: true};
  const existing = party.players.findIndex(p => p.peerId === player.peerId);
  if (existing >= 0) return {party, idx: existing, joined: false};
  if (party.players.length >= party.max) return {party, idx: -1, joined: false, full: true};
  party.players.push(player);
  party.scores.push(0);
  return {party, idx: party.players.length - 1, joined: true};
}
export const normalizeCode = raw => {
  let code = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (code && !code.startsWith('XO-')) code = 'XO-' + code;
  return code;
};

export class FirestoreTransport {
  constructor() {
    this.uid = null; this.code = null; this.unsubs = [];
    this.onState = null; this.onAction = null; this.onSignal = null; this.onClosed = null;
    this._seenActions = new Set(); this._seenSignals = new Set();
    this._writeQueue = Promise.resolve(); this._closing = false;
  }
  async _init() {
    if (this.db) return;
    const [{initializeApp}, auth, fs] = await Promise.all([
      import(`${CDN}/firebase-app.js`),
      import(`${CDN}/firebase-auth.js`),
      import(`${CDN}/firebase-firestore.js`),
    ]);
    this.fs = fs;
    const app = initializeApp(FIREBASE_CONFIG, 'xo-party-games');
    this.db = fs.getFirestore(app);
    const a = auth.getAuth(app);
    try {
      const cred = await auth.signInAnonymously(a);
      this.uid = cred.user.uid;
    } catch {
      // Anonymous auth disabled on this project: silent device account.
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem('xo-party-device-auth')); } catch {}
      if (!saved?.email) {
        const id = crypto.randomUUID().replace(/-/g, '');
        saved = {email: `xo-${id}@xo-party-games.invalid`,
                 password: crypto.randomUUID() + crypto.randomUUID()};
        localStorage.setItem('xo-party-device-auth', JSON.stringify(saved));
      }
      try {
        const cred = await auth.signInWithEmailAndPassword(a, saved.email, saved.password);
        this.uid = cred.user.uid;
      } catch {
        const cred = await auth.createUserWithEmailAndPassword(a, saved.email, saved.password);
        this.uid = cred.user.uid;
      }
    }
  }
  get myPeerId() { return this.uid; }
  _ref(code = this.code) { return this.fs.doc(this.db, 'xoParties', code); }
  _denied(e) {
    return e?.code === 'permission-denied'
      ? new Error('Party server not allowed yet (Firestore rules).')
      : e;
  }
  async create(code, party) {
    await this._init();
    this.code = code;
    try {
      const snap = await this.fs.getDoc(this._ref());
      if (snap.exists()) throw Object.assign(new Error('code-taken'), {code: 'code-taken'});
      await this.fs.setDoc(this._ref(), {
        code, hostUid: this.uid,
        state: JSON.stringify(sanitizeParty(party)),
        updatedAt: this.fs.serverTimestamp(),
      });
    } catch (e) { throw e.code === 'code-taken' ? e : this._denied(e); }
    this._listen();
    return this.uid;
  }
  async join(code, name) {
    await this._init();
    this.code = normalizeCode(code);
    let result;
    try {
      result = await this.fs.runTransaction(this.db, async tx => {
        const snap = await tx.get(this._ref());
        if (!snap.exists()) throw Object.assign(new Error('Party not found'), {code: 'not-found'});
        const state = JSON.parse(snap.data().state);
        const r = joinPartyState(state, {name, peerId: this.uid});
        if (r.closed) throw Object.assign(new Error('The host closed that game.'), {code: 'closed'});
        if (r.full) throw Object.assign(new Error('That party is full.'), {code: 'full'});
        if (r.joined) tx.update(this._ref(), {
          state: JSON.stringify(sanitizeParty(r.party)),
          updatedAt: this.fs.serverTimestamp(),
        });
        return r;
      });
    } catch (e) {
      throw ['not-found', 'full', 'closed'].includes(e.code) ? e : this._denied(e);
    }
    this._listen();
    return {uid: this.uid, idx: result.idx, party: result.party};
  }
  _listen() {
    const {collection, onSnapshot, query, orderBy} = this.fs;
    this.unsubs.push(onSnapshot(this._ref(), snap => {
      // Host closed the game: doc deleted, or closed flag if delete is
      // not permitted yet. Either way guests go home (app onClosed).
      if (!snap.exists()) { this.onClosed?.(); return; }
      const data = snap.data();
      const state = JSON.parse(data.state);
      if (data.closed || state.closed) { this.onClosed?.(); return; }
      this.onState?.(state);
    }, () => {}));
    const watch = (sub, seen, cb) => onSnapshot(
      query(collection(this.db, 'xoParties', this.code, sub), orderBy('createdAt')),
      snap => snap.docChanges().forEach(ch => {
        if (ch.type !== 'added' || seen.has(ch.doc.id)) return;
        seen.add(ch.doc.id);
        const d = ch.doc.data();
        if (d.fromUid !== this.uid) cb(JSON.parse(d.payload), d.fromUid);
      }), () => {});
    this.unsubs.push(watch('actions', this._seenActions,
      (payload, fromUid) => this.onAction?.(payload, fromUid)));
    this.unsubs.push(watch('signals', this._seenSignals,
      payload => this.onSignal?.(payload)));
  }
  /* Host writes authoritative (sanitised) state; queued so writes stay ordered. */
  writeState(party) {
    if (this._closing) return this._writeQueue;
    const state = JSON.stringify(sanitizeParty(party));
    this._writeQueue = this._writeQueue.then(() =>
      this.fs.updateDoc(this._ref(), {state, updatedAt: this.fs.serverTimestamp()})
    ).catch(() => {});
    return this._writeQueue;
  }
  async _add(sub, payload) {
    await this._init();
    await this.fs.addDoc(this.fs.collection(this.db, 'xoParties', this.code, sub), {
      fromUid: this.uid, payload: JSON.stringify(payload),
      createdAt: this.fs.serverTimestamp(),
    });
  }
  /* Host closes the game for everyone: flag closed first (guests see it
     and go home, call ends), then delete the party doc. Delete needs the
     host-only delete rule in firestore.rules.xo; without it the closed
     flag still ends the party and blocks rejoining. */
  async closeParty(party) {
    this._closing = true;
    const closed = {...structuredClone(party), closed: true};
    const state = JSON.stringify(sanitizeParty(closed));
    this._writeQueue = this._writeQueue.then(() =>
      this.fs.updateDoc(this._ref(), {
        closed: true, state, updatedAt: this.fs.serverTimestamp(),
      }));
    await this._writeQueue;
    try {
      await this.fs.deleteDoc(this._ref());
      return {deleted: true};
    } catch {
      return {deleted: false};
    }
  }
  sendAction(payload) { return this._add('actions', payload).catch(() => {}); }
  sendSignal(payload) { return this._add('signals', payload).catch(() => {}); }
  close() { this.unsubs.forEach(u => u()); this.unsubs = []; }
}
