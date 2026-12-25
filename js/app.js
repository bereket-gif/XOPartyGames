/* App router — preview App.tsx + PartyScreen/LocalScreen behaviour,
   over Firestore xoParties (host authoritative). Screens in screens/,
   games in games/, call in call/. */
import {GAMES, gameMax, gameName, partyCode, esc} from './config.js';
import {FirestoreTransport, normalizeCode} from './firebase.js';
import {homeScreen} from '../screens/home.js';
import {lobbyScreen, gamePickerWindow} from '../screens/lobby.js';
import {gameScreen, partyHeader} from '../screens/game.js';
import {xo} from '../games/xo.js';
import {connect4} from '../games/connect4.js';
import {rps} from '../games/rps.js';
import {dice} from '../games/dice.js';
import {ludo} from '../games/ludo.js';
import {CallManager} from '../call/call.js';

const ENGINES = {xo, connect4, rps, dice, ludo};
const app = document.getElementById('app');

/* Home state (preview HomeScreen defaults: Ludo, 4 players, online). */
const home = {
  username: localStorage.getItem('xo-party-username') ?? '',
  extraNames: [2, 3, 4].map(i => localStorage.getItem(`xo-party-username${i}`) ?? ''),
  game: 'ludo', playerCount: 4, mode: 'online',
  joinCode: new URLSearchParams(location.search).get('party')?.toUpperCase() ?? '',
  error: '', busy: '', notice: '',
};

let party = null, myIdx = 0, isHost = false, mode = 'online';
let transport = null, callMgr = null;
let copied = false, confirmLeave = false, partyError = '', closing = false;
let picker = null; // {selected, count}
let localPass = false, scored = false, rpsScoredThrows = 0;

function renderHome() {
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
  if (mode !== 'online' || !isHost || !transport) return;
  transport.writeState(party);
}
function statusHtml() {
  const s = party.gs;
  const turnName = names()[s.turn] ?? 'Player';
  if (mode === 'local') {
    const count = party.players.length;
    let text;
    if (finished()) text = s.draw ? "🤝 It's a draw!" : `🏆 ${esc(names()[s.winner])} wins!`;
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
    ? (s.draw ? "🤝 It's a draw!" : iWon ? '🏆 You win!' : `🏆 ${esc(names()[s.winner])} wins!`)
    : party.game === 'rps' ? 'Throw your hand!'
    : myTurn ? (party.game === 'ludo' && s.awaitMove ? '👆 Pick a glowing pawn!' : '⭐ Your turn!')
    : `Waiting for ${esc(turnName)}…`;
  return `<p class="status-line${myTurn ? ' my-turn' : ''}" role="status">${text}</p>`;
}
function render() {
  if (!party) return renderHome();
  callMgr?.setInGame(party.phase !== 'lobby');
  if (party.phase === 'lobby') {
    app.innerHTML = partyHeader(party, myIdx,
        {copied, confirmLeave, callBusy: callMgr?.busy, isHost, closing}) +
      lobbyScreen(party, myIdx, {copied, callBusy: callMgr?.busy, error: partyError});
    return;
  }
  const s = party.gs;
  if (mode === 'online' && party.game === 'rps' && s && !s.reveal &&
      myRpsChoice && s.choices[myIdx] === 'hidden') s.choices[myIdx] = myRpsChoice;
  const canAct = mode === 'local' ? !finished() : (!finished() && s.turn === myIdx);
  const ctx = {players: party.players, myIdx: mode === 'local' ? null : myIdx,
    canAct, pass: localPass};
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
    canLobby: mode === 'online' && isHost,
  }) : '');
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
function hostMsg(msg, peerId) {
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
  } else if (e.target.id === 'join-code') {
    home.joinCode = e.target.value.toUpperCase();
    e.target.value = home.joinCode;
  }
});
let instantRollAt = 0;
app.addEventListener('pointerdown', e => {
  const moveEl = e.target.closest?.('[data-move="roll"]');
  if (!moveEl || moveEl.disabled || !party?.gs) return;
  if (party.game !== 'dice' && party.game !== 'ludo') return;
  e.preventDefault();
  instantRollAt = Date.now();
  doAction({type: 'roll'}); // instant: pass turn on touch, no click delay
});
app.addEventListener('click', async e => {
  if (Date.now() - instantRollAt < 700 && e.target.closest?.('[data-move="roll"]')) return;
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
  else if (a === 'home-mode') { home.mode = b.dataset.mode; home.error = ''; renderHome(); }
  else if (a === 'dismiss-notice') { home.notice = ''; renderHome(); }
  else if (a === 'create') createParty();
  else if (a === 'join') joinParty();
  else if (a === 'local') localGame();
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
    if (mode === 'online' && party.players.length < party.max) {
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
    if (mode === 'online' && isHost) {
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
      if (mode === 'online') {
        transport?.sendAction({type: 'leave'});
        callMgr?.end();
      }
      exitToHome();
    }
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && picker) { picker = null; render(); }
});
renderHome();
