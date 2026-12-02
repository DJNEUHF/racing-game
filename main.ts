// Sunset Coast Grand Prix — handoff program (Node 22, standard library only).
// Copies this directory's game/ and screenshots/ into MAKEFUN_OUTPUT_DIR
// (default /output) and writes dossier.json with the vendored make.fun
// library. Run locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this game entry: at most 4 screenshots, each at
// most 256 KiB, dossier text budget 160 KiB, game tree under 48 MiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('main.ts: game/index.html is missing — nothing to hand in');
  process.exit(1);
}
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots'))
    .filter((n) => !n.startsWith('.'))
    .sort();
  console.log(`dossier.json written (${dossier.length} bytes), ${shots.length} screenshot(s): ${shots.join(', ')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

// ---- refusal report (own implementation) ---------------------------------
// buildDossier stops at its first refusal; this walks the same trees and
// lists every problem, so one local run shows all of them at once.

function walkFiles(dir: string, rel = ''): { rel: string; bytes: number; isDir: boolean }[] {
  const found: { rel: string; bytes: number; isDir: boolean }[] = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const e of entries) {
    const p = rel === '' ? e.name : `${rel}/${e.name}`;
    const st = lstatSync(join(dir, e.name));
    if (e.isDirectory()) {
      found.push({ rel: p, bytes: 0, isDir: true });
      found.push(...walkFiles(join(dir, e.name), p));
    } else if (e.isFile()) {
      found.push({ rel: p, bytes: st.size, isDir: false });
    } else {
      found.push({ rel: p, bytes: -1, isDir: false });
    }
  }
  return found;
}

function listRefusals(dir: string, caps: DossierCaps): string[] {
  const bad: string[] = [];
  const fmt = (v: number) => v.toLocaleString('en-US');

  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir)) {
    bad.push('dossier: game/ is missing (it holds index.html and the game files)');
  } else {
    const all = walkFiles(gameDir);
    const files = all.filter((f) => !f.isDir);
    const maxFiles = caps.game_max_files ?? Infinity;
    const maxBytes = caps.game_max_bytes ?? Infinity;
    if (all.length > maxFiles) bad.push(`dossier cap: game/ has ${fmt(all.length)} entries (max ${fmt(maxFiles)})`);
    const total = files.reduce((s, f) => s + Math.max(0, f.bytes), 0);
    if (total > maxBytes) bad.push(`dossier cap: game/ files total ${fmt(total)} bytes (max ${fmt(maxBytes)})`);
    const index = files.find((f) => f.rel === 'index.html');
    if (!index) bad.push('dossier: game/index.html is missing');
    else if (index.bytes > 1048576) bad.push(`dossier cap: game/index.html is ${fmt(index.bytes)} bytes (max 1,048,576)`);
    for (const f of all) {
      if (Buffer.byteLength(f.rel) > (caps.game_path_max_bytes ?? 1000)) {
        bad.push(`dossier cap: game/${f.rel} path is over ${fmt(caps.game_path_max_bytes ?? 1000)} bytes`);
      }
      if (f.bytes === -1) bad.push(`dossier: game/${f.rel} is a link or special file (plain files only)`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShot = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotsDir)) {
    bad.push('dossier: screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) bad.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) bad.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)}): ${shots.join(', ')}`);
    const pngHead = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const p = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        bad.push(`dossier: screenshots/${name}: bad name (letters, digits, . _ -, 1-128 chars)`);
      }
      const bytes = lstatSync(p).size;
      if (bytes > maxShot) bad.push(`dossier cap: screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(maxShot)})`);
      const head = readFileSync(p).subarray(0, 8);
      const isPng = head.equals(pngHead);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) bad.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
    }
  }
  if (existsSync(join(dir, 'dossier.json'))) {
    const size = lstatSync(join(dir, 'dossier.json')).size;
    if (size > 1572864) bad.push(`dossier cap: dossier.json is ${fmt(size)} bytes (max 1,572,864)`);
  }
  return bad;
}

function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = listRefusals(dir, caps);
  } catch {
    // If the walk itself fails, buildDossier's message below still applies.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length} reason${found.length === 1 ? '' : 's'}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
