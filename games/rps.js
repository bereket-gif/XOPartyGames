/* Rock Paper Scissors — preview RpsBoard.tsx (online) + LocalScreen pass flow. */
import {playerColor, esc} from '../js/config.js';

export const RPS_HANDS = [
  {id: 'rock', label: 'Rock', emoji: '✊'},
  {id: 'paper', label: 'Paper', emoji: '✋'},
  {id: 'scissors', label: 'Scissors', emoji: '✌️'},
];
export const handEmoji = c => RPS_HANDS.find(h => h.id === c)?.emoji ?? '❓';
const BEATS = {rock: 'scissors', paper: 'rock', scissors: 'paper'};

export const rps = {
  init: n => ({choices: Array(n).fill(null), winner: null, draw: false, turn: 0,
    reveal: false, roundWinners: [], lastResult: null, throws: 0}),
  move(s, p, a) {
    if (a.type === 'next') {
      if (!s.reveal) return s;
      s.choices = s.choices.map(() => null);
      s.roundWinners = []; s.lastResult = null; s.reveal = false; s.turn = 0;
      return s;
    }
    if (s.reveal || s.choices[p]) return s;
    s.choices[p] = a.choice;
    if (s.choices.every(Boolean)) {
      s.reveal = true; s.throws++;
      const uniq = [...new Set(s.choices)];
      if (uniq.length === 2) {
        const [x, y] = uniq;
        const winning = BEATS[x] === y ? x : y;
        s.roundWinners = s.choices.map((c, i) => c === winning ? i : -1).filter(i => i >= 0);
        s.lastResult = 'win';
      } else { s.roundWinners = []; s.lastResult = 'draw'; }
    } else s.turn = s.choices.findIndex(c => !c);
    return s;
  },
  /* Hide other players' choices before reveal (online). */
  sanitize(s, me) {
    const c = structuredClone(s);
    if (!c.reveal) c.choices = c.choices.map((v, i) => i === me ? v : (v ? 'hidden' : null));
    return c;
  },
  render(s, ctx) {
    const names = ctx.players.map(p => p.name);
    const myIndex = ctx.myIdx;
    const decided = s.reveal;
    const myChoice = myIndex !== null ? s.choices[myIndex] : null;
    const cols = names.length <= 2 ? 'c2' : names.length === 3 ? 'c3' : 'c4';
    const iWon = myIndex !== null && s.roundWinners.includes(myIndex);
    return `<div class="rps-wrap">
      <div class="rps-grid ${cols}">${names.map((name, i) => {
        const choice = s.choices[i];
        const hasPicked = Boolean(choice);
        const shown = decided || i === myIndex;
        return `<div class="rps-cell${decided && s.roundWinners.includes(i) ? ' winner' : ''}">
          <p class="rps-name" style="color:${playerColor(i)}">${esc(name)}${i === myIndex ? ' (you)' : ''}</p>
          <p class="rps-hand pop-in" aria-label="${decided ? `${esc(name)} threw ${choice}` : hasPicked ? `${esc(name)} has thrown` : `${esc(name)} is thinking`}">
            ${shown ? (choice && choice !== 'hidden' ? handEmoji(choice) : '🤔') : hasPicked ? '✊' : '🤔'}</p>
          <p class="rps-state">${decided ? esc(choice) : i === myIndex ? esc(choice ?? 'Pick below') : hasPicked ? 'Thrown!' : 'Thinking…'}</p>
        </div>`;
      }).join('')}</div>
      ${decided ? `
        <p class="rps-result" role="status">${s.lastResult === 'draw' || s.roundWinners.length === 0
          ? '🤝 Draw!'
          : iWon ? (s.roundWinners.length > 1 ? '🏆 You win this throw too!' : '🏆 You win this throw!')
          : `🏆 ${s.roundWinners.map(i => esc(names[i])).join(' & ')} win${s.roundWinners.length === 1 ? 's' : ''} this throw!`}</p>
        <button type="button" data-action="next-throw" class="big-btn" style="font-size:1.25rem;padding:.875rem .5rem">Next throw</button>`
      : `<div class="rps-hands">${RPS_HANDS.map(h => `
          <button type="button" data-move="${h.id}" class="rps-pick${myChoice === h.id ? ' mine' : ''}"
            aria-label="Throw ${h.label}" ${myChoice ? 'disabled' : ''}>
            <span class="hand" aria-hidden="true">${h.emoji}</span>
            <span class="hand-label">${h.label}</span></button>`).join('')}
        </div>`}
      ${s.throws > 0 ? `<p class="throws">${s.throws} throw${s.throws > 1 ? 's' : ''} played — first to bragging rights!</p>` : ''}
    </div>`;
  },
  /* Same-phone pass-and-play board (preview LocalScreen RPS). */
  renderLocal(s, ctx) {
    const names = ctx.players.map(p => p.name);
    const count = names.length;
    const pickIndex = s.turn;
    if (ctx.pass) {
      return `<div class="rps-wrap"><div class="pass-card">
        <p class="pass-face" aria-hidden="true">🙈</p>
        <p class="pass-title">${esc(names[pickIndex])} has thrown — no peeking!</p>
        <button type="button" data-action="pass-ready" class="pass-btn">I'm ${esc(names[pickIndex + 1])} — ready</button>
      </div></div>`;
    }
    if (s.reveal) {
      const cols = count <= 2 ? 'c2' : count === 3 ? 'c3' : 'c4';
      return `<div class="rps-wrap">
        <div class="rps-grid ${cols}">${names.map((name, i) => `
          <div class="rps-cell${s.roundWinners.includes(i) ? ' winner' : ''}">
            <p class="rps-name" style="color:${playerColor(i)}">${esc(name)}</p>
            <p class="rps-hand pop-in" aria-label="${esc(name)} threw ${s.choices[i]}">${handEmoji(s.choices[i])}</p>
            <p class="rps-state">${esc(s.choices[i])}</p></div>`).join('')}
        </div>
        <button type="button" data-action="next-throw" class="big-btn" style="font-size:1.25rem;padding:.875rem .5rem">Next throw</button>
        ${s.throws > 0 ? `<p class="throws">${s.throws} throw${s.throws > 1 ? 's' : ''} played — first to bragging rights!</p>` : ''}
      </div>`;
    }
    return `<div class="rps-wrap">
      <p class="rps-note">${pickIndex === 0
        ? `${esc(names[pickIndex])} picks first — everyone else, look away! 🙈`
        : `${pickIndex} of ${count} have thrown. Your pick stays hidden!`}</p>
      <div class="rps-hands" style="margin-top:.75rem">${RPS_HANDS.map(h => `
        <button type="button" data-move="${h.id}" class="rps-pick" aria-label="${esc(names[pickIndex])} throws ${h.label}">
          <span class="hand" aria-hidden="true">${h.emoji}</span>
          <span class="hand-label">${h.label}</span></button>`).join('')}
      </div>
      ${s.throws > 0 ? `<p class="throws">${s.throws} throw${s.throws > 1 ? 's' : ''} played — first to bragging rights!</p>` : ''}
    </div>`;
  },
};
