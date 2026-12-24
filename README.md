# XO Party Games

Username-only multiplayer party games. Create a party → unique code (e.g. `XO-4821`) → friend joins with code → lobby → play live from distance. Same-phone pass-and-play also included.

Games: XO, Connect 4 (2 players), Rock Paper Scissors, Dice Race, Ludo (2–4 players, ⭐ safe stars, three-6s skip, auto-move/pass, opening 6 by 4th roll).

Telegram-style voice/video group call in lobby, continues (minimised bar) during game, tuned for slow connections (low bitrate/resolution WebRTC).

## Tech / backend
Static site on GitHub Pages. Online parties live in Firestore collection `xoParties/{CODE}` (project online-game-86239, public web config in `js/firebase-config.js`): code lookup, players, game state, guest actions and call signalling (invite + WebRTC SDP/ICE) all go through Firestore, so joining no longer depends on the host's PeerJS connection. Host browser is still authoritative for game moves. Calls are native WebRTC mesh; strict carrier NAT may block some calls (no TURN server).

**Required once:** publish `firestore.rules.xo` in the online-game-86239 project's Firestore rules — without it Firestore returns PERMISSION_DENIED. Anonymous auth is enabled (silent per-device email fallback kept); the UI stays username-only. Host **🚪 Close game → Close for all?** flags the party closed and deletes its doc (host-only delete rule), so every guest goes home with a notice and the call ends; the closed flag alone still ends the party if the delete rule is not published yet.

## Split code
- `index.html` — small shell only
- `screens/` home, lobby, game
- `games/` one module per game: xo, connect4, rps, dice, ludo
- `call/call.js` — calling
- `js/` app router, Firestore transport + config, game config
- `css/app.css`

## Run
Serve folder statically (GitHub Pages: Settings → Pages → main / root).
