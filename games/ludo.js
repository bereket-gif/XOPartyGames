/* Ludo — preview LudoBoard.tsx + games/ludo-rules.ts + LocalScreen rules.
   Pawn: -1 base, 0-50 track, 51-55 home column, 56 finished.
   2 players sit opposite (seats 0 and 2: Red vs Yellow). */
import {esc} from '../js/config.js';
import {diceFace} from './dice.js';

export const LUDO_SEATS = [
  {label:'Red', main:'#e63b47', light:'#fde3e5'},
  {label:'Green', main:'#1d9e57', light:'#dcf3e6'},
  {label:'Yellow', main:'#f0a202', light:'#fdf0d5'},
  {label:'Blue', main:'#229ed9', light:'#dff2fc'},
];
export const ludoSeat = (playerIndex, count) => count === 2 ? playerIndex * 2 : playerIndex;
export const LUDO_STARTS = [0, 13, 26, 39];
/* Safe mode: 8 star squares — starts + star 8 steps past each start. */
export const LUDO_SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const ludoGlobalCell = (playerIndex, count, rel) =>
  (LUDO_STARTS[ludoSeat(playerIndex, count)] + rel) % 52;
export const ludoOnSafeStar = (playerIndex, count, rel) =>
  rel >= 0 && rel <= 50 && LUDO_SAFE.has(ludoGlobalCell(playerIndex, count, rel));
export function ludoMovable(pawns, dice) {
  const out = [];
  pawns.forEach((pos, i) => {
    if (pos === -1 && dice === 6) out.push(i);
    else if (pos >= 0 && pos < 56 && pos + dice <= 56) out.push(i);
  });
  return out;
}

const TRACK = [
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],
  [0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],
  [7,14],[8,14],[8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],
  [13,8],[14,8],[14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],
  [8,3],[8,2],[8,1],[8,0],[7,0],[6,0],
];
const HOME_COLS = [
  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  [[1,7],[2,7],[3,7],[4,7],[5,7]],
  [[7,13],[7,12],[7,11],[7,10],[7,9]],
  [[13,7],[12,7],[11,7],[10,7],[9,7]],
];
const BASE_SLOTS = [
  [[1.6,1.6],[1.6,3.6],[3.6,1.6],[3.6,3.6]],
  [[1.6,10.6],[1.6,12.6],[3.6,10.6],[3.6,12.6]],
  [[10.6,10.6],[10.6,12.6],[12.6,10.6],[12.6,12.6]],
  [[10.6,1.6],[10.6,3.6],[12.6,1.6],[12.6,3.6]],
];
/* Finished slots sit inside each seat's OWN centre triangle:
   Red west, Green north, Yellow east, Blue south — never mixed.
   NOTE: coords here are cell coords; render adds +0.5, so these are
   (desired centre - 0.5). Writing absolute centres (7.5 = board centre)
   shifted every finished pawn half a cell south-east into the next
   triangle (red pawn landing in blue). Desired centres, e.g. Red:
   [7.5,6.35] [7.11,6.6] [7.89,6.6] [7.5,6.92] — whole disc inside west. */
const HOME_SLOTS = [
  [[7.0,5.85],[6.61,6.1],[7.39,6.1],[7.0,6.42]],
  [[5.85,7.0],[6.1,6.61],[6.1,7.39],[6.42,7.0]],
  [[7.0,8.15],[7.39,7.9],[6.61,7.9],[7.0,7.58]],
  [[8.15,7.0],[7.9,7.39],[7.9,6.61],[7.58,7.0]],
];
function pawnCoord(seat, pawn, pos) {
  if (pos === -1) return BASE_SLOTS[seat][pawn];
  if (pos <= 50) return TRACK[(LUDO_STARTS[seat] + pos) % 52];
  if (pos <= 55) return HOME_COLS[seat][pos - 51];
  return HOME_SLOTS[seat][pawn];
}
export const ludoPawnCoord = (player, count, pawn, pos) =>
  pawnCoord(ludoSeat(player, count), pawn, pos);
