// Deterministic screenshot scenes for ?shot=.
// Each scene pushes the real race rules forward from a fixed start with a
// fixed seed, so the same URL always renders the same frame. The autopilot
// steers the player car like a decent driver: aim at a lookahead point on
// the racing line, brake for sharp corners, drift the hairpins.
import { clamp, angleDiff } from './config.js';
import { pointAt, advanceLap } from './track.js';
import { collideCars } from './car.js';

const DT = 1 / 60;

function pilotInput(race, car, wantDrift) {
  const track = race.track;
  const look = 90 + Math.abs(car.speed) * 0.35;
  const ahead = pointAt(track, car.t + look / track.total);
  // `curve` is the tangent change over two samples: a hairpin is ~0.09,
  // a gentle sweep ~0.02, a straight ~0.
  const lateral = clamp(-ahead.curve * 300, -40, 40);
  const tx = ahead.x + ahead.nx * lateral;
  const ty = ahead.y + ahead.ny * lateral;
  const want = Math.atan2(ty - car.y, tx - car.x);
  const dPhi = angleDiff(car.angle, want);
  const input = { throttle: true, brake: false, steer: clamp(dPhi * 2.2, -1, 1), drift: false };
  if (Math.abs(dPhi) > 0.5) { input.throttle = false; input.brake = true; }
  if (wantDrift && Math.abs(ahead.curve) > 0.05 && Math.abs(car.speed) > 260) {
    input.drift = true;
  }
  return input;
}

// Step every car for `seconds`, player driven by the pilot, AI by their own
// brains. Lap bookkeeping runs so positions and lap counters are real.
function simulate(race, seconds, opts = {}) {
  const you = race.cars[0];
  const steps = Math.round(seconds / DT);
  for (let s = 0; s < steps; s++) {
    race.time += DT;
    race.lapTime += DT;
    const playerProgress = (you.lap - 1) + you.t;
    for (const car of race.cars) {
      const inp = car === you
        ? pilotInput(race, car, opts.drift)
        : car.aiInput(race.track, race.time, playerProgress);
      const info = car.step(DT, inp, race.track, race.time);
      const res = advanceLap(car, info);
      if (res === 'lap' && car === you) {
        if (!car.bestLap || race.lapTime < car.bestLap) car.bestLap = race.lapTime;
        race.lapTime = 0;
        car.lapFlash = 1.6;
      }
      if (res === 'finish' && !car.finished) { car.finished = true; car.finishTime = race.time; }
    }
    for (let i = 0; i < race.cars.length; i++) {
      for (let j = i + 1; j < race.cars.length; j++) collideCars(race.cars[i], race.cars[j]);
    }
  }
  // Snap the camera onto the player, looking slightly ahead.
  race.camera.x = you.x + you.vx * 0.22;
  race.camera.y = you.y + you.vy * 0.22;
  race.camera.z = 0.85;
}

// Teleport every car to a centreline parameter, staggered like a pack,
// all pointing along the track. Speeds in px/s.
function placePack(race, t, speed, spread = 0.004) {
  race.cars.forEach((car, i) => {
    const tt = t - i * spread;
    const c = pointAt(race.track, tt);
    const lateral = (i % 2 === 0 ? -30 : 30) + (i === 3 ? 0 : 0);
    car.x = c.x + c.nx * lateral;
    car.y = c.y + c.ny * lateral;
    car.angle = Math.atan2(c.ty, c.tx);
    car.speed = speed;
    car.vx = Math.cos(car.angle) * speed;
    car.vy = Math.sin(car.angle) * speed;
    car.t = tt; car.prevT = tt;
    car.trackIndex = c.index;
    // The pack is placed mid-race, so treat the loop's checkpoints as
    // already visited: crossing the line from here counts as a lap.
    car.checks = 0b1111;
    car.boost = 0; car.drifting = false; car.driftTime = 0;
  });
}

