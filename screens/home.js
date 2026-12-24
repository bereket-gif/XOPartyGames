/* Home screen — same layout/copy as preview HomeScreen.tsx.
   State lives in js/app.js; this file only renders. */
import {GAMES, gameMax, gameName, esc} from '../js/config.js';

/* Preview PlayerCountPicker, shared by home / lobby / change-game window. */
export function playerCountPicker(game, count, min = 2, action = 'pick-count') {
  if (gameMax(game) === 2) {
    return `<p class="count-note">${gameName(game)} is a 2-player game. Ludo, Dice Race and Rock Paper Scissors take 2–4 players.</p>`;
  }
  return `<h2 class="section">How many players?</h2>
  <div class="count-grid" role="radiogroup" aria-label="Choose how many players">
  ${[2,3,4].map(n => `<button type="button" role="radio" aria-checked="${count === n}"
    data-action="${action}" data-count="${n}" ${n < min ? 'disabled' : ''}
    class="count-card${count === n ? ' selected' : ''}">
    <span class="count-people" aria-hidden="true">${'👤'.repeat(n)}</span>
    <span class="count-label">${n} players</span></button>`).join('')}
  </div>`;
}

/* Preview game cards. opts: {selected, joined, disabled, action, picker} */
export function gameCards({selected, joined = 0, disabled = false, action = 'pick-game', picker = false}) {
  return GAMES.map((g, idx) => {
    const closed = joined > g.max;
    return `<button type="button" role="radio" aria-checked="${selected === g.id}"
      data-action="${action}" data-game="${g.id}" ${disabled || closed ? 'disabled' : ''}
      class="pick-card${idx === 0 ? ' wide' : ''}${selected === g.id ? ' selected' : ''}">
      <span class="pick-top"><span class="pick-symbol" aria-hidden="true">${g.symbol}</span>
      <span class="pick-badge">${g.max === 2 ? '2 players' : '2–4 players'}</span></span>
      <span class="pick-name">${g.name}</span>
      <span class="pick-blurb">${closed ? `Needs 2 players — ${joined} are here` : g.blurb}</span>
      ${picker && selected === g.id && picker.current === g.id ? '<span class="playing-now">Playing now</span>' : ''}
    </button>`;
  }).join('');
}

export function homeScreen(s) {
  const {username, extraNames, game, playerCount, mode, joinCode, error, busy, notice} = s;
  const localInputs = mode === 'local' ? `
    ${extraNames.slice(0, playerCount - 1).map((name, i) => `
      <label class="label label-tight" for="player${i + 2}">Player ${i + 2} username</label>
      <input id="player${i + 2}" class="text-input extra-name" data-i="${i}" value="${esc(name)}"
        maxlength="20" placeholder="${i === 0 ? 'e.g. Kidist' : `Player ${i + 2} name`}" autocomplete="nickname">`).join('')}
    <button type="button" data-action="local" class="big-btn">👥 Start ${playerCount} Player ${gameName(game)}</button>
    <p class="hint">Take turns on this phone. In Rock Paper Scissors each throw stays hidden until everyone picks.</p>`
  : `
    <button type="button" data-action="create" class="big-btn" ${busy ? 'disabled' : ''}>
      ${busy === 'create' ? 'Creating…' : `🎉 Create ${playerCount}-Player Party`}</button>
    <p class="hint">You get a unique code like <strong>XO-7K2P</strong> to send ${playerCount === 2 ? 'your friend' : `your ${playerCount - 1} friends`}. The game starts when everyone joins.</p>
    <div class="or-join" aria-hidden="true"><div class="line"></div><span>OR JOIN</span><div class="line"></div></div>
    <label class="label" for="join-code" style="margin-top:0">Friend's party code</label>
    <div class="join-row">
      <input id="join-code" class="join-code" value="${esc(joinCode)}" placeholder="XO-____" autocapitalize="characters">
      <button type="button" data-action="join" class="join-btn" ${busy ? 'disabled' : ''}>${busy === 'join' ? 'Joining…' : 'Join'}</button>
    </div>`;

  return `<div>
    ${notice ? `<div role="status" class="home-notice"><span>${esc(notice)}</span>
      <button type="button" data-action="dismiss-notice" aria-label="Dismiss notice">✕</button></div>` : ''}
    <div class="hero-tiles" aria-hidden="true">
      <div class="hero-tile hero-x floaty">✕</div>
      <div class="hero-tile hero-o floaty">○</div>
    </div>
    <h1 class="title">Play together,<br>from anywhere</h1>
    <p class="subtitle">Pick a game, <strong>choose how many players</strong>, then battle online with a party code or pass one phone around. Just usernames, no password.</p>

    <label class="label" for="username">${mode === 'local' ? 'Player 1 username' : 'Your username'}</label>
    <input id="username" class="text-input" value="${esc(username)}" placeholder="e.g. Bereket" autocomplete="nickname" maxlength="20">

    <h2 class="section">Pick a game</h2>
    <div class="card-grid" role="radiogroup" aria-label="Choose a game">
      ${gameCards({selected: game, action: 'home-game'})}
    </div>

    ${playerCountPicker(game, playerCount, 2, 'home-count')}

    <h2 class="section">How do you play?</h2>
    <div class="card-grid" role="radiogroup" aria-label="Choose how to play">
      <button type="button" role="radio" aria-checked="${mode === 'online'}" data-action="home-mode" data-mode="online"
        class="pick-card${mode === 'online' ? ' selected' : ''}">
        <span class="pick-symbol" aria-hidden="true">🌐</span>
        <span class="pick-name">${playerCount} Player Online</span>
        <span class="pick-blurb">Party code, play from distance</span>
      </button>
      <button type="button" role="radio" aria-checked="${mode === 'local'}" data-action="home-mode" data-mode="local"
        class="pick-card${mode === 'local' ? ' selected' : ''}">
        <span class="pick-symbol" aria-hidden="true">👥</span>
        <span class="pick-name">${playerCount} Player Same Phone</span>
        <span class="pick-blurb">Pass the phone each turn</span>
      </button>
    </div>
    ${localInputs}
    ${error ? `<p role="alert" class="error">${esc(error)}</p>` : ''}
  </div>`;
}