export const ludoRankLabel = r => ['🥇 1st','🥈 2nd','🥉 3rd','4th'][r] ?? `${r+1}th`;
const nextTurn = (s, count, from) => {
  let t = from;
  do { t = (t + 1) % count; } while ((s.ranks ?? []).includes(t));
  return t;
};
function cellStyle(row, col) {
  for (let seat = 0; seat < 4; seat++) {
    if (HOME_COLS[seat].some(([r, c]) => r === row && c === col))
      return {bg: LUDO_SEATS[seat].main, star: false, starOnColour: false};
  }
  const trackIdx = TRACK.findIndex(([r, c]) => r === row && c === col);
  if (trackIdx >= 0) {
    const startSeat = LUDO_STARTS.indexOf(trackIdx);
    if (startSeat >= 0) return {bg: LUDO_SEATS[startSeat].main, star: true, starOnColour: true};
    if (LUDO_SAFE.has(trackIdx)) return {bg: '#ffe9a8', star: true, starOnColour: false};
    return {bg: '#ffffff', star: false, starOnColour: false};
  }
  return {bg: 'transparent', star: false, starOnColour: false};
}

function performMove(s, names, pawn, dice, auto) {
  const count = names.length, p = s.turn;
  const myPawns = s.pawns[p];
  if (!ludoMovable(myPawns, dice).includes(pawn)) return;
  const from = myPawns[pawn];
  const to = from === -1 ? 0 : from + dice;
  myPawns[pawn] = to;
  s.ranks ??= [];
  const path = from === -1 ? [-1, 0]
    : Array.from({length: dice + 1}, (_, i) => from + i);
  s.awaitMove = false;
  if (from === -1) s.opened[p] = true; // opening help ends
  const captured = [], capturedPawns = [];
  const landedSafe = to <= 50 && LUDO_SAFE.has(ludoGlobalCell(p, count, to));
  if (to <= 50) {
    const cell = ludoGlobalCell(p, count, to);
    if (!LUDO_SAFE.has(cell)) {
      s.pawns.forEach((their, i) => {
        if (i === p) return;
        their.forEach((pos, j) => {
          if (pos >= 0 && pos <= 50 && ludoGlobalCell(i, count, pos) === cell) {
            their[j] = -1; captured.push(names[i]);
            capturedPawns.push({player: i, pawn: j, from: pos});
          }
        });
      });
    }
  }
  s.moveSeq = (s.moveSeq ?? 0) + 1;
  s.lastMove = {id: s.moveSeq, player: p, pawn, path, captured: capturedPawns};
  if (myPawns.every(v => v === 56) && !s.ranks.includes(p)) {
    s.ranks.push(p);
    if (s.ranks.length >= count - 1) {
      const last = names.findIndex((_, i) => !s.ranks.includes(i));
      if (last >= 0) s.ranks.push(last);
      s.winner = s.ranks[0];
      s.msg = `🏆 ${s.ranks.map((i, r) => `${ludoRankLabel(r)} ${names[i]}`).join(' · ')}`;
    } else {
      s.msg = `${ludoRankLabel(s.ranks.length - 1)} — ${names[p]} finished! The rest keep playing for ${ludoRankLabel(s.ranks.length)}…`;
      s.sixes = 0;
      s.turn = nextTurn(s, count, p);
    }
    return;
  }
  const reachedHome = to === 56;
  const extra = dice === 6 || captured.length > 0 || reachedHome;
  if (dice !== 6) s.sixes = 0;
  const streak = s.sixes;
  let event = captured.length > 0
    ? `💥 ${names[p]} captured ${[...new Set(captured)].join(', ')}! Roll again.`
    : reachedHome ? `🏠 ${names[p]} got a pawn home! Roll again.`
    : from === -1 ? `⭐ ${names[p]} brought a pawn out onto the safe star — it can't be captured! Roll again.`
    : landedSafe ? `⭐ ${names[p]} landed on a safe star — nobody can capture that pawn!${extra ? ' Roll again.' : ''}`
    : extra ? (dice === 6 && streak >= 2
        ? `${names[p]} rolls again! 🔥🔥 One more 6 in a row and the turn is skipped.`
        : `${names[p]} rolls again! 🔥`)
    : auto ? `${names[p]} rolled ${dice} — only one pawn could move.`
    : null;
  s.msg = auto && event ? `🤖 Auto-move: ${event}` : event;
  if (!extra) s.turn = nextTurn(s, count, p);
}

