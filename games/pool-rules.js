/* Pool (8-ball) physics + rules — one identical copy lives in
   client/src/games/pool-rules.ts (same-phone play + shot animation)
   and server/src/games/pool.ts (online, server-authoritative).
   Keep the two copies in sync: the client re-simulates the server's
   shot to animate it, so the physics must match exactly.

   Table coordinates: playfield 200 x 100 units, horizontal like a real
   table (and 8 Ball Pool). Cue ball left (50,50), rack right (apex
   150,50), head string vertical at x=50.
   Ball 0 is the cue, 1-7 solids, 8 black, 9-15 stripes.

   Physics, tuned to feel like a real lively table: a fast strike,
   near-elastic ball collisions (energy passes through the hit instead
   of dying), springy cushions with a little tangential grip, pocket
   jaws that rattle balls aimed at the edge, and cloth friction that
   lets balls roll freely at speed then stops them decisively — no
   slow creep to nowhere at the end of a shot. */
export const POOL_W = 200;
export const POOL_H = 100;
export const BALL_R = 2.25;
/** Pocket capture centres + radius: a ball whose centre crosses inside
    drops. Corners sit on the playfield corner, side pockets just
    outside the cushion line, like a real table. */
export const POOL_POCKETS = [
    { x: 0, y: 0, r: 4.4 }, { x: POOL_W, y: 0, r: 4.4 },
    { x: 0, y: POOL_H, r: 4.4 }, { x: POOL_W, y: POOL_H, r: 4.4 },
    { x: POOL_W / 2, y: -1.0, r: 4.3 }, { x: POOL_W / 2, y: POOL_H + 1.0, r: 4.3 },
];
const MOUTH = 7.2; // cushion ends this far from each pocket centre line
const CUSHIONS = [
    { x1: MOUTH, y1: 0, x2: POOL_W / 2 - MOUTH, y2: 0, nx: 0, ny: 1 },
    { x1: POOL_W / 2 + MOUTH, y1: 0, x2: POOL_W - MOUTH, y2: 0, nx: 0, ny: 1 },
    { x1: MOUTH, y1: POOL_H, x2: POOL_W / 2 - MOUTH, y2: POOL_H, nx: 0, ny: -1 },
    { x1: POOL_W / 2 + MOUTH, y1: POOL_H, x2: POOL_W - MOUTH, y2: POOL_H, nx: 0, ny: -1 },
    { x1: 0, y1: MOUTH, x2: 0, y2: POOL_H - MOUTH, nx: 1, ny: 0 },
    { x1: POOL_W, y1: MOUTH, x2: POOL_W, y2: POOL_H - MOUTH, nx: -1, ny: 0 },
];
/* Jaw knuckles: small round points just behind each cushion end. A
   ball hugging the rail slips past them into the pocket; a ball aimed
   at the pocket edge clips one and rattles, like real jaws. */
const JAWS = [
    { x: 6.4, y: -1.5, r: 0.75 }, { x: POOL_W / 2 - 6.4, y: -1.5, r: 0.75 },
    { x: POOL_W / 2 + 6.4, y: -1.5, r: 0.75 }, { x: POOL_W - 6.4, y: -1.5, r: 0.75 },
    { x: 6.4, y: POOL_H + 1.5, r: 0.75 }, { x: POOL_W / 2 - 6.4, y: POOL_H + 1.5, r: 0.75 },
    { x: POOL_W / 2 + 6.4, y: POOL_H + 1.5, r: 0.75 }, { x: POOL_W - 6.4, y: POOL_H + 1.5, r: 0.75 },
    { x: -1.5, y: 6.4, r: 0.75 }, { x: -1.5, y: POOL_H - 6.4, r: 0.75 },
    { x: POOL_W + 1.5, y: 6.4, r: 0.75 }, { x: POOL_W + 1.5, y: POOL_H - 6.4, r: 0.75 },
];
export function poolGroupOf(n) {
    if (n === 0)
        return "cue";
    if (n === 8)
        return "eight";
    return n < 8 ? "solid" : "stripe";
}
/** Fresh rack: cue at the head spot, triangle apex on the foot spot. */
export function rackPoolBalls() {
    const rows = [
        [1],
        [9, 2],
        [10, 8, 3],
        [4, 11, 5, 12],
        [13, 6, 14, 15, 7],
    ];
    const balls = [{ n: 0, x: 50, y: 50, down: false }];
    const across = BALL_R * 2 + 0.04;
    const along = BALL_R * 2 * 0.87;
    rows.forEach((row, r) => {
        row.forEach((n, i) => {
            balls.push({
                n,
                x: 150 + r * along,
                y: 50 + (i - r / 2) * across,
                down: false,
            });
        });
    });
    return balls.sort((a, b) => a.n - b.n);
}
export const poolToWire = (balls) => balls.map((b) => [b.n, Math.round(b.x * 100) / 100, Math.round(b.y * 100) / 100, b.down ? 1 : 0]);
export const poolFromWire = (wire) => {
    // Parties saved before the table turned horizontal hold portrait
    // 100x200 coordinates. Rotate them onto the landscape table (old cue
    // at the bottom lands on the left, old rack at the top on the right)
    // so a game in progress survives the change. A landscape ball can
    // never sit past y=101.5 (the bottom middle pocket), so y>102 can
    // only be a portrait table.
    const portrait = wire.some(([, , y]) => y > 102);
    return wire.map(([n, x, y, down]) => portrait
        ? { n, x: 200 - y, y: x, down: down === 1 }
        : { n, x, y, down: down === 1 });
};
/* Strike speed: gentle taps stay gentle, a full pull is a real break
   that cracks the rack open. */
