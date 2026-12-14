// チョークの粉：舞う粒・黒板の霞・粉受けの地層
(function () {
  const G = window.G;
  // 白・桃・水色・黄色
  const COLS = G.COLS = [[250, 248, 240], [247, 168, 190], [150, 208, 242], [250, 222, 108]];
  const MAX = 2600;
  const P = G.P = {
    n: 0,
    x: new Float32Array(MAX), y: new Float32Array(MAX), vx: new Float32Array(MAX), vy: new Float32Array(MAX),
    age: new Float32Array(MAX), life: new Float32Array(MAX), size: new Float32Array(MAX), a: new Float32Array(MAX),
    k: new Float32Array(MAX), vs: new Float32Array(MAX), col: new Uint8Array(MAX), kind: new Uint8Array(MAX)
  };
  G.vortices = [];
  G.stirs = [];
  G.wind = 0; G.windTurb = 0; G.stickMul = 1; G.motes = 0;
  G.lightAt = () => 0;

  // ---------- 粒のスプライト ----------
  function sprite(rgb, hard) {
    const s = 32, cv = document.createElement('canvas'); cv.width = cv.height = s;
    const c = cv.getContext('2d'), g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    const [r, gg, b] = rgb;
    if (hard) {
      g.addColorStop(0, `rgba(${r},${gg},${b},1)`);
      g.addColorStop(0.45, `rgba(${r},${gg},${b},0.85)`);
      g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    } else {
      for (let k = 0; k <= 8; k++) { const q = k / 8; g.addColorStop(q, `rgba(${r},${gg},${b},${Math.exp(-q * q * 4.5).toFixed(3)})`); }
    }
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    return cv;
  }
  G.spr = COLS.map(c => sprite(c, true));
  G.sprSoft = COLS.map(c => sprite(c, false));
  G.glow = sprite([255, 236, 196], false);

  // ---------- 生成 ----------
  G.spawn = function (x, y, vx, vy, col, kind, size, life, a, k, vs) {
    if (P.n >= MAX) return -1;
    // ふんわり雲は大きく・うすく（重なっても玉に見えないように）
    if (kind === 2) { size *= 1.5; a *= 0.6; }
    const i = P.n++;
    P.x[i] = x; P.y[i] = y; P.vx[i] = vx; P.vy[i] = vy; P.col[i] = col; P.kind[i] = kind;
    P.size[i] = size; P.life[i] = life; P.age[i] = 0; P.a[i] = a; P.k[i] = k; P.vs[i] = vs;
    if (kind === 0) G.motes++;
    return i;
  };
  function kill(i) {
    if (P.kind[i] === 0) G.motes--;
    const j = --P.n;
    if (i !== j) {
      P.x[i] = P.x[j]; P.y[i] = P.y[j]; P.vx[i] = P.vx[j]; P.vy[i] = P.vy[j]; P.col[i] = P.col[j]; P.kind[i] = P.kind[j];
      P.size[i] = P.size[j]; P.life[i] = P.life[j]; P.age[i] = P.age[j]; P.a[i] = P.a[j]; P.k[i] = P.k[j]; P.vs[i] = P.vs[j];
    }
  }

  function pickCol(cols) { return typeof cols === 'number' ? cols : cols[(Math.random() * cols.length) | 0]; }
  G.pickCol = pickCol;

  // ふわっと立つ粉。dir は上向きが基本。
  G.puff = function (x, y, cols, n, power, dirX, dirY, spread) {
    const U = G.L.U;
    dirX = dirX || 0; dirY = dirY === undefined ? -1 : dirY; spread = spread || 1.1;
    const base = Math.atan2(dirY, dirX);
    let clouds = Math.min(9, Math.round(n * 0.12));
    for (let k = 0; k < n; k++) {
      const ang = base + (Math.random() - 0.5) * 2 * spread * (0.4 + 0.6 * Math.random());
      const sp = power * U * (0.25 + 0.75 * Math.random());
      const col = pickCol(cols);
      const ox = (Math.random() - 0.5) * 14 * U, oy = (Math.random() - 0.5) * 8 * U;
      if (clouds > 0 && Math.random() < 0.25) {
        clouds--;
        // ふんわりした雲
        G.spawn(x + ox, y + oy, Math.cos(ang) * sp * 0.75, Math.sin(ang) * sp * 0.75, col, 2,
          (18 + Math.random() * 18) * U, 5 + Math.random() * 5, 0.035 + Math.random() * 0.03, 1.3, 2 * U);
      } else {
        G.spawn(x + ox, y + oy, Math.cos(ang) * sp, Math.sin(ang) * sp, col, 1,
          (1.3 + Math.random() * 2.6) * U, 7 + Math.random() * 7, 0.55 + Math.random() * 0.4, 1.5 + Math.random() * 0.8, (7 + Math.random() * 20) * U);
      }
    }
  };

  G.spawnMote = function () {
    const L = G.L, U = L.U;
    const r = Math.random();
    const col = r < 0.62 ? 0 : 1 + ((Math.random() * 3) | 0);
    G.spawn(L.W * (0.05 + 0.95 * Math.random()), L.H * (0.05 + 0.8 * Math.random()),
      (Math.random() - 0.5) * 8 * U, (Math.random() - 0.5) * 6 * U, col, 0,
      (0.9 + Math.random() * 1.6) * U, 12 + Math.random() * 16, 0.4 + Math.random() * 0.4, 0.9, 1.2 * U);
  };

  // ---------- 空気の流れ ----------
  let ax = 0, ay = 0;
  function air(x, y, t) {
    const L = G.L, U = L.U;
    ax = 7 * U * Math.sin(y * 0.006 / U + t * 0.23) + 4 * U * Math.sin(x * 0.0031 / U - t * 0.11 + 1.3);
    ay = 5 * U * Math.sin(x * 0.005 / U - t * 0.17) - 4 * U * G.lightAt(x, y);
    if (G.wind > 0.001) {
      const w = G.wind, fall = 0.18 + 0.82 * Math.exp(-x / (0.33 * L.W));
      ax += w * 210 * U * fall;
      ay += w * (14 * U * Math.sin(x * 0.01 / U + t * 2.1) - 10 * U) + G.windTurb * 60 * U * Math.sin(x * 0.013 / U - t * 3.3 + y * 0.009 / U);
    }
    const vs = G.vortices;
    for (let k = 0; k < vs.length; k++) {
      const v = vs[k];
      const dx = x - v.x, dy = y - v.y, d2 = dx * dx + dy * dy, r2 = v.r * v.r;
      if (d2 > 9 * r2 || d2 < 1) continue;
      const d = Math.sqrt(d2), f2 = d2 / r2;
      const vt = v.cur * Math.sqrt(f2) * Math.exp(1 - f2) / d;
      ax += -dy * vt - dx * vt * v.inward; ay += dx * vt - dy * vt * v.inward - (v.lift || 0) * vt * d;
    }
  }

  G.addVortex = function (x, y, s, r, life, opt) {
    if (G.vortices.length > 26) G.vortices.shift();
    const v = { x, y, s, r, life, age: 0, cur: 0, inward: 0.05, lift: 0, big: false };
    if (opt) Object.assign(v, opt);
    G.vortices.push(v);
    return v;
  };

  function updateVortices(dt) {
    const vs = G.vortices;
    for (let k = vs.length - 1; k >= 0; k--) {
      const v = vs[k];
      if (v.big) continue; // 大きな渦は main.js が動かす
      v.age += dt;
      const t = v.age / v.life;
      if (t >= 1) { vs.splice(k, 1); continue; }
      v.cur = v.s * Math.min(1, v.age * 6) * (1 - t) * (1 - t);
      v.r *= 1 + dt * 0.25; // ゆっくり広がる
    }
  }

  // ---------- 粒の更新 ----------
  G.updateDust = function (dt, t) {
    const L = G.L, U = L.U, b = L.board, tr = L.tray, st = G.strata;
    updateVortices(dt);
    const stirs = G.stirs;
    const stickBase = 0.035 * G.stickMul;
    let i = 0;
    while (i < P.n) {
      P.age[i] += dt;
      const kind = P.kind[i];
      let x = P.x[i], y = P.y[i];
      const onBoard = x > b.x0 && y > b.y0 && y < b.y1;
      if (P.age[i] > P.life[i]) {
        if (kind !== 0 && onBoard) G.hazeStamp(x, y, P.col[i], P.size[i], kind === 2 ? 0.05 : 0.22);
        kill(i); continue;
      }
      air(x, y, t);
      const rate = Math.min(1, P.k[i] * dt);
      let vx = P.vx[i], vy = P.vy[i];
      vx += (ax - vx) * rate + (Math.random() - 0.5) * 40 * U * dt;
      vy += (ay + P.vs[i] - vy) * rate + (Math.random() - 0.5) * 40 * U * dt;
      for (let s = 0; s < stirs.length; s++) {
        const S = stirs[s];
        const dx = x - S.x, dy = y - S.y, d2 = dx * dx + dy * dy, r2 = S.r * S.r;
        if (d2 < r2) {
          const w = (1 - d2 / r2) * Math.min(1, 7 * dt);
          vx += (S.vx - vx) * w; vy += (S.vy - vy) * w;
        }
      }
      x += vx * dt; y += vy * dt;
      P.vx[i] = vx; P.vy[i] = vy; P.x[i] = x; P.y[i] = y;
      // 粉受けに落ちる
      if (kind === 1 && vy > 0 && x > tr.x0 && x < tr.x1 && y > tr.y - 6 * U) {
        const top = tr.y - st.heightAt(x);
        if (y >= top) {
          st.deposit(x, P.col[i]);
          if (P.size[i] > 2.6 * U) st.deposit(x + (Math.random() < 0.5 ? -st.bw : st.bw), P.col[i]);
          kill(i); continue;
        }
      }
      // 黒板にくっつく
      if (kind !== 0 && onBoard && P.age[i] > 0.8 && Math.random() < stickBase * dt * (kind === 2 ? 0.6 : 1)) {
        G.hazeStamp(x, y, P.col[i], P.size[i], kind === 2 ? 0.05 : 0.26);
        kill(i); continue;
      }
      if (x < -80 || x > L.W + 80 || y > L.H + 10 || y < -120) { kill(i); continue; }
      i++;
    }
    st.settle();
  };

  // ---------- 描画 ----------
  G.drawDust = function (c) {
    const U = G.L.U;
    const lit = G._lit || (G._lit = new Float32Array(MAX));
    // 速く動く粉は短い尾を引く（渦の流れが見える）
    const th2 = 70 * U * 70 * U;
    c.lineCap = 'round'; c.lineWidth = 1.7 * U;
    for (let col = 0; col < 4; col++) {
      c.beginPath();
      let any = false;
      for (let i = 0; i < P.n; i++) {
        if (P.kind[i] !== 1 || P.col[i] !== col) continue;
        const vx = P.vx[i], vy = P.vy[i];
        if (vx * vx + vy * vy < th2) continue;
        c.moveTo(P.x[i] - vx * 0.07, P.y[i] - vy * 0.07); c.lineTo(P.x[i], P.y[i]); any = true;
      }
      if (any) { const [r, g, b] = G.COLS[col]; c.strokeStyle = `rgba(${r},${g},${b},0.42)`; c.stroke(); }
    }
    for (let i = 0; i < P.n; i++) {
      const age = P.age[i], life = P.life[i];
      let f = Math.min(1, age / 0.25) * Math.min(1, (life - age) / 1.4);
      const L = G.lightAt(P.x[i], P.y[i]);
      lit[i] = L * f;
      const kind = P.kind[i];
      let a = P.a[i] * f * (kind === 0 ? (0.12 + 1.1 * L) : kind === 2 ? (0.7 + 0.3 * L) : (0.55 + 0.6 * L));
      if (a < 0.01) continue;
      const s = P.size[i] * (kind === 2 ? 1 + Math.min(0.8, age * 0.12) : 1);
      c.globalAlpha = a > 1 ? 1 : a;
      c.drawImage(kind === 2 ? G.sprSoft[P.col[i]] : G.spr[P.col[i]], P.x[i] - s, P.y[i] - s, s * 2, s * 2);
    }
    // 西日に照らされた粒のきらめき
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < P.n; i++) {
      const L = lit[i];
      if (L < 0.12 || P.kind[i] === 2) continue;
      const s = P.size[i] * 1.7 + 1.2 * U;
      c.globalAlpha = Math.min(0.24, L * 0.26 * P.a[i]);
      c.drawImage(G.glow, P.x[i] - s, P.y[i] - s, s * 2, s * 2);
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  };

  // ---------- 黒板の霞 ----------
  G.initHaze = function (L, scale) {
    const b = L.board;
    const old = G.haze;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((b.x1 - b.x0) * scale); cv.height = Math.ceil((b.y1 - b.y0) * scale);
    const c = cv.getContext('2d');
    if (old) c.drawImage(old.cv, 0, 0, cv.width, cv.height);
    G.haze = { cv, c, s: scale, x0: b.x0, y0: b.y0 };
    return !old;
  };
  G.hazeStamp = function (x, y, col, size, a) {
    const h = G.haze, s = h.s, r = Math.max(2, size * 1.6) * s;
    h.c.globalAlpha = a;
    h.c.drawImage(G.sprSoft[col], (x - h.x0) * s - r, (y - h.y0) * s - r, r * 2, r * 2);
    h.c.globalAlpha = 1;
  };
  // チョークの線（ざらざら）
  G.chalkLine = function (x0, y0, x1, y1, col, width, strength) {
    const h = G.haze, s = h.s, c = h.c;
    const [r, g, b] = COLS[col];
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(d / 1.5));
    c.fillStyle = `rgb(${r},${g},${b})`;
    for (let k = 0; k <= n; k++) {
      const t = k / n, cx = (x0 + dx * t - h.x0) * s, cy = (y0 + dy * t - h.y0) * s;
      for (let m = 0; m < 3; m++) {
        if (Math.random() > strength) continue;
        const ox = (Math.random() - 0.5) * width * s, oy = (Math.random() - 0.5) * width * s;
        const q = (0.8 + Math.random() * 1.6) * s;
        c.globalAlpha = 0.35 + Math.random() * 0.5;
        c.fillRect(cx + ox, cy + oy, q, q);
      }
    }
    c.globalAlpha = 0.06;
    c.lineWidth = width * s * 1.3; c.lineCap = 'round'; c.strokeStyle = `rgb(${r},${g},${b})`;
    c.beginPath(); c.moveTo((x0 - h.x0) * s, (y0 - h.y0) * s); c.lineTo((x1 - h.x0) * s, (y1 - h.y0) * s); c.stroke();
    c.globalAlpha = 1;
  };
  // 黒板消しでこする：消えて、うすくのびる
  G.eraseAt = function (x, y, w, hgt, ang) {
    const h = G.haze, s = h.s, c = h.c;
    c.save();
    c.translate((x - h.x0) * s, (y - h.y0) * s); c.rotate(ang);
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = 0.22;
    c.fillRect(-w * s / 2, -hgt * s / 2, w * s, hgt * s);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 0.035;
    c.fillStyle = '#f2f2ea';
    c.fillRect(-w * s / 2, -hgt * s / 2, w * s, hgt * s);
    c.restore();
  };

  // ---------- 粉受けの地層 ----------
  G.initStrata = function (L) {
    const U = L.U, tr = L.tray, old = G.strata;
    const bw = 2, gh = 2.4 * U;
    const bins = Math.ceil((tr.x1 - tr.x0) / bw);
    const maxH = Math.max(10, Math.floor(tr.maxH / gh));
    const st = { bw, gh, bins, maxH, x0: tr.x0 };
    st.h = new Int16Array(bins);
    st.cells = new Uint8Array(bins * maxH);
    if (old) {
      // 画面サイズが変わったら古い地層を引きのばして写す
      for (let i = 0; i < bins; i++) {
        const oi = Math.min(old.bins - 1, Math.floor(i * old.bins / bins));
        const n = Math.min(maxH, old.h[oi]);
        for (let k = 0; k < n; k++) st.cells[i * maxH + k] = old.cells[oi * old.maxH + Math.floor(k * old.maxH / maxH)];
        st.h[i] = n;
      }
    }
    st.cv = document.createElement('canvas'); st.cv.width = bins * bw; st.cv.height = maxH;
    st.ctx = st.cv.getContext('2d');
    st.img = st.ctx.createImageData(st.cv.width, maxH);
    st.px = new Uint32Array(st.img.data.buffer);
    st.d0 = 0; st.d1 = bins - 1;
    st.q = []; st.inQ = new Uint8Array(bins);
    // 色見本（色 × 8段の濃さ）
    st.pal = new Uint32Array(4 * 8 * 2);
    for (let c = 0; c < 4; c++) for (let s = 0; s < 8; s++) for (let v = 0; v < 2; v++) {
      const [r, g, b] = COLS[c];
      const m = 0.92 + s * 0.01 + v * 0.012, gray = c === 0 ? 0.1 : 0.04 + (s % 3) * 0.02;
      const R = Math.min(255, (r * (1 - gray) + 200 * gray) * m), Gg = Math.min(255, (g * (1 - gray) + 196 * gray) * m), B = Math.min(255, (b * (1 - gray) + 188 * gray) * m);
      st.pal[(c * 8 + s) * 2 + v] = (255 << 24) | ((B | 0) << 16) | ((Gg | 0) << 8) | (R | 0);
    }
    st.idx = x => Math.floor((x - st.x0) / bw);
    st.heightAt = function (x) {
      const i = st.idx(x);
      if (i < 0 || i >= bins) return 0;
      return st.h[i] * gh;
    };
    st.heightAvg = function (x, w) {
      const i0 = Math.max(0, st.idx(x - w / 2)), i1 = Math.min(bins - 1, st.idx(x + w / 2));
      let m = 0; for (let i = i0; i <= i1; i++) m = Math.max(m, st.h[i]);
      return m * gh;
    };
    function mark(i) {
      if (i < st.d0) st.d0 = i; if (i > st.d1) st.d1 = i;
      if (!st.inQ[i]) { st.inQ[i] = 1; st.q.push(i); }
    }
    st.push = function (i, code) {
      if (i < 0 || i >= bins) return false;
      if (st.h[i] >= maxH) {
        // あふれたら低いとなりへ
        const j = (i > 0 && (i === bins - 1 || st.h[i - 1] < st.h[i + 1])) ? i - 1 : i + 1;
        if (j >= 0 && j < bins && st.h[j] < maxH) i = j; else return false;
      }
      st.cells[i * maxH + st.h[i]] = code; st.h[i]++;
      mark(i);
      return true;
    };
    st.pop = function (i) {
      if (i < 0 || i >= bins || st.h[i] <= 0) return 0;
      st.h[i]--; const code = st.cells[i * maxH + st.h[i]]; st.cells[i * maxH + st.h[i]] = 0;
      mark(i);
      return code;
    };
    // 落ちた粒は近くのいちばん低いところへころがる
    st.deposit = function (x, col) {
      let i = st.idx(x);
      if (i < 0 || i >= bins) return;
      for (let s = 0; s < 3; s++) {
        const l = i > 0 ? st.h[i - 1] : 9999, r = i < bins - 1 ? st.h[i + 1] : 9999, c = st.h[i];
        if (l < c && l <= r) i--; else if (r < c) i++; else break;
      }
      st.push(i, col * 8 + ((Math.random() * 8) | 0) + 1);
    };
    // 崩れる：段差が大きいところから少しずつ流れる
    st.settle = function () {
      let moves = 0;
      let guard = st.q.length * 2 + 50;
      while (st.q.length && moves < 500 && guard-- > 0) {
        const i = st.q.shift(); st.inQ[i] = 0;
        const hi = st.h[i];
        const l = i > 0 ? st.h[i - 1] : -1, r = i < bins - 1 ? st.h[i + 1] : -1;
        let j = -1;
        if (i === 0 && hi > 3) {
          // 窓側の端からこぼれる
          const code = st.pop(i); moves++;
          if (code) G.spawn(st.x0 - 2, G.L.tray.y - hi * gh, -8 * G.L.U, 10 * G.L.U, (code - 1) >> 3, 2, 6 * G.L.U, 2.5, 0.12, 2, 30 * G.L.U);
          continue;
        }
        if (l >= 0 && hi - l > 1 && (r < 0 || hi - r <= 1 || l < r || (l === r && Math.random() < 0.5))) j = i - 1;
        else if (r >= 0 && hi - r > 1) j = i + 1;
        if (j >= 0) { const code = st.pop(i); st.push(j, code); moves++; mark(i); }
      }
    };
    st.render = function () {
      if (st.d0 > st.d1) return;
      const W = st.cv.width, px = st.px;
      for (let i = st.d0; i <= st.d1; i++) {
        const hi = st.h[i];
        for (let k = 0; k < maxH; k++) {
          const row = maxH - 1 - k;
          const code = k < hi ? st.cells[i * maxH + k] : 0;
          for (let q = 0; q < bw; q++) {
            px[row * W + i * bw + q] = code ? st.pal[(code - 1) * 2 + ((q + k) & 1)] : 0;
          }
        }
      }
      st.ctx.putImageData(st.img, 0, 0, st.d0 * bw, 0, (st.d1 - st.d0 + 1) * bw, maxH);
      st.d0 = bins; st.d1 = -1;
    };
    st.draw = function (c) {
      st.render();
      c.drawImage(st.cv, st.x0, G.L.tray.y - maxH * gh + 0.5, bins * bw, maxH * gh);
    };
    if (!old) {
      // はじめから少し積もっている（白の上に色の層がうっすら）
      const plan = [0, 0, 1, 0, 3, 0, 2, 0];
      for (let i = 0; i < bins; i++) {
        const n = 6 + Math.round(1.5 * Math.sin(i * 0.017) + Math.sin(i * 0.05) + Math.random() * 0.8);
        for (let k = 0; k < n; k++) {
          let c = plan[k % plan.length];
          if (c && Math.sin(i * (0.006 + k * 0.002) + k * 1.7) < -0.2) c = 0;
          st.cells[i * maxH + k] = c * 8 + ((Math.random() * 8) | 0) + 1;
        }
        st.h[i] = n;
      }
    }
    st.d0 = 0; st.d1 = bins - 1;
    G.strata = st;
  };

  // 粉受けの粉が舞い上がる
  G.liftGrains = function (xc, rad, count, power, dirX) {
    const st = G.strata, L = G.L, U = L.U;
    for (let k = 0; k < count; k++) {
      const x = xc + (Math.random() - 0.5) * 2 * rad;
      const i = st.idx(x);
      if (i < 0 || i >= st.bins || st.h[i] <= 2) continue;
      const code = st.pop(i);
      if (!code) continue;
      const col = (code - 1) >> 3;
      const y = L.tray.y - st.h[i] * st.gh;
      const ang = -Math.PI / 2 + (dirX || 0) * 0.6 + (Math.random() - 0.5) * 1.2;
      const sp = power * U * (0.3 + 0.7 * Math.random());
      if (Math.random() < 0.15) G.spawn(x, y, Math.cos(ang) * sp * 0.6, Math.sin(ang) * sp * 0.6, col, 2, (14 + Math.random() * 14) * U, 5 + Math.random() * 5, 0.035, 1.6, 2.5 * U);
      else G.spawn(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, col, 1, (1.3 + Math.random() * 2.4) * U, 7 + Math.random() * 8, 0.6 + Math.random() * 0.35, 2.4, (7 + Math.random() * 18) * U);
    }
  };
})();
