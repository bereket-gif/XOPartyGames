# XO Party Games

Username-only multiplayer party games. Create a party → unique code (e.g. `XO-4821`) → friend joins with code → lobby → play live from distance. Same-phone pass-and-play also included.

Games: XO, Connect 4 (2 players), Rock Paper Scissors, Dice Race, Ludo (2–4 players, ⭐ safe stars, three-6s skip, auto-move/pass, opening 6 by 4th roll).

Telegram-style voice/video group call in lobby, continues (minimised bar) during game, tuned for slow connections (low bitrate/resolution WebRTC).

## Tech / backend
Static site — no Firebase/backend needed. Online sync + calls are peer-to-peer WebRTC via PeerJS cloud signalling; party code is the host peer id. Host browser is authoritative, so host must stay in the party. Strict carrier NAT may block some calls (no TURN server).

## Split code
- `index.html` — small shell only
- `screens/` home, lobby, game
- `games/` one module per game: xo, connect4, rps, dice, ludo
- `call/call.js` — calling
- `js/` app router, peer transport, config
- `css/app.css`

## Run
Serve folder statically (GitHub Pages: Settings → Pages → main / root).