export const ludo = {
  init: (n, starter = 0) => ({
    pawns: Array.from({length: n}, () => [-1,-1,-1,-1]),
    turn: starter, winner: null, draw: false, ranks: [], lastMove: null, moveSeq: 0,
    dice: null, awaitMove: false, sixes: 0,
    openingRolls: Array(n).fill(0), opened: Array(n).fill(false),
    msg: null,
  }),
  move(s, p, a, names = []) {
    s.ranks ??= [];
    if (s.winner !== null || s.turn !== p || s.ranks.includes(p)) return s;
    const count = s.pawns.length;
    const nameOf = i => names[i] ?? `Player ${i + 1}`;
    if (a.type === 'roll' && !s.awaitMove) {
      let value = 1 + Math.floor(Math.random() * 6);
      const myPawns = s.pawns[p];
      const allInBase = myPawns.every(v => v === -1);
      if (!allInBase && !s.opened[p]) s.opened[p] = true;
      let openingAttempt = 0, openingHelp = false;
      if (allInBase && !s.opened[p]) {
        openingAttempt = s.openingRolls[p] + 1;
        s.openingRolls[p] = openingAttempt;
        if (openingAttempt >= 4) { value = 6; openingHelp = true; }
      }
      s.dice = value;
      const streak = value === 6 ? s.sixes + 1 : 0;
      const options = ludoMovable(myPawns, value);
      if (streak >= 3) {
        s.sixes = 0;
        s.msg = `🎲🎲🎲 ${nameOf(p)} rolled 6 three times in a row — third 6 skipped, turn passes! 😱`;
        s.turn = nextTurn(s, count, p);
      } else if (options.length === 0) {
        s.sixes = 0;
        s.msg = myPawns.every(v => v === -1)
          ? `${nameOf(p)} rolled ${value} — need a 6 to leave home${openingAttempt > 0 ? ` (opening roll ${openingAttempt}/4, 6 guaranteed by roll 4 🎁)` : ''}. Turn auto-passed ⏭️`
          : `${nameOf(p)} rolled ${value} — no pawn can move. Turn auto-passed ⏭️`;
        s.turn = nextTurn(s, count, p);
      } else if (options.length === 1) {
        s.sixes = streak;
        performMove(s, names, options[0], value, true);
      } else {
        s.sixes = streak;
        s.awaitMove = true;
        s.msg = value === 6
          ? openingHelp ? `🎁 Opening help — ${nameOf(p)} gets the guaranteed 6! Bring a pawn out, then roll again.`
            : streak >= 2 ? `${nameOf(p)} rolled a 6 again! 🔥🔥 Move a pawn — one more 6 in a row and the turn is skipped.`
            : `${nameOf(p)} rolled a 6! 🔥 Move a pawn, then roll again.`
          : `${nameOf(p)} rolled ${value}.`;
      }
      return s;
    }
    if (a.type === 'pawn' && s.awaitMove) {
      performMove(s, names, a.i, s.dice, false);
      return s;
    }
    return s;
  },
  render(s, ctx) {
    const names = ctx.players.map(p => p.name);
    const count = names.length;
    const finished = s.winner !== null;
    const ranks = s.ranks ?? [];
    const canAct = !finished && ctx.canAct;
    const movable = s.awaitMove && s.dice ? ludoMovable(s.pawns[s.turn] ?? [], s.dice) : [];
    const turnName = names[s.turn] ?? 'Player';
    const cols = count === 2 ? 'c2' : count === 3 ? 'c3' : 'c4';

    const stacks = new Map();
    let pawnEls = '';
    names.forEach((name, player) => {
      const seat = ludoSeat(player, count);
      const color = LUDO_SEATS[seat].main;
      (s.pawns[player] ?? []).forEach((pos, pawn) => {
        const shown = ctx.pawnPosOverride?.[`${player}:${pawn}`] ?? pos;
        const [r, c] = pawnCoord(seat, pawn, shown);
        const key = `${r.toFixed(1)},${c.toFixed(1)}`;
        const stackIdx = stacks.get(key) ?? 0;
        stacks.set(key, stackIdx + 1);
        const dx = stackIdx === 0 ? 0 : (stackIdx % 2 === 1 ? 1 : -1) * Math.ceil(stackIdx / 2) * 9;
        const dy = stackIdx === 0 ? 0 : (stackIdx % 2 === 1 ? -1 : 1) * Math.ceil(stackIdx / 2) * 7;
        const isMovable = canAct && player === s.turn && movable.includes(pawn);
        const onSafe = ludoOnSafeStar(player, count, pos);
        const style = `left:${((c + 0.5) / 15) * 100}%;top:${((r + 0.5) / 15) * 100}%;` +
          `transform:translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px));z-index:${isMovable ? 20 : 10 + stackIdx}`;
        const inner = `<span class="pawn-inner" style="background:${color}" aria-hidden="true">
          <span class="pawn-dot"></span>${onSafe ? '<span class="pawn-star">★</span>' : ''}</span>`;
        pawnEls += isMovable
          ? `<button type="button" class="pawn movable pawn-bounce" data-pawn="${pawn}" data-ludo-pawn="${player}:${pawn}" style="${style}"
               aria-label="Move ${esc(name)} pawn ${pawn + 1}${onSafe ? ', on a safe star' : ''}">${inner}</button>`
          : `<span class="pawn${onSafe ? ' safe-ring' : ''}${shown === 56 ? ' pawn-home' : ''}" data-ludo-pawn="${player}:${pawn}" style="${style}" role="img"
               aria-label="${esc(name)} pawn ${pawn + 1}${pos === -1 ? ' in base' : pos === 56 ? ' home' : onSafe ? ' on a safe star, cannot be captured' : ''}">${inner}</span>`;
      });
    });

    let cells = '';
    for (let i = 0; i < 225; i++) {
      const row = Math.floor(i / 15), col = i % 15;
      const inBase = (row < 6 || row > 8) && (col < 6 || col > 8);
      const inCentre = row >= 6 && row <= 8 && col >= 6 && col <= 8;
      if (inBase || inCentre) { cells += '<div></div>'; continue; }
      const {bg, star, starOnColour} = cellStyle(row, col);
      cells += `<div class="ludo-cell${star && !starOnColour ? ' safe-gold' : ''}" style="background:${bg}">${
        star ? `<span class="ludo-star" style="color:${starOnColour ? '#ffffff' : '#d97706'};text-shadow:${starOnColour ? '0 1px 2px rgba(0,0,0,.55)' : '0 1px 0 rgba(255,255,255,.9)'}">★</span>` : ''
      }</div>`;
    }
    const bases = LUDO_SEATS.map((seat, i) => `<div class="ludo-base" aria-hidden="true"
      style="left:${i === 0 || i === 3 ? 0 : '60%'};top:${i === 0 || i === 1 ? 0 : '60%'};background:${seat.light}">
      <div class="ludo-base-inner"></div></div>`).join('');

    return `<div class="ludo-wrap">
      <div class="ludo-players ${cols}">${names.map((name, i) => {
        const seat = ludoSeat(i, count);
        const home = (s.pawns[i] ?? []).filter(p => p === 56).length;
        const active = !finished && s.turn === i;
        const rank = ranks.indexOf(i);
        return `<div class="ludo-player${active ? ' active' : ''}"
            ${active ? `style="border-color:${LUDO_SEATS[seat].main}"` : ''}>
          <p class="ludo-player-name" style="color:${LUDO_SEATS[seat].main}">● ${esc(name)}${ctx.myIdx === i ? ' (you)' : ''}</p>
          <p class="ludo-player-home">${rank >= 0 ? `<span class="ludo-rank">${ludoRankLabel(rank)}</span>` : `🏠 ${home}/4 home`}</p></div>`;
      }).join('')}</div>

      <div class="ludo-board" role="grid" aria-label="Ludo board with 8 safe star squares">
        ${bases}
        <div class="ludo-cells" aria-hidden="true">${cells}</div>
        <div class="ludo-centre" aria-hidden="true" style="background:conic-gradient(from 45deg,${LUDO_SEATS[2].main} 0 25%,${LUDO_SEATS[3].main} 0 50%,${LUDO_SEATS[0].main} 0 75%,${LUDO_SEATS[1].main} 0)"></div>
        ${pawnEls}
      </div>

      <p class="ludo-event" role="status">${esc(s.msg ?? 'Roll a 6 to bring a pawn out. Land on a ⭐ star to stay safe, capture rivals, race all 4 home!')}</p>

      ${!finished ? `<div class="ludo-controls">
        ${diceFace(s.dice)}
        <button type="button" data-move="roll" class="ludo-roll" ${!canAct || s.awaitMove ? 'disabled' : ''}>
          ${s.awaitMove ? (canAct ? '👆 Tap a glowing pawn' : `${esc(turnName)} is moving…`)
            : canAct ? (ctx.myIdx === null ? `🎲 ${esc(turnName)}, roll dice` : '🎲 Roll dice')
            : `Waiting for ${esc(turnName)}…`}
        </button></div>` : ''}
    </div>`;
  },
};
