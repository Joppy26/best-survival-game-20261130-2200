# Ember Isle — a survival game

[![make.fun](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/Joppy26/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/Joppy26/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

Entry for the [make.fun bounty "Make the best survival game"](https://make.fun/bounty/best-survival-game-20261130-2200).

You wash up on Ember Isle, a wild island with one job: **survive 5 days**.

## How to play

- **WASD / arrow keys** — move
- **E (hold)** — gather: chop trees for wood, mine rocks for stone, pick berries, pull fiber
- **Q** — eat a berry (restores hunger)
- **B** — build menu, then **1** campfire, **2** shelter, **3** spike trap
- **Space or click** — swing the axe at wolves
- **P / Esc** — pause

## The loop

- **Day:** gather wood, stone, berries and fiber. Hunger drains; eat berries or starve.
- **Build:** a campfire (5 wood + 3 stone) keeps wolves out of its light and heals you beside it. A shelter (8 wood + 4 fiber) heals you and stops hunger draining while you rest. A spike trap (4 wood + 2 stone) bites anything that steps on it.
- **Night:** wolves come out of the dark and hunt you. Stay in the firelight, or fight them off with the axe.
- **Survive 5 days** and the isle lets you go. Die of hunger or teeth and it keeps you.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network requests: `game/` is plain static files (HTML + ES modules + canvas), and the sounds are synthesized with WebAudio.

## Layout

- `game/` — the game itself (`index.html` + `src/`)
- `screenshots/` — 4 real renders of the game's own code (title, day play, night, game over)
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's vendored make.fun library, unchanged
- `serve.ts` — a tiny local static server for development
- `shots.json` — the `?shot=` scenes the screenshots were taken from

## License

MIT — see [LICENSE](LICENSE).
