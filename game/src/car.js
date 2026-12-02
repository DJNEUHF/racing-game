// Car physics (top-down bicycle model, simplified) and AI driving.
// One class serves the player and the three AI drivers; the AI just fills
// in the same input struct { throttle, brake, steer, drift } the player
// gets from the keyboard.
import { PHYSICS as P, clamp, angleDiff, mulberry32 } from './config.js';
import { nearestOnTrack, pointAt, raceProgress } from './track.js';

let rng = mulberry32(1);
export function reseed(seed) { rng = mulberry32(seed); }

export class Car {
  constructor(driver, x, y, angle) {
    this.driver = driver;
    this.name = driver.name;
    this.color = driver.color;
    this.dark = driver.dark;
    this.shape = driver.shape;
    this.x = x; this.y = y; this.angle = angle;
    this.vx = 0; this.vy = 0;
    this.speed = 0;             // forward speed along heading
    this.maxSpeed = P.maxSpeed * driver.top;
    this.lap = 1; this.t = 0; this.prevT = 0; this.checks = 0;
    this.trackIndex = -1;
    this.offroad = false;
    this.drifting = false;
    this.driftTime = 0;
    this.boost = 0;             // seconds of boost remaining
    this.miniTurbo = 0;
    this.nitro = 1;             // 0..1 nitro meter, refills slowly
    this.finished = false;
    this.finishTime = 0;
    this.lapStart = 0;
    this.lastLap = 0; this.bestLap = 0;
    this.lapFlash = 0;          // HUD flash timer after a lap
    this.wallHits = 0;
    this.lastWallHit = -10; // race-time of the last wall impact (throttle)
    this.aiOffset = (driver.line || 0) * 40; // preferred lateral offset
    this.aiMistakeAt = 0;       // next sim-time at which this AI blunders
    this.aiSteerNoise = 0;
    this.smokeAcc = 0;
  }

  // --- physics step -------------------------------------------------------
  step(dt, input, track, raceTime) {
    const drifting = input.drift && this.speed > P.maxSpeed * 0.5 && input.steer !== 0;
    if (drifting && !this.drifting) this.driftTime = 0;
    this.drifting = drifting;
    if (drifting) this.driftTime += dt;

    // Steering: slower and heavier at speed, livelier while drifting.
    const speedRatio = Math.min(1, this.speed / P.maxSpeed);
    let steerRate = P.maxSteer * Math.max(0.35, 1 - speedRatio * 0.55);
    if (drifting) steerRate *= 1.4;
    this.angle += input.steer * steerRate * dt;

    // Longitudinal: throttle / brake / coast, with boost + mini-turbo.
    const cap = this.maxSpeed * (this.boost > 0 ? 1.28 : 1) + (this.miniTurbo > 0 ? 60 : 0);
    if (input.throttle) {
      this.speed += P.accel * Math.max(0, 1 - this.speed / cap) * dt;
    } else if (input.brake) {
      this.speed -= P.brake * dt;
      if (this.speed < -60) this.speed = -60; // gentle reverse creep
    } else {
      this.speed -= P.rollDrag * dt * Math.sign(this.speed);
      if (Math.abs(this.speed) < 4) this.speed = 0;
    }
    if (this.boost > 0) { this.speed += P.boostAccel * dt; this.boost -= dt; }
    if (this.miniTurbo > 0) { this.speed += P.miniTurboAccel * dt; this.miniTurbo -= dt; }

    // Velocity follows heading, with lateral slip that grip bleeds away.
    const fx = Math.cos(this.angle), fy = Math.sin(this.angle);
    let vx = fx * this.speed, vy = fy * this.speed;
    // Blend current velocity toward the heading-aligned velocity: full grip
    // snaps it back, drift grip lets the tail hang out (slip angle).
    const k = Math.min(1, (drifting ? P.grip * P.driftGrip : P.grip) * dt);
    this.vx += (vx - this.vx) * k;
    this.vy += (vy - this.vy) * k;
    // Re-derive forward speed from the blended velocity.
    this.speed = this.vx * fx + this.vy * fy;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Track limits: walls push back, grass/sand drags hard.
    const info = nearestOnTrack(track, this.x, this.y, this.trackIndex);
    this.trackIndex = info.index;
    this.t = info.t;
    this.offroad = info.dist > track.halfWidth;
    if (this.offroad) {
      this.speed -= P.offroadDrag * dt * Math.sign(this.speed);
      if (Math.abs(this.speed) > P.offroadMax) this.speed = Math.sign(this.speed) * P.offroadMax;
      this.vx *= Math.max(0, 1 - 2.2 * dt);
      this.vy *= Math.max(0, 1 - 2.2 * dt);
    }
    if (info.dist > track.halfWidth - 8) {
      // Push back inside and kill the outward velocity component.
      const over = info.dist - (track.halfWidth - 8);
      this.x -= info.nx * Math.sign(info.side) * over;
      this.y -= info.ny * Math.sign(info.side) * over;
      const vn = this.vx * info.nx + this.vy * info.ny;
      const sgn = Math.sign(info.side) || 1;
      if (vn * sgn > 0) {
        this.vx -= info.nx * vn * (1 + P.wallBounce);
        this.vy -= info.ny * vn * (1 + P.wallBounce);
        this.speed *= 0.7;
        if (raceTime - this.lastWallHit > 0.5) this.lastWallHit = raceTime;
      }
    }

    // Boost pads: crossing within 55px of a pad centre triggers boost.
    for (const pad of track.pads) {
      const d = Math.hypot(this.x - pad.x, this.y - pad.y);
      if (d < 55 && this.boost <= 0 && !this._padHit) { this.boost = P.boostTime; this._padHit = pad; }
      if (d > 90 && this._padHit === pad) this._padHit = null;
    }

    // Drift end: a drift held 1s+ earns a mini-turbo on release.
    if (!drifting && this.driftTime >= 1.0 && this.miniTurbo <= 0) {
      this.miniTurbo = P.miniTurboTime;
    }
    if (!drifting) this.driftTime = 0;

    // Nitro meter refills while not drifting; drifting spends it for grip.
    this.nitro = clamp(this.nitro + (drifting ? -0.25 : 0.06) * dt, 0, 1);
    if (this.lapFlash > 0) this.lapFlash -= dt;
    return info;
  }