const shotSpeed = (power) => 24 + Math.pow(Math.min(1, Math.max(0, power)), 1.3) * 330;
/* Cloth friction (units/s^2): light while the ball is rolling fast so
   energy carries through hits and cushions, then a firm bite at low
   speed so balls stop cleanly instead of creeping forever. */
const clothDecel = (sp) => 18 + sp * 0.05 + (sp < 14 ? (14 - sp) * 1.7 : 0);
/** Is this a legal cue-ball placement (ball in hand)? */
export function poolCueSpotOk(balls, x, y, behindLine = false) {
    if (x < BALL_R || x > POOL_W - BALL_R || y < BALL_R || y > POOL_H - BALL_R)
        return false;
    // Ball in hand behind the head string (the break, and after a break
    // foul): the cue ball must stay in the kitchen, left of the line.
    if (behindLine && x > POOL_W * 0.25)
        return false;
    for (const p of POOL_POCKETS) {
        if (Math.hypot(x - p.x, y - p.y) < p.r + 0.5)
            return false;
    }
    for (const b of balls) {
        if (b.n === 0 || b.down)
            continue;
        if (Math.hypot(x - b.x, y - b.y) < BALL_R * 2 + 0.15)
            return false;
    }
    return true;
}
/** First free cue spot near the head spot, for a default placement. */
export function poolDefaultCueSpot(balls, behindLine = false) {
    for (let ring = 0; ring < 40; ring++) {
        for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            const x = 50 + Math.cos(a) * ring * 2.2;
            const y = 50 + Math.sin(a) * ring * 2.2;
            if (poolCueSpotOk(balls, x, y, behindLine))
                return { x, y };
        }
    }
    return { x: 50, y: 50 };
}
/**
 * Simulate one shot to rest. Deterministic: same balls + angle + power
 * always give the same result, on the server and on every phone.
 */
