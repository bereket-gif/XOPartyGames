/* App router — preview App.tsx + PartyScreen/LocalScreen behaviour,
   over Firestore xoParties (host authoritative). Screens in screens/,
   games in games/, call in call/. */
import {GAMES, gameMax, gameName, partyCode, esc} from './config.js';
import {FirestoreTransport, normalizeCode} from './firebase.js';
import {NearbyTransport, nearbyAvailable} from './nearby.js';
import {homeScreen} from '../screens/home.js';
import {lobbyScreen, gamePickerWindow} from '../screens/lobby.js';
import {gameScreen, partyHeader} from '../screens/game.js';
import {xo} from '../games/xo.js';
import {connect4} from '../games/connect4.js';
import {rps} from '../games/rps.js';
import {dice} from '../games/dice.js';
import {ludo, ludoPawnCoord, ludoRankLabel} from '../games/ludo.js';
import {pool, poolReplay, poolPlacementOk, poolNormalize, poolOnEight} from '../games/pool.js';
import {CallManager} from '../call/call.js';
import {initForceUpdate} from './update.js';

const ENGINES = {xo, connect4, rps, dice, ludo, pool};
const app = document.getElementById('app');

/* Home state (preview HomeScreen defaults: Ludo, 4 players, online). */
const home = {
  username: localStorage.getItem('xo-party-username') ?? '',
  extraNames: [2, 3, 4].map(i => localStorage.getItem(`xo-party-username${i}`) ?? ''),
  game: 'ludo', playerCount: 4,
  // APK-only Nearby (Wi-Fi Direct). Same-phone is the default.
  mode: nearbyAvailable() ? 'local' : 'online',
  nearby: nearbyAvailable(),
  joinCode: new URLSearchParams(location.search).get('party')?.toUpperCase() ?? '',
  error: '', busy: '', notice: '', nearbyStatus: '', nearbyCode: '', nearbyPeers: [], nearbyBusy: false,
};

let party = null, myIdx = 0, isHost = false, mode = 'online';
let transport = null, callMgr = null;
let copied = false, confirmLeave = false, partyError = '', closing = false;
let picker = null; // {selected, count}
let localPass = false, scored = false, rpsScoredThrows = 0;
/* Pool aim/animation (local UI only; shot itself is in game state). */
let poolAim = {angle: 0, power: 0, spinX: 0, spinY: 0, calledPocket: null, cueX: null, cueY: null, placing: true};
let poolAnim = null, poolSeenShot = '', gameNonce = 0, poolAnimTimer = null;
/* Ludo step-by-step pawn walk (local UI only; move is in state). */
let ludoAnim = null, ludoSeenMove = '', ludoAnimTimer = null;
/* Fast walk: ~85ms per square, first step immediately, hard finish
   timer — a pawn never sits stuck on one square or locks input. */
const LUDO_STEP_MS = 85;
function finishLudoAnim(renderAfter = true) {
  if (!ludoAnim) return;
  clearInterval(ludoAnim.iv); clearTimeout(ludoAnimTimer);
  ludoAnimTimer = null; ludoAnim = null;
  if (renderAfter && party && party.phase !== 'lobby') render();
}
/* Animation finish is idempotent and watchdog-driven: rAF can be
   throttled/paused in a WebView, so Rolling must never depend on it. */
function finishPoolAnim() {
  if (!poolAnim) return;
  poolSeenShot = poolAnim.key; clearInterval(poolAnim.iv); poolAnim = null;
  clearTimeout(poolAnimTimer); poolAnimTimer = null;
  poolAim.power = 0; poolAim.spinX = 0; poolAim.spinY = 0;
  poolAim.calledPocket = null; poolAim.placing = true;
  if (party) render();
}

