// チョーク・黒板消し・カーテン・西日の光
(function () {
  const G = window.G;
  const lerp = G.lerp;

  // ---------- チョークと黒板消し ----------
  G.makeObjects = function (L) {
    const W = L.W, U = L.U;
    const old = G.objs;
    if (old && old[0].W === W) return; // 解像度だけ変わったときはそのまま
    const objs = [];
    const chalkX = [0.335, 0.425, 0.51, 0.6];
    const lens = [0.052, 0.044, 0.05, 0.038];
    for (let i = 0; i < 4; i++) {
      objs.push({
        type: 'chalk', col: i, hx: chalkX[i] * W, len: lens[i] * W, th: 0.0125 * W,
        rot0: [-0.05, 0.08, -0.03, 0.12][i]
      });
    }
    objs.push({ type: 'eraser', col: -1, hx: 0.775 * W, len: 0.098 * W, th: 0.04 * W, rot0: -0.02 });
    for (let k = 0; k < objs.length; k++) {
      const o = objs[k];
      o.x = o.hx; o.y = 0; o.yo = 0; o.vy = 0; o.rot = o.rot0; o.hop = 0; o.held = null; o.fall = false;
      o.sq = 0;
      if (old && old[k]) { o.x = old[k].x / old[k].W * W; }
      o.W = W;
    }
    G.objs = objs;
  };

  // 粉受けの上での位置
  G.restY = function (o) {
    const L = G.L;
    return L.tray.y - G.strata.heightAvg(o.x, o.len * 0.8) - o.th * 0.5 + (o.type === 'eraser' ? 0 : 1);
  };

  G.updateObjects = function (dt) {
    const L = G.L, U = L.U;
    for (const o of G.objs) {
      if (o.held) continue;
      const ry = G.restY(o);
      if (o.fall) {
        // 手をはなしたら粉受けへ落ちる
        o.vy += 2600 * U * dt;
        o.y += o.vy * dt;
        if (o.tx !== undefined) o.x += (o.tx - o.x) * Math.min(1, 10 * dt);
        o.rot += (o.rot0 - o.rot) * Math.min(1, 6 * dt);
        if (o.y >= ry) { o.y = ry; o.fall = false; if (o.tx !== undefined) { o.x = o.tx; o.tx = undefined; } G.land(o, Math.min(1.5, o.vy / (900 * U))); o.vy = 0; }
        continue;
      }
      if (o.hop > 0) {
        // ぴょんと跳ねる
        o.hopT += dt;
        const T = o.type === 'eraser' ? 0.42 : 0.38;
        const p = o.hopT / T;
        if (p >= 1) { o.hop = 0; o.yo = 0; o.sq = 1; G.land(o, 0.45); }
        else { o.yo = -Math.sin(Math.PI * p) * o.hop; o.rot = o.rot0 + Math.sin(Math.PI * p) * o.spin; }
      }
      o.sq = Math.max(0, o.sq - dt * 5);
      o.y = ry;
    }
  };

  // 着地：粉がもう一度ふわっと、粉受けの山も少し崩れる
  G.land = function (o, v) {
    const L = G.L, U = L.U;
    const x = o.x, y = L.tray.y - G.strata.heightAt(x);
    if (o.type === 'eraser') {
      G.puff(x, y - 4 * U, [0, 0, 0, 1, 2, 3], Math.round(40 + 50 * v), 120 + 120 * v, 0, -1, 1.4);
      Snd.thump(v < 0.6);
    } else {
      G.puff(x, y - 3 * U, o.col, Math.round(14 + 20 * v), 80 + 80 * v, 0, -1, 1.2);
      Snd.knock(o.col + 1);
    }
    G.liftGrains(x, o.len * 0.6, Math.round(6 + 16 * v), 90 + 60 * v, 0);
    G.objKick(o.x, o.len);
  };

  // 落ちたところの山が少しくずれる
  G.objKick = function (x, w) {
    const st = G.strata;
    const i0 = st.idx(x - w * 0.5), i1 = st.idx(x + w * 0.5);
    for (let i = i0; i <= i1; i += 3) {
      if (i < 1 || i >= st.bins - 1) continue;
      if (st.h[i] > 3 && Math.random() < 0.5) { const c = st.pop(i); st.push(i + (Math.random() < 0.5 ? -4 : 4), c); }
    }
  };

  G.tapObject = function (o) {
    const L = G.L, U = L.U;
    o.hop = (o.type === 'eraser' ? 0.04 : 0.055) * L.H; o.hopT = 0;
    o.spin = (Math.random() - 0.5) * 0.6;
    const x = o.x, y = o.y - o.th * 0.3;
    if (o.type === 'eraser') {
      G.puff(x, y, [0, 0, 0, 1, 2, 3], 170, 420, 0, -1, 1.1);
      Snd.thump(false); Snd.puff(1.4);
    } else {
      G.puff(x, y, o.col, 95, 400, 0, -1, 0.8);
      Snd.knock(o.col); Snd.puff(1);
    }
  };

  function drawChalk(c, o) {
    const len = o.len, th = o.th, [r, g, b] = G.COLS[o.col];
    // 影
    if (!o.held) {
      c.fillStyle = 'rgba(60,45,30,0.22)';
      c.beginPath(); c.ellipse(0, th * 0.55 - o.yo * 0 + 1, len * 0.5 * (1 - Math.min(0.5, -o.yo / 200)), th * 0.18, 0, 0, 6.3); c.fill();
    }
    c.save();
    c.translate(0, o.yo); c.rotate(o.rot);
    const gr = c.createLinearGradient(0, -th / 2, 0, th / 2);
    gr.addColorStop(0, `rgb(${Math.min(255, r + 10)},${Math.min(255, g + 10)},${Math.min(255, b + 10)})`);
    gr.addColorStop(0.35, `rgb(${r},${g},${b})`);
    gr.addColorStop(1, `rgb(${r * 0.72 | 0},${g * 0.72 | 0},${b * 0.72 | 0})`);
    c.fillStyle = gr;
    const rr = th * 0.42;
    c.beginPath();
    c.moveTo(-len / 2 + rr, -th / 2); c.lineTo(len / 2 - rr * 0.6, -th / 2);
    c.quadraticCurveTo(len / 2, -th / 2, len / 2, 0); c.quadraticCurveTo(len / 2, th / 2, len / 2 - rr * 0.6, th / 2);
    c.lineTo(-len / 2 + rr, th / 2);
    c.quadraticCurveTo(-len / 2 - rr * 0.3, th * 0.1, -len / 2 + rr * 0.2, -th / 2 + 1);
    c.closePath(); c.fill();
    // 粉っぽいつや
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(-len / 2 + rr, -th * 0.32, len - rr * 2, th * 0.14);
    // 端の削れ
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.beginPath(); c.ellipse(len / 2 - rr * 0.3, 0, rr * 0.35, th * 0.38, 0, 0, 6.3); c.fill();
    c.restore();
  }

  function drawEraser(c, o) {
    const w = o.len, h = o.th, sq = o.sq;
    if (!o.held) {
      c.fillStyle = 'rgba(60,45,30,0.25)';
      c.beginPath(); c.ellipse(0, h * 0.5 + 1, w * 0.52, h * 0.16, 0, 0, 6.3); c.fill();
    }
    c.save();
    c.translate(0, o.yo + h * 0.5); c.rotate(o.rot); c.scale(1 + sq * 0.06, 1 - sq * 0.08); c.translate(0, -h * 0.5);
    // フェルト（粉だらけ）
    const fh = h * 0.42;
    let gr = c.createLinearGradient(0, h / 2 - fh, 0, h / 2);
    gr.addColorStop(0, '#d9d6cf'); gr.addColorStop(1, '#bdb6aa');
    c.fillStyle = gr; rr(c, -w / 2, h / 2 - fh, w, fh, 3); c.fill();
    // フェルトのすじ（色の粉）
    const cols = ['rgba(247,168,190,0.55)', 'rgba(150,208,242,0.55)', 'rgba(250,222,108,0.6)', 'rgba(255,255,255,0.7)'];
    for (let k = 0; k < 7; k++) {
      c.fillStyle = cols[k % 4];
      c.fillRect(-w / 2 + 2, h / 2 - fh + fh * (0.12 + k * 0.12), w - 4, fh * 0.05);
    }
    // 持ち手（布張り）
    gr = c.createLinearGradient(0, -h / 2, 0, h / 2 - fh);
    gr.addColorStop(0, '#4f6aa0'); gr.addColorStop(1, '#344a78');
    c.fillStyle = gr; rr(c, -w / 2 + w * 0.03, -h / 2, w * 0.94, h - fh + 2, h * 0.18); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)';
    c.fillRect(-w / 2 + w * 0.08, -h / 2 + h * 0.1, w * 0.84, h * 0.07);
    c.fillStyle = 'rgba(255,255,255,0.18)';
    c.beginPath(); c.ellipse(-w * 0.1, -h * 0.05, w * 0.25, h * 0.08, 0, 0, 6.3); c.fill();
    c.restore();
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  G.drawObjects = function (c, heldPass) {
    for (const o of G.objs) {
      if (!!o.held !== heldPass) continue;
      c.save(); c.translate(o.x, o.y);
      if (o.type === 'eraser') drawEraser(c, o); else drawChalk(c, o);
      c.restore();
    }
  };

  // ---------- カーテン ----------
  G.curtain = { B: 0.03, Bv: 0, target: 0.03, flut: 0, spread: 0 };
  G.updateCurtain = function (dt, t) {
    const cu = G.curtain;
    // ばねでふくらむ・しぼむ
    const k = 9, d = 2.6;
    cu.Bv += ((cu.target - cu.B) * k - cu.Bv * d) * dt;
    cu.B += cu.Bv * dt;
    cu.spread += ((cu.target > 0.4 ? 1 : 0) - cu.spread) * Math.min(1, dt * 0.8);
  };
  G.drawCurtain = function (c, t) {
    const L = G.L, W = L.W, H = L.H, cu = G.curtain;
    const B = Math.max(0, cu.B), fl = cu.flut;
    drawPanel(c, L, t, -0.012 * W, lerp(0.052, 0.13, cu.spread) * W, B, fl, 0, 9);
    drawPanel(c, L, t, L.win.xf + 0.004 * W, L.cx - 0.01 * W, B * 0.45, fl * 0.6, 1.7, 6);
  };
  function drawPanel(c, L, t, xa, xb, B, fl, ph, folds) {
    const W = L.W, H = L.H, N = 14, M = 8;
    const sway = Math.sin(t * 0.9 + ph) * 0.004 * W;
    const pts = [];
    for (let s = 0; s <= N; s++) {
      const u = s / N;
      const xt = lerp(xa, xb, u);
      const yt = L.proj(xt, L.railY);
      const yb0 = L.proj(xt, L.curtainBot);
      const col = [];
      for (let m = 0; m <= M; m++) {
        const v = m / M;
        const bulge = Math.pow(v, 1.35);
        const wave = Math.sin(u * 7 + t * 5.3 + v * 3 + ph) * fl * 0.025 * W * v + Math.sin(v * 5 - t * 7.1 + u * 3) * fl * 0.012 * W * v;
        const x = xt + B * (0.26 * W) * bulge * (0.55 + 0.45 * Math.sin(u * 2.2 + 0.4)) + wave + sway * v;
        const y = lerp(yt, yb0, v) - B * 0.1 * H * bulge * v + Math.cos(u * 6 + t * 4.4) * fl * 0.01 * H * v;
        col.push(x, y);
      }
      pts.push(col);
    }
    for (let s = 0; s < N; s++) {
      const u = (s + 0.5) / N;
      const sh = 0.5 + 0.5 * Math.sin(u * folds * Math.PI * 2 + 0.6);
      const glow = 0.82 + 0.18 * sh;
      const r = 246 * glow | 0, g = 226 * glow | 0, b = 182 * glow | 0;
      c.fillStyle = `rgba(${r},${g},${b},0.93)`;
      const A = pts[s], Bb = pts[s + 1];
      c.beginPath();
      c.moveTo(A[0], A[1]);
      for (let m = 1; m <= M; m++) c.lineTo(A[m * 2], A[m * 2 + 1]);
      for (let m = M; m >= 0; m--) c.lineTo(Bb[m * 2] + 0.6, Bb[m * 2 + 1]);
      c.closePath(); c.fill();
    }
    // すその縫い目
    c.strokeStyle = 'rgba(190,160,110,0.45)'; c.lineWidth = 2;
    c.beginPath();
    for (let s = 0; s <= N; s++) { const A = pts[s]; const x = A[M * 2], y = A[M * 2 + 1] - 4; s ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
    // 逆光のふち
    c.strokeStyle = 'rgba(255,236,190,0.5)'; c.lineWidth = 1.5;
    c.beginPath();
    const E = pts[N];
    for (let m = 0; m <= M; m++) m ? c.lineTo(E[m * 2], E[m * 2 + 1]) : c.moveTo(E[0], E[1]);
    c.stroke();
  }

  // ---------- 西日 ----------
  // 窓ガラスの形の光が、正面の壁と黒板に斜めに落ちる。空気中の粉はその筋の中で光る。
  G.initLight = function (L) {
    const sc = 5;
    const lw = Math.ceil(L.W / sc), lh = Math.ceil(L.H / sc);
    const mk = () => { const cv = document.createElement('canvas'); cv.width = lw; cv.height = lh; return cv; };
    G.lightCv = { sc, lw, lh, patch: mk(), beam: mk() };
    const ms = 12, mw = Math.ceil(L.W / ms), mh = Math.ceil(L.H / ms);
    G.lightMask = { ms, mw, mh, cv: (() => { const cv = document.createElement('canvas'); cv.width = mw; cv.height = mh; return cv; })(), a: new Float32Array(mw * mh) };
    G.lightLevel = 1;
    G.lightAt = function (x, y) {
      const m = G.lightMask;
      const ix = (x / m.ms) | 0, iy = (y / m.ms) | 0;
      if (ix < 0 || iy < 0 || ix >= m.mw || iy >= m.mh) return 0;
      return m.a[iy * m.mw + ix] * G.lightLevel;
    };
    G.buildLightMask(0);
  };

  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    up.pop(); lo.pop();
    return lo.concat(up);
  }

  function paneGeom(L, p, drift) {
    const P = L.winPt;
    const wq = [P(p[0], p[2]), P(p[1], p[2]), P(p[1], p[3]), P(p[0], p[3])];
    const pq = [G.patchPt(L, p[0], p[2], drift), G.patchPt(L, p[1], p[2], drift), G.patchPt(L, p[1], p[3], drift), G.patchPt(L, p[0], p[3], drift)];
    return { wq, pq, h: hull(wq.concat(pq)) };
  }

  G.buildLightMask = function (drift) {
    const L = G.L, m = G.lightMask, c = m.cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, m.mw, m.mh);
    c.setTransform(1 / m.ms, 0, 0, 1 / m.ms, 0, 0);
    G.paneGeoms = L.panes.map(p => paneGeom(L, p, drift));
    for (const pg of G.paneGeoms) {
      c.fillStyle = 'rgba(255,255,255,0.5)'; G.quad(c, pg.h); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.6)'; G.quad(c, pg.pq); c.fill();
    }
    // 毎フレーム重ねる範囲（光のある四角だけ）
    const sc = G.lightCv.sc;
    const box = (pts) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      x0 = Math.max(0, Math.floor(x0 / sc) - 2); y0 = Math.max(0, Math.floor(y0 / sc) - 2);
      x1 = Math.min(G.lightCv.lw, Math.ceil(x1 / sc) + 2); y1 = Math.min(G.lightCv.lh, Math.ceil(y1 / sc) + 2);
      return { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0 };
    };
    G.patchBox = box([].concat(...G.paneGeoms.map(g => g.pq)));
    G.beamBox = box([].concat(...G.paneGeoms.map(g => g.h)));
    const d = c.getImageData(0, 0, m.mw, m.mh).data;
    for (let i = 0; i < m.a.length; i++) m.a[i] = Math.min(1, d[i * 4 + 3] / 255);
  };

  // 毎フレーム：小さなキャンバスに光を描いて、拡大してやわらかく重ねる
  G.renderLight = function (t, occl) {
    const L = G.L, lc = G.lightCv;
    const shimmer = 0.92 + 0.05 * Math.sin(t * 0.7) + 0.03 * Math.sin(t * 2.3 + 1);
    const lvl = G.lightLevel * shimmer * (1 - occl);
    // 日だまり
    let c = lc.patch.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, lc.lw, lc.lh);
    c.setTransform(1 / lc.sc, 0, 0, 1 / lc.sc, 0, 0);
    for (const pg of G.paneGeoms) {
      c.fillStyle = `rgba(255,196,120,${0.5 * lvl})`;
      G.quad(c, pg.pq); c.fill();
    }
    // カーテンの影がゆれる
    if (occl > 0.02) {
      c.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 3; k++) {
        const x = L.W * (0.45 + 0.3 * Math.sin(t * 1.3 + k * 2.1)), y = L.H * (0.5 + 0.12 * Math.sin(t * 1.7 + k));
        const gg = c.createRadialGradient(x, y, 0, x, y, 0.16 * L.W);
        gg.addColorStop(0, `rgba(0,0,0,${Math.min(0.8, occl * 1.6)})`); gg.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = gg; c.fillRect(x - 0.2 * L.W, y - 0.2 * L.W, 0.4 * L.W, 0.4 * L.W);
      }
      c.globalCompositeOperation = 'source-over';
    }
    // 空気中の光の筋
    c = lc.beam.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, lc.lw, lc.lh);
    c.setTransform(1 / lc.sc, 0, 0, 1 / lc.sc, 0, 0);
    for (let k = 0; k < G.paneGeoms.length; k++) {
      const pg = G.paneGeoms[k];
      const a = pg.wq[0], b = pg.pq[2];
      const gr = c.createLinearGradient(a[0], a[1], b[0], b[1]);
      const fl = 0.85 + 0.15 * Math.sin(t * 0.9 + k * 1.7);
      gr.addColorStop(0, `rgba(255,214,150,${0.4 * lvl * fl})`);
      gr.addColorStop(0.5, `rgba(255,206,140,${0.18 * lvl * fl})`);
      gr.addColorStop(1, `rgba(255,200,130,${0.06 * lvl})`);
      c.fillStyle = gr; G.quad(c, pg.h); c.fill();
    }
    // 細い光のすじ
    const g0 = G.paneGeoms[2];
    for (let k = 0; k < 5; k++) {
      const u = (k + 0.5) / 5 + 0.04 * Math.sin(t * 0.3 + k);
      const p0 = L.winPt(lerp(0.05, 0.95, u), 0.5), p1 = G.patchPt(L, lerp(0.05, 0.95, u), 0.6, G.lightDrift || 0);
      const al = 0.11 * lvl * (0.5 + 0.5 * Math.sin(t * 0.8 + k * 2.3));
      c.strokeStyle = `rgba(255,236,200,${al})`;
      c.lineWidth = L.H * (0.03 + 0.02 * Math.sin(k * 1.9));
      c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1] - 0.15 * L.H * (1 - u)); c.stroke();
    }
  };
})();