  // --- AI: fill an input struct from the racing line ----------------------
  aiInput(track, raceTime, playerProgress) {
    const look = 80 + Math.abs(this.speed) * 0.35;
    const ahead = pointAt(track, this.t + look / track.total);
    // Out-in-out: aim outside on entry, clip the apex, drift wide on exit.
    // `curve` is the tangent change over two samples (~13px of road); a
    // hairpin is ~0.09, a gentle sweep ~0.02, a straight ~0.
    const curve = ahead.curve;
    const apexBias = clamp(-curve * 8, -1, 1); // +curve = turning left
    const lateral = clamp(this.aiOffset + apexBias * track.halfWidth * 0.55, -track.halfWidth * 0.6, track.halfWidth * 0.6);
    const tx = ahead.x + ahead.nx * lateral;
    const ty = ahead.y + ahead.ny * lateral;
    const want = Math.atan2(ty - this.y, tx - this.x);
    let dPhi = angleDiff(this.angle, want);

    // Occasional blunder: a wobble in steering for a short window.
    if (this.driver.mistake > 0 && raceTime > this.aiMistakeAt) {
      this.aiMistakeAt = raceTime + 4 + rng() * 9;
      if (rng() < this.driver.mistake * 8) this.aiSteerNoise = (rng() - 0.5) * 1.6;
    }
    if (this.aiSteerNoise !== 0) {
      dPhi += this.aiSteerNoise;
      this.aiSteerNoise *= 0.94;
      if (Math.abs(this.aiSteerNoise) < 0.02) this.aiSteerNoise = 0;
    }

    const input = { throttle: true, brake: false, steer: clamp(dPhi * 2.2, -1, 1), drift: false };
    if (Math.abs(dPhi) > 0.45) { // too much angle: lift and brake, late if Rex
      input.throttle = false;
      input.brake = Math.abs(dPhi) > 0.55 - this.driver.brakeLate;
    }
    // Rubber-banding: keep the pack together so every screenshot has a fight.
    const gap = raceProgress(this) - playerProgress;
    const band = gap > 400 / track.total ? 0.88 : gap < -400 / track.total ? 1.10 : 1.0;
    this.maxSpeed = P.maxSpeed * this.driver.top * band;
    // AI drifts through the hairpins for the smoke and the spectacle.
    if (Math.abs(ahead.curve) > 0.05 && Math.abs(this.speed) > P.maxSpeed * 0.55 && Math.abs(dPhi) > 0.12) {
      input.drift = true;
    }
    return input;
  }
}

// Simple elastic-ish car-to-car push: separate overlaps and trade a little
// velocity along the line between centres, plus a small spin nudge.
export function collideCars(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 34;
  if (d >= min || d === 0) return;
  const nx = dx / d, ny = dy / d;
  const overlap = (min - d) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const push = -rel * 0.6;
    a.vx -= nx * push; a.vy -= ny * push;
    b.vx += nx * push; b.vy += ny * push;
    a.angle += 0.03; b.angle -= 0.03;
  }
}