function renderHome() {
  setOrientation(false);
  party = null;
  app.innerHTML = homeScreen(home);
}
function newParty(game, max, code) {
  return {code, game, max, players: [], phase: 'lobby',
    scores: [], draws: 0, round: 1, starter: 0, gs: null};
}
function names() { return party.players.map(p => p.name); }
function finished() {
  const s = party.gs;
  return Boolean(s && (s.winner !== null && s.winner !== undefined || s.draw));
}
function startGame() {
  party.gs = ENGINES[party.game].init(party.players.length,
    party.starter % party.players.length);
  party.phase = 'playing';
  scored = false; rpsScoredThrows = 0; localPass = false; picker = null;
  gameNonce++; poolAnim = null; clearTimeout(poolAnimTimer); poolAnimTimer = null;
  finishLudoAnim(false); ludoSeenMove = '';
  poolAim = {angle: 0, power: 0, spinX: 0, spinY: 0, calledPocket: null, cueX: null, cueY: null, placing: true};
  callMgr?.minimise(); // call continues during the game, as a bar
  sync(); render();
}
function applyMove(p, action) {
  if (!party.gs) return;
  ENGINES[party.game].move(party.gs, p, action, names());
  const s = party.gs;
  if (party.game === 'rps') {
    if (s.reveal && s.throws > rpsScoredThrows) {
      rpsScoredThrows = s.throws;
      if (s.roundWinners.length) s.roundWinners.forEach(i => party.scores[i]++);
      else party.draws++;
    }
    if (mode === 'local' && !s.reveal && action.choice &&
        s.choices.some(c => !c)) localPass = true;
  } else if (!scored && finished()) {
    scored = true;
    if (s.winner !== null && s.winner !== undefined) party.scores[s.winner]++;
    else party.draws++;
  }
  sync(); render();
}
let myRpsChoice = null;
function sync() {
  if (mode === 'local' || !isHost || !transport) return;
  transport.writeState(party);
}
function statusHtml() {
  const s = party.gs;
  const turnName = names()[s.turn] ?? 'Player';
  if (mode === 'local') {
    const count = party.players.length;
    let text;
    if (finished()) text = party.game === 'ludo' && s.ranks?.length
      ? `🏆 ${s.ranks.map((i, r) => `${ludoRankLabel(r)} ${esc(names()[i])}`).join(' · ')}`
      : s.draw ? "🤝 It's a draw!" : `🏆 ${esc(names()[s.winner])} wins!`;
    else if (party.game === 'rps')
      text = s.reveal
        ? (s.roundWinners.length === 0 ? '🤝 Draw!'
          : `🏆 ${s.roundWinners.map(i => esc(names()[i])).join(' & ')} win${s.roundWinners.length === 1 ? 's' : ''} this throw!`)
        : localPass ? `🙈 Pass the phone to ${esc(names()[s.turn + 1] ?? '')}`
        : `⭐ ${esc(names()[s.turn])}, throw your hand!`;
    else if (party.game === 'ludo' && s.awaitMove)
      text = `👆 ${esc(turnName)}, pick a glowing pawn!`;
    else text = `⭐ <span>${esc(turnName)}</span>'s turn!`;
    return `<p class="status-line" role="status">${text}</p>`;
  }
  const myTurn = !finished() && s.turn === myIdx;
  const iWon = finished() && s.winner === myIdx;
  const text = finished()
    ? (party.game === 'ludo' && s.ranks?.length
        ? `🏆 ${s.ranks.map((i, r) => `${ludoRankLabel(r)} ${esc(names()[i])}`).join(' · ')}`
        : s.draw ? "🤝 It's a draw!" : iWon ? '🏆 You win!' : `🏆 ${esc(names()[s.winner])} wins!`)
    : party.game === 'rps' ? 'Throw your hand!'
    : myTurn ? (party.game === 'ludo' && s.awaitMove ? '👆 Pick a glowing pawn!' : '⭐ Your turn!')
    : `Waiting for ${esc(turnName)}…`;
  return `<p class="status-line${myTurn ? ' my-turn' : ''}" role="status">${text}</p>`;
}
/* APK: rotate to landscape for Pool only, portrait for everything
   else. Website: try the web orientation lock (best effort). */
