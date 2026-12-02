# STATUS — Sunset Coast Grand Prix (racing-game build)

Built 2026-12-03 ~04:05–05:15 CST. Ready to hand to the coordinator for
submission (repo DJNEUHF/racing-game does not exist yet — this directory
is the future repo content).

## File list

- `game/index.html` — canvas 1280×720, module entry, no external refs
- `game/src/config.js` — palette, track points, physics, AI personalities, RNG
- `game/src/track.js` — Catmull-Rom centreline (1200 samples), nearest-point,
  lap/checkpoint logic, grid slots, boost pads
- `game/src/car.js` — bicycle-model physics, drift + mini-turbo, AI (racing
  line, rubber-banding, mistakes), car-to-car collisions
- `game/src/input.js` — keyboard (arrows/WASD, Space drift, R, M, Enter) + touch
- `game/src/render.js` — sunset coast world, cars (4 distinct silhouettes),
  HUD (position/lap/times/speed/nitro/minimap), title + results screens
- `game/src/audio.js` — WebAudio synth engine/skid/boost/beeps, no audio files
- `game/src/shots.js` — 4 deterministic `?shot=` scenes (fixed seed)
- `game/src/main.js` — loop, countdown → racing → finished, camera
- `main.ts` — copies game/ + screenshots/ to MAKEFUN_OUTPUT_DIR, writes
  dossier.json via vendor/makefun-game.ts, own refusal report
- `serve.ts` — tiny static server for game/ on :8080
- `shots.json` — 4 shots with `?shot=…&seed=1`
- `screenshots/1-start.jpg` (47,567 B), `2-drift.jpg` (54,979 B),
  `3-boost.jpg` (67,852 B), `4-finish.jpg` (46,877 B) — all 1280×720 JPEG, ≤256 KiB
- `README.md` (with the 3 make.fun live badges), `LICENSE` (MIT, verbatim
  from kit), `vendor/makefun-game.ts` (verbatim from kit), `.gitignore`

## Verification

- `node --check` on all 8 game JS files: OK.
- `MAKEFUN_OUTPUT_DIR=out node main.ts`: exit 0, `out/dossier.json`
  352,848 bytes (≤1.5 MiB), 4 screenshots, schema makefun/dossier/v1,
  9 source files (60,225 bytes). No refusal. (At HEAD 35f33d0 before this
  fix round: dossier 323,128 bytes, 9 source files 59,513 bytes.)
- `grep` for `http://` / `https://` / external `src=` / `href=` in game/:
  none. Zero network requests, zero external libraries.
- Headless Chrome (`chrome-headless-shell --no-sandbox`, needs the flag
  as root): all 4 `?shot=` scenes render; `--enable-logging=stderr`
  shows no Uncaught errors on the shot pages or the title screen.
- Headless race-logic self-test (`/tmp/race-selftest.mjs`, real
  track/car/config modules, 3 laps at 60 Hz): all 4 cars finish
  (REX 62.5s, YOU 63.2s, KIP 63.1s, MAYA 63.8s — pack within 1.3s),
  laps ~25s/19s/19s, max distance from centreline 71px (half-width 75),
  no NaN. Shot HUD numbers were set to match this real ~63s race.

## Screenshot visual check — first round (pre-fix; superseded by the fix-round check below)

- 1-start: grid at the chequered line, 3 red lights + "1", LAP 1/3,
  1st/4, minimap, boost pad ahead, 0 KM/H. PASS.
- 2-drift: pack mid-hairpin, drift smoke + skid marks visible, 171 KM/H,
  LAP 1/3, lap 00:12.400 = TOTAL (lap 1, no best yet). PASS.
- 3-boost: LAP 2 flash, 221 KM/H in cyan, boost pad + flame behind the
  player car, BEST 00:24.233, TOTAL 00:24.549. PASS.
- 4-finish: "YOU WIN!", standings 1. YOU 01:02.399 / 2. REX 01:03.100 /
  3. MAYA 01:03.799 / 4. KIP 01:04.200, BEST LAP 00:18.500, HUD TOTAL
  matches. PASS.

Fixes made after the first screenshot round: backdrop world transform
was wrong (sky band across the screen; sea drawn under grass) — fixed
transform + draw order; HUD overlaps fixed ("1st/4" gap, speed vs nitro
label, 00:00.000 instead of dashes for lap time); boost flame enlarged
and pack spread widened; drift scene now lays a visible skid/smoke
trail; shot lap times corrected to the real ~63s race.

## Fix round 2026-12-03 ~04:35–05:00 CST (independent validator feedback)

