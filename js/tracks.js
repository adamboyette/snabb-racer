// Builds the 3D scene for a track: ground, road, curbs, barriers, start gantry, boost pads and themed scenery.
(function (root) {
  const T3 = root.THREE;
  const P = root.Props;

  const THEMES = {
    market: {
      sky: 0xc9d3dc, fog: [150, 520], hemi: [0xffffff, 0x7d8590, 1.15], sun: 1.5,
      ground: 'grass', road: '#4f545b', apron: '#7d8288',
    },
    showroom: {
      sky: 0xefe5d6, fog: [150, 520], hemi: [0xfff8ee, 0x9c8a72, 1.2], sun: 1.35,
      ground: 'grass', road: '#6f7378', apron: '#d8cbb4',
    },
    bistro: {
      sky: 0x8fc8ff, fog: [180, 650], hemi: [0xddeeff, 0x557a3a, 1.05], sun: 1.8,
      ground: 'grass', road: '#3b3f46', apron: '#5f8f3a',
    },
  };

  function groundTex(kind) {
    return P.canvasTex('ground' + kind, 512, 512, (g, w, h) => {
      if (kind === 'concrete') {
        g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 4000; i++) {
          g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.05})`;
          g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
        }
        g.strokeStyle = 'rgba(60,60,60,0.35)'; g.lineWidth = 3;
        for (let i = 0; i <= w; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
      } else if (kind === 'wood') {
        for (let y = 0; y < h; y += 32) {
          const shade = 190 + Math.floor(Math.random() * 30);
          g.fillStyle = `rgb(${shade},${shade - 40},${shade - 95})`; g.fillRect(0, y, w, 32);
          g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, y, w, 2);
          const off = Math.random() * w; g.fillRect(off, y, 2, 32);
          for (let k = 0; k < 30; k++) {
            g.fillStyle = 'rgba(90,50,10,0.06)';
            g.fillRect(Math.random() * w, y + 4 + Math.random() * 24, 40 + Math.random() * 80, 1.5);
          }
        }
      } else {
        g.fillStyle = '#5f9a3c'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 6000; i++) {
          g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,90,20' : '140,190,80'},${Math.random() * 0.25})`;
          g.fillRect(Math.random() * w, Math.random() * h, 2, 4);
        }
      }
    }, true);
  }

  function roadTex(base) {
    return P.canvasTex('road' + base, 256, 512, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.07})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      g.fillStyle = '#ffda1a'; g.fillRect(6, 0, 7, h); g.fillRect(w - 13, 0, 7, h);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.fillRect(w / 2 - 3, 0, 6, h * 0.45);
    }, true);
  }

  function curbTex() {
    return P.canvasTex('curb', 64, 128, (g, w, h) => {
      g.fillStyle = '#0058a3'; g.fillRect(0, 0, w, h / 2);
      g.fillStyle = '#ffda1a'; g.fillRect(0, h / 2, w, h / 2);
    }, true);
  }

  function arrowTex() {
    return P.canvasTex('arrow', 128, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      g.moveTo(w / 2, 10); g.lineTo(w - 10, 110); g.lineTo(w * 0.68, 110); g.lineTo(w * 0.68, h - 10);
      g.lineTo(w * 0.32, h - 10); g.lineTo(w * 0.32, 110); g.lineTo(10, 110); g.closePath(); g.fill();
    });
  }

  function chevronTex() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#ffb000'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#ffda1a';
    for (let k = 0; k < 2; k++) {
      const y = k * 64;
      g.beginPath(); g.moveTo(10, y + 56); g.lineTo(64, y + 8); g.lineTo(118, y + 56); g.lineTo(118, y + 36); g.lineTo(64, y - 12); g.lineTo(10, y + 36); g.closePath(); g.fill();
    }
    const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace;
    t.wrapS = t.wrapT = T3.RepeatWrapping;
    return t;
  }

  function checkerTex() {
    return P.canvasTex('checker', 256, 64, (g) => {
      for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
        g.fillStyle = (x + y) % 2 ? '#0058a3' : '#ffda1a'; g.fillRect(x * 16, y * 16, 16, 16);
      }
    });
  }

  // Ribbon between two lateral offsets along the centreline.
  function ribbon(T, offA, offB, y, material, vScale) {
    const N = T.N;
    const pos = new Float32Array((N + 1) * 2 * 3), uv = new Float32Array((N + 1) * 2 * 2);
    for (let k = 0; k <= N; k++) {
      const i = k % N;
      const v = (k * T.ds) / vScale;
      pos.set([T.px[i] + T.nx[i] * offA, y, T.pz[i] + T.nz[i] * offA, T.px[i] + T.nx[i] * offB, y, T.pz[i] + T.nz[i] * offB], k * 6);
      uv.set([0, v, 1, v], k * 4);
    }
    const idx = [];
    for (let k = 0; k < N; k++) {
      const a = k * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new T3.BufferGeometry();
    geo.setAttribute('position', new T3.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T3.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // make sure the ribbon faces up regardless of winding
    const nrm = geo.attributes.normal;
    if (nrm.getY(0) < 0) { geo.setIndex(idx.map((_, j) => idx[j - (j % 3) + [0, 2, 1][j % 3]])); geo.computeVertexNormals(); }
    const m = new T3.Mesh(geo, material);
    m.receiveShadow = true;
    return m;
  }

  function barriers(T, group) {
    const blocks = [];
    for (const side of [1, -1]) {
      const off = side * (T.wallIn + 0.35);
      let acc = 0, lastX = null, lastZ = null, n = 0;
      for (let k = 0; k <= T.N; k++) {
        const i = k % T.N;
        const x = T.px[i] + T.nx[i] * off, z = T.pz[i] + T.nz[i] * off;
        if (lastX !== null) acc += Math.hypot(x - lastX, z - lastZ);
        lastX = x; lastZ = z;
        if (k === 0 || acc >= 2.1) {
          acc = 0;
          blocks.push({ x, z, h: Math.atan2(T.tx[i], T.tz[i]), c: Math.floor(n++ / 1) % 2 });
        }
      }
    }
    const geo = new T3.BoxGeometry(0.7, 0.9, 2.0);
    const im = new T3.InstancedMesh(geo, new T3.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }), blocks.length);
    const m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(), s = new T3.Vector3(1, 1, 1), p = new T3.Vector3();
    const blue = new T3.Color(0x0058a3), yellow = new T3.Color(0xffda1a);
    blocks.forEach((b, j) => {
      e.set(0, b.h, 0); q.setFromEuler(e); p.set(b.x, 0.45, b.z);
      m4.compose(p, q, s); im.setMatrixAt(j, m4);
      im.setColorAt(j, b.c ? blue : yellow);
    });
    im.castShadow = true; im.receiveShadow = true;
    group.add(im);
  }

  function gantry(T, group, i, label, tall) {
    const g = new T3.Group();
    const off = T.wallIn + 1.0;
    const blue = P.mat(P.BLUE, { roughness: 0.5 });
    const H = tall ? 7 : 6;
    g.add(P.box(0.8, H, 0.8, blue, off, H / 2, 0));
    g.add(P.box(0.8, H, 0.8, blue, -off, H / 2, 0));
    const tex = P.textTex('gantry' + label, label, '#ffda1a', '#0058a3', 1024, 128, 'bold 64px Verdana, sans-serif');
    const face = new T3.MeshStandardMaterial({ map: tex, roughness: 0.6 });
    const y = P.mat(P.YELLOW);
    const beam = new T3.Mesh(new T3.BoxGeometry(off * 2 + 0.8, 1.6, 0.6), [y, y, y, y, face, face]);
    beam.position.y = H; beam.castShadow = true; g.add(beam);
    g.position.set(T.px[i], 0, T.pz[i]);
    // local x (beam length) follows the track normal
    g.rotation.y = Math.atan2(-T.nz[i], T.nx[i]);
    group.add(g);
    return g;
  }

  // Merge static meshes by material to keep draw calls low.
  function mergeStatic(group) {
    group.updateMatrixWorld(true);
    const buckets = new Map();
    const victims = [];
    group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.keep) return;
      victims.push(o);
      let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const groups = Array.isArray(o.material) && geo.groups.length ? geo.groups : [{ start: 0, count: geo.attributes.position.count, materialIndex: 0 }];
      for (const gr of groups) {
        const material = mats[gr.materialIndex];
        const key = material.uuid + (o.castShadow ? 'c' : 'n');
        if (!buckets.has(key)) buckets.set(key, { material, cast: o.castShadow, parts: [] });
        buckets.get(key).parts.push({ geo, start: gr.start, count: gr.count });
      }
    });
    for (const o of victims) o.parent.remove(o);
    for (const { material, cast, parts } of buckets.values()) {
      let total = 0;
      for (const p of parts) total += p.count;
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
      let off = 0;
      for (const p of parts) {
        const a = p.geo.attributes;
        pos.set(a.position.array.subarray(p.start * 3, (p.start + p.count) * 3), off * 3);
        if (a.normal) nor.set(a.normal.array.subarray(p.start * 3, (p.start + p.count) * 3), off * 3);
        if (a.uv) uv.set(a.uv.array.subarray(p.start * 2, (p.start + p.count) * 2), off * 2);
        off += p.count;
      }
      const geo = new T3.BufferGeometry();
      geo.setAttribute('position', new T3.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new T3.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new T3.BufferAttribute(uv, 2));
      geo.computeBoundingSphere();
      const m = new T3.Mesh(geo, material);
      m.castShadow = cast; m.receiveShadow = true;
      group.add(m);
    }
  }

  function buildTrackScene(T) {
    const theme = THEMES[T.def.theme];
    const group = new T3.Group();
    const scenery = new T3.Group();
    const dynamic = { pads: [] };

    let cx = 0, cz = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < T.N; i++) {
      cx += T.px[i]; cz += T.pz[i];
      minX = Math.min(minX, T.px[i]); maxX = Math.max(maxX, T.px[i]);
      minZ = Math.min(minZ, T.pz[i]); maxZ = Math.max(maxZ, T.pz[i]);
    }
    cx /= T.N; cz /= T.N;
    const bounds = { minX, maxX, minZ, maxZ, cx, cz };

    // ground
    const gt = groundTex(theme.ground).clone();
    gt.needsUpdate = true;
    gt.repeat.set(1600 / (theme.ground === 'wood' ? 18 : 24), 1600 / (theme.ground === 'wood' ? 18 : 24));
    const ground = new T3.Mesh(new T3.PlaneGeometry(1600, 1600), new T3.MeshStandardMaterial({ map: gt, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(cx, 0, cz);
    ground.receiveShadow = true; ground.userData.keep = true;
    group.add(ground);

    // apron between curb and barrier
    const apronM = new T3.MeshStandardMaterial({ color: theme.apron, roughness: 1 });
    group.add(ribbon(T, T.hw + 1.0, T.wallIn + 0.1, 0.012, apronM, 10));
    group.add(ribbon(T, -(T.wallIn + 0.1), -(T.hw + 1.0), 0.012, apronM, 10));

    // road + curbs
    const roadM = new T3.MeshStandardMaterial({ map: roadTex(theme.road), roughness: 0.85 });
    group.add(ribbon(T, -T.hw, T.hw, 0.02, roadM, 12));
    const curbM = new T3.MeshStandardMaterial({ map: curbTex(), roughness: 0.6 });
    group.add(ribbon(T, T.hw, T.hw + 1.0, 0.03, curbM, 4));
    group.add(ribbon(T, -(T.hw + 1.0), -T.hw, 0.03, curbM, 4));

    barriers(T, group);

    // floor arrows
    const arrowM = new T3.MeshBasicMaterial({ map: arrowTex(), transparent: true, depthWrite: false });
    const arrowGeo = new T3.PlaneGeometry(2.2, 4.4);
    for (let s = 30; s < T.length - 20; s += 45) {
      const i = Math.round(s / T.ds) % T.N;
      const a = new T3.Mesh(arrowGeo, arrowM);
      a.rotation.order = 'YXZ';
      a.rotation.set(-Math.PI / 2, Math.atan2(T.tx[i], T.tz[i]) + Math.PI, 0);
      a.position.set(T.px[i] + T.nx[i] * (T.hw * 0.5), 0.035, T.pz[i] + T.nz[i] * (T.hw * 0.5));
      a.userData.keep = true;
      group.add(a);
      const b = a.clone();
      b.position.set(T.px[i] - T.nx[i] * (T.hw * 0.5), 0.035, T.pz[i] - T.nz[i] * (T.hw * 0.5));
      group.add(b);
    }

    // start line + gantry
    const start = new T3.Mesh(new T3.PlaneGeometry(T.hw * 2, 2.4), new T3.MeshStandardMaterial({ map: checkerTex(), roughness: 0.7 }));
    start.rotation.order = 'YXZ';
    start.rotation.set(-Math.PI / 2, Math.atan2(T.tx[0], T.tz[0]), 0);
    start.position.set(T.px[0], 0.04, T.pz[0]);
    start.userData.keep = true; start.receiveShadow = true;
    group.add(start);
    gantry(T, scenery, 0, 'START · MÅL · SNABB', true);

    // boost pads
    const chevron = chevronTex();
    chevron.repeat.set(1, 3);
    const padM = new T3.MeshBasicMaterial({ map: chevron, transparent: true, opacity: 0.95 });
    for (const p of T.pads) {
      const pad = new T3.Mesh(new T3.PlaneGeometry(5, 6), padM);
      pad.rotation.order = 'YXZ';
      pad.rotation.set(-Math.PI / 2, Math.atan2(T.tx[p.i], T.tz[p.i]) + Math.PI, 0);
      pad.position.set(T.px[p.i] + T.nx[p.i] * p.lat, 0.045, T.pz[p.i] + T.nz[p.i] * p.lat);
      pad.userData.keep = true;
      group.add(pad);
    }
    dynamic.padTex = chevron;

    // ---------- scenery ----------
    const clearOf = (x, z, r) => {
      const lim = T.wallIn + 0.9 + r;
      const lim2 = lim * lim;
      for (let i = 0; i < T.N; i += 2) {
        const dx = x - T.px[i], dz = z - T.pz[i];
        if (dx * dx + dz * dz < lim2) return false;
      }
      return true;
    };
    const place = (obj, x, z, r, faceTrack, scale, len) => {
      if (!clearOf(x, z, r)) return false;
      if (len) {
        // long objects: also check both ends
        const ex = Math.cos(faceTrack) * len / 2, ez = -Math.sin(faceTrack) * len / 2;
        if (!clearOf(x + ex, z + ez, r) || !clearOf(x - ex, z - ez, r)) return false;
      }
      obj.position.set(x, 0, z);
      if (scale) obj.scale.setScalar(scale);
      if (faceTrack != null) obj.rotation.y = faceTrack;
      scenery.add(obj);
      return true;
    };
    // Place along the track at a lateral distance, facing the road.
    const along = (every, distMin, distMax, make, r, opts = {}) => {
      for (let s = opts.offset || 0; s < T.length; s += every) {
        for (const side of opts.sides || [1, -1]) {
          const i = Math.round(s / T.ds) % T.N;
          const d = distMin + Math.random() * (distMax - distMin);
          const x = T.px[i] + T.nx[i] * side * (T.wallIn + d);
          const z = T.pz[i] + T.nz[i] * side * (T.wallIn + d);
          const yaw = opts.parallel ? Math.atan2(T.tx[i], T.tz[i]) + Math.PI / 2 + (side > 0 ? Math.PI : 0) : Math.atan2(-T.nx[i] * side, -T.nz[i] * side);
          const o = make(i, side);
          if (o) place(o, x, z, r, yaw, opts.scale, opts.len);
        }
      }
    };
    const landmark = (obj, r, scale) => {
      for (let t = 0; t < 60; t++) {
        const ang = t * 2.4, rad = t * 2.5;
        const x = cx + Math.cos(ang) * rad, z = cz + Math.sin(ang) * rad;
        if (place(obj, x, z, r, Math.random() * Math.PI * 2, scale)) return true;
      }
      return false;
    };
    const scatter = (count, make, r, rMin, rMax, scaleFn) => {
      let placed = 0, tries = 0;
      while (placed < count && tries < count * 25) {
        tries++;
        const x = minX - rMax + Math.random() * (maxX - minX + rMax * 2);
        const z = minZ - rMax + Math.random() * (maxZ - minZ + rMax * 2);
        // keep within rMax of the track so scenery frames the course
        let near = Infinity;
        for (let i = 0; i < T.N; i += 6) near = Math.min(near, Math.hypot(x - T.px[i], z - T.pz[i]));
        if (near < T.wallIn + rMin || near > T.wallIn + rMax) continue;
        if (place(make(), x, z, r, Math.random() * Math.PI * 2, scaleFn ? scaleFn() : 1)) placed++;
      }
    };

    const theme_ = T.def.theme;
    if (theme_ === 'market') {
      let aisle = 12;
      along(14, 2.8, 3.4, () => P.palletRack(4, 3), 1.2, { parallel: true, len: 12 });
      along(48, 1.6, 1.6, () => P.aisleSign(aisle++), 0.4, { offset: 8, sides: [-1] });
      scatter(26, () => {
        const g = new T3.Group();
        const n = 2 + Math.floor(Math.random() * 5);
        for (let k = 0; k < n; k++) { const f = P.flatpack(2.2, 0.35, 0.9); f.position.y = k * 0.36; f.rotation.y = (Math.random() - 0.5) * 0.3; g.add(f); }
        return g;
      }, 2, 3, 30);
      scatter(18, () => P.fraktaBag(Math.random() < 0.75 ? 'blue' : 'yellow'), 1.2, 2.5, 30, () => 1.2);
      landmark(P.allenKey(), 3, 1.6);
      const stack = new T3.Group();
      for (let k = 0; k < 3; k++) { const b = P.fraktaBag(k % 2 ? 'yellow' : 'blue'); b.position.y = k * 1.0; b.rotation.y = k * 0.5; stack.add(b); }
      landmark(stack, 6, 5);
      scatter(10, () => P.palletRack(3, 4), 6, 18, 70);
    } else if (theme_ === 'showroom') {
      along(6, 1.9, 2.1, () => P.billy(), 0.6, { parallel: true, len: 1.6 });
      const sofas = [0xc8102e, 0x2b5aa0, 0x2e7d32, 0xe0d6c2, 0x333333, 0xf08a24];
      scatter(16, () => P.klippan(sofas[Math.floor(Math.random() * sofas.length)]), 2.2, 4, 26);
      scatter(18, () => P.lack([0xffffff, 0x111111, 0xc8102e, 0xffda1a][Math.floor(Math.random() * 4)]), 1, 3, 26, () => 1.3);
      scatter(14, () => P.floorLamp(), 1, 3, 26);
      scatter(16, () => P.plant(), 1, 3, 30, () => 1.4);
      scatter(10, () => P.fraktaBag(Math.random() < 0.6 ? 'blue' : 'yellow'), 1, 3, 26, () => 1.3);
      const rugColors = [0xd9c6a5, 0x9db4c8, 0xc8102e, 0xe8e2d4];
      scatter(10, () => {
        const rug = new T3.Mesh(new T3.CylinderGeometry(3, 3, 0.04, 32), P.mat(rugColors[Math.floor(Math.random() * rugColors.length)], { roughness: 1 }));
        rug.position.y = 0.02; rug.receiveShadow = true;
        const g = new T3.Group(); g.add(rug); return g;
      }, 3, 4, 26);
      landmark(P.priceTag('SNABB', '9.99'), 4, 2.2);
      landmark(P.fraktaBag('blue'), 6, 6);
      scatter(8, () => P.billy(), 2, 20, 60, () => 1.6);
    } else {
      along(26, 5, 9, (i) => (Math.random() < 0.5 ? P.tree() : null), 2.5);
      scatter(10, () => P.softServe(), 2, 4, 30, () => 2.2 + Math.random());
      scatter(8, () => P.meatballPlate(), 3, 4, 30, () => 2.4);
      scatter(8, () => P.hotDog(), 3, 4, 30, () => 1.8 + Math.random());
      scatter(4, () => P.hotDogStand(), 4, 6, 30);
      scatter(10, () => P.fraktaBag(Math.random() < 0.5 ? 'blue' : 'yellow'), 1.2, 3, 26, () => 1.4);
      scatter(24, () => P.tree(), 2.5, 10, 60, () => 0.9 + Math.random() * 0.8);
      landmark(P.hotDog(), 10, 7);
      landmark(P.softServe(), 4, 6);
      landmark(P.meatballPlate(), 7, 5);
      // store across the car park
      const store = P.storeFront();
      store.position.set(cx, 0, minZ - 70);
      store.rotation.y = 0;
      scenery.add(store);
    }

    mergeStatic(scenery);
    group.add(scenery);

    // Tall colourful trees on the horizon. They live on FAR_LAYER so game.js can blur them.
    const far = new T3.Group();
    const farMin = T.wallIn + 95, farMax = T.wallIn + 260;
    for (let planted = 0, tries = 0; planted < 150 && tries < 4000; tries++) {
      const x = minX - farMax + Math.random() * (maxX - minX + farMax * 2);
      const z = minZ - farMax + Math.random() * (maxZ - minZ + farMax * 2);
      if (Math.abs(x - cx) > 760 || Math.abs(z - cz) > 760) continue;
      let near = Infinity;
      for (let i = 0; i < T.N; i += 6) near = Math.min(near, Math.hypot(x - T.px[i], z - T.pz[i]));
      if (near < farMin || near > farMax) continue;
      const t = P.farTree();
      t.position.set(x, 0, z);
      far.add(t);
      planted++;
    }
    mergeStatic(far);
    far.traverse((o) => { o.layers.set(FAR_LAYER); o.castShadow = false; });
    group.add(far);

    return { group, theme, bounds, dynamic };
  }

  const FAR_LAYER = 1;
  root.TrackBuilder = { THEMES, FAR_LAYER, buildTrackScene };
})(window);