let orientPool = null;
function setOrientation(poolPlaying) {
  document.body.classList.toggle('pool-playing', poolPlaying);
  if (orientPool === poolPlaying) return;
  orientPool = poolPlaying;
  try {
    if (window.GwadegnayeApp?.setOrientation)
      window.GwadegnayeApp.setOrientation(poolPlaying);
    else if (screen.orientation?.lock)
      screen.orientation.lock(poolPlaying ? 'landscape' : 'portrait')
        .catch(() => {});
  } catch {}
}
function render() {
  if (!party) return renderHome();
  callMgr?.setInGame(party.phase !== 'lobby');
  if (party.phase === 'lobby') {
    app.innerHTML = partyHeader(party, myIdx,
        {copied, confirmLeave, callBusy: callMgr?.busy, isHost, closing, mode}) +
      lobbyScreen(party, myIdx, {copied, callBusy: callMgr?.busy, error: partyError,
        mode, nearbyInfo: mode === 'nearby' && isHost ? transport?.info : null});
    return;
  }
  const s = party.gs;
  if (mode !== 'local' && party.game === 'rps' && s && !s.reveal &&
      myRpsChoice && s.choices[myIdx] === 'hidden') s.choices[myIdx] = myRpsChoice;
  if (party.game === 'ludo' && s?.lastMove) {
    const key = `${gameNonce}:${party.round}:${s.lastMove.id}`;
    if (key !== ludoSeenMove) {
      finishLudoAnim(false); // newer move supersedes: never queue/stick
      ludoSeenMove = key;
      ludoAnim = {key, move: s.lastMove, step: 0, cap: false, start: Date.now()};
    }
    if (ludoAnim && Date.now() - ludoAnim.start > 1500)
      finishLudoAnim(false); // watchdog: authoritative state wins
  }
  const canAct = !ludoAnim && (mode === 'local' ? !finished() : (!finished() && s.turn === myIdx));
  setOrientation(party.game === 'pool' && party.phase !== 'lobby');
  let poolFrame = null;
  if (party.game === 'pool' && s) {
    poolNormalize(s);
    if (s.ballInHand && poolAim.cueX === null) {
      poolAim.cueX = s.balls[0].x; poolAim.cueY = s.balls[0].y;
      poolAim.placing = true;
    }
    if (!s.ballInHand) { poolAim.cueX = null; poolAim.cueY = null; }
    const shotKey = s.lastShot ? `${gameNonce}:${party.round}:${s.lastShot.id}` : '';
    /* Stuck recovery: any render (sync poll) past the deadline, or a
       newer shot superseding this one, ends Rolling immediately. */
    if (poolAnim && (Date.now() - poolAnim.startWall > poolAnim.dur + 2000 ||
        (shotKey && shotKey !== poolAnim.key))) {
      poolSeenShot = poolAnim.key; poolAnim = null;
      clearTimeout(poolAnimTimer); poolAnimTimer = null;
    }
    if (s.lastShot && shotKey !== poolSeenShot && !poolAnim) {
      let rep = null;
      try { rep = poolReplay(s); } catch { rep = null; }
      if (rep?.frames?.length > 1) {
        /* Cap playback: a long creeping sim must not lock the table. */
        const dur = Math.min(6000, Math.max(900, rep.duration * 1000));
        poolAnim = {key: shotKey, frames: rep.frames, events: rep.events,
          start: performance.now(), startWall: Date.now(), dur, idx: 0};
        clearTimeout(poolAnimTimer);
        poolAnimTimer = setTimeout(finishPoolAnim, dur + 1500);
        poolSounds(rep.events, Math.min(rep.duration, dur / 1000));
      } else poolSeenShot = shotKey;
    }
    if (poolAnim) poolFrame = poolAnim.frames[0] || null;
  }
  const pawnPosOverride = {};
  if (ludoAnim && party.game === 'ludo') {
    const m = ludoAnim.move;
    pawnPosOverride[`${m.player}:${m.pawn}`] = m.path[Math.min(ludoAnim.step, m.path.length - 1)];
    (m.captured ?? []).forEach(c => {
      pawnPosOverride[`${c.player}:${c.pawn}`] = ludoAnim.cap ? -1 : c.from;
    });
  }
  const ctx = {players: party.players, myIdx: mode === 'local' ? null : myIdx,
    canAct, pass: localPass, poolAim, poolFrame, pawnPosOverride,
    poolAnimating: Boolean(poolAnim)};
  const board = mode === 'local' && party.game === 'rps'
    ? rps.renderLocal(s, ctx)
    : ENGINES[party.game].render(s, ctx);
  const sub = party.game === 'xo'
    ? (mode === 'local'
        ? ` · ${esc(names()[0])} is <span style="color:var(--host)">✕</span> · ${esc(names()[1])} is <span style="color:var(--guest)">○</span>`
        : ` · You are <span style="color:${myIdx === 0 ? 'var(--host)' : 'var(--guest)'}">${myIdx === 0 ? '✕' : '○'}</span>`)
    : '';
  app.innerHTML = gameScreen(party, myIdx, board, {
    mode, isHost, closing, copied, confirmLeave, callBusy: callMgr?.busy, error: partyError,
    statusHtml: statusHtml(), subHtml: sub, finished: finished(),
    canChange: mode === 'local' || isHost,
  }) + (picker ? gamePickerWindow({
    current: party.game, joined: party.players.length,
    selected: picker.selected, count: picker.count,
    canLobby: mode !== 'local' && isHost,
  }) : '');
  if (ludoAnim && !ludoAnim.looping) {
    ludoAnim.looping = true;
    const count = party.players.length, m = ludoAnim.move;
    const place = (player, pawn, pos) => {
      const el = document.querySelector(`[data-ludo-pawn="${player}:${pawn}"]`);
      if (!el) return;
      const [r, c] = ludoPawnCoord(player, count, pawn, pos);
      el.classList.add('pawn-stepping');
      el.style.left = `${((c + 0.5) / 15) * 100}%`;
      el.style.top = `${((r + 0.5) / 15) * 100}%`;
      el.style.transform = 'translate(-50%,-62%) scale(1.15)';
    };
    const tick = () => {
      if (!ludoAnim) return;
      if (ludoAnim.step < m.path.length - 1) {
        ludoAnim.step++;
        place(m.player, m.pawn, m.path[ludoAnim.step]);
      } else if ((m.captured ?? []).length && !ludoAnim.cap) {
        ludoAnim.cap = true;
        m.captured.forEach(c => place(c.player, c.pawn, -1));
      } else finishLudoAnim();
    };
    tick(); // move now, don't sit on the start square
    if (ludoAnim) {
      ludoAnim.iv = setInterval(tick, LUDO_STEP_MS);
      clearTimeout(ludoAnimTimer);
      ludoAnimTimer = setTimeout(finishLudoAnim,
        LUDO_STEP_MS * (m.path.length + 2) + 500);
    }
  }
  if (poolAnim && !poolAnim.looping) {
    poolAnim.looping = true;
    const step = now => {
      if (!poolAnim) return;
      const k = Math.min(1, (now - poolAnim.start) / poolAnim.dur);
      poolAnim.idx = Math.min(poolAnim.frames.length - 1,
        Math.floor(k * poolAnim.frames.length));
      const frame = poolAnim.frames[poolAnim.idx];
      const base = poolAnim.frames[0];
      document.querySelectorAll('[data-ball]').forEach(el => {
        const n = +el.dataset.ball;
        const f = frame.find(b => b.n === n), b0 = base.find(b => b.n === n);
        if (!f || !b0) return;
        el.style.display = f.down ? 'none' : '';
        el.setAttribute('transform',
          `translate(${f.x - b0.x} ${f.y - b0.y})`);
      });
      if (k >= 1) { clearInterval(poolAnim.iv); finishPoolAnim(); }
    };
    step(performance.now());
    poolAnim.iv = setInterval(() => step(performance.now()), 16);
  }
}
/* Leave the party screen for home: call ends, listeners stop.
   Guests land here automatically when the host closes the game. */
