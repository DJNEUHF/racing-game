// Sunset Coast Grand Prix — shared constants.
// Hand-written for this game: palette, track shape, physics and AI personalities.
export const CANVAS = { WIDTH: 1280, HEIGHT: 720 };
export const WORLD = { WIDTH: 3600, HEIGHT: 2400 };
export const TOTAL_LAPS = 3;
export const TRACK_WIDTH = 150;
export const KERB = 12;
export const CAMERA_ZOOM = 0.85; // world->screen scale while racing
export const TITLE_ZOOM = 0.62;  // wider view behind the title screen

export const PALETTE = {
  skyTop: '#1a1c4b',
  skyMid: '#ff5e36',
  skyLow: '#ff9a3d',
  sea: '#2a3d66',
  seaGlint: '#ffb347',
  sand: '#e6c280',
  grass: '#3d5a45',
  grassDark: '#2e4636',
  asphalt: '#282a36',
  groove: '#1c1e24',
  kerbRed: '#e63946',
  kerbWhite: '#f1faee',
  wall: '#d8dee9',
  wallTop: '#ffbe0b',
  boost: '#00f5d4',
  smoke: 'rgba(245,200,160,0.35)',
  skid: 'rgba(18,18,22,0.45)',
  flame: '#00f5d4',
  hudGold: '#ffd166',
  hudPink: '#ff70a6',
  panel: 'rgba(15,23,42,0.78)',
};

// Normalised Catmull-Rom control points (from the design spec).
// Order runs along the main straight eastward, up the coast, round the
// north hairpin, back down the west side and home along the bottom.
export const TRACK_POINTS = [
  [0.48, 0.88], [0.75, 0.88], [0.82, 0.78], [0.85, 0.40],
  [0.65, 0.18], [0.55, 0.12], [0.42, 0.22], [0.28, 0.18],
  [0.15, 0.35], [0.15, 0.70], [0.22, 0.82], [0.35, 0.88],
];

// Boost pads, placed by centreline parameter t (0..1 around the loop).
export const BOOST_PADS = [
  { t: 0.03, label: 'PAD 2' }, // main straight, just after the start line
  { t: 0.30, label: 'PAD 1' }, // coast sweep exit
];

// Brake-marker boards before the two hairpins (t, boards count).
export const BRAKE_ZONES = [
  { t: 0.38, boards: 3 },
  { t: 0.78, boards: 2 },
];

export const PHYSICS = {
  maxSpeed: 520,      // px/s  (~210 km/h)
  accel: 420,         // px/s^2
  brake: 680,         // px/s^2
  rollDrag: 80,       // px/s^2 coasting
  maxSteer: 3.2,      // rad/s at standstill
  grip: 8.5,          // lateral velocity recovery
  driftGrip: 0.38,    // lateral grip factor while drifting
  offroadMax: 180,    // px/s on grass/sand
  offroadDrag: 500,   // px/s^2 off-track damping
  boostAccel: 520,    // extra px/s^2 while boosted
  boostTime: 1.5,     // seconds per pad
  miniTurboTime: 0.8, // seconds after a long drift
  miniTurboAccel: 300,
  carLength: 42,
  carWidth: 22,
  wallBounce: 0.35,   // normal velocity kept after a wall hit
};

// Per-driver flavour. Speed factor multiplies top speed; the rest shapes
// braking lateness, line choice and how often they make a mistake.
export const DRIVERS = [
  { id: 'you',  name: 'YOU',  color: '#ffd60a', dark: '#b89a00', top: 1.0,  brakeLate: 0.0,  line: 0.0,  mistake: 0.0,  shape: 'arrow' },
  { id: 'rex',  name: 'REX',  color: '#e63946', dark: '#8f1d27', top: 1.04, brakeLate: 0.12, line: -0.3, mistake: 0.06, shape: 'wedge' },
  { id: 'maya', name: 'MAYA', color: '#3a86ff', dark: '#1d4e9e', top: 0.98, brakeLate: 0.0,  line: 0.0,  mistake: 0.01, shape: 'round' },
  { id: 'kip',  name: 'KIP',  color: '#2ec4b6', dark: '#177a70', top: 1.0,  brakeLate: -0.08, line: 0.3, mistake: 0.03, shape: 'muscle' },
];

export const FONTS = {
  big: '900 italic 48px "Arial Black", "Trebuchet MS", sans-serif',
  bigSm: '900 italic 30px "Arial Black", "Trebuchet MS", sans-serif',
  mono: '700 16px "Consolas", "Monaco", "Courier New", monospace',
  monoLg: '700 22px "Consolas", "Monaco", "Courier New", monospace',
  ui: '600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  uiBold: '700 15px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
};

// Deterministic RNG (mulberry32) so ?shot= scenes replay identically.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
// Shortest signed angle from a to b, in (-PI, PI].
export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
export function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '--:--.---';
  if (seconds === 0) return '00:00.000';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds - Math.floor(seconds)) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
export function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}
