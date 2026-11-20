// Deterministic driving simulation shared by the game and offline calibration.
// Runs in the browser (global THREE) and in Node (set globalThis.THREE first).
(function (root) {
  const THREE = root.THREE;
  const SIM = {};

  SIM.DT = 1 / 120;

  SIM.CAR = {
    maxSpeed: 44,
    boostSpeed: 56,
    engine: 30,
    boostAccel: 22,
    brake: 44,
    reverseAccel: 14,
    reverseMax: 12,
    wheelBase: 2.5,
    grip: 11,
    offroadGrip: 6,
    driftGrip: 2.4,
    aLat: 26,
    aDrift: 30,
    offroadFactor: 0.5,
    halfWidth: 1.0,
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrapAngle = (a) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };
  SIM.clamp = clamp;
  SIM.wrapAngle = wrapAngle;

  SIM.buildTrackData = function (def) {
    const sc = def.scale || 1;
    const pts = def.points.map((p) => new THREE.Vector3(p[0] * sc, 0, p[1] * sc));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    const length = curve.getLength();
    const N = Math.round(length / 1.0);
    const sp = curve.getSpacedPoints(N);
    const ds = length / N;
    const px = new Float64Array(N), pz = new Float64Array(N);
    const tx = new Float64Array(N), tz = new Float64Array(N);
    const nx = new Float64Array(N), nz = new Float64Array(N);
    const k = new Float64Array(N);
    for (let i = 0; i < N; i++) { px[i] = sp[i].x; pz[i] = sp[i].z; }
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      const dx = px[b] - px[a], dz = pz[b] - pz[a];
      const l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l;
      // n points to the driver's left
      nx[i] = tz[i]; nz[i] = -tx[i];
    }
    for (let i = 0; i < N; i++) {
      const a = (i - 2 + N) % N, b = (i + 2) % N;
      const ha = Math.atan2(tx[a], tz[a]), hb = Math.atan2(tx[b], tz[b]);
      k[i] = wrapAngle(hb - ha) / (4 * ds);
    }
    const ks = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let j = -3; j <= 3; j++) s += k[(i + j + N) % N];
      ks[i] = s / 7;
    }
    const hw = def.width / 2;
    const pads = (def.boostPads || []).map((p) => ({ i: Math.round(p[0] * N) % N, lat: p[1] || 0 }));
    return {
      def, N, ds, length, px, pz, tx, tz, nx, nz, k: ks, hw,
      wallIn: hw + 2.2,
      cps: [Math.floor(N * 0.25), Math.floor(N * 0.5), Math.floor(N * 0.75)],
      pads,
    };
  };

  SIM.locate = function (T, x, z, hint) {
    const N = T.N;
    let best = -1, bd = Infinity;
    const scan = (from, to) => {
      for (let j = from; j <= to; j++) {
        const i = ((j % N) + N) % N;
        const dx = x - T.px[i], dz = z - T.pz[i];
        const d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
    };
    if (hint >= 0) scan(hint - 30, hint + 30);
    if (best < 0 || bd > (T.wallIn + 12) * (T.wallIn + 12)) { bd = Infinity; scan(0, N - 1); }
    const i = best;
    const lat = (x - T.px[i]) * T.nx[i] + (z - T.pz[i]) * T.nz[i];
    return { i, lat };
  };

  SIM.newCar = function (T, backMeters) {
    const back = backMeters == null ? 6 : backMeters;
    const i = (T.N - Math.round(back / T.ds)) % T.N;
    return {
      x: T.px[i], z: T.pz[i], h: Math.atan2(T.tx[i], T.tz[i]),
      vx: 0, vz: 0, vF: 0, vR: 0,
      wheel: 0, yaw: 0, accel: 0,
      drifting: false, driftDir: 0, driftCharge: 0, driftLevel: 0,
      boost: 0, padCool: 0,
      idx: i, lat: 0, offroad: false,
      wallHit: 0, boostFired: 0, padHit: false,
      nextCp: 0, timing: false,
    };
  };

  const forwardCross = (N, a, b, c) => {
    const delta = (b - a + N) % N;
    if (delta === 0 || delta > N / 2) return false;
    const dc = (c - a + N) % N;
    return dc > 0 && dc <= delta;
  };

  // input: { steer (-1..1, + = right), throttle (0..1), brake (0..1), drift (bool) }
  // Returns events: {type:'start'} | {type:'cp', n} | {type:'lap'}
  SIM.step = function (car, input, T, dt) {
    const C = SIM.CAR;
    const events = [];
    car.wallHit = 0; car.boostFired = 0; car.padHit = false;

    const fx = Math.sin(car.h), fz = Math.cos(car.h);
    const rx = -fz, rz = fx; // driver's right
    let vF = car.vx * fx + car.vz * fz;
    let vR = car.vx * rx + car.vz * rz;
    const speed = Math.abs(vF);
    const steerIn = clamp(input.steer, -1, 1);

    // Drift: hold the drift button while steering. Longer drifts charge a bigger boost.
    if (input.drift && !car.drifting && Math.abs(steerIn) > 0.25 && vF > 14) {
      car.drifting = true; car.driftDir = Math.sign(steerIn); car.driftCharge = 0;
    }
    if (car.drifting) {
      car.driftCharge += dt * (0.6 + 0.7 * Math.max(0, steerIn * car.driftDir));
      car.driftLevel = car.driftCharge > 2.2 ? 2 : car.driftCharge > 1.0 ? 1 : 0;
      if (!input.drift || vF < 10) {
        if (vF >= 10) {
          if (car.driftLevel === 2) { car.boost = Math.max(car.boost, 1.3); car.boostFired = 2; }
          else if (car.driftLevel === 1) { car.boost = Math.max(car.boost, 0.7); car.boostFired = 1; }
        }
        car.drifting = false; car.driftCharge = 0; car.driftLevel = 0;
      }
    }

    // longitudinal
    let maxV = car.boost > 0 ? C.boostSpeed : C.maxSpeed;
    if (car.offroad) maxV *= car.boost > 0 ? 0.6 : C.offroadFactor;
    let acc = 0;
    const thr = clamp(input.throttle, 0, 1), brk = clamp(input.brake, 0, 1);
    if (vF >= -0.5) {
      if (thr > 0) acc += C.engine * thr * Math.max(0, 1 - Math.pow(Math.max(vF, 0) / maxV, 1.6));
      if (car.boost > 0) acc += C.boostAccel;
      if (brk > 0) acc -= (vF > 0.5 ? C.brake : C.reverseAccel) * brk;
    } else {
      if (thr > 0) acc += C.brake * thr;
      if (brk > 0 && vF > -C.reverseMax) acc -= C.reverseAccel * brk;
    }
    if (thr === 0 && brk === 0) acc -= Math.sign(vF) * Math.min(Math.abs(vF) / dt, 2 + 0.004 * vF * vF);
    if (vF > maxV) acc -= (vF - maxV) * (car.offroad ? 2.5 : 1.2);
    if (input.drift && !car.drifting && speed > 1) acc -= Math.sign(vF) * 8;
    vF += acc * dt;
    car.accel = acc;

    // steering
    const maxAngle = 0.55 + (0.14 - 0.55) * clamp(speed / 40, 0, 1);
    const rate = 5.0 * dt;
    car.wheel += clamp(steerIn * maxAngle - car.wheel, -rate, rate);
    let yaw;
    if (car.drifting) {
      const f = 0.55 + 0.45 * (1 + steerIn * car.driftDir);
      yaw = car.driftDir * f * C.aDrift / Math.max(vF, 8);
    } else {
      yaw = vF * Math.tan(car.wheel) / C.wheelBase;
      const lim = C.aLat / Math.max(speed, 1);
      yaw = clamp(yaw, -lim, lim);
    }
    car.yaw = yaw;

    // lateral grip
    const grip = car.drifting ? C.driftGrip : car.offroad ? C.offroadGrip : C.grip;
    const newVR = vR * Math.exp(-grip * dt);
    if (car.drifting) vF += (Math.abs(vR) - Math.abs(newVR)) * 0.4;
    vR = newVR;

    // rotate heading (positive yaw = right turn = decreasing h) and drag velocity along
    const dh = -yaw * dt;
    car.h = wrapAngle(car.h + dh);
    let vx = fx * vF + rx * vR, vz = fz * vF + rz * vR;
    const rot = dh * (car.drifting ? 0.3 : 0.9);
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const rvx = vx * ca + vz * sa, rvz = -vx * sa + vz * ca;
    vx = rvx; vz = rvz;

    car.x += vx * dt; car.z += vz * dt;

    // track relation + walls
    const prevIdx = car.idx;
    const loc = SIM.locate(T, car.x, car.z, car.idx);
    car.idx = loc.i; car.lat = loc.lat;
    car.offroad = Math.abs(loc.lat) > T.hw + 0.4;
    const limit = T.wallIn - C.halfWidth;
    if (Math.abs(loc.lat) > limit) {
      const s = Math.sign(loc.lat);
      const nX = T.nx[loc.i], nZ = T.nz[loc.i];
      const pen = loc.lat - s * limit;
      car.x -= nX * pen; car.z -= nZ * pen;
      car.lat = s * limit;
      const vn = vx * nX + vz * nZ;
      if (vn * s > 0) {
        vx -= nX * vn * 1.25; vz -= nZ * vn * 1.25;
        const impact = Math.abs(vn);
        const scrub = 1 - Math.min(0.3, impact * 0.02 + 0.01);
        vx *= scrub; vz *= scrub;
        car.wallHit = impact;
        if (impact > 4 && car.drifting) { car.drifting = false; car.driftCharge = 0; car.driftLevel = 0; }
      }
    }
    car.vx = vx; car.vz = vz;
    const nfx = Math.sin(car.h), nfz = Math.cos(car.h);
    car.vF = vx * nfx + vz * nfz;
    car.vR = vx * -nfz + vz * nfx;

    // boost pads
    car.padCool = Math.max(0, car.padCool - dt);
    if (car.padCool === 0) {
      for (const p of T.pads) {
        let di = (car.idx - p.i + T.N) % T.N;
        if (di > T.N / 2) di -= T.N;
        if (di >= -2 && di <= 3 && Math.abs(car.lat - p.lat) < 3.2) {
          car.boost = Math.max(car.boost, 1.0); car.padCool = 0.6; car.padHit = true;
        }
      }
    }
    car.boost = Math.max(0, car.boost - dt);

    // progress: rolling start (clock starts at the line), 3 checkpoints, then the line again
    if (!car.timing) {
      if (forwardCross(T.N, prevIdx, car.idx, 0)) {
        car.timing = true; car.nextCp = 0;
        events.push({ type: 'start' });
      }
    } else if (car.nextCp < 3) {
      if (forwardCross(T.N, prevIdx, car.idx, T.cps[car.nextCp])) {
        events.push({ type: 'cp', n: car.nextCp });
        car.nextCp++;
      }
    } else if (forwardCross(T.N, prevIdx, car.idx, 0)) {
      events.push({ type: 'lap' });
      car.nextCp = 0;
    }
    return events;
  };

  // Centreline-following driver for the title-screen attract mode and medal calibration.
  SIM.autopilot = function (car, T, aLat) {
    const N = T.N;
    const v = Math.max(car.vF, 0);
    const look = 6 + v * 0.42;
    const li = (car.idx + Math.round(look / T.ds)) % N;
    const desired = Math.atan2(T.px[li] - car.x, T.pz[li] - car.z);
    const err = wrapAngle(desired - car.h);
    const steer = clamp(-err * 2.4, -1, 1);
    const a = aLat || 23;
    const brakeEff = SIM.CAR.brake * 0.75;
    const scan = 15 + (v * v) / (2 * brakeEff);
    let target = SIM.CAR.maxSpeed;
    for (let d = 0; d < scan; d += T.ds * 2) {
      const j = (car.idx + Math.round(d / T.ds)) % N;
      const kk = Math.abs(T.k[j]);
      if (kk < 1e-4) continue;
      const vAllowed = Math.sqrt(a / kk);
      const vReach = Math.sqrt(vAllowed * vAllowed + 2 * brakeEff * d);
      if (vReach < target) target = vReach;
    }
    return { steer, throttle: v < target ? 1 : 0, brake: v > target + 1.5 ? 1 : 0, drift: false };
  };

  root.SIM = SIM;
  if (typeof module !== 'undefined') module.exports = SIM;
})(typeof window !== 'undefined' ? window : globalThis);