function exitToHome(notice = '') {
  picker = null; confirmLeave = false; closing = false; partyError = '';
  home.notice = notice; home.busy = ''; home.joinCode = '';
  callMgr?.stop(); callMgr = null;
  transport?.close(); transport = null;
  party = null;
  history.replaceState(null, '', location.pathname);
  renderHome();
}
function setupCall() {
  callMgr = new CallManager(document.getElementById('call-root'), transport,
    () => party.players, myIdx,
    msg => transport.sendSignal(msg),
    () => { if (party) render(); });
  transport.onSignal = msg => callMgr?.onSignal(msg);
  // Host closed the game (closed flag / doc deleted): guests go home
  // at once with a notice; their call ends in exitToHome.
  transport.onClosed = () => {
    if (!isHost && party)
      exitToHome('🚪 The host closed the game — the party ended for everyone.');
  };
}
function checkName() {
  if (home.username.trim().length < 2) {
    home.error = 'Enter a username first (at least 2 characters).';
    renderHome(); return false;
  }
  home.error = '';
  return true;
}
async function createParty() {
  if (!checkName()) return;
  home.notice = '';
  mode = 'online'; isHost = true; myIdx = 0;
  home.busy = 'create'; renderHome();
  transport = new FirestoreTransport();
  try {
    // uid first (party doc needs host as player 1); retry on code collision.
    await transport._init();
    for (let attempt = 0; ; attempt++) {
      const code = partyCode();
      party = newParty(home.game, home.playerCount, code);
      party.players = [{name: home.username.trim(), peerId: transport.uid}];
      party.scores = [0];
      try { await transport.create(code, party); break; }
      catch (e) { if (e.code !== 'code-taken' || attempt >= 4) throw e; }
    }
    setupCall();
    transport.onAction = hostMsg;
    transport.onState = remote => {
      // Guests join by transaction: adopt new players, keep host game state.
      if (remote.players.length > party.players.length) {
        party.players = remote.players; party.scores = remote.scores;
        sync(); render();
      }
    };
    home.busy = ''; partyError = ''; confirmLeave = false;
    render();
  } catch (e) {
    home.busy = ''; home.error = e.message || 'Could not create the party.';
    party = null; renderHome();
  }
}
const pendingHostMsgs = [];
function hostMsg(msg, peerId) {
  if (!party) { pendingHostMsgs.push([msg, peerId]); return; }
  if (msg.type === 'join') {
    // Nearby guest asking to join (online joins via Firestore).
    if (party.players.some(p => p.peerId === peerId)) { sync(); return; }
    if (party.phase !== 'lobby' || party.players.length >= party.max) {
      party.rejected = [...(party.rejected || []), peerId];
      sync(); return;
    }
    party.players.push({name: String(msg.name || 'Player').slice(0, 20), peerId});
    party.scores.push(0);
    sync(); render();
    return;
  }
  const idx = party.players.findIndex(p => p.peerId === peerId);
  if (idx < 0) return;
  if (msg.type === 'move') applyMove(idx, msg.action);
  if (msg.type === 'rematch' && finished()) {
    party.round++; party.starter++; startGame();
  }
  if (msg.type === 'leave') {
    party.players.splice(idx, 1); party.scores.splice(idx, 1);
    party.max = Math.max(party.players.length, Math.min(party.max, gameMax(party.game)));
    sync(); render();
  }
}
async function joinParty() {
  if (!checkName()) return;
  home.notice = '';
  const code = normalizeCode(home.joinCode);
  if (code.length < 6) {
    home.error = 'Enter the party code your friend sent you.';
    renderHome(); return;
  }
  mode = 'online'; isHost = false;
  home.busy = 'join'; renderHome();
  transport = new FirestoreTransport();
  try {
    const joined = await transport.join(code, home.username.trim());
    party = joined.party; myIdx = joined.idx;
    setupCall();
    transport.onState = remote => {
      party = remote;
      const idx = party.players.findIndex(p => p.peerId === transport.uid);
      if (idx >= 0) { myIdx = idx; if (callMgr) callMgr.myIdx = idx; }
      if (party.game !== 'rps' || party.gs?.reveal) myRpsChoice = null;
      home.busy = ''; render();
    };
    home.busy = ''; partyError = ''; confirmLeave = false;
    render();
  } catch (e) {
    home.busy = '';
    home.error = e.code === 'closed'
      ? '🚪 The host closed that game — ask them to create a new party.'
      : e.code === 'not-found'
      ? 'Party not found. Check the code — and ask your friend to create the party first.'
      : e.message || 'Could not join that party.';
    party = null; renderHome();
  }
}

/* Nearby gate: permission + Wi-Fi ON + Location ON, otherwise
   Nearby does not open. Tapping Nearby takes the user to the
   first missing one; polling opens Nearby by itself once ready. */
