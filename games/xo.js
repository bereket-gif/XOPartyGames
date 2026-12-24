/* XO — preview XoBoard.tsx. */
const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
export const xo = {
  init: (n, starter = 0) => ({board: Array(9).fill(''), turn: starter, winner: null, draw: false, winLine: null}),
  move(s, p, a) {
    if (s.winner !== null || s.draw || s.turn !== p || s.board[a.i]) return s;
    s.board[a.i] = p === 0 ? 'X' : 'O';
    const line = LINES.find(l => l.every(i => s.board[i] === s.board[a.i]));
    if (line) { s.winner = p; s.winLine = line; }
    else if (s.board.every(Boolean)) s.draw = true;
    else s.turn = 1 - p;
    return s;
  },
  render(s, ctx) {
    const win = new Set(s.winLine || []);
    const myTurn = ctx.canAct;
    return `<div class="xo-grid" role="grid" aria-label="XO board">${s.board.map((mark, i) => `
      <button type="button" class="xo-cell${win.has(i) ? ' win' : ''}${!mark && myTurn ? ' playable' : ''}"
        data-move="${i}" ${mark || !myTurn ? 'disabled' : ''}
        aria-label="Square ${i + 1}${mark ? `, ${mark}` : ''}"
        ${mark && !win.has(i) ? `style="color:${mark === 'X' ? 'var(--host)' : 'var(--guest)'}"` : ''}>
        ${mark ? `<span class="pop-in">${mark === 'X' ? '✕' : '○'}</span>` : ''}
      </button>`).join('')}</div>`;
  },
};
