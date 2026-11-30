// Unified keyboard + gamepad input (PlayStation layout via the standard Gamepad mapping).
(function (root) {
  const keys = new Set();
  const pressed = new Set();
  const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);

  window.addEventListener('keydown', (e) => {
    if (PREVENT.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
    Input.device = 'keyboard';
    Input.onActivity && Input.onActivity();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('pointerdown', () => Input.onActivity && Input.onActivity());

  // Standard mapping button indices
  const B = { CROSS: 0, CIRCLE: 1, SQUARE: 2, TRIANGLE: 3, L1: 4, R1: 5, L2: 6, R2: 7, CREATE: 8, OPTIONS: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, PS: 16, PAD: 17 };

  let prevButtons = [];
  let navHeld = { dir: null, t: 0 };
  let kbSteer = 0;

  function getPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let best = null;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      if (!best || (p.mapping === 'standard' && best.mapping !== 'standard')) best = p;
    }
    return best;
  }

  const dz = (v, d) => (Math.abs(v) < d ? 0 : (Math.sign(v) * (Math.abs(v) - d)) / (1 - d));

  const Input = {
    device: 'keyboard',
    padName: null,
    onActivity: null,
    state: { steer: 0, throttle: 0, brake: 0, drift: false },
    actions: {},

    // Call once per frame.
    poll(dt) {
      const pad = getPad();
      Input.padName = pad ? pad.id : null;
      const btn = (i) => (pad && pad.buttons[i] ? pad.buttons[i] : { pressed: false, value: 0 });
      const now = pad ? pad.buttons.map((b) => b.pressed) : [];
      const edge = (i) => now[i] && !prevButtons[i];
      if (pad && now.some((v, i) => v && !prevButtons[i])) { Input.device = 'gamepad'; Input.onActivity && Input.onActivity(); }
      const k = (...codes) => codes.some((c) => keys.has(c));
      const kp = (...codes) => codes.some((c) => pressed.has(c));

      // keyboard steering eases in, snaps back to centre faster
      const kTarget = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0);
      const rate = (kTarget === 0 || Math.sign(kTarget) !== Math.sign(kbSteer) ? 9 : 5) * dt;
      kbSteer += Math.max(-rate, Math.min(rate, kTarget - kbSteer));

      let steer = kbSteer, throttle = k('ArrowUp', 'KeyW') ? 1 : 0, brake = k('ArrowDown', 'KeyS') ? 1 : 0;
      let drift = k('Space', 'ShiftLeft', 'ShiftRight');

      if (pad) {
        const ax = dz(pad.axes[0] || 0, 0.12);
        const padSteer = Math.sign(ax) * Math.pow(Math.abs(ax), 1.35);
        const dpad = (btn(B.RIGHT).pressed ? 1 : 0) - (btn(B.LEFT).pressed ? 1 : 0);
        const ps = Math.abs(padSteer) > Math.abs(dpad) ? padSteer : dpad;
        if (Math.abs(ps) > Math.abs(steer)) steer = ps;
        throttle = Math.max(throttle, btn(B.R2).value, btn(B.CROSS).pressed ? 1 : 0);
        brake = Math.max(brake, btn(B.L2).value, btn(B.SQUARE).pressed ? 1 : 0);
        drift = drift || btn(B.R1).pressed || btn(B.CIRCLE).pressed;
      }
      if (throttle < 0.05) throttle = 0;
      if (brake < 0.05) brake = 0;
      Input.state = { steer, throttle, brake, drift };

      // menu navigation with auto-repeat on stick / d-pad
      let dir = null;
      if (pad) {
        const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
        if (btn(B.UP).pressed || y < -0.6) dir = 'up';
        else if (btn(B.DOWN).pressed || y > 0.6) dir = 'down';
        else if (btn(B.LEFT).pressed || x < -0.6) dir = 'left';
        else if (btn(B.RIGHT).pressed || x > 0.6) dir = 'right';
      }
      let navPad = null;
      if (dir) {
        if (navHeld.dir !== dir) { navPad = dir; navHeld = { dir, t: 0.35 }; }
        else { navHeld.t -= dt; if (navHeld.t <= 0) { navPad = dir; navHeld.t = 0.12; } }
      } else navHeld = { dir: null, t: 0 };

      Input.actions = {
        up: kp('ArrowUp', 'KeyW') || navPad === 'up',
        down: kp('ArrowDown', 'KeyS') || navPad === 'down',
        left: kp('ArrowLeft', 'KeyA') || navPad === 'left',
        right: kp('ArrowRight', 'KeyD') || navPad === 'right',
        confirm: kp('Enter', 'Space', 'NumpadEnter') || edge(B.CROSS),
        back: kp('Escape', 'Backspace') || edge(B.CIRCLE),
        pause: kp('Escape', 'KeyP') || edge(B.OPTIONS),
        restart: kp('KeyR') || edge(B.TRIANGLE),
        camera: kp('KeyC') || edge(B.L1),
        ghost: kp('KeyG') || edge(B.CREATE),
        mute: kp('KeyM'),
        any: pressed.size > 0 || now.some((v, i) => v && !prevButtons[i]),
      };
      pressed.clear();
      prevButtons = now;
    },

    rumble(strong, weak, ms) {
      const pad = getPad();
      const act = pad && pad.vibrationActuator;
      if (!act || !act.playEffect) return;
      try {
        act.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) });
      } catch (e) { /* not supported */ }
    },
  };

  root.Input = Input;
})(window);
