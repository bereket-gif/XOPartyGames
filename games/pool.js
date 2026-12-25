/* Pool — 8-ball, exact preview behaviour (xo-party-games-2 PoolBoard +
   pool-rules): horizontal 200x100 table, full width, real table UI,
   drag aim + guideline/ghost/deflection, direction tap/hold/wheel,
   spin ball, pull-the-stick power, called pocket on the 8, lively
   physics (near-elastic hits, springy cushions, pocket jaws, decisive
   cloth friction — no slow creep). Host/local engine referees; the
   shot re-simulates identically on every phone for animation.
   No Rules button/panel. */
import {esc} from '../js/config.js';
import {POOL_W, POOL_H, BALL_R, POOL_POCKETS, poolGroupOf,
  rackPoolBalls, poolCueSpotOk, poolDefaultCueSpot, poolRemaining,
  simulatePoolShot, applyPoolShot} from './pool-rules.js';

export {POOL_W, POOL_H, BALL_R, POOL_POCKETS};
const COLORS = {1:'#f6c90e',2:'#2456c8',3:'#e63b47',4:'#6d28d9',5:'#f07d18',
  6:'#1d9e57',7:'#8a3324',8:'#15151f',9:'#f6c90e',10:'#2456c8',11:'#e63b47',
  12:'#6d28d9',13:'#f07d18',14:'#1d9e57',15:'#8a3324'};

/* Old v14 state (100x50, pocketed) -> preview state (200x100, down). */
export function poolNormalize(s) {
  if (!s || !Array.isArray(s.balls)) return s;
  if (s.balls[0] && s.balls[0].down === undefined) {
    s.balls = s.balls.map(b => ({n: b.n, x: b.x * 2, y: b.y * 2,
      down: Boolean(b.pocketed)}));
    s.breakShot = (s.shotNo || 0) === 0;
    s.ballInHandBehind = Boolean(s.ballInHand && s.breakShot);
    delete s.open;
    if (s.lastShot) s.lastShot = null;
  }
  if (s.ballInHandBehind === undefined) s.ballInHandBehind = false;
  if (s.breakShot === undefined) s.breakShot = (s.shotNo || 0) === 0;
  return s;
}
export function poolPlacementOk(s, x, y) {
  poolNormalize(s);
  return poolCueSpotOk(s.balls, x, y,
    Boolean(s.ballInHandBehind) || Boolean(s.breakShot));
}
export const poolOnEight = (s, p) => {
  const g = s.groups?.[p];
  return Boolean(g) && poolRemaining(s.balls, g) === 0;
};

