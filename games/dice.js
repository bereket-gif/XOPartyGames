/* Dice Race — preview DiceBoard.tsx + DiceFace.tsx. */
import {playerColor, esc} from '../js/config.js';

const PIPS = {1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
export function diceFace(value, size = 'md') {
  return `<div class="dice-face ${size}" role="img" aria-label="${value ? `Dice shows ${value}` : 'Dice not rolled yet'}">
    ${Array.from({length: 9}, (_, i) => `<span class="dice-pip-cell">${
      value !== null && value !== undefined && (PIPS[value] || []).includes(i)
        ? '<span class="dice-pip"></span>' : ''}</span>`).join('')}
  </div>`;
}

export const dice = {
  init: (n, starter = 0) => ({pos: Array(n).fill(0), turn: starter, winner: null, draw: false, last: null, lastRoller: null}),
  move(s, p) {
    if (s.winner !== null || s.turn !== p) return s;
    const r = 1 + Math.floor(Math.random() * 6);
    s.last = r; s.lastRoller = p;
    s.pos[p] = Math.min(30, s.pos[p] + r);
    if (s.pos[p] >= 30) s.winner = p;
    else if (r !== 6) s.turn = (p + 1) % s.pos.length;
    return s;
  },
  render(s, ctx) {
    const names = ctx.players.map(p => p.name);
    const turnName = names[s.turn] ?? 'Player';
    const rollerName = s.lastRoller !== null ? names[s.lastRoller] : null;
    const finished = s.winner !== null;
    return `<div class="dice-card">
      <div class="race-rows">${names.map((name, i) => {
        const pos = s.pos[i] ?? 0, color = playerColor(i);
        return `<div>
          <div class="race-head"><span style="color:${color}">${esc(name)}${ctx.myIdx === i ? ' (you)' : ''}</span>
          <span>${pos} / 30 🏁</span></div>
          <div class="race-track">
            <div class="race-fill" style="width:${Math.max(4, (pos / 30) * 100)}%;background:${color}"></div>
            <span class="race-runner" style="left:calc(${Math.min(96, (pos / 30) * 100)}% - 10px)" aria-hidden="true">🏃</span>
          </div></div>`;
      }).join('')}</div>
      <div class="dice-mid">
        <div class="${s.last ? 'dice-shake' : ''}">${diceFace(s.last, 'lg')}</div>
        <p class="dice-msg" role="status">${s.last
          ? `${ctx.myIdx !== null && s.lastRoller === ctx.myIdx ? 'You' : esc(rollerName)} rolled ${s.last}${s.last === 6 && !finished ? ' — roll again! 🔥' : ''}`
          : 'First to 30 wins. Roll a 6 to roll again!'}</p>
      </div>
      ${!finished ? `<button type="button" data-move="roll" class="big-btn" ${ctx.canAct ? '' : 'disabled'}>
        ${ctx.canAct ? (ctx.myIdx === null ? `🎲 ${esc(turnName)}, roll dice` : '🎲 Roll dice')
          : `Waiting for ${esc(turnName)}…`}</button>` : ''}
    </div>`;
  },
};