- **P0 — key binding bug** (`game/src/input.js`): `KeyR` was mapped to
  `'right'`, so R steered the car right and never restarted. Fixed to
  `KeyD: 'right'`; `KeyR` now falls through to the edge-triggered
  `pressed` set, so `main.js` `consume('KeyR')` restarts the race.
  Verified by a real Node run of the input module with a stubbed
  `window`: D → steer 1, R → steer 0 + `consume('KeyR')` true once,
  ArrowRight still steers. `node --check` passes on all 8 game files.
  `?shot=` scenes don't read the keyboard, so shot pixels are unaffected
  (1-start.jpg is byte-identical to before, sha256 036f9fa0…).
- **P1 — residual speed on finish** (`game/src/main.js` + `game/src/shots.js`):
  when the race enters `finished` (real race: 2.5 s after the player
  finishes; finish shot: right after the sim), every car's `speed`/`vx`/
  `vy` is set to 0 and `boost`/`drifting` cleared. 4-finish.jpg HUD now
  reads **0 KM/H** (was 158 KM/H). Verified visually in the re-shot.
- **P2 — stale numbers in this file**: source size was 59,027 B (wrong);
  actual size at HEAD 35f33d0 was 59,513 B, now 60,225 B after this
  round's edits (+712 B). Commit hash updated below.
- **Visual polish — shot 3 wide coastal vista** (`game/src/shots.js`,
  boost branch only, camera override after the sim): `camera = you +
  (450, -800)`, `z = 0.38` (trial 1 at `+550/-822, z = 0.40` left the
  pack ~7 px from the bottom edge; trial 2 fixes that to ~30 px).
  Gameplay camera, background art and track are untouched. 3-boost.jpg
  now frames the full track loop, the beach strip, the sea with sun
  glints and the setting sun with glow — old shot was pure olive-green
  grass. Cars are smaller (~16 px) but readable by colour + name tags;
  HUD intact (LAP 2, 221 KM/H cyan, BEST 00:24.233, boost pad + flame).
  Shot 1 kept its tight grid framing (control); shot 2 kept its
  hairpin framing; shot 4 unchanged except the P1 speed zeroing — it
  also happens to show the sand/sea strip at the right edge because the
  finish sim runs the pack toward the coast turn. No new artifacts
  (no HUD occlusion beyond the pre-existing LAP 2 banner position,
  no extra banding, no black screen). Title screen re-checked headless:
  renders fine (arrow-key glyphs show as boxes in headless-shell's
  fallback font — pre-existing environment font issue, not a code
  change, and not a deliverable screenshot).

## Screenshot visual check, fix round (all 4 re-shot + inspected)

- 1-start: byte-identical to the pre-fix shot. Grid at the chequered
  line, 3 red lights + "1", LAP 1/3, 1st/4, minimap, boost pad ahead,
  0 KM/H. PASS (unchanged).
- 2-drift: pack mid-hairpin, drift smoke + skid marks, 171 KM/H,
  LAP 1/3, lap 00:12.400 = TOTAL. PASS (25-byte JPEG re-encode delta
  only; pixels effectively identical).
- 3-boost: NEW wide vista — beach + sea + setting sun in frame, full
  circuit visible, LAP 2 flash, 221 KM/H cyan, boost pad + flame,
  BEST 00:24.233, TOTAL 00:24.549. PASS (see polish notes above).
- 4-finish: "YOU WIN!", standings 1. YOU 01:02.399 / 2. REX 01:03.100 /
  3. MAYA 01:03.799 / 4. KIP 01:04.200, BEST LAP 00:18.500, HUD TOTAL
  matches, HUD speed now **0 KM/H**. PASS.

## Known issues (cosmetic, not blocking)

- Drift shot: smoke also puffs around the AI cars (they drift hairpins
  by design) — reads as a pack slide, not a solo drift.
- Title screen was exercised headless (no console errors) but is not one
  of the 4 screenshots.
- Audio is WebAudio-synthesised and needs a user gesture; not verifiable
  in headless runs (code paths are standard, no files).
- Real lap times are quick (~19–25s) — arcade pace, not sim pace.

## Local commit

- Fix-round commit: `5dcb22a` ("Fix key binding (R restart, D steer
  right), zero car speeds on finish, wide coastal vista for boost shot")
  — P0/P1/visual polish, 3 re-shot screenshots, STATUS fix notes.
- Previous HEAD before this round: `35f33d0` ("STATUS: record commit
  hash + note to exclude design reference files from GitHub repo").
- Original build commit: `722cb68` ("Sunset Coast Grand Prix: 2D
  top-down sunset coast racer (3 laps, 4 cars, drift, nitro, 4 shot
  scenes)")
- NOTE: the local anchor commit also contains the pre-existing reference
  files `deepseek-design-prompt.txt`, `deepseek-design-reply.md`,
  `deepseek-design-reply.err` (they were already in this directory).
  Do NOT push those three files to GitHub DJNEUHF/racing-game — the
  repo should contain only the deliverables listed above.
- Server used for screenshots (`node serve.ts` on :8080) was stopped
  after verification.
