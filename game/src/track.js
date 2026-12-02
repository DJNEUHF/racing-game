// Track geometry: Catmull-Rom centreline sampled densely, nearest-point
// projection, lap / checkpoint tracking, boost pads and the start grid.
import { WORLD, TRACK_POINTS, TRACK_WIDTH, BOOST_PADS, clamp } from './config.js';

const SAMPLES = 1200; // dense samples around the loop

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function buildTrack() {
  const pts = TRACK_POINTS.map(([nx, ny]) => ({ x: nx * WORLD.WIDTH, y: ny * WORLD.HEIGHT }));
  const n = pts.length;
  const samples = [];
  const per = Math.floor(SAMPLES / n);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const t = j / per;
      samples.push({ x: catmullRom(p0.x, p1.x, p2.x, p3.x, t), y: catmullRom(p0.y, p1.y, p2.y, p3.y, t) });
    }
  }
  // Per-sample tangent, normal, cumulative length and curvature.
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i], b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    a.tx = dx / len; a.ty = dy / len;
    a.nx = -a.ty; a.ny = a.tx;
    a.s = total; total += len;
  }
  for (let i = 0; i < samples.length; i++) {
    const a = samples[(i - 1 + samples.length) % samples.length];
    const b = samples[(i + 1) % samples.length];
    const s = samples[i];
    // Signed turn rate between neighbours: + means turning left.
    s.curve = (b.tx - a.tx) * s.ny - (b.ty - a.ty) * s.nx;
  }
  const track = { samples, total, halfWidth: TRACK_WIDTH / 2 };
  track.pads = BOOST_PADS.map((p) => {
    const c = pointAt(track, p.t);
    return { ...p, x: c.x, y: c.y, angle: Math.atan2(c.ty, c.tx) };
  });
  return track;
}

// Centreline point at parameter t (0..1, wraps).
export function pointAt(track, t) {
  const n = track.samples.length;
  const f = ((t % 1) + 1) % 1 * n;
  const i = Math.floor(f) % n;
  const j = (i + 1) % n;
  const k = f - Math.floor(f);
  const a = track.samples[i], b = track.samples[j];
  return {
    x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k,
    tx: a.tx + (b.tx - a.tx) * k, ty: a.ty + (b.ty - a.ty) * k,
    nx: a.nx, ny: a.ny, curve: a.curve, s: a.s + (b.s - a.s) * k, index: i,
  };
}

// Nearest centreline sample to (x, y). `hint` is the caller's previous index:
// search a window around it first (cars move little per frame), fall back
// to a coarse full scan when the hint is stale (e.g. after a teleport).
export function nearestOnTrack(track, x, y, hint = -1) {
  const s = track.samples;
  const n = s.length;
  let best = -1, bestD = Infinity;
  const consider = (i) => {
    const dx = x - s[i].x, dy = y - s[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  };
  if (hint >= 0) {
    for (let o = -40; o <= 40; o++) consider((hint + o + n) % n);
    // If the window's best is still far away, the hint was wrong: rescan.
    if (bestD > 400 * 400) { best = -1; bestD = Infinity; }
  }
  if (best < 0) {
    for (let i = 0; i < n; i += 4) consider(i);
    for (let o = -4; o <= 4; o++) consider((best + o + n) % n);
  }
  const a = s[best], b = s[(best + 1) % n];
  const abx = b.x - a.x, aby = b.y - a.y;
  const len2 = abx * abx + aby * aby || 1;
  let f = ((x - a.x) * abx + (y - a.y) * aby) / len2;
  f = clamp(f, 0, 1);
  const px = a.x + abx * f, py = a.y + aby * f;
  const dist = Math.hypot(x - px, y - py);
  const side = (x - px) * a.nx + (y - py) * a.ny; // + = left of travel
  const t = (best + f) / n;
  return { dist, side, t, index: best, x: px, y: py, tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny, curve: a.curve };
}

export function onTrack(track, x, y, hint) {
  const info = nearestOnTrack(track, x, y, hint);
  return { ...info, offroad: info.dist > track.halfWidth };
}

// Grid slots: 2-2 staggered behind the start line (t just below 1).
// Slot 0 is the pole position, closest to the line, on the racing side.
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);       // 0 = front row
  const col = slot % 2;                   // 0 = left, 1 = right
  const t = 1 - 0.004 - row * 0.006;
  const c = pointAt(track, t);
  // Front row sits on the racing side (inside of turn 1); the back row
  // staggers to the other side so no two cars share a line.
  const lateral = col === 0 ? -34 : 34;
  return {
    x: c.x + c.nx * lateral,
    y: c.y + c.ny * lateral,
    angle: Math.atan2(c.ty, c.tx),
    t,
  };
}

// Advance a car's lap state. Returns 'lap' when a lap completes,
// 'finish' when the race distance is done, '' otherwise.
// Requires all four quarter checkpoints before the line counts, so
// cutting across the infield cannot fake a lap.
export function advanceLap(car, info) {
  const q = Math.floor(info.t * 4) % 4;
  car.checks |= (1 << q);
  const wrapped = car.prevT > 0.85 && info.t < 0.15;
  car.prevT = info.t;
  if (wrapped && car.checks === 0b1111) {
    car.checks = 0;
    car.lap += 1;
    return car.lap > 3 ? 'finish' : 'lap';
  }
  if (wrapped) car.checks = 0; // crossed the line without the full loop: no lap
  return '';
}

// Signed progress along the race: laps completed + current t. Used for ranking.
export function raceProgress(car) {
  return (car.lap - 1) + car.t;
}
