# Sunset Coast Grand Prix

[![Sunset Coast Grand Prix](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/DJNEUHF/racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/DJNEUHF/racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A 2D top-down arcade racer set on a sunset coast: three laps around a
cliff-side circuit, four cars on the grid, nitro pads, hairpin drifts and a
photo finish. Pure hand-written JavaScript and Canvas 2D — no libraries,
no network requests, no external assets. All sound is synthesised live
with WebAudio.

## How to play

Open `game/index.html` in a desktop browser, or run `node serve.ts` and
visit http://localhost:8080. Append `?shot=start|drift|boost|finish` to
preview the four deterministic screenshot scenes.

- **↑ / W** — accelerate
- **↓ / S** — brake / reverse
- **← → / A D** — steer
- **Space** — handbrake drift (hold a drift for 1s+ to earn a mini-turbo)
- **Enter** — start / race again
- **R** — restart · **M** — mute

Race 3 laps against three AI rivals, each with their own personality:

| Driver | Colour | Style |
|---|---|---|
| **YOU** | Yellow | That's you. |
| **Rex** | Red | Late braker, dives up the inside, sometimes overcooks it. |
| **Maya** | Blue | Metronome-steady, always on the racing line. |
| **Kip** | Green | Early braker who loves a side-by-side run. |

Cyan chevron pads on the main straight and the coast sweep give a 1.5s
nitro boost. Red `[3][2][1]` boards mark the braking zones before the
hairpins. The HUD shows position, lap, current and best lap times, speed,
nitro charge and a live minimap.

## Screenshots

Deterministic scenes, driven by the real rules from a fixed seed:

| Shot | Scene |
|---|---|
| `?shot=start` | The grid under red lights |
| `?shot=drift` | Drifting through the north hairpin |
| `?shot=boost` | Flat out on the main straight over a nitro pad |
| `?shot=finish` | Crossing the line and the results screen |

## Files

- `game/index.html` + `game/src/` — the game (`config`, `track`, `car`,
  `input`, `render`, `audio`, `shots`, `main`)
- `main.ts` — copies `game/` + `screenshots/` to `MAKEFUN_OUTPUT_DIR`
  and writes `dossier.json`
- `serve.ts` — tiny static server for local play (`node serve.ts`)
- `screenshots/` — the four entry screenshots (1280×720)
- `vendor/makefun-game.ts` — make.fun dossier library, verbatim from the kit

## License

MIT — see `LICENSE`.
