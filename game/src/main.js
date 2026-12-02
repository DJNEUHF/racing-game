// Sunset Coast Grand Prix — game loop, race state machine, camera.
// Phases: title -> countdown -> racing -> finished. The loop runs on
// requestAnimationFrame with a fixed 1/60s physics step.
import { CANVAS, TOTAL_LAPS, DRIVERS, CAMERA_ZOOM, TITLE_ZOOM, clamp } from './config.js';
import { buildTrack, gridSlot, advanceLap, raceProgress } from './track.js';
import { Car, collideCars, reseed } from './car.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { runShotScene } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = CANVAS.WIDTH;
canvas.height = CANVAS.HEIGHT;

const track = buildTrack();
const input = createInput();
const renderer = createRenderer(canvas);
const audio = createAudio();

const race = {
  track,
  cars: [],
  phase: 'title', // title | countdown | racing | finished
  time: 0,        // race clock (racing only)
  lapTime: 0,
  countdown: 0,   // seconds left in the lights sequence
  lights: 0,      // red lights lit (0..3)
  goFlash: 0,
  wrongWay: 0,
  camera: { x: WORLD_CX(), y: WORLD_CY(), z: 0.85 },
  resultsAt: 0,
};
function WORLD_CX() { return track.samples[0].x; }
function WORLD_CY() { return track.samples[0].y; }

function resetRace() {
  race.cars = DRIVERS.map((d, i) => {
    const slot = gridSlot(track, i);
    const car = new Car(d, slot.x, slot.y, slot.angle);
    car.t = slot.t; car.prevT = slot.t;
    car.trackIndex = Math.floor(slot.t * track.samples.length);
    return car;
  });
  race.time = 0;
  race.lapTime = 0;
  race.phase = 'countdown';
  race.countdown = 3.6;
  race.lights = 0;
  race.goFlash = 0;
  race.wrongWay = 0;
  race.resultsAt = 0;
  lastBeepLight = 0;
  const you = race.cars[0];
  race.camera.x = you.x; race.camera.y = you.y;
}

race.rankOf = function rankOf(car) {
  const order = [...race.cars].sort((a, b) => {
    const fa = a.finished ? 100 + (1 - (a.finishTime || 0) / 1000) : raceProgress(a);
    const fb = b.finished ? 100 + (1 - (b.finishTime || 0) / 1000) : raceProgress(b);
    return fb - fa;
  });
  return order.indexOf(car) + 1;
};

function startCountdownBeeps() {
  // One beep per light; the GO beep is higher. Driven off lights count.
  audio.countBeep(false);
}

let lastBeepLight = 0;