export function simulatePoolShot(start, angle, power, collectFrames = false, spin = { x: 0, y: 0 }) {
    const balls = start.map((b) => ({ ...b, vx: 0, vy: 0 }));
    const cue = balls.find((b) => b.n === 0);
    if (!cue || cue.down)
        throw new Error("No cue ball on the table.");
    const speed = shotSpeed(power);
    cue.vx = Math.cos(angle) * speed;
    cue.vy = Math.sin(angle) * speed;
    const pocketed = [];
    const pocketOf = {};
    let scratch = false;
    let firstHit = null;
    let railAfterContact = false;
    const events = [];
    // English state: side spin bends the cue ball's path and kicks
    // cushion rebounds sideways; follow/draw kicks in the moment the
    // cue ball meets its first object ball.
    const spinX0 = Math.min(1, Math.max(-1, spin.x));
    const spinY0 = Math.min(1, Math.max(-1, spin.y));
    let sideSpin = spinX0;
    let followApplied = false;
    const shotDx = Math.cos(angle);
    const shotDy = Math.sin(angle);
    const frames = [];
    const dt = 1 / 480;
    const frameEvery = 8; // snapshot every 1/60s of table time
    let step = 0;
    let t = 0;
    const snapshot = () => frames.push(balls.map((b) => ({ n: b.n, x: b.x, y: b.y, down: b.down })));
    if (collectFrames)
        snapshot();
    while (t < 12) { // hard cap: never a 25s Rolling lock
        step += 1;
        t += dt;
        let anyMoving = false;
        for (const b of balls) {
            if (b.down)
                continue;
            let sp = Math.hypot(b.vx, b.vy);
            if (sp <= 0)
                continue;
            anyMoving = true;
            // Pocket funnel: a ball hanging over the pocket mouth at modest
            // speed tips in, instead of stopping on the lip. Fast balls can
            // still rattle out off the jaws.
            if (sp < 75) {
                for (const p of POOL_POCKETS) {
                    const dx = p.x - b.x;
                    const dy = p.y - b.y;
                    const dist = Math.hypot(dx, dy);
                    const inMouth = (p.y < 0 && b.y < BALL_R + 0.6 && Math.abs(b.x - p.x) < MOUTH) ||
                        (p.y > POOL_H && b.y > POOL_H - BALL_R - 0.6 && Math.abs(b.x - p.x) < MOUTH) ||
                        (p.x === 0 && b.x < MOUTH && b.y < MOUTH + BALL_R && p.y === 0) ||
                        (p.x === 0 && b.x < MOUTH && b.y > POOL_H - MOUTH - BALL_R && p.y === POOL_H) ||
                        (p.x === POOL_W && b.x > POOL_W - MOUTH && b.y < MOUTH + BALL_R && p.y === 0) ||
                        (p.x === POOL_W && b.x > POOL_W - MOUTH && b.y > POOL_H - MOUTH - BALL_R && p.y === POOL_H);
                    if (inMouth && dist > 0.01 && dist < 5.8) {
                        const pull = (90 + 300 * (1 - dist / 5.8)) * dt;
                        b.vx += (dx / dist) * pull;
                        b.vy += (dy / dist) * pull;
                        sp = Math.hypot(b.vx, b.vy);
                    }
                }
            }
            // Cloth friction.
            const next = Math.max(0, sp - clothDecel(sp) * dt);
            if (next < 2.2) { // decisive stop, no creep
                b.vx = 0;
                b.vy = 0;
                continue;
            }
            b.vx *= next / sp;
            b.vy *= next / sp;
            sp = next;
            // English on the cue ball: topspin drives it forward, backspin
            // drags it back (strongest just after the strike); side spin
            // curves the path gently, fading as it rolls.
            if (b.n === 0 && t < 2.6) {
                if (spinY0 !== 0 && t < 1.2) {
                    const drive = spinY0 * 13 * Math.exp(-t * 2.4) * dt;
                    b.vx += shotDx * drive;
                    b.vy += shotDy * drive;
                }
                if (sideSpin !== 0 && sp > 4) {
                    const curve = sideSpin * Math.min(sp, 130) * 0.085 * Math.exp(-t * 0.9) * dt;
                    b.vx += (-b.vy / sp) * curve;
                    b.vy += (b.vx / sp) * curve;
                }
            }
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            // Pockets first: a ball over a pocket mouth drops before it can
            // bounce off the jaw or cushion behind it.
            let dropped = false;
            for (let pi = 0; pi < POOL_POCKETS.length; pi++) {
                const p = POOL_POCKETS[pi];
                if (!p)
                    continue;
                if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
                    b.down = true;
                    b.vx = 0;
                    b.vy = 0;
                    b.x = p.x;
                    b.y = p.y;
                    dropped = true;
                    pocketOf[b.n] = pi;
                    events.push({ t, kind: "pocket", strength: Math.min(1, sp / 150) });
                    if (b.n === 0)
                        scratch = true;
                    else
                        pocketed.push(b.n);
                    break;
                }
            }
            if (dropped)
                continue;
            const railEvent = () => {
                if (firstHit !== null)
                    railAfterContact = true;
                events.push({ t, kind: "cushion", strength: Math.min(1, sp / 210) });
            };
            // Cushion faces: springy rebound, a little tangential grip, and
            // side-spin kick along the rail for the cue ball.
            for (const c of CUSHIONS) {
                const ex = c.x2 - c.x1;
                const ey = c.y2 - c.y1;
                const len2 = ex * ex + ey * ey;
                const u = ((b.x - c.x1) * ex + (b.y - c.y1) * ey) / len2;
                if (u <= 0 || u >= 1)
                    continue; // past the cushion end: pocket mouth / jaw
                const cx = c.x1 + ex * u;
                const cy = c.y1 + ey * u;
                const dist = (b.x - cx) * c.nx + (b.y - cy) * c.ny;
                if (dist >= BALL_R)
                    continue;
                const vn = b.vx * c.nx + b.vy * c.ny;
                if (vn >= 0)
                    continue;
                b.x += c.nx * (BALL_R - dist);
                b.y += c.ny * (BALL_R - dist);
                const tx = -c.ny;
                const ty = c.nx;
                let vt = b.vx * tx + b.vy * ty;
                vt *= 0.9; // cushion grip
                if (b.n === 0 && sideSpin !== 0) {
                    vt += sideSpin * Math.min(26, sp * 0.18);
                    sideSpin *= 0.4;
                }
                const bounce = -vn * 0.82;
                b.vx = c.nx * bounce + tx * vt;
                b.vy = c.ny * bounce + ty * vt;
                railEvent();
                sp = Math.hypot(b.vx, b.vy);
            }
            // Jaw knuckles at the pocket mouths.
            for (const j of JAWS) {
                const dx = b.x - j.x;
                const dy = b.y - j.y;
                const dist = Math.hypot(dx, dy);
                const min = BALL_R + j.r;
                if (dist >= min || dist === 0)
                    continue;
                const nx = dx / dist;
                const ny = dy / dist;
                b.x = j.x + nx * min;
                b.y = j.y + ny * min;
                const vn = b.vx * nx + b.vy * ny;
                if (vn < 0) {
                    const tx = -ny;
                    const ty = nx;
                    const vt = (b.vx * tx + b.vy * ty) * 0.92;
                    const bounce = -vn * 0.78;
                    b.vx = nx * bounce + tx * vt;
                    b.vy = ny * bounce + ty * vt;
                    railEvent();
                    sp = Math.hypot(b.vx, b.vy);
                }
            }
            // Failsafe: nothing ever leaves the table.
            if (b.x < -1.8) {
                b.x = -1.8;
                b.vx = Math.abs(b.vx) * 0.8;
            }
            if (b.x > POOL_W + 1.8) {
                b.x = POOL_W + 1.8;
                b.vx = -Math.abs(b.vx) * 0.8;
            }
            if (b.y < -1.8) {
                b.y = -1.8;
                b.vy = Math.abs(b.vy) * 0.8;
            }
            if (b.y > POOL_H + 1.8) {
                b.y = POOL_H + 1.8;
                b.vy = -Math.abs(b.vy) * 0.8;
            }
        }
        // Ball-to-ball collisions: equal mass, near-elastic, so the hit
        // ball takes the energy and goes — it never dies on contact.
        for (let i = 0; i < balls.length; i++) {
            const a = balls[i];
            if (!a || a.down)
                continue;
            for (let j = i + 1; j < balls.length; j++) {
                const c = balls[j];
                if (!c || c.down)
                    continue;
                const dx = c.x - a.x;
                const dy = c.y - a.y;
                const dist = Math.hypot(dx, dy);
                const min = BALL_R * 2;
                if (dist >= min || dist === 0)
                    continue;
                const nx = dx / dist;
                const ny = dy / dist;
                // Separate the overlap.
                const push = (min - dist) / 2 + 0.001;
                a.x -= nx * push;
                a.y -= ny * push;
                c.x += nx * push;
                c.y += ny * push;
                const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
                if (rel > 0) {
                    const impulse = rel * 0.985;
                    a.vx -= impulse * nx;
                    a.vy -= impulse * ny;
                    c.vx += impulse * nx;
                    c.vy += impulse * ny;
                    events.push({ t, kind: "hit", strength: Math.min(1, rel / 220) });
                    if (firstHit === null && (a.n === 0 || c.n === 0)) {
                        firstHit = a.n === 0 ? c.n : a.n;
                        // Follow/draw: the spinning cue ball surges forward or
                        // pulls back right after contact, like real english.
                        if (!followApplied && spinY0 !== 0) {
                            followApplied = true;
                            const kick = spinY0 * Math.min(58, 12 + rel * 0.4);
                            cue.vx += shotDx * kick;
                            cue.vy += shotDy * kick;
                        }
                    }
                }
            }
        }
        if (collectFrames && step % frameEvery === 0)
            snapshot();
        if (!anyMoving)
            break;
    }
    if (collectFrames)
        snapshot();
    return {
        balls: balls.map((b) => ({ n: b.n, x: b.x, y: b.y, down: b.down })),
        pocketed, pocketOf, scratch, firstHit, railAfterContact,
        events, frames, duration: t,
    };
}
const groupLabel = (g) => (g === "solid" ? "solids ●" : "stripes ○");
const otherGroup = (g) => (g === "solid" ? "stripe" : "solid");
/** Balls of a group still on the table. */
export const poolRemaining = (balls, g) => balls.filter((b) => !b.down && poolGroupOf(b.n) === g).length;
/**
 * Apply one shot with 8 Ball Pool rules:
 * cue ball placed behind the line to break, open table until a ball
 * drops after the break, pocket your group to shoot again, fouls
 * (scratch, no contact, wrong ball first, no cushion after contact)
 * give the other player ball in hand — behind the line after a break
 * foul, anywhere otherwise. On the 8 you call your pocket: pocket it
 * there to win; early, in the wrong pocket, or with a scratch loses.
 * An 8 on the break is re-spotted, nobody loses on the break.
 */
