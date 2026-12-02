// Keyboard + touch input. One shared state object; the game reads it
// every frame, so holding a key is just a held boolean.
export function createInput() {
  const keys = new Set();
  const state = {
    up: false, down: false, left: false, right: false,
    drift: false, // Space = handbrake
    pressed: new Set(), // keys pressed since last consume (edge triggers)
  };

  const MAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'drift',
  };

  function sync() {
    state.up = keys.has('up');
    state.down = keys.has('down');
    state.left = keys.has('left');
    state.right = keys.has('right');
    state.drift = keys.has('drift');
  }

  function onKey(e, isDown) {
    const name = MAP[e.code];
    if (name) {
      e.preventDefault();
      if (isDown && !keys.has(name)) state.pressed.add(name);
      if (isDown) keys.add(name); else keys.delete(name);
      sync();
    } else if (isDown) {
      // Single-purpose keys are edge-triggered through `pressed` too.
      state.pressed.add(e.code);
    }
  }

  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', () => { keys.clear(); sync(); });

  // Touch: left quarter = steer left, second quarter = steer right,
  // right half top = throttle, right half bottom = brake.
  let touchSteer = 0, touchGas = false, touchBrake = false;
  function touch(e) {
    touchSteer = 0; touchGas = false; touchBrake = false;
    for (const t of e.touches) {
      const x = t.clientX / window.innerWidth;
      const y = t.clientY / window.innerHeight;
      if (x < 0.25) touchSteer = -1;
      else if (x < 0.5) touchSteer = 1;
      else if (y < 0.5) touchGas = true;
      else touchBrake = true;
    }
    state.up = state.up || touchGas;
    state.down = state.down || touchBrake;
    e.preventDefault();
  }
  window.addEventListener('touchstart', touch, { passive: false });
  window.addEventListener('touchmove', touch, { passive: false });
  window.addEventListener('touchend', touch, { passive: false });

  return {
    state,
    // { throttle, brake, steer, drift } for the physics step.
    drive() {
      return {
        throttle: state.up,
        brake: state.down,
        steer: (state.left ? -1 : 0) + (state.right ? 1 : 0) + touchSteer,
        drift: state.drift,
      };
    },
    // True once if the key was pressed since the last call; then cleared.
    consume(code) {
      if (state.pressed.has(code)) { state.pressed.delete(code); return true; }
      return false;
    },
    clearPressed() { state.pressed.clear(); },
  };
}