function stepRace(dt) {
  const you = race.cars[0];
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const lit = clamp(3 - Math.ceil(race.countdown) + 1, 0, 3);
    const shown = race.countdown <= 0.6 ? 3 : lit;
    if (shown !== race.lights) {
      race.lights = shown;
      if (shown > lastBeepLight) { lastBeepLight = shown; startCountdownBeeps(); }
    }
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.goFlash = 1.2;
      audio.countBeep(true);
    }
    return;
  }
  if (race.phase !== 'racing') return;

  race.time += dt;
  race.lapTime += dt;
  if (race.goFlash > 0) race.goFlash -= dt;

  const playerProgress = raceProgress(you);
  for (const car of race.cars) {
    const isPlayer = car === you;
    const inp = isPlayer ? input.drive() : car.aiInput(track, race.time, playerProgress);
    const info = car.step(dt, inp, track, race.time);
    // Lap bookkeeping (player lap time + best).
    const res = advanceLap(car, info);
    if (res === 'lap') {
      car.lastLap = race.lapTime;
      if (car === you) {
        if (!car.bestLap || race.lapTime < car.bestLap) car.bestLap = race.lapTime;
        race.lapTime = 0;
        car.lapFlash = 1.6;
        audio.lapChime();
      }
    }
    if (res === 'finish' && !car.finished) {
      car.finished = true;
      car.finishTime = race.time;
      if (car === you) audio.finishFanfare();
    }
    // Drift effects: skid marks + smoke from the rear wheels.
    if (car.drifting) {
      car.smokeAcc += dt;
      const bx = car.x - Math.cos(car.angle) * 16;
      const by = car.y - Math.sin(car.angle) * 16;
      if (car.smokeAcc > 0.05) {
        car.smokeAcc = 0;
        renderer.addSkid(bx, by, car.angle);
        renderer.addSmoke(bx + (Math.random() - 0.5) * 10, by + (Math.random() - 0.5) * 10);
      }
    }
    if (car.boost > 0 && car._boostSound !== true) { car._boostSound = true; if (car === you) audio.boostWhoosh(); }
    if (car.boost <= 0) car._boostSound = false;
  }
  // Car-to-car collisions (pairwise).
  for (let i = 0; i < race.cars.length; i++) {
    for (let j = i + 1; j < race.cars.length; j++) collideCars(race.cars[i], race.cars[j]);
  }
  // Wrong-way detection: player heading vs track tangent.
  const tangent = Math.atan2(you.vy, you.vx);
  const trackAngle = Math.atan2(track.samples[you.trackIndex].ty, track.samples[you.trackIndex].tx);
  let diff = tangent - trackAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  race.wrongWay = (Math.abs(you.speed) > 60 && Math.abs(diff) > 2.2) ? race.wrongWay + dt : 0;

  audio.update(clamp(Math.abs(you.speed) / 520, 0, 1), you.drifting, true);

  if (you.finished && race.time - you.finishTime > 2.5) {
    race.phase = 'finished';
    race.resultsAt = race.time;
    // Park every car: no residual speed behind the results overlay.
    for (const car of race.cars) {
      car.speed = 0; car.vx = 0; car.vy = 0;
      car.boost = 0; car.drifting = false;
    }
  }
  // Camera: ease toward the player, look a little ahead of motion.
  const lookX = you.x + you.vx * 0.25;
  const lookY = you.y + you.vy * 0.25;
  race.camera.x += (lookX - race.camera.x) * Math.min(1, dt * 4);
  race.camera.y += (lookY - race.camera.y) * Math.min(1, dt * 4);
}

function frame(now) {
  const dt = 1 / 60;
  renderer.updateParticles(dt);
  // Edge-triggered keys.
  if (input.consume('Enter')) {
    audio.unlock();
    if (race.phase === 'title' || race.phase === 'finished') {
      reseed((Math.random() * 1e9) | 0);
      resetRace();
    }
  }
  if (input.consume('KeyR')) {
    if (race.phase !== 'title') { reseed((Math.random() * 1e9) | 0); resetRace(); }
  }
  if (input.consume('KeyM')) {
    const muted = audio.toggleMute();
    document.getElementById('status').textContent = muted ? 'Muted' : 'Sound on';
  }
  if (race.phase === 'title') {
    // Idle attract mode: camera slowly orbits the start line.
    race.camera.x = track.samples[0].x + Math.cos(now / 9000) * 500;
    race.camera.y = track.samples[0].y + Math.sin(now / 9000) * 350;
    race.camera.z = TITLE_ZOOM;
  } else {
    race.camera.z = CAMERA_ZOOM;
  }
  stepRace(dt);
  renderer.render(race);
  requestAnimationFrame(frame);
}

// --- boot -----------------------------------------------------------------
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || '1') || 1;

if (shot) {
  // Deterministic screenshot scene: simulate the real rules forward, draw
  // twice, then raise the flag the screenshot tool waits on.
  reseed(seed);
  resetRace();
  race.addSkid = renderer.addSkid;
  race.addSmoke = renderer.addSmoke;
  runShotScene(race, shot, seed);
  renderer.render(race);
  renderer.render(race);
  window.__shotReady = true;
} else {
  // Title screen with the grid parked behind it.
  resetRace();
  race.phase = 'title';
  race.lights = 0;
  requestAnimationFrame(frame);
}

// Live status for screen readers.
document.getElementById('status').textContent = 'Sunset Coast Grand Prix loaded. Press Enter to race.';
