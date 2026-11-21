// SNABB – main game: rendering, camera, race flow, ghosts, medals, menus and HUD.
(function () {
  const T3 = THREE;
  const DT = SIM.DT;
  const $ = (id) => document.getElementById(id);

  // ---------- persistence ----------
  const SAVE_KEY = 'snabb-racer-save-v1';
  const DEFAULT_SETTINGS = { skin: 'frakta', ghost: false, cam: 1 };
  const SETTINGS_VERSION = 2;
  function loadSave() {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem(SAVE_KEY));
    } catch (e) { /* corrupt or missing */ }
    if (!s || !s.tracks) s = { tracks: {} };
    s = Object.assign({}, DEFAULT_SETTINGS, s);
    // One-time move of older saves onto the new defaults: sound on, ghost off, far chase camera.
    if ((s.settingsVersion || 1) < SETTINGS_VERSION) {
      s.ghost = DEFAULT_SETTINGS.ghost;
      s.cam = DEFAULT_SETTINGS.cam;
      if (Sound.muted) Sound.toggleMute();
      s.settingsVersion = SETTINGS_VERSION;
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* storage unavailable */ }
    }
    return s;
  }
  const save = loadSave();
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { console.warn('Could not save', e); }
  }
  const trackSave = (id) => save.tracks[id] || (save.tracks[id] = { best: null, ghost: null, splits: null });

  // ---------- medals ----------
  const MEDALS = [
    { key: 'bronze', name: 'Bronze' },
    { key: 'silver', name: 'Silver' },
    { key: 'gold', name: 'Gold' },
    { key: 'meatball', name: 'Meatball' },
  ];
  function medalLevel(def, ms) {
    if (ms == null) return 0;
    let l = 0;
    MEDALS.forEach((m, i) => { if (ms <= def.medals[m.key]) l = i + 1; });
    return l;
  }
  const medalPoints = () => TRACK_DEFS.reduce((s, d) => s + Math.min(3, medalLevel(d, trackSave(d.id).best)), 0);
  const skinUnlocked = (skin) => medalPoints() >= skin.unlock;
  function nextTarget(def, ms) {
    const l = medalLevel(def, ms);
    if (l >= 4) return null;
    const m = MEDALS[l];
    return { name: m.name, key: m.key, ms: def.medals[m.key], gap: ms == null ? null : ms - def.medals[m.key] };
  }
  const medalIcon = (key, big) => `<span class="medal m-${key}${big ? ' big' : ''}"></span>`;

  function fmt(ms) {
    if (ms == null) return '–:––.–––';
    const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), r = Math.floor(ms % 1000);
    return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
  }
  const fmtDelta = (ms) => (ms < 0 ? '−' : '+') + (Math.abs(ms) / 1000).toFixed(3);

  // ---------- renderer ----------
  const canvas = $('gl');
  const renderer = new T3.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T3.PCFSoftShadowMap;
  renderer.toneMapping = T3.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new T3.Scene();
  const camera = new T3.PerspectiveCamera(68, 1, 0.1, 1800);
  const hemi = new T3.HemisphereLight(0xffffff, 0x888888, 1);
  scene.add(hemi);
  const sun = new T3.DirectionalLight(0xffffff, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 220 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // ---------- distant-tree blur ----------
  // Horizon trees (FAR_LAYER) are rendered offscreen, softly blurred at half resolution, then
  // composited with their own depth so nearer scenery still hides them.
  const FAR_LAYER = TrackBuilder.FAR_LAYER;
  hemi.layers.enable(FAR_LAYER);
  sun.layers.enable(FAR_LAYER);
  renderer.setClearColor(0x000000, 0);
  const rtOpts = { type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter };
  const farRT = new T3.WebGLRenderTarget(1, 1, Object.assign({ depthTexture: new T3.DepthTexture(1, 1) }, rtOpts));
  const blurA = new T3.WebGLRenderTarget(1, 1, rtOpts);
  const blurB = new T3.WebGLRenderTarget(1, 1, rtOpts);
  const postCam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const blurMat = new T3.ShaderMaterial({
    uniforms: { tMap: { value: null }, dir: { value: new T3.Vector2() } },
    vertexShader: quadVS,
    fragmentShader: `
      uniform sampler2D tMap; uniform vec2 dir; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tMap, vUv) * 0.2270270;
        c += (texture2D(tMap, vUv + dir * 1.3846154) + texture2D(tMap, vUv - dir * 1.3846154)) * 0.3162162;
        c += (texture2D(tMap, vUv + dir * 3.2307692) + texture2D(tMap, vUv - dir * 3.2307692)) * 0.0702703;
        gl_FragColor = c;
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const compMat = new T3.ShaderMaterial({
    uniforms: { tBlur: { value: blurB.texture }, tDepth: { value: farRT.depthTexture }, px: { value: new T3.Vector2() } },
    vertexShader: quadVS,
    fragmentShader: `
      uniform sampler2D tBlur; uniform sampler2D tDepth; uniform vec2 px; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tBlur, vUv);
        if (c.a < 0.004) discard;
        // nearest tree depth under the blur footprint, so the soft halo is occluded like the tree
        float d = 1.0;
        for (int x = -2; x <= 2; x++)
          for (int y = -2; y <= 2; y++)
            d = min(d, texture2D(tDepth, vUv + vec2(float(x), float(y)) * px * 4.0).x);
        gl_FragDepth = d;
        gl_FragColor = vec4(c.rgb / c.a, c.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthTest: true, depthWrite: false,
  });
  const postQuad = new T3.Mesh(new T3.PlaneGeometry(2, 2), blurMat);
  postQuad.frustumCulled = false;
  const postScene = new T3.Scene();
  postScene.add(postQuad);
  const postPass = (material, target) => {
    postQuad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(postScene, postCam);
  };

  function renderFrame() {
    renderer.render(scene, camera);
    const bg = scene.background;
    scene.background = null;
    camera.layers.set(FAR_LAYER);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(farRT);
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true;
    camera.layers.set(0);
    scene.background = bg;

    blurMat.uniforms.tMap.value = farRT.texture;
    blurMat.uniforms.dir.value.set(1 / blurA.width, 0);
    postPass(blurMat, blurA);
    blurMat.uniforms.tMap.value = blurA.texture;
    blurMat.uniforms.dir.value.set(0, 1 / blurA.height);
    postPass(blurMat, blurB);

    renderer.autoClear = false;
    postPass(compMat, null);
    renderer.autoClear = true;
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const size = renderer.getDrawingBufferSize(new T3.Vector2());
    farRT.setSize(size.x, size.y);
    const hw = Math.max(1, Math.round(size.x / 2)), hh = Math.max(1, Math.round(size.y / 2));
    blurA.setSize(hw, hh);
    blurB.setSize(hw, hh);
    compMat.uniforms.px.value.set(1 / size.x, 1 / size.y);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- particles ----------
  const MAXP = 500;
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  const pGeo = new T3.BufferGeometry();
  pGeo.setAttribute('position', new T3.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new T3.BufferAttribute(pCol, 3));
  const dot = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new T3.CanvasTexture(c);
  })();
  const points = new T3.Points(pGeo, new T3.PointsMaterial({ size: 0.55, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: T3.AdditiveBlending }));
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];
  for (let i = 0; i < MAXP; i++) parts.push({ life: 0 });
  let pNext = 0;
  function emit(x, y, z, vx, vy, vz, life, r, g, b) {
    const p = parts[pNext]; pNext = (pNext + 1) % MAXP;
    Object.assign(p, { x, y, z, vx, vy, vz, life, max: life, r, g, b });
  }
  function updateParticles(dt) {
    for (let i = 0; i < MAXP; i++) {
      const p = parts[i];
      if (p.life > 0) {
        p.life -= dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vy -= 3 * dt;
        const f = Math.max(0, p.life / p.max);
        pPos[i * 3] = p.x; pPos[i * 3 + 1] = Math.max(0.05, p.y); pPos[i * 3 + 2] = p.z;
        pCol[i * 3] = p.r * f; pCol[i * 3 + 1] = p.g * f; pCol[i * 3 + 2] = p.b * f;
      } else {
        pPos[i * 3 + 1] = -1000;
      }
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }

  // ---------- game state ----------
  const G = {
    state: 'title',
    trackIdx: -1,
    T: null,
    built: null,
    car: null,
    prev: { x: 0, z: 0, h: 0 },
    acc: 0,
    model: null,
    ghostModel: null,
    run: null,
    countdown: 0,
    shake: 0,
    camPos: new T3.Vector3(),
    camInit: false,
    inputLock: 0,
    wrongWayT: 0,
    attractT: 0,
    roll: 0, pitch: 0,
  };

  function disposeGroup(g) {
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }

  function loadTrack(idx) {
    if (G.trackIdx === idx && G.T) return;
    if (G.built) { scene.remove(G.built.group); disposeGroup(G.built.group); }
    const def = TRACK_DEFS[idx];
    G.T = SIM.buildTrackData(def);
    G.built = TrackBuilder.buildTrackScene(G.T);
    scene.add(G.built.group);
    const th = G.built.theme;
    scene.background = new T3.Color(th.sky);
    scene.fog = new T3.Fog(th.sky, th.fog[0], th.fog[1]);
    hemi.color.set(th.hemi[0]); hemi.groundColor.set(th.hemi[1]); hemi.intensity = th.hemi[2];
    sun.intensity = th.sun;
    G.trackIdx = idx;
    drawMinimapBase();
    resetCar();
  }

  function setSkin(id) {
    if (G.model) scene.remove(G.model.root);
    if (G.ghostModel) scene.remove(G.ghostModel.root);
    G.model = Props.buildCar(id);
    G.ghostModel = Props.makeGhost(Props.buildCar(id));
    G.ghostModel.root.visible = false;
    scene.add(G.model.root, G.ghostModel.root);
  }

  function resetCar() {
    G.car = SIM.newCar(G.T, 40);
    G.prev = { x: G.car.x, z: G.car.z, h: G.car.h };
    G.acc = 0;
    G.camInit = false;
  }

  // ---------- race flow ----------
  function startRun() {
    resetCar();
    const def = TRACK_DEFS[G.trackIdx];
    const ts = trackSave(def.id);
    G.run = {
      lap: 1, lapTick: 0, laps: [], rec: newRec(), splits: [], timing: false,
      startBest: ts.best, startLevel: medalLevel(def, ts.best), startPoints: medalPoints(),
      newBest: false, finished: false,
    };
    G.countdown = 3.0;
    G.lastBeep = 4;
    G.state = 'countdown';
    G.wrongWayT = 0;
    Menu.close();
    showHud(true);
    $('hudTrack').textContent = def.name;
    $('countdown').textContent = '';
    hideDelta(); hideBanner();
    renderMedalHud();
    updateHint();
  }

  const newRec = () => ({ x: [], z: [], h: [] });
  function recordFrame() {
    const r = G.run.rec, c = G.car;
    r.x.push(Math.round(c.x * 100) / 100);
    r.z.push(Math.round(c.z * 100) / 100);
    r.h.push(Math.round(c.h * 1000) / 1000);
  }

  function onStart() {
    G.run.timing = true;
    G.run.lapTick = 0;
    G.run.rec = newRec();
    recordFrame();
    Sound.checkpoint(true);
  }

  // Ghost distance-along-track per recorded frame, for the live gap readout.
  const profCache = new WeakMap();
  function ghostProfile(g) {
    if (profCache.has(g)) return profCache.get(g);
    const T = G.T, L = T.length, n = g.x.length;
    const d = new Float64Array(n);
    let hint = -1, mx = -Infinity;
    for (let i = 0; i < n; i++) {
      const loc = SIM.locate(T, g.x[i], g.z[i], hint);
      hint = loc.i;
      let v = loc.i * T.ds;
      if (v > L * 0.75 && i < n * 0.3) v -= L;
      mx = Math.max(mx, v);
      d[i] = mx;
    }
    profCache.set(g, d);
    return d;
  }
  function liveGap() {
    const ts = trackSave(TRACK_DEFS[G.trackIdx].id);
    if (!ts.ghost || !G.run || !G.run.timing) return null;
    const prof = ghostProfile(ts.ghost);
    const T = G.T, c = G.car;
    let d = c.idx * T.ds;
    if (d > T.length * 0.75 && c.nextCp === 0) d -= T.length;
    let lo = 0, hi = prof.length - 1;
    if (d > prof[hi] || d < prof[0]) return null;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (prof[mid] < d) lo = mid + 1; else hi = mid; }
    let f = lo;
    if (lo > 0) f = lo - 1 + (d - prof[lo - 1]) / (prof[lo] - prof[lo - 1] || 1);
    return (G.run.lapTick - f * 4) * DT * 1000;
  }

  function onCheckpoint(n) {
    const ms = Math.round(G.run.lapTick * DT * 1000);
    G.run.splits[n] = ms;
    const ts = trackSave(TRACK_DEFS[G.trackIdx].id);
    if (ts.splits && ts.splits[n] != null) {
      const d = ms - ts.splits[n];
      showDelta(d);
      Sound.checkpoint(d < 0);
    } else {
      showDelta(null, fmt(ms));
      Sound.checkpoint(true);
    }
  }

  function onLap() {
    const def = TRACK_DEFS[G.trackIdx];
    const ts = trackSave(def.id);
    recordFrame();
    const ms = Math.round(G.run.lapTick * DT * 1000);
    const prevBest = ts.best;
    const prevLevel = medalLevel(def, prevBest);
    G.run.laps.push(ms);
    if (prevBest != null) showDelta(ms - prevBest);
    else showDelta(null, fmt(ms));

    if (prevBest == null || ms < prevBest) {
      ts.best = ms;
      ts.ghost = { x: G.run.rec.x, z: G.run.rec.z, h: G.run.rec.h, ms };
      ts.splits = G.run.splits.slice();
      persist();
      G.run.newBest = true;
      const lvl = medalLevel(def, ms);
      if (lvl > prevLevel) {
        showBanner(`${MEDALS[lvl - 1].name.toUpperCase()} MEDAL!`, 2.2);
        Sound.medal(lvl - 1);
        Input.rumble(0.9, 0.9, 400);
      } else {
        showBanner('NEW BEST LAP!', 1.8);
        Sound.best();
        Input.rumble(0.4, 0.6, 250);
      }
      renderMedalHud();
    } else {
      Sound.lap();
    }

    if (G.run.laps.length >= def.laps) {
      finishRun();
    } else {
      G.run.lap++;
      G.run.lapTick = 0;
      G.run.rec = newRec();
      G.run.splits = [];
      recordFrame();
    }
  }

  function finishRun() {
    G.run.finished = true;
    G.state = 'results';
    G.inputLock = 0.9;
    setTimeout(() => {
      if (G.state !== 'results') return;
      showHud(false);
      renderResults();
      Menu.open('scr-results');
    }, 900);
  }

  // ---------- physics tick ----------
  function physicsStep() {
    const car = G.car, T = G.T;
    let inp;
    if (G.state === 'racing') inp = Input.state;
    else if (G.state === 'countdown') inp = { steer: 0, throttle: 0, brake: 0, drift: false };
    else if (G.state === 'results' && G.run && G.run.finished) inp = SIM.autopilot(car, T, 15);
    else inp = SIM.autopilot(car, T, 22);
    G.prev.x = car.x; G.prev.z = car.z; G.prev.h = car.h;
    const events = SIM.step(car, inp, T, DT);
    const live = G.state === 'racing';

    if (car.wallHit > 2 && live) {
      Sound.bump(car.wallHit);
      Input.rumble(Math.min(1, car.wallHit / 15), 0.3, 120);
      G.shake = Math.min(0.6, G.shake + car.wallHit * 0.03);
    }
    if (car.boostFired && live) {
      Sound.boost(car.boostFired);
      Input.rumble(0.3, 0.8, 250);
      showBanner(car.boostFired === 2 ? 'SUPER BOOST!' : 'BOOST!', 0.7);
    }
    if (car.padHit && live) { Sound.boost(1); Input.rumble(0.2, 0.6, 200); }

    if (live) {
      if (G.run.timing) {
        G.run.lapTick++;
        if (G.run.lapTick % 4 === 0) recordFrame();
      }
      for (const e of events) {
        if (e.type === 'start') onStart();
        else if (e.type === 'cp') onCheckpoint(e.n);
        else if (e.type === 'lap') onLap();
        if (G.state !== 'racing') break;
      }
      // wrong-way detection
      const along = car.vx * T.tx[car.idx] + car.vz * T.tz[car.idx];
      G.wrongWayT = along < -3 ? G.wrongWayT + DT : Math.max(0, G.wrongWayT - DT * 2);
    }
  }

  // ---------- visuals ----------
  const tmpV = new T3.Vector3(), lookV = new T3.Vector3();
  function updateCarVisual(alpha, dt) {
    const c = G.car;
    const x = G.prev.x + (c.x - G.prev.x) * alpha;
    const z = G.prev.z + (c.z - G.prev.z) * alpha;
    const h = G.prev.h + SIM.wrapAngle(c.h - G.prev.h) * alpha;
    const m = G.model;
    m.root.position.set(x, 0, z);
    m.root.rotation.y = h;
    const rollT = SIM.clamp(-c.yaw * Math.max(c.vF, 0) * 0.0045 + c.vR * 0.01, -0.14, 0.14);
    const pitchT = SIM.clamp(-c.accel * 0.0035, -0.07, 0.07);
    G.roll += (rollT - G.roll) * Math.min(1, dt * 8);
    G.pitch += (pitchT - G.pitch) * Math.min(1, dt * 6);
    m.body.rotation.z = G.roll;
    m.body.rotation.x = G.pitch;
    m.body.position.y = c.drifting ? 0.06 : 0;
    for (const w of m.wheels) w.rotation.x += (c.vF * dt) / (m.wheelRadius || 0.42);
    m.pivots[0].rotation.y = -c.wheel;
    m.pivots[1].rotation.y = -c.wheel;

    // particles
    const fx = Math.sin(h), fz = Math.cos(h), rx = -fz, rz = fx;
    const speed = Math.abs(c.vF);
    if (c.drifting && speed > 8) {
      const col = c.driftLevel === 2 ? [1, 0.55, 0.1] : c.driftLevel === 1 ? [0.25, 0.65, 1] : [0.7, 0.7, 0.7];
      for (const s of [-1, 1]) {
        emit(x - fx * 1.3 + rx * s * 0.95, 0.15, z - fz * 1.3 + rz * s * 0.95,
          (Math.random() - 0.5) * 3 - fx * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 3 - fz * 2, 0.35, col[0], col[1], col[2]);
      }
    }
    if (c.boost > 0) {
      for (let k = 0; k < 2; k++) {
        emit(x - fx * 1.9 + rx * (Math.random() - 0.5) * 0.8, 0.6, z - fz * 1.9 + rz * (Math.random() - 0.5) * 0.8,
          -fx * 8 + (Math.random() - 0.5) * 2, Math.random(), -fz * 8 + (Math.random() - 0.5) * 2, 0.25, 1, 0.6 + Math.random() * 0.3, 0.1);
      }
    }
    if (c.offroad && speed > 6 && Math.random() < 0.6) {
      emit(x - fx * 1.4, 0.2, z - fz * 1.4, (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2, 0.5, 0.35, 0.3, 0.22);
    }
    return { x, z, h };
  }

  function updateGhost() {
    const gm = G.ghostModel;
    const def = TRACK_DEFS[G.trackIdx];
    const ts = trackSave(def.id);
    const active = ['countdown', 'racing', 'paused'].includes(G.state) || (G.state === 'results' && G.run && !G.run.finished);
    if (!save.ghost || !active || !ts.ghost || !G.run) { gm.root.visible = false; return; }
    const g = ts.ghost;
    const f = G.state === 'countdown' || !G.run.timing ? 0 : G.run.lapTick / 4;
    const i0 = Math.floor(f);
    if (i0 >= g.x.length - 1) { gm.root.visible = false; return; }
    const a = f - i0;
    gm.root.visible = true;
    gm.root.position.set(g.x[i0] + (g.x[i0 + 1] - g.x[i0]) * a, 0, g.z[i0] + (g.z[i0 + 1] - g.z[i0]) * a);
    gm.root.rotation.y = g.h[i0] + SIM.wrapAngle(g.h[i0 + 1] - g.h[i0]) * a;
    // fade the ghost when it overlaps the player so it never blocks the view
    const d = gm.root.position.distanceTo(G.model.root.position);
    const op = d < 6 ? 0.1 + (d / 6) * 0.22 : 0.32;
    gm.root.traverse((o) => { if (o.isMesh) o.material.opacity = op; });
  }

  const CAMS = [
    { name: 'Chase', dist: 7.4, height: 2.8, look: 1.3 },
    { name: 'Far chase', dist: 11.5, height: 4.6, look: 1.2 },
    { name: 'Bumper', hood: true },
  ];
  function updateCamera(pose, dt) {
    const c = G.car;
    const fx = Math.sin(pose.h), fz = Math.cos(pose.h);
    const speed = Math.hypot(c.vx, c.vz);
    const speedRatio = Math.min(1.3, speed / SIM.CAR.maxSpeed);
    let fov = 66 + speedRatio * 12 + (c.boost > 0 ? 6 : 0);

    if (G.state === 'title' || G.state === 'select' || (G.state === 'results' && G.run && G.run.finished)) {
      G.attractT += dt;
      const shot = Math.floor(G.attractT / 7) % 3;
      if (shot === 0) {
        const a = G.attractT * 0.25;
        tmpV.set(pose.x + Math.cos(a) * 11, 3.2, pose.z + Math.sin(a) * 11);
      } else if (shot === 1) {
        tmpV.set(pose.x - fx * 6 + fz * 5, 1.4, pose.z - fz * 6 - fx * 5);
      } else {
        tmpV.set(pose.x + fx * 12 - fz * 4, 2.2, pose.z + fz * 12 + fx * 4);
      }
      if (!G.camInit || G.lastShot !== shot) { G.camPos.copy(tmpV); G.camInit = true; }
      G.lastShot = shot;
      G.camPos.lerp(tmpV, 1 - Math.exp(-dt * 4));
      camera.position.copy(G.camPos);
      camera.lookAt(pose.x, 1.0, pose.z);
      fov = 55;
    } else {
      const mode = CAMS[save.cam % CAMS.length];
      if (mode.hood) {
        camera.position.set(pose.x + fx * 0.6, 1.9, pose.z + fz * 0.6);
        lookV.set(pose.x + fx * 20, 1.4, pose.z + fz * 20);
        camera.lookAt(lookV);
        G.camInit = false;
      } else {
        // blend heading with travel direction so drifts read sideways
        let dx = fx, dz = fz;
        if (speed > 4) {
          const vx = c.vx / speed, vz = c.vz / speed;
          dx = fx * 0.65 + vx * 0.35; dz = fz * 0.65 + vz * 0.35;
          const l = Math.hypot(dx, dz); dx /= l; dz /= l;
        }
        const dist = mode.dist + speedRatio * 1.2;
        tmpV.set(pose.x - dx * dist, mode.height, pose.z - dz * dist);
        if (!G.camInit) { G.camPos.copy(tmpV); G.camInit = true; }
        G.camPos.lerp(tmpV, 1 - Math.exp(-dt * 7));
        camera.position.copy(G.camPos);
        lookV.set(pose.x + fx * 4, mode.look, pose.z + fz * 4);
        camera.lookAt(lookV);
      }
      if (G.shake > 0) {
        camera.position.x += (Math.random() - 0.5) * G.shake;
        camera.position.y += (Math.random() - 0.5) * G.shake;
        G.shake = Math.max(0, G.shake - dt * 2);
      }
    }
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
    }
    sun.position.set(pose.x + 35, 60, pose.z + 25);
    sun.target.position.set(pose.x, 0, pose.z);
  }

  // ---------- minimap ----------
  const mm = $('minimap'), mmg = mm.getContext('2d');
  let mmBase = null, mmMap = null;
  function drawMinimapBase() {
    const T = G.T, b = G.built.bounds;
    const W = mm.width, pad = 22;
    const s = (W - pad * 2) / Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
    const ox = (W - (b.maxX - b.minX) * s) / 2, oz = (W - (b.maxZ - b.minZ) * s) / 2;
    mmMap = (x, z) => [ox + (x - b.minX) * s, oz + (z - b.minZ) * s];
    mmBase = document.createElement('canvas'); mmBase.width = mmBase.height = W;
    const g = mmBase.getContext('2d');
    g.lineJoin = 'round'; g.lineCap = 'round';
    const path = () => {
      g.beginPath();
      for (let i = 0; i <= T.N; i += 3) { const [x, y] = mmMap(T.px[i % T.N], T.pz[i % T.N]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath();
    };
    g.strokeStyle = '#0058a3'; g.lineWidth = 12; path(); g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = 6; path(); g.stroke();
    const [sx, sy] = mmMap(T.px[0], T.pz[0]);
    g.fillStyle = '#ffdb00'; g.strokeStyle = '#0058a3'; g.lineWidth = 2;
    g.beginPath(); g.rect(sx - 6, sy - 6, 12, 12); g.fill(); g.stroke();
  }
  function drawMinimap() {
    if (!mmBase) return;
    mmg.clearRect(0, 0, mm.width, mm.height);
    mmg.drawImage(mmBase, 0, 0);
    if (G.ghostModel.root.visible) {
      const [gx, gy] = mmMap(G.ghostModel.root.position.x, G.ghostModel.root.position.z);
      mmg.fillStyle = 'rgba(80,160,255,0.85)';
      mmg.beginPath(); mmg.arc(gx, gy, 6, 0, Math.PI * 2); mmg.fill();
    }
    const [px, py] = mmMap(G.car.x, G.car.z);
    mmg.save();
    mmg.translate(px, py);
    mmg.rotate(-G.car.h + Math.PI);
    mmg.fillStyle = '#ffdb00'; mmg.strokeStyle = '#111'; mmg.lineWidth = 2;
    mmg.beginPath(); mmg.moveTo(0, -9); mmg.lineTo(7, 7); mmg.lineTo(-7, 7); mmg.closePath(); mmg.fill(); mmg.stroke();
    mmg.restore();
  }

  // ---------- HUD ----------
  function showHud(on) { $('hud').classList.toggle('hidden', !on); }
  let deltaTimer = 0, bannerTimer = 0;
  function showDelta(ms, text) {
    const el = $('delta');
    el.className = 'show ' + (ms == null ? 'neutral' : ms < 0 ? 'good' : 'bad');
    el.textContent = ms == null ? text : fmtDelta(ms);
    deltaTimer = 2.2;
  }
  function hideDelta() { $('delta').className = ''; deltaTimer = 0; }
  function showBanner(text, t) { const el = $('banner'); el.textContent = text; el.className = 'show'; bannerTimer = t; }
  function hideBanner() { $('banner').className = ''; bannerTimer = 0; }

  function renderMedalHud() {
    const def = TRACK_DEFS[G.trackIdx];
    const best = trackSave(def.id).best;
    const lvl = medalLevel(def, best);
    const rows = [];
    for (let i = 3; i >= 0; i--) {
      const m = MEDALS[i];
      if (i === 3 && lvl < 3) {
        rows.push(`<div class="mrow">${medalIcon('secret')}<span>???</span><span class="t">Get gold</span></div>`);
        continue;
      }
      const cls = lvl > i ? 'got' : lvl === i ? 'next' : '';
      rows.push(`<div class="mrow ${cls}"><span class="chk">${lvl > i ? '✓' : ''}</span>${medalIcon(m.key)}<span>${m.name}</span><span class="t">${fmt(def.medals[m.key])}</span></div>`);
    }
    $('hudMedals').innerHTML = rows.join('');
    $('hudBest').textContent = fmt(best);
  }

  const GLYPHS = {
    keyboard: { confirm: 'Enter', back: 'Esc', restart: 'R', pause: 'Esc', camera: 'C', ghost: 'G', drift: 'Space' },
    gamepad: { confirm: '✕', back: '○', restart: '△', pause: 'Options', camera: 'L1', ghost: 'Create', drift: 'R1 / ○' },
  };
  const glyph = (a) => GLYPHS[Input.device === 'gamepad' ? 'gamepad' : 'keyboard'][a];
  let lastDevice = null;
  function updateHint() {
    $('hudHint').innerHTML = `<b>${glyph('drift')}</b> drift-boost · <b>${glyph('restart')}</b> restart · <b>${glyph('camera')}</b> camera · <b>${glyph('ghost')}</b> ghost ${save.ghost ? 'on' : 'off'} · <b>${glyph('pause')}</b> pause`;
    $('pressStart').innerHTML = Input.device === 'gamepad' ? 'Press <b>✕</b> to start' : 'Press <b>Enter</b> or <b>✕</b> to start';
    lastDevice = Input.device;
  }

  function updateHud(dt) {
    const c = G.car;
    if (G.run) {
      $('hudLap').textContent = Math.min(G.run.lap, TRACK_DEFS[G.trackIdx].laps);
      const t = G.state === 'countdown' ? 0 : G.run.lapTick * DT * 1000;
      $('hudTime').textContent = fmt(t);
      const gap = save.ghost ? liveGap() : null;
      const ge = $('hudGap');
      if (gap == null) { ge.textContent = ''; ge.className = 'hud-gap'; }
      else { ge.textContent = `vs PB ${fmtDelta(gap)}`; ge.className = 'hud-gap ' + (gap <= 0 ? 'good' : 'bad'); }
    }
    $('hudSpeed').textContent = Math.round(Math.abs(c.vF) * 3.6);
    const fill = $('driftFill');
    if (c.drifting) {
      fill.style.width = Math.min(100, (c.driftCharge / 2.2) * 100) + '%';
      fill.style.background = c.driftLevel === 2 ? '#ff8a00' : c.driftLevel === 1 ? '#2d8cff' : '#999';
    } else if (c.boost > 0) {
      fill.style.width = Math.min(100, c.boost * 77) + '%';
      fill.style.background = '#ffdb00';
    } else fill.style.width = '0%';
    $('driftLabel').textContent = c.boost > 0 ? 'BOOST' : c.drifting ? (c.driftLevel === 2 ? 'SUPER DRIFT' : c.driftLevel === 1 ? 'DRIFT ✓' : 'DRIFT') : 'DRIFT';
    $('wrongway').classList.toggle('show', G.wrongWayT > 0.8);
    if (deltaTimer > 0 && (deltaTimer -= dt) <= 0) hideDelta();
    if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) hideBanner();
    if (Input.device !== lastDevice) updateHint();
    drawMinimap();
  }

  function toast(text) {
    const el = $('toast');
    el.textContent = text; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function confetti(n) {
    const colors = ['#0058a3', '#ffdb00', '#ffffff', '#ff8a00'];
    for (let i = 0; i < n; i++) {
      const d = document.createElement('div');
      d.className = 'confetti';
      d.style.left = Math.random() * 100 + 'vw';
      d.style.background = colors[i % colors.length];
      d.style.animationDuration = 1.8 + Math.random() * 1.8 + 's';
      d.style.animationDelay = Math.random() * 0.6 + 's';
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 4500);
    }
  }

  // ---------- menus ----------
  const Menu = {
    id: null, items: [], focus: 0,
    open(id, focusIndex) {
      document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
      this.id = id;
      const sec = $(id);
      this.items = [...sec.querySelectorAll('.nav')];
      this.items.forEach((el, i) => {
        el.onmouseenter = () => this.set(i);
      });
      this.set(focusIndex != null ? focusIndex : Math.max(0, this.items.findIndex((e) => e.dataset.default)));
    },
    close() {
      document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
      this.id = null; this.items = [];
    },
    set(i) {
      if (!this.items.length) return;
      this.focus = Math.max(0, Math.min(this.items.length - 1, i));
      this.items.forEach((el, k) => el.classList.toggle('focused', k === this.focus));
      const el = this.items[this.focus];
      el.scrollIntoView({ block: 'nearest' });
      if (el.onfocusitem) el.onfocusitem();
    },
    move(dir) {
      if (!this.items.length) return;
      const cur = this.items[this.focus];
      const r = +cur.dataset.row, c = +cur.dataset.col;
      let best = -1, bestScore = Infinity;
      this.items.forEach((el, i) => {
        if (el.closest('.controls-collapse') && !el.closest('.controls-panel.open')) return;
        const er = +el.dataset.row, ec = +el.dataset.col;
        let score = Infinity;
        if (dir === 'left' && er === r && ec < c) score = c - ec;
        if (dir === 'right' && er === r && ec > c) score = ec - c;
        if (dir === 'up' && er < r) score = (r - er) * 100 + Math.abs(ec - c);
        if (dir === 'down' && er > r) score = (er - r) * 100 + Math.abs(ec - c);
        if (score < bestScore) { bestScore = score; best = i; }
      });
      if (best >= 0) { this.set(best); Sound.click(); }
    },
    activate() {
      const el = this.items[this.focus];
      if (el) { Sound.select(); el.click(); }
    },
  };

  function navEl(tag, cls, row, col, html, onClick) {
    const el = document.createElement(tag);
    el.className = 'nav ' + cls;
    el.dataset.row = row; el.dataset.col = col;
    el.innerHTML = html;
    el.addEventListener('click', onClick);
    return el;
  }

  const SKIN_SWATCH = { frakta: '#f6c700', korv: 'linear-gradient(90deg,#e0a95f,#b0472c,#ffcc00)', flatpack: '#c9a26a', guld: '#d4a017' };

  function openSelect(focusTrack) {
    G.state = 'select';
    showHud(false);
    G.run = null;
    const pts = medalPoints();
    $('pointsBox').innerHTML = `Medal points <b>${pts}</b> / 9<div class="bar"><div style="width:${(pts / 9) * 100}%"></div></div>`;

    const cards = $('trackCards'); cards.innerHTML = '';
    TRACK_DEFS.forEach((def, i) => {
      const ts = trackSave(def.id);
      const lvl = medalLevel(def, ts.best);
      const nt = nextTarget(def, ts.best);
      const medals = MEDALS.map((m, k) => {
        if (k === 3 && lvl < 3) return `<div>${medalIcon('secret')}???</div>`;
        return `<div class="${lvl > k ? 'got' : ''}">${medalIcon(m.key)}${fmt(def.medals[m.key])}</div>`;
      }).join('');
      const nextTxt = nt
        ? (nt.gap == null ? `Set a lap · ${nt.name} is ${fmt(nt.ms)}` : `${(nt.gap / 1000).toFixed(3)}s to ${nt.name}`)
        : 'Meatball! You are the fastest flatpack in Sweden.';
      const el = navEl('div', `card card-${def.id}`, 0, i, `
        <div class="tname">${i + 1}. ${def.name}</div>
        <div class="tsub">${def.sub}</div>
        <div class="tbest">${lvl ? medalIcon(MEDALS[lvl - 1].key) : ''}<span>Best lap</span><b${ts.best == null ? ' class="none"' : ''}>${ts.best == null ? 'No lap yet' : (ts.best / 1000).toFixed(3) + 's'}</b></div>
        <div class="tmedals">${medals}</div>
        <div class="tnext">${nextTxt}</div>`, () => { Sound.unlock(); loadTrack(i); startRun(); });
      el.onfocusitem = () => previewTrack(i);
      if (i === (focusTrack != null ? focusTrack : Math.max(0, G.trackIdx))) el.dataset.default = '1';
      cards.appendChild(el);
    });

    const skins = $('skinCards'); skins.innerHTML = '';
    Props.SKINS.forEach((s, i) => {
      const unlocked = skinUnlocked(s);
      const el = navEl('div', 'skin' + (unlocked ? '' : ' locked') + (save.skin === s.id ? ' selected' : ''), 1, i,
        `<div class="swatch" style="background:${SKIN_SWATCH[s.id]}"></div><div class="sname">${s.name}</div><div class="sdesc">${unlocked ? s.desc : `Unlock at ${s.unlock} medal points`}</div>`,
        () => {
          if (!skinUnlocked(s)) { toast(`🔒 ${s.name} unlocks at ${s.unlock} medal points`); return; }
          save.skin = s.id; persist(); setSkin(s.id);
          skins.querySelectorAll('.skin').forEach((e, k) => e.classList.toggle('selected', Props.SKINS[k].id === s.id));
        });
      skins.appendChild(el);
    });

    const opts = $('optButtons'); opts.innerHTML = '';
    const soundBtn = navEl('button', 'btn', 3, 0, `Sound: ${Sound.muted ? 'Off' : 'On'}`, () => { Sound.toggleMute(); soundBtn.textContent = `Sound: ${Sound.muted ? 'Off' : 'On'}`; });
    const ghostBtn = navEl('button', 'btn', 3, 1, `Ghost: ${save.ghost ? 'On' : 'Off'}`, () => { save.ghost = !save.ghost; persist(); ghostBtn.textContent = `Ghost: ${save.ghost ? 'On' : 'Off'}`; });
    const camBtn = navEl('button', 'btn', 3, 2, `Camera: ${CAMS[save.cam % CAMS.length].name}`, () => { save.cam = (save.cam + 1) % CAMS.length; persist(); camBtn.textContent = `Camera: ${CAMS[save.cam].name}`; });
    opts.append(soundBtn, ghostBtn, camBtn);

    $('controlsHelp').innerHTML = `
      <div><h3>KEYBOARD</h3><table>
        <tr><td>Steer</td><td><kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd></td></tr>
        <tr><td>Accelerate / Brake</td><td><kbd>↑</kbd> <kbd>↓</kbd> or <kbd>W</kbd> <kbd>S</kbd></td></tr>
        <tr><td>Drift (hold while turning)</td><td><kbd>Space</kbd> / <kbd>Shift</kbd></td></tr>
        <tr><td>Restart · Camera · Ghost</td><td><kbd>R</kbd> · <kbd>C</kbd> · <kbd>G</kbd></td></tr>
        <tr><td>Pause · Mute</td><td><kbd>Esc</kbd> · <kbd>M</kbd></td></tr></table></div>
      <div><h3>PLAYSTATION CONTROLLER</h3><table>
        <tr><td>Steer</td><td>Left stick / D-pad</td></tr>
        <tr><td>Accelerate / Brake</td><td><kbd>R2</kbd> / <kbd>L2</kbd> (or <kbd>✕</kbd> / <kbd>□</kbd>)</td></tr>
        <tr><td>Drift (hold while turning)</td><td><kbd>R1</kbd> or <kbd>○</kbd></td></tr>
        <tr><td>Restart · Camera · Ghost</td><td><kbd>△</kbd> · <kbd>L1</kbd> · <kbd>Create</kbd></td></tr>
        <tr><td>Pause</td><td><kbd>Options</kbd></td></tr></table></div>`;

    const applyControlsOpen = () => {
      const open = !!save.showControls;
      $('controlsPanel').classList.toggle('open', open);
      toggleBtn.innerHTML = `<span class="chev">▸</span> ${open ? 'Hide' : 'Show'} controls`;
      toggleBtn.setAttribute('aria-expanded', String(open));
    };
    const toggleBtn = navEl('button', 'btn controls-toggle', 2, 0, '', () => {
      save.showControls = !save.showControls;
      persist();
      applyControlsOpen();
      if (save.showControls) setTimeout(() => $('controlsPanel').scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 260);
    });
    toggleBtn.setAttribute('aria-controls', 'controlsCollapse');
    const slot = $('controlsToggleSlot'); slot.innerHTML = '';
    slot.appendChild(toggleBtn);
    applyControlsOpen();
    Menu.open('scr-select');
  }

  let previewTimer = null;
  function previewTrack(i) {
    if (i === G.trackIdx) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { if (G.state === 'select') { loadTrack(i); G.attractT = 0; } }, 220);
  }

  function openPause() {
    if (G.state !== 'racing' && G.state !== 'countdown') return;
    G.pausedFrom = G.state;
    G.state = 'paused';
    const list = $('pauseList'); list.innerHTML = '';
    const items = [
      ['Resume', () => resume()],
      ['Restart', () => startRun()],
      [`Ghost: ${save.ghost ? 'On' : 'Off'}`, (e) => { save.ghost = !save.ghost; persist(); e.currentTarget.textContent = `Ghost: ${save.ghost ? 'On' : 'Off'}`; updateHint(); }],
      [`Camera: ${CAMS[save.cam % CAMS.length].name}`, (e) => { save.cam = (save.cam + 1) % CAMS.length; persist(); e.currentTarget.textContent = `Camera: ${CAMS[save.cam].name}`; }],
      [`Sound: ${Sound.muted ? 'Off' : 'On'}`, (e) => { Sound.toggleMute(); e.currentTarget.textContent = `Sound: ${Sound.muted ? 'Off' : 'On'}`; }],
      ['Quit to track select', () => openSelect(G.trackIdx)],
    ];
    items.forEach(([label, fn], i) => list.appendChild(navEl('button', 'btn' + (i === 0 ? ' primary' : ''), i, 0, label, fn)));
    Menu.open('scr-pause', 0);
  }
  function resume() {
    if (G.state !== 'paused') return;
    G.state = G.pausedFrom;
    Menu.close();
  }

  function renderResults() {
    const def = TRACK_DEFS[G.trackIdx];
    const ts = trackSave(def.id);
    const laps = G.run.laps;
    const runBest = Math.min(...laps);
    const runLvl = medalLevel(def, runBest);
    const allLvl = medalLevel(def, ts.best);
    const improvedMedal = allLvl > G.run.startLevel;
    const nt = nextTarget(def, ts.best);
    const label = runLvl ? `${MEDALS[runLvl - 1].name}${runLvl === 4 ? '!!' : '!'}` : 'No medal yet';
    const lapRows = laps.map((ms, i) => `<tr class="${ms === runBest ? 'bestlap' : ''}"><td>Lap ${i + 1}</td><td>${fmt(ms)}</td></tr>`).join('');
    const prev = G.run.startBest;
    const pbLine = G.run.newBest
      ? `<div class="pb">NEW PERSONAL BEST${prev != null ? ' · ' + fmtDelta(ts.best - prev) : ''}</div>`
      : `<div class="rnext">Personal best ${fmt(ts.best)} (${fmtDelta(runBest - ts.best)})</div>`;
    const nextLine = nt
      ? `<div class="rnext">${nt.gap != null ? `${(nt.gap / 1000).toFixed(3)}s` : ''} to ${nt.key === 'meatball' ? 'the secret <b>Meatball</b> medal' : `<b>${nt.name}</b>`} (${fmt(nt.ms)})</div>`
      : '<div class="rnext">Meatball medal. Absolute legend.</div>';
    const newPts = medalPoints();
    const unlocked = Props.SKINS.filter((s) => s.unlock > G.run.startPoints && s.unlock <= newPts);
    const unlockLine = unlocked.map((s) => `<div class="unlock">🎉 New ride unlocked: ${s.name}</div>`).join('');
    const meatballReveal = allLvl >= 3 && G.run.startLevel < 3 ? `<div class="unlock">🧆 Secret target revealed: Meatball ${fmt(def.medals.meatball)}</div>` : '';

    $('resultsBox').innerHTML = `
      <div class="rtrack">${def.name}</div>
      <div class="rmedal">${medalIcon(runLvl ? MEDALS[runLvl - 1].key : 'none', true)}<div class="label">${label}</div></div>
      ${pbLine}
      <table class="laps">${lapRows}</table>
      ${nextLine}${unlockLine}${meatballReveal}
      <div class="row-buttons" id="resButtons"></div>
      <div class="rhint">${glyph('restart')} quick retry anytime</div>`;
    const btns = $('resButtons');
    const retry = navEl('button', 'btn primary', 0, 0, 'Retry', () => startRun());
    retry.dataset.default = '1';
    const nextIdx = (G.trackIdx + 1) % TRACK_DEFS.length;
    btns.append(
      retry,
      navEl('button', 'btn', 0, 1, `Next: ${TRACK_DEFS[nextIdx].name}`, () => { loadTrack(nextIdx); startRun(); }),
      navEl('button', 'btn', 0, 2, 'Track select', () => openSelect(G.trackIdx)),
    );
    if (improvedMedal || G.run.newBest) confetti(improvedMedal ? 120 : 50);
    if (improvedMedal) Sound.medal(allLvl - 1);
  }

  // ---------- main loop ----------
  function handleActions(dt) {
    const A = Input.actions;
    if (A.mute) toast(Sound.toggleMute() ? '🔇 Sound off' : '🔊 Sound on');
    if (G.inputLock > 0) { G.inputLock -= dt; return; }

    if (G.state === 'title') {
      if (A.confirm || A.any) { Sound.unlock(); Sound.select(); openSelect(); G.inputLock = 0.2; }
      return;
    }
    if (G.state === 'racing' || G.state === 'countdown') {
      if (A.pause) { openPause(); return; }
      if (A.restart) { startRun(); return; }
      if (A.camera) { save.cam = (save.cam + 1) % CAMS.length; persist(); toast(`📷 ${CAMS[save.cam].name}`); G.camInit = false; }
      if (A.ghost) { save.ghost = !save.ghost; persist(); toast(save.ghost ? '👻 Ghost on' : '👻 Ghost off'); updateHint(); }
      return;
    }
    if (G.state === 'results' && A.restart) { startRun(); return; }
    if (Menu.id) {
      if (A.up) Menu.move('up');
      if (A.down) Menu.move('down');
      if (A.left) Menu.move('left');
      if (A.right) Menu.move('right');
      if (A.confirm) Menu.activate();
      if (G.state === 'paused' && (A.back || A.pause)) { resume(); return; }
      if (A.back) {
        if (G.state === 'select') { G.state = 'title'; Menu.open('scr-title'); }
        else if (G.state === 'results') openSelect(G.trackIdx);
      }
    }
  }

  function updateCountdown(dt) {
    if (G.state !== 'countdown') return;
    G.countdown -= dt;
    const el = $('countdown');
    const n = Math.ceil(G.countdown);
    if (n < G.lastBeep && n > 0) { G.lastBeep = n; Sound.beep(false); el.textContent = n; el.className = ''; }
    if (G.countdown <= 0) {
      G.state = 'racing';
      el.textContent = 'KÖR!'; el.className = 'go';
      showDelta(null, 'Rolling start: the clock starts at the line');
      Sound.beep(true);
      Input.rumble(0.5, 0.5, 200);
      setTimeout(() => { if ($('countdown').textContent === 'KÖR!') $('countdown').textContent = ''; }, 800);
    }
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    Input.poll(dt);
    handleActions(dt);
    updateCountdown(dt);

    if (G.state !== 'paused') {
      G.acc += dt;
      let steps = 0;
      while (G.acc >= DT && steps < 20) { physicsStep(); G.acc -= DT; steps++; }
      if (steps >= 20) G.acc = 0;
    }
    const alpha = G.state === 'paused' ? 1 : G.acc / DT;
    const pose = updateCarVisual(alpha, G.state === 'paused' ? 0 : dt);
    updateGhost();
    updateCamera(pose, dt);
    if (G.state !== 'paused') updateParticles(dt);
    if (G.built && G.built.dynamic.padTex) G.built.dynamic.padTex.offset.y -= dt * 1.5;

    const c = G.car;
    const racingish = G.state === 'racing' || G.state === 'countdown';
    Sound.engine(Math.abs(c.vF) / SIM.CAR.maxSpeed, racingish ? Input.state.throttle : 0, c.drifting, c.boost > 0, racingish || (G.state === 'results' && !Menu.id));
    if (racingish || G.state === 'paused') updateHud(dt);

    renderFrame();
    requestAnimationFrame(frame);
  }

  // ---------- boot ----------
  Input.onActivity = () => Sound.unlock();
  window.addEventListener('gamepadconnected', (e) => {
    const name = /dualsense|054c|wireless controller|dualshock/i.test(e.gamepad.id) ? 'PlayStation controller' : 'Controller';
    toast(`🎮 ${name} connected`);
    Input.device = 'gamepad';
    updateHint();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) openPause(); });
  $('scr-title').addEventListener('click', () => { if (G.state === 'title') { Sound.unlock(); openSelect(); } });

  if (!Props.SKINS.some((s) => s.id === save.skin && skinUnlocked(s))) save.skin = 'frakta';
  setSkin(save.skin);
  loadTrack(0);
  Menu.open('scr-title');
  updateHint();
  requestAnimationFrame(frame);

  // Expose for debugging/automation.
  window.SNABB = { G, save, startRun, loadTrack, openSelect };
})();
