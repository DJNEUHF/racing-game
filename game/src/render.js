// All drawing: the sunset coast world, the cars, and the HUD.
// Canvas 2D only. The camera follows the player; the HUD is screen-space.
import { CANVAS, WORLD, PALETTE, FONTS, TOTAL_LAPS, formatTime, ordinal, clamp } from './config.js';

const SKID_MAX = 900;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const skids = [];   // {x,y,angle,life} fading tyre marks
  const smoke = [];   // {x,y,vx,vy,r,life} drifting smoke puffs

  function addSkid(x, y, angle) {
    skids.push({ x, y, angle, life: 1 });
    if (skids.length > SKID_MAX) skids.splice(0, skids.length - SKID_MAX);
  }
  function addSmoke(x, y) {
    smoke.push({ x, y, vx: (Math.random() - 0.5) * 24, vy: -18 - Math.random() * 20, r: 6 + Math.random() * 7, life: 1 });
    if (smoke.length > 400) smoke.splice(0, smoke.length - 400);
  }

  // --- background: sunset sky (off-world fallback), then the world itself:
  // grass infield, beach strip, sea with sun glints and the setting sun.
  // World drawing uses the same camera transform as the track so the two
  // line up exactly.
  function drawBackdrop(cam) {
    const g = ctx.createLinearGradient(0, 0, 0, CANVAS.HEIGHT);
    g.addColorStop(0, PALETTE.skyTop); g.addColorStop(0.55, PALETTE.skyMid); g.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS.WIDTH, CANVAS.HEIGHT);
    ctx.save();
    ctx.translate(CANVAS.WIDTH / 2 - cam.x * cam.z, CANVAS.HEIGHT / 2 - cam.y * cam.z);
    ctx.scale(cam.z, cam.z);
    // Grass infield first, then beach, then sea (later fills sit on top).
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(-400, -400, 4400, 3200);
    ctx.fillStyle = PALETTE.sand;
    ctx.fillRect(3120, -400, 80, 3200); // beach strip along the east coast
    ctx.fillStyle = PALETTE.sea;
    ctx.fillRect(3200, -400, 800, 3200);
    ctx.fillStyle = PALETTE.seaGlint;
    for (let i = 0; i < 26; i++) {
      const y = -300 + i * 110;
      ctx.globalAlpha = 0.25 + ((i * 37) % 10) / 40;
      ctx.fillRect(3240 + ((i * 53) % 180), y, 60 + ((i * 29) % 90), 5);
    }
    ctx.globalAlpha = 1;
    // Grass tufts / bushes for texture.
    ctx.fillStyle = PALETTE.grassDark;
    for (let i = 0; i < 90; i++) {
      const x = ((i * 733) % 3600) - 200, y = ((i * 911) % 2400) - 200;
      ctx.beginPath(); ctx.arc(x, y, 9 + (i % 5) * 3, 0, Math.PI * 2); ctx.fill();
    }
    // Setting sun over the sea + glow.
    const glow = ctx.createRadialGradient(3400, 500, 10, 3400, 500, 420);
    glow.addColorStop(0, 'rgba(255,214,120,0.9)');
    glow.addColorStop(0.35, 'rgba(255,150,60,0.45)');
    glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(3400 - 420, 500 - 420, 840, 840);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(3400, 500, 70, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Warm sunset vignette over everything, screen-space, very subtle.
    const v = ctx.createLinearGradient(0, 0, 0, CANVAS.HEIGHT);
    v.addColorStop(0, 'rgba(255,94,54,0.07)');
    v.addColorStop(0.35, 'rgba(255,94,54,0)');
    v.addColorStop(0.7, 'rgba(255,150,60,0)');
    v.addColorStop(1, 'rgba(255,150,60,0.07)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, CANVAS.WIDTH, CANVAS.HEIGHT);
  }

  function worldToScreen(cam, x, y) {
    return { x: (x - cam.x) * cam.z + CANVAS.WIDTH / 2, y: (y - cam.y) * cam.z + CANVAS.HEIGHT / 2 };
  }

  // --- track: kerbs, asphalt, groove, centre dashes, pads, boards, S/F line
  // `now` is race time, so the boost-pad pulse is deterministic in ?shot=.
  function drawTrack(cam, track, now) {
    const s = track.samples, n = s.length;
    ctx.save();
    ctx.translate(CANVAS.WIDTH / 2 - cam.x * cam.z, CANVAS.HEIGHT / 2 - cam.y * cam.z);
    ctx.scale(cam.z, cam.z);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // Kerbs: red/white blocks along both edges.
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i += 6) {
        const a = s[i], b = s[(i + 6) % n];
        ctx.strokeStyle = (Math.floor(i / 6) % 2 === 0) ? PALETTE.kerbRed : PALETTE.kerbWhite;
        ctx.lineWidth = 13;
        ctx.beginPath();
        ctx.moveTo(a.x + a.nx * side * (track.halfWidth + 6), a.y + a.ny * side * (track.halfWidth + 6));
        ctx.lineTo(b.x + b.nx * side * (track.halfWidth + 6), b.y + b.ny * side * (track.halfWidth + 6));
        ctx.stroke();
      }
    }
    // Asphalt ribbon.
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = track.halfWidth * 2;
    ctx.beginPath();
    s.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath(); ctx.stroke();
    // Racing groove: darker twin lines where the fast line runs.
    ctx.strokeStyle = PALETTE.groove;
    ctx.lineWidth = 26;
    for (const off of [-26, 26]) {
      ctx.beginPath();
      s.forEach((p, i) => {
        const x = p.x + p.nx * off, y = p.y + p.ny * off;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.closePath(); ctx.stroke();
    }
    // Centre dashes.
    ctx.strokeStyle = 'rgba(241,250,238,0.55)';
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    s.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);

    // Start / finish line: chequered band across the road at t = 0.
    drawFinishLine(track);
    // Boost pads: glowing cyan chevrons on the road.
    for (const pad of track.pads) drawBoostPad(pad, now);
    // Brake boards before the hairpins.
    drawBrakeBoards(track);
    // Skid marks + smoke, in world space.
    for (const m of skids) {
      ctx.save();
      ctx.translate(m.x, m.y); ctx.rotate(m.angle);
      ctx.globalAlpha = m.life * 0.5;
      ctx.fillStyle = '#101014';
      ctx.fillRect(-13, -9, 26, 4);
      ctx.fillRect(-13, 5, 26, 4);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    for (const p of smoke) {
      ctx.globalAlpha = p.life * 0.4;
      ctx.fillStyle = '#f5c8a0';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.6 - p.life * 0.6), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawFinishLine(track) {
    const c = track.samples[0];
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(Math.atan2(c.ty, c.tx));
    const cell = 15;
    for (let r = 0; r < 2; r++) {
      for (let col = 0; col < 10; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#f8f9fa' : '#111111';
        ctx.fillRect(-8 + r * 8, -75 + col * cell, 8, cell);
      }
    }
    ctx.restore();
  }

  function drawBoostPad(pad, now) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.7 + 0.3 * Math.sin(now * 3.5);
    ctx.globalAlpha = 0.85 * pulse;
    ctx.fillStyle = PALETTE.boost;
    ctx.fillRect(-30, -22, 60, 44);
    ctx.fillStyle = '#06281f';
    for (const dx of [-16, 2]) {
      ctx.beginPath();
      ctx.moveTo(dx, -13); ctx.lineTo(dx + 13, 0); ctx.lineTo(dx, 13); ctx.lineTo(dx + 6, 0);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawBrakeBoards(track) {
    const zones = [
      { t: 0.38, n: 3 }, { t: 0.78, n: 2 },
    ];
    ctx.font = '900 22px "Arial Black", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const z of zones) {
      for (let i = 0; i < z.n; i++) {
        const p = track.samples[Math.floor(((z.t - (i + 1) * 0.008) % 1 + 1) % 1 * track.samples.length)];
        const x = p.x + p.nx * (track.halfWidth + 34);
        const y = p.y + p.ny * (track.halfWidth + 34);
        ctx.fillStyle = '#e63946';
        ctx.fillRect(x - 15, y - 15, 30, 30);
        ctx.fillStyle = '#fff';
        ctx.fillText(String(z.n - i), x, y + 1);
      }
    }
  }

  // --- cars: distinct silhouettes per driver, boost flames, drift smoke ---
  function drawCar(car, cam) {
    const p = worldToScreen(cam, car.x, car.y);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(car.angle);
    const z = cam.z;
    const L = 21 * z, W = 11 * z;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(2, 3, L, W, 0, 0, Math.PI * 2); ctx.fill();
    // Boost flame from the exhaust (long, bright, hard to miss).
    if (car.boost > 0) {
      const fl = (26 + Math.random() * 22) * z;
      const grad = ctx.createLinearGradient(-L, 0, -L - fl, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.4, PALETTE.boost);
      grad.addColorStop(1, 'rgba(0,245,212,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-L, -5 * z); ctx.lineTo(-L - fl, 0); ctx.lineTo(-L, 5 * z);
      ctx.closePath(); ctx.fill();
    }
    // Body by shape.
    ctx.fillStyle = car.color;
    ctx.strokeStyle = car.dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (car.shape === 'wedge') { // Rex: sharp nose, wide rear wing
      ctx.moveTo(L, 0); ctx.lineTo(L * 0.4, -W); ctx.lineTo(-L * 0.7, -W);
      ctx.lineTo(-L, -W * 0.7); ctx.lineTo(-L, W * 0.7); ctx.lineTo(-L * 0.7, W);
      ctx.lineTo(L * 0.4, W);
    } else if (car.shape === 'round') { // Maya: smooth oval coupe
      ctx.ellipse(0, 0, L, W * 0.92, 0, 0, Math.PI * 2);
    } else if (car.shape === 'muscle') { // Kip: squared-off wide body
      ctx.rect(-L, -W, L * 2, W * 2);
    } else { // Player: arrow nose + rear wing
      ctx.moveTo(L * 1.05, 0); ctx.lineTo(L * 0.45, -W); ctx.lineTo(-L * 0.75, -W);
      ctx.lineTo(-L * 0.75, W); ctx.lineTo(L * 0.45, W);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Cockpit + stripes so cars read at a glance.
    ctx.fillStyle = 'rgba(20,24,40,0.9)';
    ctx.beginPath(); ctx.ellipse(L * 0.1, 0, L * 0.34, W * 0.52, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(-L * 0.5, -W * 0.28, L * 0.9, 2.5);
    ctx.fillRect(-L * 0.5, W * 0.28 - 2.5, L * 0.9, 2.5);
    // Rear wing.
    ctx.fillStyle = car.dark;
    ctx.fillRect(-L - 3 * z, -W - 2 * z, 5 * z, (W + 2 * z) * 2);
    // Wheels (visible when drifting / turning).
    ctx.fillStyle = '#101014';
    for (const [wx, wy] of [[L * 0.55, -W], [L * 0.55, W], [-L * 0.55, -W], [-L * 0.55, W]]) {
      ctx.fillRect(wx - 4 * z, wy - 3 * z, 8 * z, 6 * z);
    }
    ctx.restore();
    // Name tag above the car.
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const tw = ctx.measureText(car.name).width + 10;
    ctx.fillRect(p.x - tw / 2, p.y - 34 * z - 8, tw, 15);
    ctx.fillStyle = '#fff';
    ctx.fillText(car.name, p.x, p.y - 34 * z + 3);
  }

  // --- HUD ----------------------------------------------------------------
  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  }

  function drawHUD(race) {
    const you = race.cars[0];
    const rank = race.rankOf(you);
    // Top-left: position + lap.
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = FONTS.big;
    ctx.fillStyle = PALETTE.hudGold;
    ctx.fillText(ordinal(rank), 24, 66);
    ctx.font = FONTS.bigSm;
    ctx.fillStyle = '#fff';
    // Italic "1st" overhangs its measured box, so leave a real gap.
    ctx.fillText('/ 4', 24 + ctx.measureText(ordinal(rank)).width + 24, 66);
    panel(24, 78, 132, 34);
    ctx.font = FONTS.uiBold;
    ctx.fillStyle = '#fff';
    ctx.fillText(`LAP ${Math.min(you.lap, TOTAL_LAPS)} / ${TOTAL_LAPS}`, 34, 101);
    // Top-right: current + best lap times.
    ctx.textAlign = 'right';
    ctx.font = FONTS.monoLg;
    ctx.fillStyle = '#fff';
    ctx.fillText(formatTime(race.lapTime), CANVAS.WIDTH - 24, 44);
    ctx.font = FONTS.mono;
    ctx.fillStyle = PALETTE.hudPink;
    ctx.fillText(`BEST ${you.bestLap ? formatTime(you.bestLap) : '--:--.---'}`, CANVAS.WIDTH - 24, 68);
    ctx.font = FONTS.ui;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(`TOTAL ${formatTime(race.phase === 'finished' ? you.finishTime : race.time)}`, CANVAS.WIDTH - 24, 90);
    // Countdown lights, top centre.
    if (race.phase === 'countdown' || race.phase === 'title') {
      const lit = race.phase === 'title' ? 0 : race.lights;
      for (let i = 0; i < 3; i++) {
        const x = CANVAS.WIDTH / 2 - 56 + i * 56;
        ctx.beginPath(); ctx.arc(x, 52, 20, 0, Math.PI * 2);
        ctx.fillStyle = i < lit ? '#ff2e2e' : 'rgba(255,255,255,0.18)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3; ctx.stroke();
        if (i < lit) {
          ctx.beginPath(); ctx.arc(x, 52, 26, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,46,46,0.5)'; ctx.stroke();
        }
      }
      if (race.phase === 'countdown') {
        ctx.font = FONTS.big;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fff';
        ctx.fillText(race.lights === 0 ? 'GO!' : String(3 - race.lights + 1), CANVAS.WIDTH / 2, 140);
      }
    }
    if (race.phase === 'racing' && race.goFlash > 0) {
      ctx.font = FONTS.big; ctx.textAlign = 'center';
      ctx.globalAlpha = clamp(race.goFlash, 0, 1);
      ctx.fillStyle = '#7dff5e';
      ctx.fillText('GO!', CANVAS.WIDTH / 2, 140);
      ctx.globalAlpha = 1;
    }
    // Lap flash banner.
    if (you.lapFlash > 0 && race.phase === 'racing') {
      ctx.font = FONTS.bigSm; ctx.textAlign = 'center';
      ctx.globalAlpha = clamp(you.lapFlash, 0, 1);
      ctx.fillStyle = '#fff';
      ctx.fillText(you.lap > TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${you.lap}`, CANVAS.WIDTH / 2, 110);
      ctx.globalAlpha = 1;
    }
    // Bottom-right: speed + nitro. The big number sits above the bar and
    // the label sits left-aligned above the bar so nothing overlaps.
    ctx.textAlign = 'right';
    ctx.font = '900 italic 56px "Arial Black", sans-serif';
    ctx.fillStyle = you.boost > 0 ? PALETTE.boost : '#fff';
    const kmh = Math.round(Math.abs(you.speed) * 0.404);
    ctx.fillText(String(kmh), CANVAS.WIDTH - 96, CANVAS.HEIGHT - 58);
    ctx.font = FONTS.uiBold;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('KM/H', CANVAS.WIDTH - 30, CANVAS.HEIGHT - 58);
    const bw = 210, bx = CANVAS.WIDTH - 30 - bw, by = CANVAS.HEIGHT - 32;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx, by, bw, 12);
    ctx.fillStyle = you.nitro > 0.95 ? PALETTE.boost : '#ffb703';
    ctx.fillRect(bx, by, bw * clamp(you.nitro, 0, 1), 12);
    ctx.font = FONTS.ui;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.fillText('NITRO — drift to charge', bx, by - 6);
    // Bottom-left: minimap.
    drawMinimap(race);
    // Wrong-way warning.
    if (race.wrongWay > 0) {
      ctx.font = FONTS.bigSm; ctx.textAlign = 'center';
      ctx.fillStyle = '#ff4d4d';
      ctx.fillText('⚠ WRONG WAY', CANVAS.WIDTH / 2, CANVAS.HEIGHT - 130);
    }
    // Mute hint.
    ctx.font = FONTS.ui; ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('M mute · R restart · Space drift', 24, CANVAS.HEIGHT - 14);
  }

  function drawMinimap(race) {
    const mw = 190, mh = 130, mx = 24, my = CANVAS.HEIGHT - 176;
    panel(mx, my, mw, mh);
    const sx = mw / WORLD.WIDTH, sy = mh / WORLD.HEIGHT;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    race.track.samples.forEach((p, i) => {
      const x = mx + p.x * sx, y = my + p.y * sy;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.closePath(); ctx.stroke();
    // Start line tick.
    const s0 = race.track.samples[0];
    ctx.fillStyle = '#fff';
    ctx.fillRect(mx + s0.x * sx - 3, my + s0.y * sy - 3, 6, 6);
    for (const car of race.cars) {
      const x = mx + car.x * sx, y = my + car.y * sy;
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x, y, car === race.cars[0] ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === race.cars[0]) {
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  function drawTitle(race) {
    ctx.fillStyle = 'rgba(10,10,40,0.55)';
    ctx.fillRect(0, 0, CANVAS.WIDTH, CANVAS.HEIGHT);
    ctx.textAlign = 'center';
    ctx.font = '900 italic 64px "Arial Black", sans-serif';
    const grad = ctx.createLinearGradient(0, 180, 0, 260);
    grad.addColorStop(0, '#ffd166'); grad.addColorStop(1, '#ff5e36');
    ctx.fillStyle = grad;
    ctx.fillText('SUNSET COAST', CANVAS.WIDTH / 2, 240);
    ctx.fillText('GRAND PRIX', CANVAS.WIDTH / 2, 310);
    ctx.font = FONTS.mono;
    ctx.fillStyle = '#fff';
    ctx.fillText('3 LAPS  ·  4 DRIVERS  ·  COAST HAIRPINS  ·  NITRO PADS', CANVAS.WIDTH / 2, 350);
    ctx.font = FONTS.uiBold;
    ctx.fillStyle = PALETTE.boost;
    ctx.fillText('ENTER — START RACE', CANVAS.WIDTH / 2, 420);
    ctx.font = FONTS.ui;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('↑ / W accelerate · ↓ / S brake · ← → steer · SPACE handbrake drift · R restart · M mute', CANVAS.WIDTH / 2, 460);
    ctx.fillText('Beat Rex, Maya and Kip around the sunset coast. Drift to charge nitro.', CANVAS.WIDTH / 2, 484);
  }

  function drawResults(race) {
    ctx.fillStyle = 'rgba(8,10,32,0.72)';
    ctx.fillRect(0, 0, CANVAS.WIDTH, CANVAS.HEIGHT);
    const order = [...race.cars].sort((a, b) => (a.finishTime || Infinity) - (b.finishTime || Infinity));
    const you = race.cars[0];
    const rank = order.indexOf(you) + 1;
    ctx.textAlign = 'center';
    ctx.font = '900 italic 54px "Arial Black", sans-serif';
    ctx.fillStyle = rank === 1 ? PALETTE.hudGold : '#fff';
    ctx.fillText(rank === 1 ? '🏆 YOU WIN!' : `FINISH — ${ordinal(rank)} PLACE`, CANVAS.WIDTH / 2, 130);
    ctx.font = FONTS.monoLg;
    ctx.fillStyle = '#fff';
    ctx.fillText(`TOTAL  ${formatTime(you.finishTime)}    BEST LAP  ${formatTime(you.bestLap)}`, CANVAS.WIDTH / 2, 180);
    // Standings table.
    const tx = CANVAS.WIDTH / 2 - 260, ty = 230;
    panel(tx, ty, 520, 40 + order.length * 44);
    ctx.font = FONTS.monoLg;
    order.forEach((car, i) => {
      const y = ty + 44 + i * 44;
      ctx.textAlign = 'left';
      ctx.fillStyle = car.color;
      ctx.fillText(`${i + 1}. ${car.name}`, tx + 24, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fff';
      ctx.fillText(formatTime(car.finishTime), tx + 496, y);
    });
    ctx.textAlign = 'center';
    ctx.font = FONTS.uiBold;
    ctx.fillStyle = PALETTE.boost;
    ctx.fillText('ENTER — RACE AGAIN    ·    R — RESTART', CANVAS.WIDTH / 2, ty + 84 + order.length * 44);
  }

  function updateParticles(dt) {
    for (let i = smoke.length - 1; i >= 0; i--) {
      const p = smoke[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * 1.4;
      if (p.life <= 0) smoke.splice(i, 1);
    }
    for (let i = skids.length - 1; i >= 0; i--) {
      skids[i].life -= dt * 0.05;
      if (skids[i].life <= 0) skids.splice(i, 1);
    }
  }

  return {
    addSkid, addSmoke, updateParticles,
    render(race) {
      const cam = race.camera;
      drawBackdrop(cam);
      drawTrack(cam, race.track, race.time);
      const sorted = [...race.cars].sort((a, b) => a.y - b.y);
      for (const car of sorted) drawCar(car, cam);
      if (race.phase !== 'title') drawHUD(race);
      if (race.phase === 'title') drawTitle(race);
      if (race.phase === 'finished') drawResults(race);
    },
  };
}
