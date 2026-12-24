/* App router — preview App.tsx + PartyScreen/LocalScreen behaviour,
   over PeerJS (host authoritative). Screens in screens/, games in games/,
   call in call/. */
import {GAMES, gameMax, gameName, partyCode, esc} from './config.js';
import {Transport} from './peer.js';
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
  error: '', busy: '',
};

let party = null, myIdx = 0, isHost = false, mode = 'online';
let transport = null, callMgr = null;
let copied = false, confirmLeave = false, partyError = '';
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
function sanitizedFor(idx) {
  const c = structuredClone(party);
  if (c.gs && ENGINES[c.game].sanitize) c.gs = ENGINES[c.game].sanitize(c.gs, idx);
  return c;
}
function sync() {
  if (mode !== 'online' || !isHost || !transport) return;
  party.players.forEach((pl, i) => {
    if (i !== myIdx && pl.peerId)
      transport.send(pl.peerId, {type: 'state', party: sanitizedFor(i), myIdx: i});
  });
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
  if (party.phase === 'lobby') {
    app.innerHTML = partyHeader(party, myIdx,
        {copied, confirmLeave, callBusy: callMgr?.busy}) +
      lobbyScreen(party, myIdx, {copied, callBusy: callMgr?.busy, error: partyError});
    return;
  }
  const s = party.gs;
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
    mode, copied, confirmLeave, callBusy: callMgr?.busy, error: partyError,
    statusHtml: statusHtml(), subHtml: sub, finished: finished(),
    canChange: mode === 'local' || isHost,
  }) + (picker ? gamePickerWindow({
    current: party.game, joined: party.players.length,
    selected: picker.selected, count: picker.count,
    canLobby: mode === 'online' && isHost,
  }) : '');
}
function setupCall() {
  callMgr = new CallManager(document.getElementById('call-root'), transport,
    () => party.players, myIdx,
    msg => {
      if (isHost) transport.broadcast({type: 'call-signal', msg});
      else transport.sendToHost({type: 'call-signal', msg});
    },
    () => { if (party) render(); });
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
  mode = 'online'; isHost = true; myIdx = 0;
  home.busy = 'create'; renderHome();
  const code = partyCode();
  party = newParty(home.game, home.playerCount, code);
  transport = new Transport();
  try {
    const pid = await transport.host(code);
    party.players = [{name: home.username.trim(), peerId: pid}];
    party.scores = [0];
    setupCall();
    transport.onMsg = hostMsg;
    home.busy = ''; partyError = ''; confirmLeave = false;
    render();
  } catch (e) {
    home.busy = ''; home.error = 'Could not create the party.';
    party = null; renderHome();
  }
}
function hostMsg(msg, peerId) {
  if (msg.type === 'join') {
    if (party.players.length >= party.max) {
      transport.send(peerId, {type: 'full'}); return;
    }
    if (!party.players.some(p => p.peerId === peerId)) {
      party.players.push({name: msg.name || 'Player', peerId});
      party.scores.push(0);
    }
    sync(); render(); return;
  }
  const idx = party.players.findIndex(p => p.peerId === peerId);
  if (idx < 0) return;
  if (msg.type === 'move') applyMove(idx, msg.action);
  if (msg.type === 'rematch' && finished()) {
    party.round++; party.starter++; startGame();
  }
  if (msg.type === 'call-signal') {
    callMgr?.onSignal(msg.msg);
    transport.broadcast({type: 'call-signal', msg: msg.msg}, peerId);
  }
  if (msg.type === 'leave') {
    party.players.splice(idx, 1); party.scores.splice(idx, 1);
    party.max = Math.max(party.players.length, Math.min(party.max, gameMax(party.game)));
    sync(); render();
  }
}
async function joinParty() {
  if (!checkName()) return;
  let code = home.joinCode.trim().toUpperCase();
  if (code.length < 3) {
    home.error = 'Enter the party code your friend sent you.';
    renderHome(); return;
  }
  if (!code.startsWith('XO-')) code = 'XO-' + code;
  mode = 'online'; isHost = false;
  home.busy = 'join'; renderHome();
  transport = new Transport();
  try {
    await transport.join(code);
    party = newParty('ludo', 2, code); // replaced by host state
    setupCall();
    transport.onMsg = msg => {
      if (msg.type === 'state') {
        party = msg.party; myIdx = msg.myIdx;
        if (callMgr) callMgr.myIdx = myIdx;
        home.busy = ''; render();
      }
      if (msg.type === 'full') {
        home.busy = ''; home.error = 'That party is full.';
        party = null; renderHome();
      }
      if (msg.type === 'call-signal') callMgr?.onSignal(msg.msg);
    };
    transport.sendToHost({type: 'join', name: home.username.trim()});
  } catch (e) {
    home.busy = ''; home.error = 'Could not join that party.';
    party = null; renderHome();
  }
}
function localGame() {
  if (!checkName()) return;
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
  else transport.sendToHost({type: 'move', action});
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
app.addEventListener('click', async e => {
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
    else transport.sendToHost({type: 'rematch'});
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
    if (mode === 'online' && !isHost) transport?.sendToHost({type: 'leave'});
    callMgr?.end();
    location.href = location.pathname;
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && picker) { picker = null; render(); }
});
renderHome();