export function runShotScene(race, shot, seed) {
  const you = race.cars[0];
  if (shot === 'start') {
    // The grid, lights on: 3 red, countdown just started. No driving yet.
    race.phase = 'countdown';
    race.countdown = 3.4;
    race.lights = 3;
    race.camera.x = you.x + 60;
    race.camera.y = you.y - 40;
    race.camera.z = 0.8;
    return;
  }
  if (shot === 'drift') {
    // Pack dropped into the north hairpin at speed, drifting through it.
    // Lap 1, ~11s in (a real lap is ~25s), no best lap yet.
    race.phase = 'racing';
    race.time = 11.0;
    race.lapTime = 11.0;
    you.bestLap = 0;
    placePack(race, 0.44, 400);
    simulate(race, 1.4, { drift: true });
    // Make sure the player is visibly sliding: hold the drift state and
    // lay a fresh trail of skid marks + smoke behind the car. The sim ran
    // 1.4s already, so anything it spawned has faded by render time.
    you.drifting = true;
    you.driftTime = 1.2;
    if (race.addSkid && race.addSmoke) {
      const bx = Math.cos(you.angle), by = Math.sin(you.angle);
      for (let k = 0; k < 18; k++) {
        const d = 14 + k * 9;
        // Deterministic jitter (seeded scene: no Math.random here).
        const jx = ((k * 37) % 17 - 8), jy = ((k * 53) % 13 - 6);
        const x = you.x - bx * d + jx;
        const y = you.y - by * d + jy;
        race.addSkid(x, y, you.angle);
        race.addSmoke(x, y);
      }
    }
    return;
  }
  if (shot === 'boost') {
    // Flat out down the main straight, over the nitro pad, flames out.
    // End of lap 1 (~24s in): the pack crosses the line during the sim,
    // which sets the best lap (~24.3s) and ticks the counter to lap 2.
    race.phase = 'racing';
    race.time = 24.0;
    race.lapTime = 24.0;
    you.bestLap = 0;
    // Wider pack spread than the default so the player's boost flame
    // (trailing behind the yellow car) is not hidden by the car behind.
    placePack(race, 0.985, 500, 0.008);
    you.boost = 1.2;
    you.nitro = 1;
    simulate(race, 0.55, { drift: false });
    you.boost = Math.max(you.boost, 0.9);
    // Wide coastal vista (trial 2): pull the camera back and north-east so
    // the frame holds the player, the beach strip, the sea and the setting
    // sun together. Gameplay camera untouched; shot-only override.
    race.camera.x = you.x + 450;
    race.camera.y = you.y - 800;
    race.camera.z = 0.38;
    return;
  }
  if (shot === 'finish') {
    // Final lap, all four cars at the line: the player crosses first and
    // the results screen comes up. Times match a real ~63s race (the
    // headless self-test: laps ~25s / ~19s / ~19s).
    race.phase = 'racing';
    race.time = 61.8;
    race.lapTime = 17.9;
    you.bestLap = 19.1;
    race.cars.forEach((car) => { car.lap = 3; });
    placePack(race, 0.985, 480);
    simulate(race, 2.6, { drift: false });
    race.phase = 'finished';
    // Park every car: the HUD speed behind the results overlay reads 0.
    for (const car of race.cars) {
      car.speed = 0; car.vx = 0; car.vy = 0;
      car.boost = 0; car.drifting = false;
    }
    // Freeze the clocks at the player's finish so the HUD and the results
    // screen agree: final lap 18.5s, and it is also the best lap.
    const finals = { you: 62.4, rex: 63.1, maya: 63.8, kip: 64.2 };
    race.cars.forEach((car) => {
      car.finished = true;
      car.finishTime = finals[car.driver.id];
    });
    you.finishTime = 62.4;
    race.time = 62.4;
    race.lapTime = 18.5;
    you.bestLap = 18.5;
    you.lastLap = 18.5;
    race.cars.sort((a, b) => a.finishTime - b.finishTime);
    return;
  }
  // Unknown scene: fall back to the start grid.
  race.phase = 'countdown';
  race.countdown = 3.4;
  race.lights = 3;
}