export function applyPoolShot(table, shooter, names, angle, power, cuePos, opts) {
    const me = names[shooter] ?? `Player ${shooter + 1}`;
    const rival = 1 - shooter;
    const rivalName = names[rival] ?? `Player ${rival + 1}`;
    const balls = table.balls.map((b) => ({ ...b }));
    const groups = [table.groups[0] ?? null, table.groups[1] ?? null];
    const myGroup = groups[shooter] ?? null;
    const onEight = myGroup !== null && poolRemaining(balls, myGroup) === 0;
    let cuePlaced = null;
    const cue = balls.find((b) => b.n === 0);
    if (!cue)
        throw new Error("No cue ball on the table.");
    const behind = Boolean(table.ballInHandBehind) || table.breakShot;
    if (table.ballInHand || cue.down) {
        const spot = cuePos ?? poolDefaultCueSpot(balls, behind);
        if (!poolCueSpotOk(balls, spot.x, spot.y, behind)) {
            throw new Error(behind
                ? "Put the cue ball behind the line, on a free spot."
                : "Put the cue ball on a free spot, away from the other balls and pockets.");
        }
        cue.x = spot.x;
        cue.y = spot.y;
        cue.down = false;
        cuePlaced = { x: spot.x, y: spot.y };
    }
    const sim = simulatePoolShot(balls, angle, power, false, opts?.spin ?? { x: 0, y: 0 });
    const end = sim.balls;
    let pocketed = [...sim.pocketed];
    const eightDown = pocketed.includes(8);
    // 8 on the break: re-spot it, play on.
    let eightRespot = false;
    if (eightDown && table.breakShot) {
        const eight = end.find((b) => b.n === 8);
        if (eight) {
            eight.down = false;
            const spot = poolDefaultCueSpot(end.map((b) => (b.n === 0 ? { ...b, x: 50, y: 50 } : b)));
            // Prefer the foot spot; the default-spot search is around the head
            // spot, so scan from the foot spot outward instead.
            let placed = false;
            for (let ring = 0; ring < 40 && !placed; ring++) {
                for (let k = 0; k < 12 && !placed; k++) {
                    const a = (k / 12) * Math.PI * 2;
                    const x = 150 + Math.cos(a) * ring * 2.2;
                    const y = 50 + Math.sin(a) * ring * 2.2;
                    if (poolCueSpotOk(end, x, y)) {
                        eight.x = x;
                        eight.y = y;
                        placed = true;
                    }
                }
            }
            if (!placed) {
                eight.x = spot.x;
                eight.y = spot.y;
            }
        }
        pocketed = pocketed.filter((n) => n !== 8);
        eightRespot = true;
    }
    const finish = (winner, event) => ({
        balls: end, groups, ballInHand: false, ballInHandBehind: false, continueTurn: false,
        winner, event, pocketed, scratch: sim.scratch, foul: false, cuePlaced,
    });
    // The 8 decides the rack (except on the break, handled above).
    if (eightDown && !table.breakShot) {
        const called = opts?.calledPocket ?? null;
        const rightPocket = called === null || sim.pocketOf[8] === called;
        if (onEight && sim.firstHit === 8 && !sim.scratch && rightPocket) {
            return finish(shooter, `🎱 ${me} pockets the 8 in the called pocket — rack won! 🏆`);
        }
        const why = sim.scratch
            ? "pockets the 8 but scratches"
            : !rightPocket
                ? "pockets the 8 in the wrong pocket"
                : onEight
                    ? "pockets the 8 without hitting it first"
                    : "pockets the 8 too early";
        return finish(rival, `🎱 ${me} ${why} — ${rivalName} wins the rack! 🏆`);
    }
    // Fouls.
    let foulReason = null;
    if (sim.scratch)
        foulReason = "scratches (cue ball pocketed)";
    else if (sim.firstHit === null)
        foulReason = "hits no ball";
    else if (onEight && sim.firstHit !== 8)
        foulReason = "must hit the 8 first";
    else if (myGroup !== null && !onEight && poolGroupOf(sim.firstHit) !== myGroup) {
        foulReason = `hits ${poolGroupOf(sim.firstHit) === "eight" ? "the 8" : groupLabel(otherGroup(myGroup))} first`;
    }
    else if (myGroup === null && sim.firstHit === 8 && !table.breakShot) {
        foulReason = "hits the 8 first on an open table";
    }
    else if (!table.breakShot && pocketed.length === 0 && !sim.railAfterContact) {
        // 8 Ball Pool: after contact, a ball must drop or reach a cushion.
        foulReason = "no ball reaches a cushion after contact";
    }
    const foul = foulReason !== null;
    const pocketedGroups = pocketed
        .map((n) => poolGroupOf(n))
        .filter((g) => g === "solid" || g === "stripe");
    // Groups are decided by the first ball pocketed after the break,
    // and only on a legal shot.
    let assigned = null;
    if (myGroup === null && !table.breakShot && !foul && pocketedGroups.length > 0) {
        assigned = pocketedGroups[0] ?? null;
        if (assigned) {
            groups[shooter] = assigned;
            groups[rival] = otherGroup(assigned);
        }
    }
    const groupNow = groups[shooter] ?? null;
    const pocketedMine = groupNow !== null
        ? pocketedGroups.includes(groupNow)
        : pocketedGroups.length > 0;
    const clearedNow = groupNow !== null && poolRemaining(end, groupNow) === 0;
    const continueTurn = !foul && pocketedMine;
    const ballList = pocketed.length > 0
        ? pocketed.map((n) => `🎱${n}`).join(" ")
        : "";
    let event;
    if (foul) {
        event = table.breakShot
            ? `⚠️ Foul — ${me} ${foulReason}. ${rivalName} gets ball in hand behind the line.`
            : `⚠️ Foul — ${me} ${foulReason}. ${rivalName} gets ball in hand: place the cue ball anywhere.`;
    }
    else if (eightRespot) {
        event = `🎱 The 8 dropped on the break — re-spotted, nobody loses! ${continueTurn ? `${me} shoots again.` : `${rivalName}'s turn.`}`;
    }
    else if (table.breakShot && continueTurn) {
        event = `💥 Break! ${ballList} drops — open table, ${me} shoots again!`;
    }
    else if (assigned) {
        event = `${ballList} ${me} pockets and takes ${groupLabel(assigned)} — shoot again!`;
    }
    else if (continueTurn && clearedNow) {
        event = `${ballList} ${me} clears the ${groupLabel(groupNow)} — now pocket the 8 to win! 🎱`;
    }
    else if (continueTurn) {
        event = `${ballList} ${me} pockets — shoot again! 🔥`;
    }
    else if (pocketed.length > 0) {
        event = `${ballList} ${me} pockets ${rivalName}'s ball — it stays down. ${rivalName}'s turn.`;
    }
    else if (table.breakShot) {
        event = `💥 ${me} breaks! Open table — first ball pocketed picks solids or stripes. ${rivalName}'s turn.`;
    }
    else {
        event = `No pocket. ${rivalName}'s turn.`;
    }
    if (!foul && !continueTurn && !table.breakShot && groupNow !== null && clearedNow && pocketed.length === 0) {
        event = `No pocket. ${rivalName}'s turn — ${me} is on the 8! 🎱`;
    }
    return {
        balls: end, groups,
        ballInHand: foul,
        ballInHandBehind: foul && table.breakShot,
        continueTurn,
        winner: null,
        event, pocketed, scratch: sim.scratch, foul, cuePlaced,
    };
}
