/* Party/local game shell — same header, scoreboard, status and buttons as
   preview PartyScreen.tsx / LocalScreen.tsx + components/Scoreboard.tsx. */
import {gameName, playerColor, esc} from '../js/config.js';

export function scoreboard(party, myIdx, activeIndex) {
  const n = party.players.length;
  const cols = n <= 2 ? 'c2' : n === 3 ? 'c3' : 'c4';
  return `<div class="scoreboard"><div class="score-grid ${cols}">
    ${party.players.map((p, i) => `<div class="score-cell${activeIndex === i ? ' active' : ''}"
        ${activeIndex === i ? `style="border-color:${playerColor(i)}"` : ''}>
      <p class="score-name" style="color:${playerColor(i)}">${party.game === 'xo' ? (i === 0 ? '✕ ' : '○ ') : ''}${esc(p.name)}${myIdx === i ? '<span class="you"> (you)</span>' : ''}</p>
      <p class="score-num">${party.scores[i] || 0}</p></div>`).join('')}
    </div>
    ${party.draws > 0 ? `<p class="draws">${party.draws} draw${party.draws > 1 ? 's' : ''}</p>` : ''}
  </div>`;
}

function confetti() {
  const colors = ['var(--host)', 'var(--guest)', 'var(--sun)', 'var(--accent)'];
  return `<div class="confetti" aria-hidden="true">${Array.from({length: 36}, (_, i) => {
    const size = 8 + (i % 3) * 4;
    return `<span class="confetti-piece" style="left:${(i * 29) % 100}%;width:${size}px;height:${size * 0.6}px;background:${colors[i % 4]};animation-delay:${(i % 9) * 0.18}s;border-radius:${i % 3 === 0 ? '50%' : '2px'}"></span>`;
  }).join('')}</div>`;
}

/* opts: {mode, isHost, closing, copied, confirmLeave, callBusy, error, statusHtml, subHtml, finished, canChange} */
export function gameScreen(party, myIdx, boardHtml, opts) {
  const s = party.gs;
  const finished = opts.finished;
  const iWon = finished && s.winner === myIdx && opts.mode !== 'local';
  const active = !finished && party.game !== 'rps' ? (s.turn ?? null) : null;
  const header = opts.mode === 'local'
    ? `<span class="code-chip">👥 ${party.players.length} Player · same phone</span>`
    : opts.mode === 'nearby'
    ? `<span class="code-chip">📡 ${esc(party.code || '')}</span>
       <span class="count-chip">${party.players.length}/${party.max} 👥</span>`
    : `<span class="code-chip">${esc(party.code || '')}</span>
       <button type="button" data-action="copy" class="copy-btn" aria-label="Copy party code">${opts.copied ? 'Copied ✓' : 'Copy'}</button>
       <span class="count-chip">${party.players.length}/${party.max} 👥</span>`;
  const callBtns = opts.mode === 'online' && party.players.length >= 2 && !opts.callBusy ? `
      <button type="button" data-action="call-voice" class="icon-call voice"
        aria-label="${party.players.length > 2 ? 'Group voice call everyone' : 'Voice call'}">📞</button>
      <button type="button" data-action="call-video" class="icon-call video"
        aria-label="${party.players.length > 2 ? 'Group video call everyone' : 'Video call'}">📹</button>` : '';
  const host = opts.mode !== 'local' && opts.isHost;
  const leave = opts.confirmLeave
    ? `<span class="leave-confirm">
         <button type="button" data-action="leave-yes" class="leave-yes" ${opts.closing ? 'disabled' : ''}
           aria-label="${host ? 'Yes, close the game for everyone' : opts.mode === 'local' ? 'Yes, exit' : 'Yes, leave the party'}">${opts.closing ? 'Closing…' : host ? 'Close for all?' : opts.mode === 'local' ? 'Exit?' : 'Leave?'}</button>
         <button type="button" data-action="leave-stay" class="leave-stay" ${opts.closing ? 'disabled' : ''}>Stay</button></span>`
    : `<button type="button" data-action="leave" class="leave-btn"
         aria-label="${host ? 'Close the game for everyone' : opts.mode === 'local' ? 'Exit' : 'Leave the party'}">${host ? '🚪 Close game' : opts.mode === 'local' ? 'Exit' : 'Leave'}</button>`;

  return `<div style="position:relative">
    ${iWon || (opts.mode === 'local' && finished && s.winner !== null && s.winner !== undefined) ? confetti() : ''}
    <div class="party-head">
      <div class="head-left">${header}</div>
      <span class="head-right">${callBtns}${leave}</span>
    </div>
    ${scoreboard(party, opts.mode === 'local' ? null : myIdx, active)}
    ${opts.error ? `<p role="alert" class="error">${esc(opts.error)}</p>` : ''}
    ${opts.statusHtml}
    <p class="sub-line">${gameName(party.game)} · ${party.players.length} players · Round ${party.round}${opts.subHtml || ''}</p>
    <div class="board-wrap">${boardHtml}</div>
    ${finished ? `<div class="btn-row">
        <button type="button" data-action="rematch" class="big-btn">🔁 Rematch</button>
        ${opts.canChange ? '<button type="button" data-action="change-game" class="big-btn surface">Change game</button>' : ''}
      </div>`
    : opts.canChange ? '<button type="button" data-action="change-game" class="change-btn">🎮 Change game</button>' : ''}
  </div>`;
}

/* Header-only shell used above the lobby (preview PartyScreen header). */
export function partyHeader(party, myIdx, {copied, confirmLeave, callBusy, isHost, closing, mode}) {
  return `<div class="party-head">
    <div class="head-left">
      <span class="code-chip">${mode === 'nearby' ? '📡 ' : ''}${esc(party.code || '')}</span>
      ${mode === 'nearby' ? '' : `<button type="button" data-action="copy" class="copy-btn" aria-label="Copy party code">${copied ? 'Copied ✓' : 'Copy'}</button>`}
      <span class="count-chip">${party.players.length}/${party.max} 👥</span>
    </div>
    <span class="head-right">${confirmLeave
      ? `<span class="leave-confirm"><button type="button" data-action="leave-yes" class="leave-yes" ${closing ? 'disabled' : ''}
           aria-label="${isHost ? 'Yes, close the game for everyone' : 'Yes, leave the party'}">${closing ? 'Closing…' : isHost ? 'Close for all?' : 'Leave?'}</button>
         <button type="button" data-action="leave-stay" class="leave-stay" ${closing ? 'disabled' : ''}>Stay</button></span>`
      : `<button type="button" data-action="leave" class="leave-btn"
           aria-label="${isHost ? 'Close the game for everyone' : 'Leave the party'}">${isHost ? '🚪 Close game' : 'Leave'}</button>`}
    </span>
  </div>
  ${scoreboard(party, myIdx, null)}`;
}
