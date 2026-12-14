// ループ・入力・夕方の風
(function () {
  const G = window.G;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const bg = document.createElement('canvas'), bgc = bg.getContext('2d');
  const sky = document.createElement('canvas'), skyc = sky.getContext('2d');
  const FAST = /fast/.test(location.search);
  let W = 0, H = 0, dpr = 1, L = null, skyBox = null, cloudSpr = null;
  let T = 0, last = 0;

  const ev = {
    windAt: FAST ? 6 : 45, wind: null, windSign: 1,
    nextBreeze: 14 + Math.random() * 5, breeze: null,
    nextBird: 22 + Math.random() * 10,
    nextFall: 1, nextMask: 3,
    lastInput: -99
  };
  G.ev = ev;
  const birds = [], clouds = [];
  // 重い端末では解像度を少し下げてなめらかさを優先する
  const adapt = { scale: 1, n: 0, sum: 0, tries: 0 };

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2) * adapt.scale;
    if (W * H * dpr * dpr > 4.3e6) dpr = Math.sqrt(4.3e6 / (W * H));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    bg.width = cv.width; bg.height = cv.height;
    L = G.L = G.layout(W, H);
    bgc.setTransform(dpr, 0, 0, dpr, 0, 0);
    G.drawBackground(bgc, L);
    // 空
    const q = [L.winPt(0, 0), L.winPt(1, 0), L.winPt(1, 1), L.winPt(0, 1)];
    const bx = Math.min(...q.map(p => p[0])) - 4, by = Math.min(...q.map(p => p[1])) - 4;
    const bw = Math.max(...q.map(p => p[0])) + 4 - bx, bh = Math.max(...q.map(p => p[1])) + 4 - by;
    skyBox = { bx, by, bw, bh };
    sky.width = Math.ceil(bw * dpr); sky.height = Math.ceil(bh * dpr);
    skyc.setTransform(dpr, 0, 0, dpr, -bx * dpr, -by * dpr);
    G.drawSkyStatic(skyc, L, bx, by, bw, bh);
    cloudSpr = G.makeCloudSprite(160, 60);
    if (!clouds.length) for (let i = 0; i < 4; i++) clouds.push({ u: Math.random(), v: 0.08 + 0.4 * Math.random(), s: 0.6 + Math.random() * 0.7, sp: 0.004 + Math.random() * 0.004 });
    const first = G.initHaze(L, Math.min(dpr, 1.5));
    G.initStrata(L);
    G.makeObjects(L);
    G.initLight(L);
    if (first) drawInitialChalk();
  }

  // 放課後の黒板に残っているお絵かき
  function drawInitialChalk() {
    const b = L.board, bw = W - b.x0, bh = b.y1 - b.y0, U = L.U;
    const P = (u, v) => [b.x0 + u * bw, b.y0 + v * bh];
    const line = (pts, col, w, s) => { for (let i = 1; i < pts.length; i++) G.chalkLine(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], col, w * U, s); };
    const arc = (cx, cy, rx, ry, a0, a1, n) => { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + Math.cos(a) * rx + (Math.random() - 0.5) * 1.5 * U, cy + Math.sin(a) * ry + (Math.random() - 0.5) * 1.5 * U]); } return o; };
    // 消しあと（うすい白いもや）
    const hz = G.haze;
    for (let k = 0; k < 9; k++) {
      const c0 = P(Math.random(), 0.15 + Math.random() * 0.7), r = (70 + Math.random() * 120) * U, a0 = Math.random() * 6;
      for (let i = 0; i < 40; i++) {
        const a = a0 + i * 0.05;
        G.hazeStamp(c0[0] + Math.cos(a) * r, c0[1] + Math.sin(a) * r * 0.5, 0, 14 * U, 0.03);
      }
    }
    // にじ
    const rc = P(0.3, 0.78);
    [1, 3, 2, 0].forEach((col, k) => line(arc(rc[0], rc[1], (150 - k * 16) * U, (120 - k * 15) * U, Math.PI * 1.08, Math.PI * 1.92, 40), col, 9, 0.75));
    // たいよう
    const sc = P(0.08, 0.2);
    line(arc(sc[0], sc[1], 34 * U, 34 * U, 0, Math.PI * 2, 28), 3, 6, 0.8);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; line([[sc[0] + Math.cos(a) * 46 * U, sc[1] + Math.sin(a) * 46 * U], [sc[0] + Math.cos(a) * 64 * U, sc[1] + Math.sin(a) * 64 * U]], 3, 5, 0.8); }
    // チューリップ
    [[0.6, 0.62, 1], [0.7, 0.66, 3], [0.8, 0.6, 1]].forEach(([u, v, col]) => {
      const p = P(u, v);
      line([[p[0], p[1]], [p[0] + 3 * U, p[1] + 110 * U]], 0, 5, 0.6);
      line([[p[0] - 26 * U, p[1] - 44 * U], [p[0] - 24 * U, p[1] - 6 * U], [p[0] - 12 * U, p[1] + 4 * U], [p[0] + 12 * U, p[1] + 4 * U], [p[0] + 26 * U, p[1] - 6 * U], [p[0] + 26 * U, p[1] - 44 * U], [p[0] + 12 * U, p[1] - 26 * U], [p[0], p[1] - 46 * U], [p[0] - 12 * U, p[1] - 26 * U], [p[0] - 26 * U, p[1] - 44 * U]], col, 6, 0.85);
      line([[p[0] + 2 * U, p[1] + 70 * U], [p[0] + 26 * U, p[1] + 50 * U], [p[0] + 6 * U, p[1] + 84 * U]], 2, 5, 0.6);
    });
    // ほし
    [[0.45, 0.16], [0.53, 0.28], [0.9, 0.18], [0.22, 0.4]].forEach(([u, v], k) => {
      const p = P(u, v), r = (16 + k * 3) * U, pts = [];
      for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 4 / 5; pts.push([p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r]); }
      line(pts, k % 2 ? 0 : 3, 4, 0.8);
    });
  }

  // ---------- 入力 ----------
  const pointers = new Map();
  function findObject(x, y) {
    let best = null, bd = 1e9;
    for (const o of G.objs) {
      if (o.held) continue;
      const dx = Math.max(0, Math.abs(x - o.x) - o.len / 2), dy = Math.max(0, Math.abs(y - (o.y + o.yo)) - o.th / 2);
      const d = Math.hypot(dx, dy * 0.7);
      if (d < bd) { bd = d; best = o; }
    }
    return { o: best, d: bd };
  }

  function onDown(e) {
    e.preventDefault();
    Snd.unlock();
    const x = e.clientX, y = e.clientY, U = L.U;
    ev.lastInput = T;
    const f = findObject(x, y);
    const p = { x, y, sx: x, sy: y, vx: 0, vy: 0, lt: performance.now(), mode: 'none', obj: null, cand: null, dist: 0, sign: 1, stir: null };
    if (f.o && f.d < 0.075 * W) {
      G.tapObject(f.o);
      if (f.d < 0.035 * W) p.cand = f.o;
    } else {
      // 黒板や壁をトン：そこから粉がふわっと
      const onBoard = x > L.board.x0 && y > L.board.y0 && y < L.board.y1;
      G.puff(x, y, onBoard ? [0, 0, 0, 1, 2, 3] : [0, 0, 1, 2, 3], 38, 150, 0, -1, 1.5);
      Snd.tap(); Snd.puff(0.6);
    }
    p.stir = { x, y, vx: 0, vy: 0, r: 0.08 * W };
    G.stirs.push(p.stir);
    pointers.set(e.pointerId, p);
    try { cv.setPointerCapture(e.pointerId); } catch (_) { }
  }

  function heldPose(o, x, y) {
    if (o.type === 'eraser') { o.x = x; o.y = y - 0.012 * H; o.rot = o.rot0 + Math.max(-0.3, Math.min(0.3, o.vxs || 0)); }
    else { o.rot = -0.75; o.x = x + Math.cos(o.rot) * o.len / 2; o.y = y + Math.sin(o.rot) * o.len / 2; }
    o.yo = 0;
  }

  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const now = performance.now();
    const x = e.clientX, y = e.clientY, U = L.U;
    const dt = Math.max(8, now - p.lt) / 1000;
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
    p.vx = p.vx * 0.5 + (dx / dt) * 0.5; p.vy = p.vy * 0.5 + (dy / dt) * 0.5;
    p.lt = now;
    ev.lastInput = T;
    if (p.mode === 'none' && Math.hypot(x - p.sx, y - p.sy) > 14 * U) {
      if (p.cand && !p.cand.held) { p.mode = 'hold'; p.obj = p.cand; p.obj.held = p; p.obj.fall = false; p.obj.hop = 0; }
      else p.mode = 'stir';
    }
    const onBoard = x > L.board.x0 && y > L.board.y0 && y < L.board.y1;
    if (p.mode === 'hold') {
      const o = p.obj;
      o.vxs = (o.vxs || 0) * 0.8 + dx * 0.004;
      const ox = o.x, oy = o.y;
      heldPose(o, x, y);
      if (o.type === 'chalk') {
        if (onBoard && p.x > L.board.x0 && p.y > L.board.y0 && p.y < L.board.y1) {
          G.chalkLine(p.x, p.y, x, y, o.col, 5 * U, 0.85);
          Snd.scratch(Math.min(1, d / (12 * U)));
          if (Math.random() < d / (60 * U)) G.spawn(x, y, (Math.random() - 0.5) * 20 * U, 10 * U, o.col, 1, (1.2 + Math.random()) * U, 6, 0.8, 2, 16 * U);
        }
      } else if (onBoard) {
        const n = Math.max(1, Math.ceil(d / (6 * U)));
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          G.eraseAt(ox + (o.x - ox) * t, oy + (o.y - oy) * t + o.th * 0.25, o.len * 0.95, o.th * 0.8, o.rot);
        }
        const m = Math.min(6, Math.ceil(d / (8 * U)));
        for (let k = 0; k < m; k++) {
          const cx = o.x + (Math.random() - 0.5) * o.len, cy = o.y + o.th * 0.5;
          G.spawn(cx, cy, (Math.random() - 0.5) * 30 * U + dx * 2, 20 * U, G.pickCol([0, 0, 0, 1, 2, 3]), Math.random() < 0.25 ? 2 : 1,
            Math.random() < 0.25 ? 9 * U : (1.3 + Math.random() * 1.8) * U, 7, Math.random() < 0.25 ? 0.08 : 0.7, 2, 14 * U);
        }
        Snd.stir(Math.min(1, Math.hypot(p.vx, p.vy) / (1800 * U)) * 0.6);
      }
    }
    if (p.mode === 'stir' || (p.mode === 'hold' && p.obj.type === 'eraser')) {
      p.stir.x = x; p.stir.y = y; p.stir.vx = p.vx * 0.9; p.stir.vy = p.vy * 0.9; p.stir.t = now;
    }
    if (p.mode === 'stir') {
      const sp = Math.hypot(p.vx, p.vy);
      Snd.stir(Math.min(1, sp / (2200 * U)));
      // 指のうしろに小さな渦が左右交互にできる
      p.dist += d;
      const step = 0.032 * W;
      if (p.dist > step && sp > 60 * U) {
        p.dist = 0; p.sign = -p.sign;
        const nx = -p.vy / sp, ny = p.vx / sp, off = 0.018 * W * p.sign;
        G.addVortex(x - p.vx / sp * 0.02 * W + nx * off, y - p.vy / sp * 0.02 * W + ny * off,
          p.sign * Math.min(300 * U, 40 * U + sp * 0.22), 0.042 * W, 2.6);
      }
      // かき混ぜると少し粉が立つ
      const m = Math.min(3, d / (14 * U));
      for (let k = 0; k < m; k++) {
        if (Math.random() < 0.6) G.spawn(x + (Math.random() - 0.5) * 30 * U, y + (Math.random() - 0.5) * 30 * U, p.vx * 0.3, p.vy * 0.3, G.pickCol([0, 0, 1, 2, 3]), 1, (1.2 + Math.random() * 1.8) * U, 8 + Math.random() * 6, 0.6, 2.2, (6 + Math.random() * 12) * U);
        else G.spawn(x, y, p.vx * 0.2, p.vy * 0.2, G.pickCol([0, 1, 2, 3]), 2, (10 + Math.random() * 10) * U, 5, 0.06, 1.6, 2 * U);
      }
    }
    p.x = x; p.y = y;
  }

  function onUp(e) {
    const p = pointers.get(e.pointerId);
    Snd.unlock();
    if (!p) return;
    e.preventDefault();
    if (p.mode === 'hold') {
      const o = p.obj; o.held = null; o.fall = true; o.vy = 0;
      o.tx = Math.max(L.tray.x0 + o.len / 2 + 4, Math.min(W - o.len / 2 - 4, o.x));
      o.rot0 = o.type === 'eraser' ? -0.02 : (Math.random() - 0.5) * 0.2;
    }
    const k = G.stirs.indexOf(p.stir); if (k >= 0) G.stirs.splice(k, 1);
    pointers.delete(e.pointerId);
    if (!pointers.size) Snd.stir(0);
  }

  cv.addEventListener('pointerdown', onDown, { passive: false });
  cv.addEventListener('pointermove', onMove, { passive: false });
  cv.addEventListener('pointerup', onUp, { passive: false });
  cv.addEventListener('pointercancel', onUp, { passive: false });
  document.addEventListener('touchstart', () => Snd.unlock(), { passive: true });
  document.addEventListener('touchend', () => Snd.unlock(), { passive: true });
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('resize', () => { clearTimeout(resize.t); resize.t = setTimeout(resize, 120); });

  // ---------- 時間で起こること ----------
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

  function startWind() {
    ev.wind = { t: 0, lifted: false, vortex: null, filled: false, sign: ev.windSign };
    ev.windSign = -ev.windSign;
  }

  function updateWind(dt) {
    const w = ev.wind, U = L.U, cu = G.curtain;
    w.t += dt;
    const t = w.t;
    // 風が強まり、カーテンがふくらむ
    if (t < 2.5) { G.wind = ease(t / 2.5) * 1.0; cu.target = 0.25 + 0.9 * ease(t / 1.8); cu.flut = ease(t / 2); }
    else if (t < 9) { G.wind = 1.0 - 0.8 * ease((t - 2.5) / 3); cu.target = 0.95 - 0.15 * Math.sin(t * 1.3); cu.flut = 1; }
    else if (t < 14) { G.wind = 0.2 * (1 - ease((t - 9) / 5)); cu.target = 0.8 * (1 - ease((t - 9) / 4)) + 0.04; cu.flut = 1 - ease((t - 9) / 5); }
    else { G.wind = 0; cu.target = 0.03; cu.flut = 0; }
    G.windTurb = Math.min(0.6, G.wind);
    // 粉受けと黒板の粉が一斉に舞い上がる
    if (!w.lifted && t > 1.2) {
      w.lifted = true;
      G.liftGrains(L.tray.x0 + (W - L.tray.x0) * 0.45, (W - L.tray.x0) * 0.5, 220, 230, 0.7);
      const b = L.board;
      for (let k = 0; k < 220; k++) {
        const x = b.x0 + Math.random() * (W - b.x0), y = b.y0 + Math.random() * (b.y1 - b.y0);
        const col = G.pickCol([0, 0, 0, 1, 2, 3]);
        if (Math.random() < 0.15) G.spawn(x, y, 60 * U, -20 * U, col, 2, (16 + Math.random() * 18) * U, 8 + Math.random() * 6, 0.035, 1.4, 2 * U);
        else G.spawn(x, y, 80 * U, -30 * U, col, 1, (1.3 + Math.random() * 2.4) * U, 10 + Math.random() * 8, 0.6 + Math.random() * 0.35, 2, (6 + Math.random() * 14) * U);
      }
      const h = G.haze; h.c.globalCompositeOperation = 'destination-out'; h.c.globalAlpha = 0.07;
      h.c.fillRect(0, 0, h.cv.width, h.cv.height); h.c.globalCompositeOperation = 'source-over'; h.c.globalAlpha = 1;
    }
    // 大きな渦
    if (!w.vortex && t > 1.8) {
      w.vortex = G.addVortex(W * 0.6, H * 0.38, 0, H * 0.18, 99, { big: true, inward: 0.09, lift: 0.0 });
      w.vortex.cur = 0;
    }
    const v = w.vortex;
    if (v) {
      const S = 330 * U * w.sign;
      if (t < 4.5) v.cur = S * ease((t - 1.8) / 2.7);
      else if (t < 10) v.cur = S;
      else v.cur = S * (1 - ease((t - 10) / 6));
      v.r = H * (0.18 + 0.05 * ease((t - 9) / 6));
      v.x = W * (0.6 + 0.04 * Math.sin(t * 0.5)); v.y = H * (0.38 + 0.03 * Math.cos(t * 0.6));
      // 渦の中に色の粉が集まる
      if (t > 2 && t < 8) {
        for (let k = 0; k < 4; k++) {
          const a = Math.random() * Math.PI * 2, r = v.r * (0.4 + Math.random() * 1.2);
          G.spawn(v.x + Math.cos(a) * r, v.y + Math.sin(a) * r * 0.9, 0, 0, G.pickCol([0, 0, 1, 2, 3]), Math.random() < 0.1 ? 2 : 1,
            Math.random() < 0.1 ? (16 + Math.random() * 18) * U : (1.3 + Math.random() * 2.4) * U, 9 + Math.random() * 7, Math.random() < 0.1 ? 0.035 : 0.65, 2.2, (5 + Math.random() * 10) * U);
        }
      }
    }
    // しずまるときに黒板に渦のあとが残る
    G.stickMul = (t > 9 && t < 17) ? 5 : 1;
    Snd.wind(Math.min(1, G.wind * 0.9 + (v ? Math.abs(v.cur) / (330 * U) * 0.35 : 0)));
    if (t > 19) {
      const k = G.vortices.indexOf(v); if (k >= 0) G.vortices.splice(k, 1);
      ev.wind = null; G.wind = 0; G.stickMul = 1; Snd.wind(0);
      ev.windAt = T + 70 + Math.random() * 20;
      ev.nextBreeze = Math.max(ev.nextBreeze, T + 10);
    }
  }

  function updateBreeze(dt) {
    const b = ev.breeze, cu = G.curtain;
    b.t += dt;
    const s = Math.sin(Math.min(1, b.t / 5) * Math.PI);
    G.wind = 0.13 * s * b.amp; G.windTurb = 0.3 * s;
    cu.target = 0.03 + 0.2 * s * b.amp; cu.flut = 0.25 * s;
    Snd.wind(0.18 * s * b.amp);
    if (!b.lifted && b.t > 1.2) { b.lifted = true; G.liftGrains(L.tray.x0 + 0.12 * W, 0.1 * W, 14, 110, 0.5); }
    if (b.t > 5) { ev.breeze = null; G.wind = 0; cu.target = 0.03; cu.flut = 0; Snd.wind(0); }
  }

  function events(dt) {
    const U = L.U;
    if (!ev.wind && T >= ev.windAt) { ev.breeze = null; startWind(); }
    if (ev.wind) updateWind(dt);
    else {
      if (!ev.breeze && T >= ev.nextBreeze && T < ev.windAt - 8) { ev.breeze = { t: 0, amp: 0.7 + Math.random() * 0.5 }; ev.nextBreeze = T + 14 + Math.random() * 8; }
      if (ev.breeze) updateBreeze(dt);
      else if (T >= ev.nextBreeze) ev.nextBreeze = T + 6;
    }
    // 窓の外の小鳥
    if (T >= ev.nextBird) {
      ev.nextBird = T + 25 + Math.random() * 20;
      if (!ev.wind) {
        const n = 2 + (Math.random() * 2 | 0);
        for (let k = 0; k < n; k++) birds.push({ u: 1.15 + k * 0.12 + Math.random() * 0.05, v: 0.25 + Math.random() * 0.2 + k * 0.03, ph: Math.random() * 6 });
        Snd.chirp();
      }
    }
    // 黒板から粉がはらはら落ちる
    if (T >= ev.nextFall) {
      ev.nextFall = T + 0.5 + Math.random() * 0.9;
      const b = L.board;
      const x = b.x0 + Math.random() * (W - b.x0), y = b.y0 + (0.3 + 0.7 * Math.random()) * (b.y1 - b.y0);
      G.spawn(x, y, (Math.random() - 0.5) * 6 * U, 6 * U, G.pickCol([0, 0, 0, 1, 2, 3]), 1, (1.1 + Math.random() * 1.4) * U, 12, 0.6, 1.5, (16 + Math.random() * 14) * U);
    }
    // 空気中のほこり
    for (let k = 0; k < 3 && G.motes < 170; k++) G.spawnMote();
    // 日の傾きでゆっくり光が動く
    G.lightDrift = Math.sin(T / 80) * 0.025 * H;
    if (T >= ev.nextMask) { ev.nextMask = T + 2.5; G.buildLightMask(G.lightDrift); }
    // 手をはなした指の渦はおさまる
    const now = performance.now();
    for (const s of G.stirs) if (now - (s.t || 0) > 60) { s.vx *= 0.8; s.vy *= 0.8; }
  }

  // ---------- 描画 ----------
  function drawSky() {
    const { bx, by, bw, bh } = skyBox;
    ctx.drawImage(sky, bx, by, bw, bh);
    for (const c of clouds) {
      c.u -= c.sp * 0.016; if (c.u < -0.6) { c.u = 1.2; c.v = 0.08 + 0.4 * Math.random(); }
      ctx.globalAlpha = 0.9;
      ctx.drawImage(cloudSpr, bx + c.u * bw, by + c.v * bh, bw * 0.7 * c.s, bh * 0.1 * c.s);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(70,55,75,0.75)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    for (let k = birds.length - 1; k >= 0; k--) {
      const b = birds[k];
      b.u -= 0.0022; b.ph += 0.3;
      if (b.u < -0.2) { birds.splice(k, 1); continue; }
      const x = bx + b.u * bw, y = by + (b.v + 0.02 * Math.sin(b.u * 9)) * bh, s = 0.035 * bw, f = Math.sin(b.ph) * s * 0.6;
      ctx.beginPath(); ctx.moveTo(x - s, y - f); ctx.quadraticCurveTo(x - s * 0.4, y - f * 0.3, x, y); ctx.quadraticCurveTo(x + s * 0.4, y - f * 0.3, x + s, y - f); ctx.stroke();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    // 出来事の時計は実時間で進める（重い端末でも45秒前後で風が来る）
    const real = Math.min(0.25, Math.max(0.001, (now - (last || now)) / 1000));
    const dt = Math.min(1 / 30, real);
    last = now; T += real;
    if (adapt.tries < 2 && T > 2.5) {
      adapt.n++; adapt.sum += real;
      if (adapt.n >= 90) {
        if (adapt.sum / adapt.n > 0.021 && dpr > 1.05) { adapt.scale *= 0.75; adapt.tries++; resize(); }
        else adapt.tries = 9;
        adapt.n = 0; adapt.sum = 0;
      }
    }
    events(dt);
    G.updateCurtain(dt, T);
    G.updateDust(dt, T);
    G.updateObjects(dt);
    const cu = G.curtain;
    const occl = Math.max(0, Math.min(0.5, (cu.B - 0.25) * 0.45 + cu.flut * 0.08 * Math.sin(T * 6)));
    G.renderLight(T, occl);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSky();
    ctx.drawImage(bg, 0, 0, W, H);
    const b = L.board, h = G.haze;
    ctx.drawImage(h.cv, b.x0, b.y0, h.cv.width / h.s, h.cv.height / h.s);
    G.strata.draw(ctx);
    G.drawObjects(ctx, false);
    const lc = G.lightCv, pb = G.patchBox, bb = G.beamBox;
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(lc.patch, pb.sx, pb.sy, pb.sw, pb.sh, pb.sx * lc.sc, pb.sy * lc.sc, pb.sw * lc.sc, pb.sh * lc.sc);
    ctx.globalCompositeOperation = 'source-over';
    G.drawCurtain(ctx, T);
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(lc.beam, bb.sx, bb.sy, bb.sw, bb.sh, bb.sx * lc.sc, bb.sy * lc.sc, bb.sw * lc.sc, bb.sh * lc.sc);
    ctx.globalCompositeOperation = 'source-over';
    G.drawDust(ctx);
    G.drawObjects(ctx, true);
  }

  resize();
  // はじめから少し粉が舞っている
  for (let k = 0; k < 160; k++) G.spawnMote();
  for (let k = 0; k < 120; k++) {
    G.spawn(W * (0.3 + 0.6 * Math.random()), H * (0.2 + 0.5 * Math.random()), 0, 0, G.pickCol([0, 0, 0, 1, 2, 3]), 1,
      (1.2 + Math.random() * 2) * L.U, 4 + Math.random() * 10, 0.6, 1.5, (5 + Math.random() * 10) * L.U);
  }
  requestAnimationFrame(frame);
  window.__dbg = { G, ev, get T() { return T; } };
})();