let nearbyGateTimer = null;
function gateMessage(info) {
  return !info.permGranted || info.btPerm === false ? 'Tap Allow…'
    : !info.wifiOn ? 'Turn Wi-Fi ON'
    : !info.locationOn ? 'Turn Location ON' : 'Turn Bluetooth ON';
}
function openNearbyWhenReady() {
  const b = window.GwadegnayeNearby;
  if (!b?.gateCheck) { home.mode = 'nearby'; renderHome(); return; }
  let info = JSON.parse(b.gateFix());
  if (info.ready) {
    home.mode = 'nearby'; home.error = ''; renderHome(); return;
  }
  home.error = gateMessage(info); renderHome();
  let stage = gateMessage(info);
  const deadline = Date.now() + 180000;
  clearInterval(nearbyGateTimer);
  nearbyGateTimer = setInterval(() => {
    try { info = JSON.parse(b.gateCheck()); } catch { return; }
    if (info.ready) {
      clearInterval(nearbyGateTimer);
      home.mode = 'nearby'; home.error = ''; renderHome(); return;
    }
    const next = gateMessage(info);
    if (next !== stage) {
      stage = next; b.gateFix();
      home.error = next; renderHome();
    }
    if (Date.now() > deadline) clearInterval(nearbyGateTimer);
  }, 1000);
}
function nearbyReadyOrFix() {
  const b = window.GwadegnayeNearby;
  if (!b?.gateCheck) return true;
  const info = JSON.parse(b.gateCheck());
  if (info.ready) return true;
  b.gateFix();
  home.error = gateMessage(info); renderHome();
  return false;
}

async function createNearbyParty() {
  if (!checkName()) return;
  if (!nearbyReadyOrFix()) return;
  home.notice = ''; home.nearbyStatus = '📡 Starting Nearby…';
  mode = 'nearby'; isHost = true; myIdx = 0;
  home.busy = 'nearby-create'; renderHome();
  transport = new NearbyTransport();
  transport.onAction = hostMsg; // before polling starts: no dropped joins
  transport.onClosed = () => {};
  transport.onInfo = () => { if (party?.phase === 'lobby') render(); };
  try {
    await transport.createHost(t => {
      home.nearbyStatus = t;
      const el = document.getElementById('nearby-status');
      if (el) el.textContent = t; else if (!party) renderHome();
    });
    party = newParty(home.game, home.playerCount, transport.info.code);
    party.players = [{name: home.username.trim(), peerId: transport.uid}];
    party.scores = [0];
    home.busy = ''; home.nearbyStatus = ''; partyError = '';
    confirmLeave = false;
    sync(); render();
    while (pendingHostMsgs.length) {
      const [m, pid] = pendingHostMsgs.shift();
      hostMsg(m, pid);
    }
  } catch (e) {
    home.busy = ''; home.nearbyStatus = '';
    home.error = e.message || 'Could not start the Nearby party.';
    transport?.close(); transport = null; party = null; renderHome();
  }
}
/* Nearby scan (guest): list hosts by GW code, tap to auto-join. */
let nearbyTransport = null;
function nearbyScan() {
  if (!checkName()) return;
  if (!nearbyReadyOrFix()) return;
  home.nearbyStatus = '📡 Scanning…';
  home.nearbyPeers = []; home.error = ''; renderHome();
  nearbyTransport = new NearbyTransport();
  try {
    nearbyTransport.nearbyScan(info => {
      if (party) return;
      home.nearbyPeers = info.peers || [];
      const coded = home.nearbyPeers.filter(p => p.code).length;
      home.nearbyStatus = !info.permGranted || info.btPerm === false
        ? '📡 Tap Allow…'
        : !info.wifiOn
          ? '📶 Turn Wi-Fi ON'
          : !info.locationOn
            ? '📍 Turn Location ON'
            : info.btOn === false
              ? '🔵 Turn Bluetooth ON'
              : coded ? '' : '📡 Scanning…';
      if (!party && home.mode === 'nearby') renderHome();
    });
  } catch (e) {
    home.nearbyStatus = ''; home.error = e.message; renderHome();
  }
}
async function nearbyJoin(address) {
  if (!checkName() || home.nearbyBusy) return;
  home.nearbyBusy = true; home.busy = 'nearby-join'; renderHome();
  mode = 'nearby'; isHost = false;
  transport = nearbyTransport || new NearbyTransport();
  try {
    const peer = (home.nearbyPeers || []).find(p => p.address === address)
      || (home.nearbyPeers || []).find(p => p.btAddress === address)
      || (home.nearbyPeers || []).find(p => 'GW-' + p.code === address);
    const joined = await transport.joinNearby(peer || address,
      home.username.trim(),
      t => { home.nearbyStatus = t; if (!party) renderHome(); },
      peer?.code || null);
    party = joined.party; myIdx = joined.idx;
    transport.onState = remote => {
      party = remote;
      const idx = party.players.findIndex(p => p.peerId === transport.uid);
      if (idx >= 0) myIdx = idx;
      home.busy = ''; render();
    };
    transport.onClosed = () => {
      if (!isHost && party)
        exitToHome('🚪 The host closed the game — the party ended for everyone.');
    };
    transport.onStatus = t => { partyError = t; if (party) render(); };
    home.busy = ''; home.nearbyBusy = false; home.nearbyStatus = '';
    partyError = ''; confirmLeave = false;
    render();
  } catch (e) {
    home.busy = ''; home.nearbyBusy = false;
    home.error = e.message || 'Could not join nearby.';
    transport?.close(); transport = null; party = null; renderHome();
  }
}
function localGame() {
  if (!checkName()) return;
  home.notice = '';
  const playerNames = [home.username.trim(),
    ...home.extraNames.slice(0, home.playerCount - 1).map(n => n.trim())];
  for (let i = 1; i < playerNames.length; i++) {
    if (playerNames[i].length < 2) {
      home.error = `Enter Player ${i + 1}'s username (at least 2 characters).`;
      renderHome(); return;
    }
  }
  const lowered = playerNames.map(n => n.toLowerCase());
  if (new Set(lowered).size !== lowered.length) {
    home.error = 'Every player needs a different username.';
    renderHome(); return;
  }
  home.error = '';
  mode = 'local'; isHost = true; myIdx = 0; confirmLeave = false;
  party = newParty(home.game, home.playerCount, null);
  party.players = playerNames.map(name => ({name}));
  party.scores = playerNames.map(() => 0);
  startGame();
}
function doAction(action) {
  if (mode === 'local') applyMove(party.gs?.turn ?? 0, action);
  else if (isHost) applyMove(myIdx, action);
  else {
    if (party.game === 'rps' && action.choice) myRpsChoice = action.choice;
    transport.sendAction({type: 'move', action});
    // Instant on this phone too: deterministic games apply locally at
    // once; the host's authoritative state then confirms the same move.
    if (['xo', 'connect4', 'pool'].includes(party.game))
      applyMove(myIdx, action);
  }
}
function pickHomeGame(g) {
  home.game = g;
  if (gameMax(g) === 2) home.playerCount = 2;
  else if (home.playerCount < 3) home.playerCount = g === 'ludo' ? 4 : 2;
  renderHome();
}
async function copyCode() {
  try {
    await navigator.clipboard.writeText(party.code);
    copied = true; render();
    setTimeout(() => { copied = false; if (party) render(); }, 2000);
  } catch { partyError = `Send your friends this code: ${party.code}`; render(); }
}

