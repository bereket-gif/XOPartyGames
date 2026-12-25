/* Connect 4 — preview Connect4Board.tsx. */
function winLine(board, idx, who) {
  const row = Math.floor(idx / 7), col = idx % 7;
  for (const [dr, dc] of [[0,1],[1,0],[1,1],[1,-1]]) {
    const line = [idx];
    for (const sign of [1, -1]) {
      let r = row + dr * sign, c = col + dc * sign;
      while (r >= 0 && r < 6 && c >= 0 && c < 7 && board[r * 7 + c] === who) {
        line.push(r * 7 + c); r += dr * sign; c += dc * sign;
      }
    }
    if (line.length >= 4) return line.slice(0, 4).sort((a, b) => a - b);
  }
  return null;
}
export const connect4 = {
  init: (n, starter = 0) => ({board: Array(42).fill(-1), turn: starter, winner: null, draw: false, winLine: null, last: -1}),
  move(s, p, a) {
    if (s.winner !== null || s.draw || s.turn !== p) return s;
    let r = 5;
    while (r >= 0 && s.board[r * 7 + a.c] !== -1) r--;
    if (r < 0) return s;
    const idx = r * 7 + a.c;
    s.board[idx] = p;
    s.last = idx;
    const line = winLine(s.board, idx, p);
    if (line) { s.winner = p; s.winLine = line; }
    else if (s.board.every(v => v !== -1)) s.draw = true;
    else s.turn = 1 - p;
    return s;
  },
  render(s, ctx) {
    const win = new Set(s.winLine || []);
    // Animate only the newest coin, once: re-renders/polls of the
    // same board must not restart the drop.
    const dropKey = s.board.join(',') + '|' + s.last;
    const animate = s.last >= 0 && dropKey !== connect4._dropKey;
    if (animate) connect4._dropKey = dropKey;
    return `<div class="c4-wrap"><div class="c4-grid" role="grid" aria-label="Connect 4 board">
      ${s.board.map((disc, i) => `<button type="button" class="c4-hole" data-move="${i % 7}"
          ${ctx.canAct ? '' : 'disabled'} aria-label="Drop in column ${(i % 7) + 1}">
          ${disc >= 0 ? `<span class="c4-disc${animate && i === s.last ? ' c4-drop' : ''}${win.has(i) ? ' win' : ''}"
            style="background:${disc === 0 ? 'var(--host)' : 'var(--guest)'};--drop-rows:${Math.floor(i / 7) + 1};--drop-ms:${170 + Math.floor(i / 7) * 35}ms"></span>` : ''}
        </button>`).join('')}
      </div>
      <p class="c4-hint">${ctx.canAct ? 'Tap a column to drop your disc 👇' : 'Your disc drops in a column — connect 4 to win'}</p>
    </div>`;
  },
};
