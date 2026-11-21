// IKEA-flavoured low-poly props and car skins, built from primitives + canvas textures.
(function (root) {
  const T3 = root.THREE;
  const Props = {};

  const BLUE = 0x0058a3, YELLOW = 0xffda1a;
  Props.BLUE = BLUE; Props.YELLOW = YELLOW;

  const matCache = new Map();
  function mat(color, opts) {
    const key = color + JSON.stringify(opts || {});
    if (!matCache.has(key)) {
      matCache.set(key, new T3.MeshStandardMaterial(Object.assign({ color, roughness: 0.75, metalness: 0 }, opts)));
    }
    return matCache.get(key);
  }
  Props.mat = mat;

  const texCache = new Map();
  function canvasTex(key, w, h, draw, repeat) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T3.CanvasTexture(c);
    t.colorSpace = T3.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = T3.RepeatWrapping; }
    texCache.set(key, t);
    return t;
  }
  Props.canvasTex = canvasTex;

  function mesh(geo, material, cast = true) {
    const m = new T3.Mesh(geo, material);
    m.castShadow = cast; m.receiveShadow = true;
    return m;
  }
  function box(w, h, d, material, x = 0, y = 0, z = 0, cast) {
    const m = mesh(new T3.BoxGeometry(w, h, d), material, cast);
    m.position.set(x, y, z);
    return m;
  }
  Props.box = box;
  function addAt(g, m, x, y, z) { m.position.set(x, y, z); g.add(m); return m; }

  // ---------- textures ----------
  function weaveTex(base, line) {
    return canvasTex('weave' + base + line, 128, 128, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      g.strokeStyle = line; g.lineWidth = 3; g.globalAlpha = 0.35;
      for (let i = -h; i < w + h; i += 10) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
        g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke();
      }
    }, true);
  }
  const NAMES = ['KALLAX', 'BILLY', 'MALM', 'LACK', 'HEMNES', 'PAX', 'BESTÅ', 'IVAR', 'EKET', 'POÄNG', 'KIVIK', 'BRIMNES'];
  function cardboardTex(name) {
    return canvasTex('card' + name, 256, 256, (g, w, h) => {
      g.fillStyle = '#c9a26a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 300; i++) {
        g.fillStyle = `rgba(90,60,20,${Math.random() * 0.08})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 6, 1);
      }
      g.fillStyle = '#f4f1ea'; g.fillRect(18, 150, 150, 80);
      g.fillStyle = '#111'; g.font = 'bold 30px Verdana, sans-serif';
      g.fillText(name, 26, 186);
      g.font = '16px Verdana, sans-serif';
      g.fillText(String(100 + ((name.length * 7919) % 899)) + '.' + String(10 + (name.charCodeAt(0) % 89)) + '.' + String(100 + (name.charCodeAt(1) % 899)), 26, 214);
      g.strokeStyle = '#333'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(210, 120); g.lineTo(210, 40); g.lineTo(190, 62); g.moveTo(210, 40); g.lineTo(230, 62); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, 0, w, 22);
    });
  }
  const texMatCache = new Map();
  function texMat(key, makeTex) {
    if (!texMatCache.has(key)) texMatCache.set(key, new T3.MeshStandardMaterial({ map: makeTex(), roughness: 0.8 }));
    return texMatCache.get(key);
  }
  function textTex(key, text, bg, fg, w = 512, h = 128, font) {
    return canvasTex(key, w, h, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = font || `bold ${Math.floor(h * 0.62)}px Verdana, sans-serif`;
      g.fillText(text, w / 2, h / 2 + 4);
    });
  }
  Props.textTex = textTex;

  function logoTex() {
    return canvasTex('logo', 512, 256, (g, w, h) => {
      g.fillStyle = '#0058a3'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffda1a';
      g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.44, h * 0.36, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#0058a3'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 120px Verdana, sans-serif';
      g.fillText('IKEA', w / 2, h / 2 + 6);
    });
  }

  // ---------- food ----------
  function zigzagTube(len, amp, y, radius, color, steps = 14, axis = 'x') {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = -len / 2 + (len * i) / steps;
      const b = (i % 2 ? 1 : -1) * amp;
      pts.push(axis === 'x' ? new T3.Vector3(a, y, b) : new T3.Vector3(b, y, a));
    }
    const curve = new T3.CatmullRomCurve3(pts);
    return mesh(new T3.TubeGeometry(curve, steps * 6, radius, 6, false), mat(color, { roughness: 0.4 }));
  }

  Props.hotDog = function () {
    const g = new T3.Group();
    const bunM = mat(0xe0a95f, { roughness: 0.85 });
    for (const z of [-0.36, 0.36]) {
      const bun = mesh(new T3.CapsuleGeometry(0.55, 2.4, 6, 14), bunM);
      bun.rotation.z = Math.PI / 2; bun.scale.set(0.8, 1, 0.9);
      bun.position.set(0, 0.5, z);
      g.add(bun);
    }
    const sausage = mesh(new T3.CapsuleGeometry(0.36, 2.9, 6, 14), mat(0xb0472c, { roughness: 0.45 }));
    sausage.rotation.z = Math.PI / 2; sausage.position.y = 0.92;
    g.add(sausage);
    g.add(zigzagTube(2.8, 0.22, 1.3, 0.07, 0xffcc00));
    g.add(zigzagTube(2.4, 0.16, 1.33, 0.05, 0xc8102e, 10));
    const onion = mat(0xd9b26b);
    for (let i = 0; i < 18; i++) {
      const o = box(0.08, 0.05, 0.08, onion, (Math.random() - 0.5) * 2.4, 1.33 + Math.random() * 0.05, (Math.random() - 0.5) * 0.4, false);
      o.rotation.y = Math.random() * 3;
      g.add(o);
    }
    return g;
  };

  Props.softServe = function () {
    const g = new T3.Group();
    const waffle = canvasTex('waffle', 64, 64, (c, w, h) => {
      c.fillStyle = '#d99a4e'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#a8692b'; c.lineWidth = 3;
      for (let i = -64; i < 128; i += 12) {
        c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 64, 64); c.stroke();
        c.beginPath(); c.moveTo(i + 64, 0); c.lineTo(i, 64); c.stroke();
      }
    }, true);
    const cone = mesh(new T3.ConeGeometry(0.5, 1.5, 18, 1, true), new T3.MeshStandardMaterial({ map: waffle, roughness: 0.9, side: T3.DoubleSide }));
    cone.rotation.x = Math.PI; cone.position.y = 0.75;
    g.add(cone);
    const cream = mat(0xfbf6ea, { roughness: 0.35 });
    const rings = [[0.5, 0.2, 1.55], [0.4, 0.18, 1.85], [0.28, 0.15, 2.1]];
    for (const [r, t, y] of rings) {
      const ring = mesh(new T3.TorusGeometry(r, t, 10, 24), cream);
      ring.rotation.x = Math.PI / 2; ring.position.y = y;
      g.add(ring);
    }
    const tip = mesh(new T3.ConeGeometry(0.2, 0.45, 14), cream);
    tip.position.y = 2.35; tip.rotation.z = 0.25;
    g.add(tip);
    const base = mesh(new T3.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), cream);
    base.position.y = 1.45;
    g.add(base);
    return g;
  };

  Props.meatballPlate = function () {
    const g = new T3.Group();
    const plate = mesh(new T3.CylinderGeometry(1.3, 1.1, 0.14, 28), mat(0xffffff, { roughness: 0.3 }));
    plate.position.y = 0.07; g.add(plate);
    const mb = mat(0x7a4021, { roughness: 0.9 });
    const spots = [[0.35, -0.3], [-0.1, -0.45], [0.55, 0.15], [0.15, 0.05], [-0.25, -0.05], [0.3, 0.5], [-0.05, 0.42], [0.7, -0.25]];
    for (const [x, z] of spots) {
      const s = mesh(new T3.SphereGeometry(0.22, 12, 10), mb);
      s.position.set(x, 0.3, z); g.add(s);
    }
    const mash = mesh(new T3.SphereGeometry(0.45, 14, 10), mat(0xf3e4b5, { roughness: 1 }));
    mash.scale.set(1, 0.55, 1.2); mash.position.set(-0.6, 0.28, 0.2); g.add(mash);
    const berry = mat(0xb3122b, { roughness: 0.3 });
    for (let i = 0; i < 9; i++) {
      const b = mesh(new T3.SphereGeometry(0.1, 8, 6), berry, false);
      b.position.set(-0.55 + (Math.random() - 0.5) * 0.35, 0.2 + Math.random() * 0.08, -0.55 + (Math.random() - 0.5) * 0.3);
      g.add(b);
    }
    const gravy = mesh(new T3.CylinderGeometry(0.75, 0.75, 0.02, 20), mat(0x9a6a3a, { roughness: 0.2 }), false);
    gravy.position.set(0.3, 0.15, 0); g.add(gravy);
    return g;
  };

  // ---------- storage & furniture ----------
  Props.fraktaBag = function (color) {
    const g = new T3.Group();
    const tex = weaveTex(color === 'yellow' ? '#ffd21a' : '#0058a3', color === 'yellow' ? '#fff3a0' : '#6aa7e0');
    const body = mesh(new T3.BoxGeometry(1.6, 1.0, 0.8), texMat('bag' + color, () => tex));
    body.position.y = 0.5; g.add(body);
    const strapM = mat(color === 'yellow' ? BLUE : YELLOW, { roughness: 0.6 });
    for (const x of [-0.45, 0.45]) for (const z of [-0.41, 0.41]) g.add(box(0.14, 1.0, 0.02, strapM, x, 0.5, z));
    for (const z of [-0.41, 0.41]) {
      const handle = mesh(new T3.TorusGeometry(0.45, 0.05, 8, 20, Math.PI), strapM);
      handle.position.set(0, 1.0, z); g.add(handle);
    }
    return g;
  };

  Props.flatpack = function (w = 2.2, h = 0.35, d = 0.8) {
    const name = NAMES[Math.floor(Math.random() * NAMES.length)];
    const side = texMat('card' + name, () => cardboardTex(name));
    const plain = mat(0xc9a26a, { roughness: 0.95 });
    const m = mesh(new T3.BoxGeometry(w, h, d), [plain, plain, plain, plain, side, side]);
    m.position.y = h / 2;
    const g = new T3.Group(); g.add(m);
    g.add(box(w + 0.01, h * 0.2, 0.16, mat(0xe9dcc0, { roughness: 0.5 }), 0, h * 0.9, 0, false));
    return g;
  };

  Props.billy = function () {
    const g = new T3.Group();
    const white = mat(0xf3f1ec, { roughness: 0.6 });
    const W = 1.6, D = 0.56, H = 4.0, t = 0.07;
    g.add(box(t, H, D, white, -W / 2, H / 2, 0));
    g.add(box(t, H, D, white, W / 2, H / 2, 0));
    g.add(box(W, t, D, white, 0, H - t / 2, 0));
    g.add(box(W, H, 0.03, white, 0, H / 2, -D / 2));
    const colors = [0xc8102e, 0x0058a3, 0xffda1a, 0x2e7d32, 0x333333, 0xe8e2d4, 0xf08a24];
    for (let s = 0; s < 5; s++) {
      const y = 0.1 + s * 0.8;
      g.add(box(W, t, D, white, 0, y, 0, false));
      let x = -W / 2 + 0.08;
      while (x < W / 2 - 0.25) {
        const bw = 0.08 + Math.random() * 0.1, bh = 0.45 + Math.random() * 0.25;
        if (Math.random() < 0.15) { x += 0.2; continue; }
        g.add(box(bw, bh, 0.4, mat(colors[Math.floor(Math.random() * colors.length)]), x + bw / 2, y + bh / 2 + t / 2, 0.02, false));
        x += bw + 0.01;
      }
    }
    return g;
  };

  Props.lack = function (color) {
    const g = new T3.Group();
    const m = mat(color, { roughness: 0.5 });
    g.add(box(1.1, 0.1, 1.1, m, 0, 0.9, 0));
    for (const x of [-0.48, 0.48]) for (const z of [-0.48, 0.48]) g.add(box(0.1, 0.85, 0.1, m, x, 0.42, z));
    return g;
  };

  Props.klippan = function (color) {
    const g = new T3.Group();
    const m = mat(color, { roughness: 0.95 });
    g.add(box(3.6, 0.8, 1.8, m, 0, 0.6, 0));
    g.add(box(3.6, 1.1, 0.45, m, 0, 1.3, -0.68));
    g.add(box(0.45, 1.2, 1.8, m, -1.78, 0.8, 0));
    g.add(box(0.45, 1.2, 1.8, m, 1.78, 0.8, 0));
    const legM = mat(0x222222);
    for (const x of [-1.6, 1.6]) for (const z of [-0.7, 0.7]) g.add(box(0.15, 0.2, 0.15, legM, x, 0.1, z, false));
    return g;
  };

  Props.floorLamp = function () {
    const g = new T3.Group();
    const metal = mat(0x333333, { metalness: 0.5, roughness: 0.4 });
    const base = mesh(new T3.CylinderGeometry(0.4, 0.45, 0.08, 18), metal); base.position.y = 0.04; g.add(base);
    const pole = mesh(new T3.CylinderGeometry(0.04, 0.04, 3.2, 8), metal); pole.position.y = 1.6; g.add(pole);
    const shade = mesh(new T3.CylinderGeometry(0.45, 0.8, 0.9, 20, 1, true),
      new T3.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffe2a0, emissiveIntensity: 0.6, side: T3.DoubleSide, roughness: 1 }));
    shade.position.y = 3.3; g.add(shade);
    return g;
  };

  Props.plant = function () {
    const g = new T3.Group();
    const pot = mesh(new T3.CylinderGeometry(0.5, 0.38, 0.8, 16), mat(0xf3f1ec, { roughness: 0.5 })); pot.position.y = 0.4; g.add(pot);
    const leaf = mat(0x2f7d3a, { roughness: 0.7 });
    for (let i = 0; i < 7; i++) {
      const l = mesh(new T3.SphereGeometry(0.35, 8, 6), leaf);
      const a = (i / 7) * Math.PI * 2;
      l.scale.set(0.5, 1.8, 0.25);
      l.position.set(Math.cos(a) * 0.35, 1.4 + Math.random() * 0.3, Math.sin(a) * 0.35);
      l.rotation.set(Math.sin(a) * 0.6, -a, Math.cos(a) * 0.6);
      g.add(l);
    }
    return g;
  };

  Props.palletRack = function (bays = 3, levels = 3) {
    const g = new T3.Group();
    const upright = mat(0x1f4f9a, { roughness: 0.5, metalness: 0.3 });
    const beam = mat(0xf07c1e, { roughness: 0.5, metalness: 0.2 });
    const bayW = 3.0, D = 1.3, levelH = 2.2, H = levels * levelH + 0.5;
    for (let b = 0; b <= bays; b++) {
      const x = -bays * bayW / 2 + b * bayW;
      g.add(box(0.12, H, 0.12, upright, x, H / 2, -D / 2));
      g.add(box(0.12, H, 0.12, upright, x, H / 2, D / 2));
    }
    for (let l = 0; l < levels; l++) {
      const y = 0.3 + l * levelH;
      g.add(box(bays * bayW, 0.14, 0.1, beam, 0, y, -D / 2));
      g.add(box(bays * bayW, 0.14, 0.1, beam, 0, y, D / 2));
      for (let b = 0; b < bays; b++) {
        const cx = -bays * bayW / 2 + b * bayW + bayW / 2;
        const r = Math.random();
        if (r < 0.65) {
          const n = 1 + Math.floor(Math.random() * 4);
          for (let k = 0; k < n; k++) {
            const fp = Props.flatpack(2.4, 0.3, 1.0);
            fp.position.set(cx + (Math.random() - 0.5) * 0.2, y + 0.07 + k * 0.31, 0);
            fp.rotation.y = (Math.random() - 0.5) * 0.06;
            g.add(fp);
          }
        } else if (r < 0.85) {
          const bag = Props.fraktaBag(Math.random() < 0.7 ? 'blue' : 'yellow');
          bag.position.set(cx, y + 0.07, 0);
          g.add(bag);
        }
      }
    }
    return g;
  };

  Props.aisleSign = function (num) {
    const g = new T3.Group();
    g.add(box(0.15, 7.0, 0.15, mat(0x555555), 0, 3.5, 0));
    const t = textTex('aisle' + num, String(num), '#ffda1a', '#111111', 256, 256);
    const face = new T3.MeshStandardMaterial({ map: t, roughness: 0.6 });
    const y = mat(0xffda1a);
    addAt(g, mesh(new T3.BoxGeometry(1.6, 1.6, 0.15), [y, y, y, y, face, face]), 0, 7.3, 0);
    return g;
  };

  Props.allenKey = function () {
    const g = new T3.Group();
    const steel = mat(0xb9c0c8, { metalness: 0.85, roughness: 0.25 });
    const long = mesh(new T3.CylinderGeometry(0.5, 0.5, 12, 6), steel);
    long.position.y = 6; g.add(long);
    const short = mesh(new T3.CylinderGeometry(0.5, 0.5, 4, 6), steel);
    short.rotation.z = Math.PI / 2; short.position.set(1.6, 12.2, 0); g.add(short);
    const elbow = mesh(new T3.SphereGeometry(0.55, 6, 6), steel); elbow.position.y = 12.1; g.add(elbow);
    g.rotation.z = 0.25;
    return g;
  };

  Props.storeFront = function () {
    const g = new T3.Group();
    const blue = mat(BLUE, { roughness: 0.6 });
    g.add(box(90, 18, 30, blue, 0, 9, 0));
    g.add(box(90.2, 2.2, 30.2, mat(YELLOW), 0, 15, 0));
    const logo = new T3.Mesh(new T3.PlaneGeometry(20, 10), new T3.MeshBasicMaterial({ map: logoTex() }));
    logo.position.set(0, 11, 15.15); g.add(logo);
    const glass = mat(0x9fc6e6, { roughness: 0.1, metalness: 0.4 });
    g.add(box(14, 6, 0.2, glass, -22, 3, 15.05, false));
    g.add(box(14, 6, 0.2, glass, 22, 3, 15.05, false));
    return g;
  };

  Props.tree = function () {
    const g = new T3.Group();
    const trunk = mesh(new T3.CylinderGeometry(0.25, 0.35, 2.4, 8), mat(0x6b4a2b)); trunk.position.y = 1.2; g.add(trunk);
    const crown = mesh(new T3.IcosahedronGeometry(1.9, 0), mat(0x3f8f3f, { flatShading: true }));
    crown.position.y = 3.6; crown.scale.y = 1.2; g.add(crown);
    return g;
  };

  // Tall, colourful low-poly tree for the horizon (20-45 units high).
  const FAR_TREE_COLORS = [0xff4f9a, 0xff8a1f, 0xffd21f, 0x2ec4b6, 0x8a5cf6, 0xe63946, 0x7bd23a, 0x3a86ff];
  Props.farTree = function () {
    const g = new T3.Group();
    const H = 20 + Math.random() * 25;
    const leaf = mat(FAR_TREE_COLORS[Math.floor(Math.random() * FAR_TREE_COLORS.length)], { flatShading: true, roughness: 0.9 });
    const bark = mat(0x5a3d2b, { flatShading: true, roughness: 1 });
    const add = (geo, m, y) => { const o = mesh(geo, m, false); o.position.y = y; g.add(o); return o; };
    const kind = Math.random();
    if (kind < 0.4) {
      // stacked-cone pine
      add(new T3.CylinderGeometry(0.5, 0.8, H * 0.3, 5), bark, H * 0.15);
      const tiers = 3;
      for (let k = 0; k < tiers; k++) {
        const r = H * (0.26 - k * 0.06), h = H * 0.38;
        add(new T3.ConeGeometry(r, h, 6), leaf, H * 0.22 + k * H * 0.22 + h / 2).rotation.y = k * 0.5;
      }
    } else if (kind < 0.75) {
      // lollipop
      add(new T3.CylinderGeometry(0.45, 0.7, H * 0.55, 5), bark, H * 0.275);
      const crown = add(new T3.IcosahedronGeometry(H * 0.2, 0), leaf, H * 0.72);
      crown.scale.y = 1.4;
      crown.rotation.y = Math.random() * Math.PI;
    } else {
      // slim cypress
      add(new T3.CylinderGeometry(0.4, 0.6, H * 0.2, 5), bark, H * 0.1);
      const crown = add(new T3.OctahedronGeometry(H * 0.13, 0), leaf, H * 0.58);
      crown.scale.y = 3.1;
    }
    return g;
  };

  Props.priceTag = function (name, price) {
    const g = new T3.Group();
    g.add(box(0.2, 4.5, 0.2, mat(0x444444), 0, 2.25, 0));
    const t = canvasTex('tag' + name + price, 512, 384, (c, w, h) => {
      c.fillStyle = '#ffda1a'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#111'; c.font = 'bold 70px Verdana, sans-serif'; c.fillText(name, 30, 100);
      c.font = '28px Verdana, sans-serif'; c.fillText('Time trial, fast', 30, 150);
      c.font = 'bold 150px Verdana, sans-serif'; c.fillText(price, 30, 320);
      c.fillStyle = '#0058a3'; c.fillRect(0, h - 20, w, 20);
    });
    const face = new T3.MeshStandardMaterial({ map: t, roughness: 0.6 });
    const y = mat(YELLOW);
    addAt(g, mesh(new T3.BoxGeometry(4, 3, 0.15), [y, y, y, y, face, face]), 0, 5.5, 0);
    return g;
  };

  Props.hotDogStand = function () {
    const g = new T3.Group();
    g.add(box(6, 2.4, 3, mat(0xf3f1ec), 0, 1.2, 0));
    g.add(box(6.4, 0.3, 3.4, mat(BLUE), 0, 2.55, 0));
    const awning = textTex('bistro', 'BISTRO', '#0058a3', '#ffda1a', 512, 128);
    const face = new T3.MeshStandardMaterial({ map: awning });
    const b = mat(BLUE);
    addAt(g, mesh(new T3.BoxGeometry(6.4, 1.2, 0.2), [b, b, b, b, face, face]), 0, 3.4, 1.6);
    const dog = Props.hotDog(); dog.scale.setScalar(1.4); dog.position.set(0, 4.1, 0); g.add(dog);
    return g;
  };

  // ---------- cars ----------
  Props.SKINS = [
    { id: 'frakta', name: 'STADSBIL', desc: 'Yellow flat-pack city pod.', unlock: 0 },
    { id: 'korv', name: 'KORV', desc: 'Hot dog, extra mustard.', unlock: 3 },
    { id: 'flatpack', name: 'PLATTPAKET', desc: 'Some assembly required.', unlock: 6 },
    { id: 'guld', name: 'GULD STADSBIL', desc: 'Earn gold everywhere.', unlock: 9 },
  ];

  // Box whose top face is scaled by (topX, topZ): gives the pod its trapezoid profile.
  function taperedBox(w, h, d, topX, topZ, material) {
    const geo = new T3.BoxGeometry(w, h, d);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0) { pos.setX(i, pos.getX(i) * topX); pos.setZ(i, pos.getZ(i) * topZ); }
    }
    geo.computeVertexNormals();
    return mesh(geo, material);
  }

  // Thin bar between two points.
  function strut(a, b, thick, material) {
    const dir = new T3.Vector3().subVectors(b, a);
    const m = mesh(new T3.BoxGeometry(thick, dir.length(), thick), material);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), dir.normalize());
    return m;
  }

  function addWheels(root, spots, radius, width, build) {
    const wheels = [], pivots = [];
    for (const [x, z] of spots) {
      const pivot = new T3.Group();
      pivot.position.set(x, radius, z);
      const spin = new T3.Group();
      build(spin, Math.sign(x));
      pivot.add(spin); root.add(pivot);
      wheels.push(spin); pivots.push(pivot);
    }
    return { wheels, pivots };
  }

  // White disc wheel with a black rounded-cross hub and a yellow centre, like the reference.
  function podWheel(spin, side, R, W, accent) {
    const tyre = mesh(new T3.CylinderGeometry(R, R, W, 28), mat(0x1c1c1c, { roughness: 0.9 }));
    tyre.rotation.z = Math.PI / 2; spin.add(tyre);
    const face = side * (W / 2 + 0.006);
    const disc = mesh(new T3.CylinderGeometry(R * 0.86, R * 0.86, 0.02, 28), mat(0xf4f4f2, { roughness: 0.35 }), false);
    disc.rotation.z = Math.PI / 2; disc.position.x = face; spin.add(disc);
    const black = mat(0x151515, { roughness: 0.5 });
    const armL = R * 1.15, armW = R * 0.42;
    for (const rot of [0, Math.PI / 2]) {
      const arm = mesh(new T3.BoxGeometry(0.03, armL, armW), black, false);
      arm.rotation.x = rot; arm.position.x = face + side * 0.01; spin.add(arm);
      for (const s of [-1, 1]) {
        // rounded ends of each cross arm
        const cap = mesh(new T3.CylinderGeometry(armW / 2, armW / 2, 0.03, 14), black, false);
        cap.rotation.z = Math.PI / 2;
        cap.position.set(face + side * 0.01, rot ? 0 : s * armL / 2, rot ? s * armL / 2 : 0);
        spin.add(cap);
      }
    }
    const centre = mesh(new T3.CylinderGeometry(R * 0.26, R * 0.26, 0.035, 18), black, false);
    centre.rotation.z = Math.PI / 2; centre.position.x = face + side * 0.015; spin.add(centre);
    const diamond = mesh(new T3.BoxGeometry(0.04, R * 0.2, R * 0.2), mat(accent, { roughness: 0.4 }), false);
    diamond.rotation.x = Math.PI / 4; diamond.position.x = face + side * 0.025; spin.add(diamond);
  }

  function buildPod(gold) {
    const root = new T3.Group();
    const body = new T3.Group();
    root.add(body);
    const R = 0.52, W = 0.34;
    const shell = gold ? mat(0xd4a017, { metalness: 0.85, roughness: 0.3 }) : mat(0xf6c700, { roughness: 0.45 });
    const black = mat(0x16181c, { roughness: 0.5 });
    const { wheels, pivots } = addWheels(root, [[-0.96, 1.28], [0.96, 1.28], [-0.96, -1.28], [0.96, -1.28]], R, W,
      (spin, side) => podWheel(spin, side, R, W, gold ? BLUE : 0xf6c700));

    // lower yellow tub, slightly tucked in at the bottom
    const tubH = 0.78, tubY0 = 0.26;
    const tub = taperedBox(1.86, tubH, 3.6, 1, 1, shell);
    const tp = tub.geometry.attributes.position;
    for (let i = 0; i < tp.count; i++) if (tp.getY(i) < 0) { tp.setX(i, tp.getX(i) * 0.94); tp.setZ(i, tp.getZ(i) * 0.95); }
    tub.geometry.computeVertexNormals();
    tub.position.y = tubY0 + tubH / 2; body.add(tub);
    body.add(box(1.76, 0.08, 3.4, black, 0, tubY0 + 0.02, 0, false));

    // door seams and side lights
    const beltY = tubY0 + tubH;
    for (const x of [-0.935, 0.935]) {
      for (const z of [-0.52, 0.52]) body.add(box(0.01, tubH * 0.85, 0.025, black, x, tubY0 + tubH * 0.48, z, false));
    }
    const lamp = new T3.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 1.2 });
    const tail = new T3.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff0000, emissiveIntensity: 0.8 });
    for (const x of [-0.62, 0.62]) {
      body.add(box(0.36, 0.06, 0.04, lamp, x, beltY - 0.1, 1.8, false));
      body.add(box(0.36, 0.06, 0.04, tail, x, beltY - 0.1, -1.8, false));
    }

    // tinted glass cabin with a trapezoid profile
    const cabH = 1.0, topX = 0.84, topZ = 0.6;
    const glass = new T3.MeshStandardMaterial({ color: 0x0f141a, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.8 });
    const cabin = taperedBox(1.8, cabH, 3.5, topX, topZ, glass);
    cabin.position.y = beltY + cabH / 2; cabin.castShadow = true; body.add(cabin);

    // frame: yellow sloped pillars front and rear, black roof and middle pillar
    const hx = 0.9, hz = 1.75, topY = beltY + cabH;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      body.add(strut(new T3.Vector3(sx * hx, beltY, sz * hz), new T3.Vector3(sx * hx * topX, topY, sz * hz * topZ), 0.12, shell));
    }
    const roof = taperedBox(1.8 * topX + 0.06, 0.09, 3.5 * topZ + 0.06, 0.97, 0.95, black);
    roof.position.y = topY + 0.04; body.add(roof);
    for (const sx of [-1, 1]) {
      body.add(strut(new T3.Vector3(sx * hx, beltY, 0), new T3.Vector3(sx * hx * topX, topY, 0), 0.07, black));
      body.add(box(0.05, 0.05, 3.5, black, sx * hx, beltY + 0.02, 0, false));
    }
    for (const z of [-0.6, 0.6]) body.add(box(0.12, 0.08, 0.16, black, 0.55, topY + 0.12, z, false));

    // interior: blue FRAKTA box seat, red belt, steering wheel and driver
    const seat = mesh(new T3.BoxGeometry(0.9, 0.5, 0.75), texMat('bagblue', () => weaveTex('#0058a3', '#6aa7e0')));
    seat.position.set(0, beltY + 0.05, -0.35); body.add(seat);
    body.add(box(0.12, 0.9, 0.04, mat(0xc8102e), 0.25, beltY + 0.55, -0.72, false));
    const wheel = mesh(new T3.TorusGeometry(0.2, 0.035, 8, 20), mat(0x2a2d33, { roughness: 0.5 }), false);
    wheel.position.set(0, beltY + 0.45, 0.75); wheel.rotation.x = -0.5; body.add(wheel);
    const helmet = mesh(new T3.SphereGeometry(0.24, 16, 12), mat(0xffffff, { roughness: 0.3 }));
    helmet.position.set(0, beltY + 0.78, -0.3); body.add(helmet);
    const torso = mesh(new T3.CylinderGeometry(0.2, 0.26, 0.5, 12), mat(0xffffff, { roughness: 0.6 }));
    torso.position.set(0, beltY + 0.45, -0.32); body.add(torso);

    return { root, body, wheels, pivots, wheelRadius: R };
  }

  Props.buildCar = function (skin) {
    if (skin === 'frakta' || skin === 'guld') return buildPod(skin === 'guld');
    const root = new T3.Group();
    const body = new T3.Group();
    root.add(body);
    const dark = mat(0x2a2d33, { roughness: 0.6 });
    body.add(box(1.8, 0.22, 3.5, dark, 0, 0.42, 0));
    const tyre = mat(0x1a1a1a, { roughness: 0.9 });
    const hub = mat(YELLOW, { roughness: 0.4, metalness: 0.2 });
    const { wheels, pivots } = addWheels(root, [[-0.98, 1.2], [0.98, 1.2], [-0.98, -1.25], [0.98, -1.25]], 0.42, 0.36, (spin) => {
      const t = mesh(new T3.CylinderGeometry(0.42, 0.42, 0.36, 18), tyre);
      t.rotation.z = Math.PI / 2; spin.add(t);
      const h = mesh(new T3.CylinderGeometry(0.22, 0.22, 0.38, 6), hub);
      h.rotation.z = Math.PI / 2; spin.add(h);
    });

    if (skin === 'korv') {
      const bunM = mat(0xe0a95f, { roughness: 0.85 });
      for (const x of [-0.42, 0.42]) {
        const bun = mesh(new T3.CapsuleGeometry(0.55, 2.4, 6, 14), bunM);
        bun.rotation.x = Math.PI / 2; bun.scale.set(0.85, 1, 0.8);
        bun.position.set(x, 0.95, 0); body.add(bun);
      }
      const s = mesh(new T3.CapsuleGeometry(0.4, 3.1, 6, 14), mat(0xb0472c, { roughness: 0.4 }));
      s.rotation.x = Math.PI / 2; s.position.y = 1.32; body.add(s);
      body.add(zigzagTube(3.0, 0.25, 1.74, 0.08, 0xffcc00, 14, 'z'));
      body.add(zigzagTube(2.4, 0.18, 1.77, 0.06, 0xc8102e, 10, 'z'));
    } else {
      const side = new T3.MeshStandardMaterial({ map: cardboardTex('SNABB'), roughness: 0.95 });
      const plain = mat(0xc9a26a, { roughness: 0.95 });
      const b = mesh(new T3.BoxGeometry(1.8, 0.95, 3.2), [side, side, plain, plain, plain, plain]);
      b.position.y = 1.0; body.add(b);
      body.add(box(1.82, 0.2, 0.3, mat(0xe9dcc0, { roughness: 0.5 }), 0, 1.4, 0));
      const steel = mat(0xb9c0c8, { metalness: 0.85, roughness: 0.25 });
      for (const x of [-0.7, 0.7]) {
        const post = mesh(new T3.CylinderGeometry(0.07, 0.07, 0.7, 6), steel);
        post.position.set(x, 1.75, -1.4); body.add(post);
      }
      const wing = mesh(new T3.CylinderGeometry(0.09, 0.09, 1.9, 6), steel);
      wing.rotation.z = Math.PI / 2; wing.position.set(0, 2.1, -1.4); body.add(wing);
    }
    body.add(box(1.7, 0.3, 0.25, mat(YELLOW), 0, 0.6, 1.8));
    const tail = new T3.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff0000, emissiveIntensity: 0.6 });
    body.add(box(0.35, 0.15, 0.06, tail, -0.6, 0.65, -1.78, false));
    body.add(box(0.35, 0.15, 0.06, tail, 0.6, 0.65, -1.78, false));
    return { root, body, wheels, pivots, wheelRadius: 0.42 };
  };

  Props.makeGhost = function (car) {
    car.root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false; o.receiveShadow = false;
        o.material = new T3.MeshBasicMaterial({ color: 0x9fd3ff, transparent: true, opacity: 0.32, depthWrite: false });
      }
    });
    return car;
  };

  root.Props = Props;
})(window);