app.addEventListener('input', e => {
  if (e.target.id === 'username') {
    home.username = e.target.value;
    localStorage.setItem('xo-party-username', home.username);
  } else if (e.target.classList?.contains('extra-name')) {
    const i = +e.target.dataset.i;
    home.extraNames[i] = e.target.value;
    localStorage.setItem(`xo-party-username${i + 2}`, e.target.value);
  } else if (e.target.id === 'nearby-code') {
    home.nearbyCode = e.target.value.toUpperCase();
    e.target.value = home.nearbyCode;
  } else if (false) {
  } else if (e.target.id === 'join-code') {
    home.joinCode = e.target.value.toUpperCase();
    e.target.value = home.joinCode;
  }
});
/* Every game/button is active on touch (pointerdown), not after the
   click — no tap delay, no glitch, turn passes immediately. The
   following click is suppressed so nothing fires twice. */
let instantAt = 0;
const INSTANT_ACTIONS = new Set(['home-game','home-count','home-mode',
  'dismiss-notice','local','lobby-game','lobby-count','start','next-throw',
  'pass-ready','rematch','change-game','picker-game','picker-count',
  'close-picker','picker-lobby','picker-start','pool-place','leave',
  'leave-stay']);
function poolCanAim() {
  return party?.game === 'pool' && party.gs && !finished() && !poolAnim &&
    (mode === 'local' || party.gs.turn === myIdx);
}
let poolDrag = null, poolRenderQueued = false, poolDirTimer = null;
function poolQueueRender() {
  if (!poolRenderQueued) {
    poolRenderQueued = true;
    requestAnimationFrame(() => { poolRenderQueued = false; if (party) render(); });
  }
}
function poolPoint(e) {
  const el = document.querySelector('[data-pool-table] svg');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // viewBox -15 -15 230 130, preserveAspectRatio meet: letterbox aware.
  const scale = Math.min(r.width / 230, r.height / 130);
  const ox = r.left + (r.width - 230 * scale) / 2;
  const oy = r.top + (r.height - 130 * scale) / 2;
  return {x: (e.clientX - ox) / scale - 15,
          y: (e.clientY - oy) / scale - 15};
}
function poolCuePos() {
  const s = party.gs;
  return {x: s.ballInHand && poolAim.cueX !== null ? poolAim.cueX : s.balls[0].x,
          y: s.ballInHand && poolAim.cueY !== null ? poolAim.cueY : s.balls[0].y};
}
function poolDragTo(e) {
  if (!poolDrag) return;
  const s = party.gs;
  if (poolDrag === 'stick') {
    const el = document.querySelector('[data-pool-stick]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    poolAim.power = Math.min(1, Math.max(0,
      (e.clientY - poolDragStartY) / Math.max(60, r.height * 0.72)));
  } else if (poolDrag === 'wheel') {
    poolAim.angle += (e.clientX - poolDragLastX) * 0.0016;
    poolDragLastX = e.clientX;
  } else if (poolDrag === 'spin') {
    const el = document.querySelector('[data-pool-spin]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * 2 - 1;
    let y = 1 - ((e.clientY - r.top) / r.height) * 2;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    poolAim.spinX = +x.toFixed(2); poolAim.spinY = +y.toFixed(2);
  } else {
    const pt = poolPoint(e);
    if (!pt) return;
    if (poolDrag === 'place') {
      if (poolPlacementOk(s, pt.x, pt.y)) {
        poolAim.cueX = +pt.x.toFixed(2); poolAim.cueY = +pt.y.toFixed(2);
      }
    } else {
      const c = poolCuePos();
      if (Math.hypot(pt.x - c.x, pt.y - c.y) > 2)
        poolAim.angle = Math.atan2(pt.y - c.y, pt.x - c.x);
    }
  }
  poolQueueRender();
}
let poolDragStartY = 0, poolDragLastX = 0;
function poolShoot() {
  if (!poolCanAim()) return;
  const s = party.gs;
  if (poolAim.placing && s.ballInHand) return;
  if (poolOnEight(s, s.turn) && poolAim.calledPocket === null) { render(); return; }
  if (poolAim.power < 0.03) { poolAim.power = 0; render(); return; }
  doAction({type: 'shoot', angle: poolAim.angle, power: poolAim.power,
    spinX: poolAim.spinX, spinY: poolAim.spinY,
    calledPocket: poolAim.calledPocket,
    cueX: s.ballInHand ? poolAim.cueX : null,
    cueY: s.ballInHand ? poolAim.cueY : null});
  poolAim.cueX = null; poolAim.cueY = null; poolAim.power = 0;
}
/* Tiny synthesized table sounds (preview): strike/click/cushion/pocket. */
let poolAudio = null;
function poolSounds(events, duration) {
  try {
    poolAudio ??= new (window.AudioContext || window.webkitAudioContext)();
    const ctx = poolAudio, t0 = ctx.currentTime + 0.02;
    const blip = (t, freq, gain, dur, type = 'sine') => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(gain, t0 + t);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + t); o.stop(t0 + t + dur + 0.02);
    };
    blip(0, 180, 0.25, 0.08, 'triangle');
    for (const ev of events || []) {
      if (ev.t > duration) continue;
      if (ev.kind === 'hit') blip(ev.t, 2400, 0.05 + ev.strength * 0.2, 0.05);
      else if (ev.kind === 'cushion') blip(ev.t, 320, 0.04 + ev.strength * 0.12, 0.09, 'triangle');
      else if (ev.kind === 'pocket') blip(ev.t, 520, 0.16, 0.22, 'triangle');
    }
  } catch {}
}
app.addEventListener('pointerdown', e => {
  const pocket = e.target.closest?.('[data-pool-pocket]');
  if (pocket && poolCanAim()) {
    e.preventDefault();
    poolAim.calledPocket = +pocket.dataset.poolPocket;
    render(); return;
  }
  const dir = e.target.closest?.('[data-pool-dir]');
  if (dir && poolCanAim()) {
    e.preventDefault();
    const d = +dir.dataset.poolDir;
    poolAim.angle += d * 0.004; render();
    const started = Date.now();
    clearInterval(poolDirTimer);
    poolDirTimer = setInterval(() => {
      const speed = Math.min(0.035, 0.004 + (Date.now() - started) * 0.00002);
      poolAim.angle += d * speed; poolQueueRender();
    }, 30);
    return;
  }
  if (e.target.closest?.('[data-pool-stick]') && poolCanAim()) {
    e.preventDefault(); poolDrag = 'stick'; poolDragStartY = e.clientY;
    poolAim.power = 0; poolQueueRender(); return;
  }
  if (e.target.closest?.('[data-pool-wheel]') && poolCanAim()) {
    e.preventDefault(); poolDrag = 'wheel'; poolDragLastX = e.clientX; return;
  }
  if (e.target.closest?.('[data-pool-spin]') && poolCanAim()) {
    e.preventDefault(); poolDrag = 'spin'; poolDragTo(e); return;
  }
  if (e.target.closest?.('[data-pool-table]') && poolCanAim()) {
    e.preventDefault();
    const pt = poolPoint(e), s = party.gs, c = poolCuePos();
    poolDrag = s.ballInHand && poolAim.placing &&
      pt && Math.hypot(pt.x - c.x, pt.y - c.y) < 9 ? 'place' : 'aim';
    if (poolDrag === 'aim') poolAim.placing = false;
    poolDragTo(e);
    return;
  }
  const el = e.target.closest?.('[data-move],[data-pawn],[data-action]');
  if (!el || el.disabled) return;
  const action = el.dataset.action;
  if (action && !INSTANT_ACTIONS.has(action)) return;
  e.preventDefault();
  instantAt = Date.now();
  onTap(e);
});
document.addEventListener('pointermove', e => { if (poolDrag) poolDragTo(e); });
document.addEventListener('pointerup', () => {
  clearInterval(poolDirTimer); poolDirTimer = null;
  if (poolDrag === 'stick') poolShoot();
  poolDrag = null;
});
document.addEventListener('pointercancel', () => {
  clearInterval(poolDirTimer); poolDirTimer = null;
  if (poolDrag === 'stick') { poolAim.power = 0; if (party) render(); }
  poolDrag = null;
});
app.addEventListener('click', e => {
  if (Date.now() - instantAt < 700 &&
      e.target.closest?.('[data-move],[data-pawn],[data-action]')) return;
  onTap(e);
});
async function onTap(e) {
  const pawnEl = e.target.closest('[data-pawn]');
  if (pawnEl) { doAction({type: 'pawn', i: +pawnEl.dataset.pawn}); return; }
  const moveEl = e.target.closest('[data-move]');
  if (moveEl && party?.gs) {
    const v = moveEl.dataset.move;
    if (party.game === 'xo') doAction({i: +v});
    else if (party.game === 'connect4') doAction({c: +v});
    else if (party.game === 'rps') doAction({choice: v});
    else doAction({type: 'roll'});
    return;
  }
  const b = e.target.closest('[data-action]');
  if (!b || b.disabled) return;
  const a = b.dataset.action;
  if (a === 'home-game') pickHomeGame(b.dataset.game);
  else if (a === 'home-count') { home.playerCount = +b.dataset.count; renderHome(); }
  else if (a === 'home-mode') {
    if (b.dataset.mode === 'nearby') openNearbyWhenReady();
    else { home.mode = b.dataset.mode; home.error = ''; renderHome(); }
  }
  else if (a === 'dismiss-notice') { home.notice = ''; renderHome(); }
  else if (a === 'create') createParty();
  else if (a === 'join') joinParty();
  else if (a === 'local') localGame();
  else if (a === 'nearby-create') createNearbyParty();
  else if (a === 'nearby-scan') nearbyScan();
  else if (a === 'nearby-join') nearbyJoin(b.dataset.address);
  else if (a === 'wifi-settings') window.GwadegnayeNearby?.openWifiSettings?.();
  else if (a === 'location-settings') window.GwadegnayeNearby?.openLocationSettings?.();
  else if (a === 'copy') copyCode();
  else if (a === 'lobby-game' && isHost) {
    party.game = b.dataset.game;
    party.max = gameMax(party.game) === 2 ? 2
      : Math.max(party.max, party.players.length);
    sync(); render();
  }
  else if (a === 'lobby-count' && isHost) {
    party.max = +b.dataset.count; sync(); render();
  }
  else if (a === 'start' && isHost) startGame();
  else if (a === 'next-throw') doAction({type: 'next'});
  else if (a === 'pass-ready') {
    party.gs.turn = Math.min(party.gs.turn + 1, party.players.length - 1);
    localPass = false; render();
  }
  else if (a === 'rematch') {
    if (mode === 'local' || isHost) { party.round++; party.starter++; startGame(); }
    else transport.sendAction({type: 'rematch'});
  }
  else if (a === 'change-game') {
    picker = {selected: party.game,
      count: Math.max(party.max, party.players.length)};
    render();
  }
  else if (a === 'picker-game') {
    picker.selected = b.dataset.game;
    if (gameMax(picker.selected) === 2) picker.count = 2;
    else picker.count = Math.max(picker.count, party.players.length, 2);
    render();
  }
  else if (a === 'picker-count') { picker.count = +b.dataset.count; render(); }
  else if (a === 'close-picker') { picker = null; render(); }
  else if (a === 'picker-lobby') {
    picker = null; party.phase = 'lobby'; party.gs = null;
    sync(); render();
  }
  else if (a === 'picker-start') {
    const {selected, count} = picker;
    picker = null;
    party.game = selected;
    party.max = gameMax(selected) === 2 ? 2 : count;
    party.round++; party.starter++;
    if (mode !== 'local' && party.players.length < party.max) {
      party.phase = 'lobby'; party.gs = null; sync(); render();
    } else {
      if (mode === 'local') {
        while (party.players.length < party.max) {
          party.players.push({name: `Player ${party.players.length + 1}`});
          party.scores.push(0);
        }
        party.players.length = party.max;
        party.scores.length = party.max;
      }
      startGame();
    }
  }
  else if (a === 'pool-place') {
    poolAim.placing = !poolAim.placing; render();
  }
  else if (a === 'call-voice' || a === 'call-video') {
    try { await callMgr.start(a === 'call-video'); }
    catch (err) {
      partyError = 'Allow microphone' + (a === 'call-video' ? '/camera' : '') + ' to call.';
      callMgr?._teardown(); callMgr?.render(); render();
    }
  }
  else if (a === 'leave') { confirmLeave = true; render(); }
  else if (a === 'leave-stay') { confirmLeave = false; render(); }
  else if (a === 'leave-yes') {
    if (mode !== 'local' && isHost) {
      // Host closes the game -> it closes for EVERYONE.
      if (closing) return;
      closing = true; render();
      try {
        callMgr?.stop();
        await transport.closeParty(party);
      } catch {
        closing = false;
        partyError = 'Could not close the game. Check your connection and try again.';
        render(); return;
      }
      exitToHome();
    } else {
      if (mode !== 'local') {
        transport?.sendAction({type: 'leave'});
        callMgr?.end();
      }
      exitToHome();
    }
  }
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && picker) { picker = null; render(); }
});
renderHome();
initForceUpdate(); // always-on APK force update