export const pool = {
  init: (n, starter = 0) => ({
    balls: rackPoolBalls(), turn: starter, winner: null, draw: false,
    groups: [null, null], ballInHand: true, ballInHandBehind: true,
    breakShot: true, shotNo: 0,
    msg: '💥 Break! Place the cue ball left of the line, drag to aim, pull the stick and release.',
    lastShot: null,
  }),
  move(s, p, a, names = []) {
    poolNormalize(s);
    if (s.winner !== null || s.turn !== p || a.type !== 'shoot') return s;
    const power = Math.min(1, Math.max(0,
      (+a.power > 1 ? +a.power / 100 : +a.power) || 0));
    if (power < 0.03) return s;
    const angle = +a.angle || 0;
    const spin = {x: Math.min(1, Math.max(-1, +a.spinX || 0)),
                  y: Math.min(1, Math.max(-1, +a.spinY || 0))};
    const cuePos = (a.cueX !== null && a.cueX !== undefined)
      ? {x: +a.cueX, y: +a.cueY} : null;
    const before = s.balls.map(b => ({...b}));
    let out;
    try {
      out = applyPoolShot(
        {balls: s.balls, groups: s.groups, ballInHand: s.ballInHand,
         ballInHandBehind: s.ballInHandBehind, breakShot: s.breakShot},
        p, names, angle, power, cuePos,
        {spin, calledPocket: a.calledPocket ?? null});
    } catch (e) { s.msg = `⚠️ ${e.message}`; return s; }
    if (out.cuePlaced) {
      const c = before.find(b => b.n === 0);
      c.x = out.cuePlaced.x; c.y = out.cuePlaced.y; c.down = false;
    }
    s.balls = out.balls; s.groups = out.groups;
    s.ballInHand = out.ballInHand;
    s.ballInHandBehind = out.ballInHandBehind;
    s.breakShot = false; s.shotNo = (s.shotNo || 0) + 1;
    s.winner = out.winner; s.msg = out.event;
    s.turn = out.winner !== null ? p : (out.continueTurn ? p : 1 - p);
    s.lastShot = {id: s.shotNo, by: p, angle, power,
      spinX: spin.x, spinY: spin.y,
      calledPocket: a.calledPocket ?? null, before};
    return s;
  },
  render(s, ctx) {
    poolNormalize(s);
    const names = ctx.players.map(p => p.name);
    const finished = s.winner !== null;
    const canAct = !finished && ctx.canAct && !ctx.poolAnimating;
    const frame = ctx.poolFrame || null;
    const pos = b => frame ? (frame.find(f => f.n === b.n) || b) : b;
    const aim = ctx.poolAim || {angle: 0, power: 0, spinX: 0, spinY: 0,
      calledPocket: null, cueX: null, cueY: null, placing: false};
    const cue = pos(s.balls[0]);
    const placing = canAct && s.ballInHand && aim.placing !== false;
    const cueX = s.ballInHand && aim.cueX !== null ? aim.cueX : cue.x;
    const cueY = s.ballInHand && aim.cueY !== null ? aim.cueY : cue.y;
    const onEight = poolOnEight(s, s.turn);
    const needsCall = canAct && onEight && !placing &&
      (aim.calledPocket === null || aim.calledPocket === undefined);
    const dx = Math.cos(aim.angle), dy = Math.sin(aim.angle);
    /* Guideline to first ball, ghost ball, target + deflection lines. */
    let guideLen = 130, hit = null;
    for (const b of s.balls) {
      if (b.n === 0 || b.down) continue;
      const rx = b.x - cueX, ry = b.y - cueY;
      const t = rx * dx + ry * dy;
      if (t <= 0) continue;
      const perp = Math.abs(rx * dy - ry * dx);
      if (perp < BALL_R * 2) {
        const h = t - Math.sqrt(Math.max(0, (BALL_R * 2) ** 2 - perp ** 2));
        if (h < guideLen) { guideLen = h; hit = b; }
      }
    }
    const gx = cueX + dx * guideLen, gy = cueY + dy * guideLen;
    let deflect = null, targetPocket = null;
    if (hit) {
      const hx = (hit.x - gx) / (BALL_R * 2), hy = (hit.y - gy) / (BALL_R * 2);
      const tx = -hy, ty = hx;
      const side = (dx * tx + dy * ty) >= 0 ? 1 : -1;
      deflect = {x: gx + tx * side * 11, y: gy + ty * side * 11};
      let best = 1e9;
      POOL_POCKETS.forEach((pk, i) => {
        const px = pk.x - hit.x, py = pk.y - hit.y;
        const d = Math.hypot(px, py);
        const dot = (px * hx + py * hy) / (d || 1);
        if (dot > 0.86 && d < best) { best = d; targetPocket = i; }
      });
      var targetEnd = {x: hit.x + hx * (15 + aim.power * 12),
                       y: hit.y + hy * (15 + aim.power * 12)};
    }
    const VR = BALL_R * 1.12; // visual radius: bigger balls
    const ballSvg = s.balls.map(b => {
      const q = pos(b);
      if (q.down && !(b.n === 0 && s.ballInHand && !frame)) return '';
      const x = b.n === 0 && s.ballInHand && !frame ? cueX : q.x;
      const y = b.n === 0 && s.ballInHand && !frame ? cueY : q.y;
      const shadow = `<ellipse cx="${x + .45}" cy="${y + .8}" rx="${VR}"
        ry="${VR * .72}" fill="url(#pool-shadow)"/>`;
      if (b.n === 0)
        return `<g data-ball="0">${shadow}
          <circle cx="${x}" cy="${y}" r="${VR}" fill="url(#pool-cueball)"/>
          ${canAct && !placing && (aim.spinX || aim.spinY)
            ? `<circle cx="${x + aim.spinX * 1.3}" cy="${y - aim.spinY * 1.3}"
                 r=".44" fill="#d92b2b"/>` : ''}
          <circle cx="${x}" cy="${y}" r="${VR}" fill="url(#pool-shade)"/></g>`;
      const stripe = b.n > 8;
      return `<g data-ball="${b.n}">${shadow}
        <circle cx="${x}" cy="${y}" r="${VR}" fill="${stripe ? '#f7f7f2' : COLORS[b.n]}"/>
        ${stripe ? `<clipPath id="poolclip${b.n}"><circle cx="${x}" cy="${y}" r="${VR}"/></clipPath>
          <rect x="${x - VR}" y="${y - VR * .58}" width="${VR * 2}"
            height="${VR * 1.16}" fill="${COLORS[b.n]}" clip-path="url(#poolclip${b.n})"/>` : ''}
        <circle cx="${x}" cy="${y}" r="${VR * .56}" fill="#fff"/>
        <text x="${x}" y="${y + .78}" text-anchor="middle" font-size="2.45"
          font-weight="800" fill="#15151f">${b.n}</text>
        <circle cx="${x}" cy="${y}" r="${VR}" fill="url(#pool-shade)"/></g>`;
    }).join('');
    const bar = i => {
      const g = s.groups[i];
      const mine = g ? s.balls.filter(b => poolGroupOf(b.n) === g) : [];
      const down = mine.filter(b => b.down);
      const left = mine.filter(b => !b.down);
      return `<div class="pool-bar${!finished && s.turn === i ? ' active' : ''}">
        <span class="pool-avatar" style="background:${i === 0 ? '#e63b47' : '#0891b2'}">${esc((names[i] || '?').slice(0, 1).toUpperCase())}</span>
        <span class="pool-bar-main">
          <span class="pool-bar-name">${esc(names[i] || '')}${ctx.myIdx === i ? ' (you)' : ''}</span>
          <span class="pool-bar-sub">${!g ? 'Pocket any ball (not the 8)'
            : poolOnEight(s, i) ? '🎱 On the 8!'
            : `${left.map(b => `<span class="pool-mini" style="background:${COLORS[b.n]}">${b.n}</span>`).join('')}
               <span class="pool-down">✓${down.length}</span>`}</span>
        </span>
        ${!finished && s.turn === i ? '<span class="pool-turn-dot"></span>' : ''}
      </div>`;
    };
    /* Cue stick on the table, pulled back as power grows. */
    const gap = BALL_R + 1.5 + aim.power * 15;
    const seg = (from, len, w, color) =>
      `<line x1="${cueX - dx * (gap + from)}" y1="${cueY - dy * (gap + from)}"
        x2="${cueX - dx * (gap + from + len)}" y2="${cueY - dy * (gap + from + len)}"
        stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
    const stick = canAct && !placing ? `<g data-pool-stick-svg>
      ${seg(0, 1.6, .95, '#2456c8')}${seg(1.6, 2.6, 1.05, '#f7f3e8')}
      ${seg(4.2, 38, 1.25, '#e3b877')}${seg(42.2, 22, 1.7, '#2b1a3e')}
      ${seg(42.2, 1.2, 1.85, '#c9a227')}${seg(62.8, 1.2, 1.85, '#c9a227')}</g>` : '';
    const diamonds = [];
    for (const fx of [25, 50, 75, 125, 150, 175]) {
      diamonds.push([fx, -8.6], [fx, POOL_H + 8.6]);
    }
    for (const fy of [25, 50, 75]) diamonds.push([-8.6, fy], [POOL_W + 8.6, fy]);
    const status = ctx.poolAnimating ? '🎱 Rolling…'
      : needsCall ? "🎱 You're on the 8 — tap the pocket you're calling!"
      : (s.msg || '');
    return `<div class="pool-wrap">
      <div class="pool-arena">
        <div class="pool-bars">${bar(0)}${bar(1)}</div>
        <div class="pool-status-row">
          <p class="pool-msg" role="status">${esc(status)}</p>
          ${canAct && s.ballInHand
            ? `<button type="button" data-action="pool-place" class="pool-move-cue">${placing ? '🎯 Aim' : '✋ Move cue'}</button>` : ''}
        </div>
        <div class="pool-stage">
          <div class="pool-table" data-pool-table role="img"
            aria-label="Pool table, horizontal — drag to aim">
            <svg viewBox="-10.5 -10.5 221 121" class="pool-svg"
              preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <defs>
                <radialGradient id="pool-felt" cx="50%" cy="40%" r="80%">
                  <stop offset="0%" stop-color="#3589e8"/><stop offset="55%" stop-color="#1e67c6"/>
                  <stop offset="100%" stop-color="#0f4390"/></radialGradient>
                <pattern id="pool-cloth" width="2.6" height="2.6" patternUnits="userSpaceOnUse">
                  <circle cx=".6" cy=".6" r=".3" fill="rgba(255,255,255,.05)"/>
                  <circle cx="1.9" cy="1.9" r=".3" fill="rgba(0,0,0,.07)"/></pattern>
                <linearGradient id="pool-wood" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#9c6228"/><stop offset="35%" stop-color="#6e3f16"/>
                  <stop offset="70%" stop-color="#4c290d"/><stop offset="100%" stop-color="#2e1807"/></linearGradient>
                <linearGradient id="pool-brass" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#f2d98c"/><stop offset="45%" stop-color="#c9a227"/>
                  <stop offset="100%" stop-color="#7a5c10"/></linearGradient>
                <radialGradient id="pool-pocket" cx="42%" cy="36%" r="75%">
                  <stop offset="0%" stop-color="#2e2e2e"/><stop offset="55%" stop-color="#0a0a0a"/>
                  <stop offset="100%" stop-color="#000"/></radialGradient>
                <radialGradient id="pool-light" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stop-color="rgba(255,255,255,.13)"/>
                  <stop offset="65%" stop-color="rgba(255,255,255,.05)"/>
                  <stop offset="100%" stop-color="rgba(255,255,255,0)"/></radialGradient>
                <radialGradient id="pool-pearl" cx="35%" cy="30%" r="80%">
                  <stop offset="0%" stop-color="#fff"/><stop offset="60%" stop-color="#e8dfc8"/>
                  <stop offset="100%" stop-color="#a89a76"/></radialGradient>
                <radialGradient id="pool-cueball" cx="35%" cy="30%" r="82%">
                  <stop offset="0%" stop-color="#fff"/><stop offset="62%" stop-color="#f4f4ef"/>
                  <stop offset="100%" stop-color="#aeb2bc"/></radialGradient>
                <radialGradient id="pool-shade" cx="35%" cy="30%" r="82%">
                  <stop offset="0%" stop-color="rgba(255,255,255,.32)"/>
                  <stop offset="42%" stop-color="rgba(255,255,255,0)"/>
                  <stop offset="100%" stop-color="rgba(0,0,0,.42)"/></radialGradient>
                <radialGradient id="pool-shadow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stop-color="rgba(0,0,0,.5)"/>
                  <stop offset="70%" stop-color="rgba(0,0,0,.28)"/>
                  <stop offset="100%" stop-color="rgba(0,0,0,0)"/></radialGradient>
              </defs>
              <rect x="-14" y="-14" width="228" height="128" rx="9" fill="url(#pool-wood)"/>
              <rect x="-11.5" y="-11.5" width="223" height="123" rx="7" fill="none"
                stroke="#c9a227" stroke-width=".55" opacity=".8"/>
              <rect x="-6.5" y="-6.5" width="213" height="113" rx="4" fill="#0e3a75"/>
              <rect x="0" y="0" width="200" height="100" fill="url(#pool-felt)"/>
              <rect x="0" y="0" width="200" height="100" fill="url(#pool-cloth)"/>
              <ellipse cx="100" cy="50" rx="105" ry="52" fill="url(#pool-light)"/>
              <polygon points="7.2,0 92.8,0 96,-6.5 4,-6.5" fill="#1a5cb2"/>
              <polygon points="107.2,0 192.8,0 196,-6.5 104,-6.5" fill="#1a5cb2"/>
              <polygon points="7.2,100 92.8,100 96,106.5 4,106.5" fill="#1a5cb2"/>
              <polygon points="107.2,100 192.8,100 196,106.5 104,106.5" fill="#1a5cb2"/>
              <polygon points="0,7.2 0,92.8 -6.5,96 -6.5,4" fill="#1a5cb2"/>
              <polygon points="200,7.2 200,92.8 206.5,96 206.5,4" fill="#1a5cb2"/>
              <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(255,255,255,.4)" stroke-width=".45"/>
              <path d="M50,32 A18,18 0 0 1 50,68" fill="none"
                stroke="rgba(255,255,255,.4)" stroke-width=".45"/>
              <circle cx="150" cy="50" r=".8" fill="rgba(255,255,255,.55)"/>
              ${diamonds.map(([x, y]) =>
                `<circle cx="${x}" cy="${y}" r="1.05" fill="url(#pool-pearl)"/>`).join('')}
              ${POOL_POCKETS.map((pk, i) => `
                <circle cx="${pk.x}" cy="${pk.y}" r="5.7" fill="url(#pool-brass)"/>
                <circle cx="${pk.x}" cy="${pk.y}" r="4.55" fill="url(#pool-pocket)"/>
                ${(targetPocket === i || aim.calledPocket === i) && canAct
                  ? `<circle cx="${pk.x}" cy="${pk.y}" r="6.6" fill="none"
                       stroke="#ffd166" stroke-width=".8"/>` : ''}
                ${canAct && onEight
                  ? `<circle data-pool-pocket="${i}" cx="${pk.x}" cy="${pk.y}" r="8"
                       fill="transparent" role="button" aria-label="Call pocket ${i + 1}"/>` : ''}`).join('')}
              ${canAct && !placing ? `
                <line data-pool-guide x1="${cueX}" y1="${cueY}" x2="${gx}" y2="${gy}"
                  stroke="#fff" stroke-width=".55" stroke-dasharray="2.4 1.7" opacity=".92"/>
                ${hit ? `<circle data-pool-ghost cx="${gx}" cy="${gy}" r="${BALL_R}"
                    fill="none" stroke="#fff" stroke-width=".45" opacity=".8"/>
                  <line x1="${hit.x}" y1="${hit.y}" x2="${targetEnd.x}" y2="${targetEnd.y}"
                    stroke="#ffd166" stroke-width=".55" stroke-dasharray="2.4 1.7"/>
                  <circle cx="${targetEnd.x}" cy="${targetEnd.y}" r="1.1" fill="#ffd166"/>
                  ${deflect ? `<line x1="${gx}" y1="${gy}" x2="${deflect.x}" y2="${deflect.y}"
                    stroke="rgba(255,255,255,.65)" stroke-width=".45"
                    stroke-dasharray="1.8 1.5"/>` : ''}` : ''}` : ''}
              ${stick}
              ${ballSvg}
            </svg>
          </div>
          <div class="pool-stick-rail" data-pool-stick role="slider"
            aria-label="Cue stick power — drag the stick down and release to shoot"
            aria-valuemin="0" aria-valuemax="100"
            aria-valuenow="${Math.round(aim.power * 100)}"
            aria-valuetext="${Math.round(aim.power * 100)} percent power">
            <div class="pool-stick-fill" style="height:${aim.power * 100}%"></div>
            <div class="pool-stick-visual" style="top:calc(3% + ${aim.power * 30}%)">
              <span class="pool-stick-shaft"></span>
              <span class="pool-stick-grip"><i></i><i></i></span>
            </div>
            <span class="pool-stick-pct">${Math.round(aim.power * 100)}%</span>
          </div>
        </div>
        ${finished
          ? '<p class="pool-finished">🎱 Rack finished — rematch?</p>'
          : `<div class="pool-controls">
              <button type="button" class="pool-dir" data-pool-dir="-1"
                aria-label="Aim left" ${canAct ? '' : 'disabled'}>⟲</button>
              <div class="pool-wheel" data-pool-wheel role="slider"
                aria-label="Change direction — drag to aim">
                <span class="pool-wheel-ball">${hit ? hit.n : '🎱'}</span>
                <span class="pool-wheel-ticks">||||||||||||||||</span>
              </div>
              <button type="button" class="pool-dir" data-pool-dir="1"
                aria-label="Aim right" ${canAct ? '' : 'disabled'}>⟳</button>
              <div class="pool-spin" data-pool-spin role="slider"
                aria-label="Spin — drag on the cue ball">
                <span class="pool-spin-dot"
                  style="left:${50 + aim.spinX * 34}%;top:${50 - aim.spinY * 34}%"></span>
              </div>
            </div>`}
      </div>
    </div>`;
  },
};

/* Replay: re-simulate the stored shot with frames + sound events. */
export function poolReplay(s) {
  poolNormalize(s);
  if (!s?.lastShot?.before) return null;
  const r = simulatePoolShot(s.lastShot.before, s.lastShot.angle,
    s.lastShot.power, true,
    {x: s.lastShot.spinX || 0, y: s.lastShot.spinY || 0});
  return {frames: r.frames, events: r.events, duration: r.duration};
}
export function poolReplayFrames(s) {
  return poolReplay(s)?.frames || null;
}
export {poolDefaultCueSpot};
