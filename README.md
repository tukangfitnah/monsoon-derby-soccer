# Monsoon Derby

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/tukangfitnah/monsoon-derby-soccer/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/tukangfitnah/monsoon-derby-soccer/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

A complete 5-a-side soccer game that plays offline in a desktop browser from
static files. Banyan Rovers vs Coral Strikers, under floodlights, in monsoon
rain. 90-minute matches (3 real minutes), a live clock and scoreboard, stamina,
Crowd Coins, a team shop, three kinds of opponent, a jumping crowd — and a
full-time whistle with a stats sheet.

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server). No network request is made; every sound is synthesised in the browser.

- **Move** — WASD / arrow keys
- **Shoot** — Space, or left click (aims at the cursor)
- **Pass** — X, or right click (aims at the best teammate in that direction)
- **Tackle** — C (a lunge: win the ball clean or give away a foul)
- **Sprint** — Shift (drains stamina)
- **Pause / shop** — P (buy with keys 1–4)
- **Energy Drink** — E (refills team stamina, if owned)
- **Sound** — M

## The match

- Passes, tackles, shots on target and goals earn **Crowd Coins**. Consecutive
  completed passes build a combo multiplier (up to x5).
- The **team shop** (pause menu and half-time) sells Power Shot, Sprint Boots,
  Iron Lungs and Energy Drinks.
- Opponents come in three kinds, each with its own counter: **Pressers** chase
  the carrier (beat them with a quick pass), **Interceptors** sit on the
  passing lane (beat them by dribbling past), and the **Keeper** dives at shots
  (beat it by aiming the far corner).
- Two fouls earn a yellow card. Throw-ins, corners, goal kicks and free kicks
  are all played. The match ends at 90:00 with a full-time stats sheet.

## Files

- `game/index.html` — the page; `game/src/` holds one file per job: `config`,
  `random`, `audio`, `input`, `physics`, `ai`, `world`, `particles`, `render`,
  `shots`, `main`.
- `game/src/shots.js` — the deterministic screenshot scenes behind
  `?shot=title|play|goal|fulltime` (with `&seed=N`).
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with `vendor/makefun-game.ts`.
- `screenshots/` — four real renders of the game's own code.

## Development

```sh
node serve.ts            # serves game/ on http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the hand-in
```

Original idea, art, sounds and names. Licensed MIT.
