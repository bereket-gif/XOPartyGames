/* Lobby + Change-game window — same layout/copy as preview Lobby.tsx
   and components/GamePickerWindow.tsx. */
import {gameMax, gameName, playerColor, esc} from '../js/config.js';
import {gameCards, playerCountPicker} from './home.js';

export function lobbyScreen(party, myIdx, {copied, callBusy, error, mode, nearbyInfo}) {
  const joined = party.players.length;
  const missing = party.max - joined;
  const isHost = myIdx === 0;
  const canCall = joined >= 2 && mode === 'online'; // no call over Nearby
  const cols = party.max <= 2 ? 'c2' : party.max === 3 ? 'c3' : 'c4';
  const slots = Array.from({length: party.max}, (_, i) => {
    const p = party.players[i];
    return `<div class="slot">
      <p class="slot-face" aria-hidden="true">${p ? '😀' : '⏳'}</p>
      <p class="slot-name" style="color:${p ? playerColor(i) : 'var(--dim)'}">${p ? esc(p.name) + (i === myIdx ? ' (you)' : '') : `Player ${i + 1}`}</p>
      <p class="slot-sub">${p ? (i === 0 ? 'Host' : 'Joined ✓') : 'Waiting…'}</p>
    </div>`;
  }).join('');

  return `<div class="lobby">
    <div class="lobby-card">
      <p class="lobby-title">${missing > 0
        ? `${party.max}-player ${gameName(party.game)} — waiting for ${missing} more`
        : `🎉 Everyone is here! ${isHost ? 'Pick a game and start.' : 'The host picks the game.'}`}</p>
      <div class="slot-grid ${cols}">${slots}</div>
      ${mode === 'nearby' && isHost && nearbyInfo ? `
        <div class="nearby-join">
          <strong class="nearby-code-big">${esc(nearbyInfo.code || 'GW-…')}</strong>
          <p class="nearby-steps">${nearbyInfo.nearby?.groupReady
            || nearbyInfo.bluetooth?.btState === 'hosting'
            || nearbyInfo.hotspot?.hotspotState === 'on'
            ? '✅ Ready — waiting for friends…'
            : '⏳ Starting…'}</p>
        </div>` : ''}
      ${missing > 0 && party.code && mode !== 'nearby' ? `
        <button type="button" data-action="copy" class="code-big" aria-label="Copy party code ${esc(party.code)}">${esc(party.code)}</button>
        <p class="copy-hint">${copied ? 'Copied! Send it to your friends 📩' : 'Tap to copy. They open this page, enter their username and this code.'}</p>
        <p class="waiting" role="status">Waiting for ${missing} more player${missing > 1 ? 's' : ''}
          <span class="pulse-dot"></span><span class="pulse-dot" style="animation-delay:.2s"></span><span class="pulse-dot" style="animation-delay:.4s"></span></p>` : ''}
    </div>

    ${canCall && !callBusy ? `
      <div class="call-row">
        <button type="button" data-action="call-voice" class="call-btn voice"
          aria-label="${party.max > 2 ? 'Group voice call everyone' : 'Voice call'}">📞 ${party.max > 2 ? 'Group voice call' : 'Voice call'}</button>
        <button type="button" data-action="call-video" class="call-btn video"
          aria-label="${party.max > 2 ? 'Group video call everyone' : 'Video call'}">📹 ${party.max > 2 ? 'Group video call' : 'Video call'}</button>
      </div>
` : ''}

    <h2 class="section">${isHost ? 'Choose the game' : 'Game'}</h2>
    <div class="card-grid" role="radiogroup" aria-label="Choose a game">
      ${gameCards({selected: party.game, joined, disabled: !isHost, action: 'lobby-game'})}
    </div>

    ${isHost ? `
      ${playerCountPicker(party.game, party.max, joined, 'lobby-count')}
      <button type="button" data-action="start" class="big-btn" ${missing > 0 ? 'disabled' : ''}>
        ${missing > 0 ? `Waiting for ${missing} more player${missing > 1 ? 's' : ''}…`
          : `▶ Start ${party.max}-player ${gameName(party.game)}`}</button>
      ${missing > 0 && joined >= 2 && gameMax(party.game) > 2
        ? `<p class="hint bold">Someone not coming? Lower “How many players?” to ${joined} and start now.</p>` : ''}`
    : `<p class="wait-host" role="status">Waiting for ${esc(party.players[0]?.name ?? 'the host')} to start ${gameName(party.game)}…</p>`}
    ${error ? `<p role="alert" class="error">${esc(error)}</p>` : ''}
  </div>`;
}

/* Change game: closes the current game, options open as a new window. */
export function gamePickerWindow({current, joined, selected, count, canLobby}) {
  const waiting = count - joined;
  return `<div class="picker-window" role="dialog" aria-modal="true" aria-label="Change game">
    <div class="picker-inner">
      <div class="picker-head">
        <h2>🎮 Change game</h2>
        <button type="button" data-action="close-picker" class="picker-close" aria-label="Close game options">✕</button>
      </div>
      <p class="picker-sub">Pick a game and how many players — this one closes and the new game opens right away. Your score stays.${joined > 2 ? ` ${joined} players are here, so XO, Connect 4 and Pool are closed.` : ''}</p>
      <div class="picker-grid" role="radiogroup" aria-label="Choose a game">
        ${gameCards({selected, joined, action: 'picker-game', picker: {current}})}
      </div>
      ${playerCountPicker(selected, count, joined, 'picker-count')}
      <button type="button" data-action="picker-start" class="big-btn">
        ${waiting > 0 ? `Open ${gameName(selected)} lobby — wait for ${waiting} more`
          : `▶ Start ${count}-player ${gameName(selected)}`}</button>
      <button type="button" data-action="close-picker" class="big-btn surface">Keep playing ${gameName(current)}</button>
      ${canLobby ? '<button type="button" data-action="picker-lobby" class="back-lobby">Back to lobby instead</button>' : ''}
    </div>
  </div>`;
}
