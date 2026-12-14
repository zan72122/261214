// 教室の配置と、動かない背景（壁・黒板・床・窓わく）の描画
(function () {
  const G = window.G = window.G || {};
  const lerp = (a, b, t) => a + (b - a) * t;
  G.lerp = lerp;

  G.layout = function (W, H) {
    const L = { W, H };
    L.U = Math.min(H / 834, W / 1194);
    L.vpx = 0.6 * W; L.vpy = 0.42 * H;
    L.cx = 0.2 * W;                 // 正面の壁と窓側の壁の境目
    L.floorY = 0.885 * H;
    L.proj = (x, yc) => L.vpy + (yc - L.vpy) * (L.vpx - x) / (L.vpx - L.cx);
    L.fr = Math.max(6, 0.013 * H);  // 黒板のアルミ枠
    L.board = { x0: 0.255 * W, y0: 0.07 * H, x1: W + 2, y1: 0.632 * H };
    L.tray = { x0: L.board.x0 - L.fr, x1: W + 2, y: 0.688 * H, maxH: Math.round(0.085 * H), lip: 0.026 * H };
    // 窓（横の壁）
    const xn = 0.012 * W, xf = 0.168 * W, wt = 0.19 * H, wb = 0.565 * H;
    L.win = { xn, xf, wt, wb };
    L.winPt = (u, v) => { const x = lerp(xn, xf, u); return [x, L.proj(x, lerp(wt, wb, v))]; };
    L.railY = 0.15 * H; L.curtainBot = 0.64 * H;
    // 窓ガラス（u: 手前0→奥1, v: 上0→下1）
    L.panes = [
      [0.03, 0.47, 0.03, 0.27], [0.53, 0.97, 0.03, 0.27],
      [0.03, 0.47, 0.31, 0.97], [0.53, 0.97, 0.31, 0.97]
    ];
    return L;
  };

  // 日だまり：窓ガラスの形が正面の壁に斜めに落ちる
  G.patchPt = function (L, u, v, drift) {
    const x = lerp(0.95 * L.W, 0.34 * L.W, u);
    const y = lerp(L.win.wt, L.win.wb, v) + lerp(0.19, 0.05, u) * L.H + drift;
    return [x, y];
  };

  function quad(c, pts) {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  }
  G.quad = quad;

  function speckle(c, x, y, w, h, n, col, a0, a1, r0, r1) {
    for (let i = 0; i < n; i++) {
      c.globalAlpha = a0 + Math.random() * (a1 - a0);
      c.fillStyle = col;
      const r = r0 + Math.random() * (r1 - r0);
      c.fillRect(x + Math.random() * w, y + Math.random() * h, r, r);
    }
    c.globalAlpha = 1;
  }

  // 背景をオフスクリーンへ描く（窓ガラスの部分は透明にして空を見せる）
  G.drawBackground = function (c, L) {
    const { W, H } = L;
    c.clearRect(0, 0, W, H);
    // 正面の壁
    let g = c.createLinearGradient(0, 0, 0, L.floorY);
    g.addColorStop(0, '#efdcc0'); g.addColorStop(0.6, '#f4e5cd'); g.addColorStop(1, '#efdcc2');
    c.fillStyle = g; c.fillRect(L.cx, 0, W - L.cx, L.floorY + 2);
    speckle(c, L.cx, 0, W - L.cx, L.floorY, 2500, '#a8916f', 0.03, 0.08, 1, 2.2);
    // 窓側の壁（逆光で少し暗い）
    const sideFloor = L.proj(0, L.floorY);
    quad(c, [[0, 0], [L.cx, 0], [L.cx, L.floorY], [0, sideFloor]]);
    g = c.createLinearGradient(0, 0, L.cx, 0);
    g.addColorStop(0, '#d8c2a2'); g.addColorStop(1, '#e3cfb2');
    c.fillStyle = g; c.fill();
    // 壁のすみの影
    g = c.createLinearGradient(L.cx - 0.02 * W, 0, L.cx + 0.03 * W, 0);
    g.addColorStop(0, 'rgba(120,90,60,0)'); g.addColorStop(0.42, 'rgba(120,90,60,0.12)'); g.addColorStop(1, 'rgba(120,90,60,0)');
    c.fillStyle = g; c.fillRect(L.cx - 0.02 * W, 0, 0.05 * W, L.floorY);

    // 床（木）
    c.save();
    c.beginPath(); c.moveTo(L.cx, L.floorY); c.lineTo(W, L.floorY); c.lineTo(W, H); c.lineTo(0, H); c.lineTo(0, sideFloor); c.closePath();
    c.clip();
    g = c.createLinearGradient(0, L.floorY, 0, H);
    g.addColorStop(0, '#c99a64'); g.addColorStop(1, '#d9ae78');
    c.fillStyle = g; c.fillRect(0, L.floorY - 200, W, H);
    c.strokeStyle = 'rgba(110,70,35,0.28)'; c.lineWidth = 1.2;
    for (let i = -30; i <= 30; i++) {
      const xb = L.vpx + i * 0.075 * W;
      c.beginPath(); c.moveTo(L.vpx, L.vpy); c.lineTo(xb, H); c.stroke();
    }
    // 床板の木目
    c.strokeStyle = 'rgba(120,75,40,0.08)'; c.lineWidth = 1;
    for (let i = 0; i < 160; i++) {
      const t = Math.random();
      const y = lerp(L.floorY, H, t * t);
      const x = Math.random() * W;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (x - L.vpx) * 0.08, y + 3 * t); c.stroke();
    }
    // 床の窓明かり
    g = c.createRadialGradient(0.62 * W, H * 1.02, 10, 0.62 * W, H * 1.02, 0.5 * W);
    g.addColorStop(0, 'rgba(255,214,150,0.35)'); g.addColorStop(1, 'rgba(255,214,150,0)');
    c.fillStyle = g; c.fillRect(0, L.floorY, W, H);
    c.restore();
    // 幅木
    c.fillStyle = '#8f6a45'; c.fillRect(L.cx, L.floorY - 0.016 * H, W - L.cx, 0.016 * H);
    c.fillStyle = 'rgba(255,240,210,0.25)'; c.fillRect(L.cx, L.floorY - 0.016 * H, W - L.cx, 2);
    quad(c, [[0, L.proj(0, L.floorY - 0.016 * H)], [L.cx, L.floorY - 0.016 * H], [L.cx, L.floorY], [0, sideFloor]]);
    c.fillStyle = '#7d5c3c'; c.fill();

    drawBoard(c, L);
    drawWindowFrame(c, L);
  };

  function drawBoard(c, L) {
    const b = L.board, fr = L.fr, W = L.W, H = L.H;
    // 影
    c.fillStyle = 'rgba(90,60,30,0.18)';
    c.fillRect(b.x0 - fr + 4, b.y0 - fr + 6, b.x1 - b.x0 + 2 * fr, b.y1 - b.y0 + 2 * fr);
    // アルミ枠
    let g = c.createLinearGradient(0, b.y0 - fr, 0, b.y1 + fr);
    g.addColorStop(0, '#d9d6cf'); g.addColorStop(0.5, '#bdb9b1'); g.addColorStop(1, '#a9a59d');
    c.fillStyle = g; c.fillRect(b.x0 - fr, b.y0 - fr, b.x1 - b.x0 + 2 * fr, b.y1 - b.y0 + 2 * fr);
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(b.x0 - fr, b.y0 - fr, b.x1 - b.x0 + 2 * fr, 1.5);
    // 緑の板
    g = c.createLinearGradient(b.x0, b.y0, b.x0 + 0.2 * W, b.y1);
    g.addColorStop(0, '#2f5a48'); g.addColorStop(1, '#2a5242');
    c.fillStyle = g; c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    c.save();
    c.beginPath(); c.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); c.clip();
    // まだら（古い消しあと）
    for (let i = 0; i < 260; i++) {
      const x = lerp(b.x0, b.x1, Math.random()), y = lerp(b.y0, b.y1, Math.random());
      const r = (20 + Math.random() * 110) * L.U;
      c.fillStyle = Math.random() < 0.55 ? 'rgba(255,255,255,0.014)' : 'rgba(0,20,10,0.03)';
      c.beginPath(); c.ellipse(x, y, r * 1.6, r, Math.random() * 3, 0, 6.3); c.fill();
    }
    c.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const x = lerp(b.x0, b.x1, Math.random()), y = lerp(b.y0, b.y1, Math.random());
      c.strokeStyle = 'rgba(235,240,230,0.022)'; c.lineWidth = (26 + Math.random() * 30) * L.U;
      c.beginPath(); c.arc(x, y, (60 + Math.random() * 120) * L.U, Math.random() * 6, Math.random() * 6 + 1.5); c.stroke();
    }
    speckle(c, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, 2200, '#e8efe6', 0.02, 0.07, 0.8, 1.8);
    c.restore();
    // 内側の影
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(b.x0, b.y0, b.x1 - b.x0, 3);
    c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(b.x0, b.y0, 3, b.y1 - b.y0);

    // 粉受け（アルミのトレイ）
    const t = L.tray, top = b.y1 + fr;
    g = c.createLinearGradient(0, top, 0, t.y);
    g.addColorStop(0, '#8f8b84'); g.addColorStop(1, '#bcb8b0');
    c.fillStyle = g; c.fillRect(t.x0, top, t.x1 - t.x0, t.y - top);
    // トレイの前のふち
    g = c.createLinearGradient(0, t.y, 0, t.y + t.lip);
    g.addColorStop(0, '#e6e3dc'); g.addColorStop(0.35, '#c7c3bb'); g.addColorStop(1, '#9d998f');
    c.fillStyle = g; c.fillRect(t.x0, t.y, t.x1 - t.x0, t.lip);
    c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(t.x0, t.y, t.x1 - t.x0, 1.2);
    c.fillStyle = 'rgba(80,55,30,0.22)'; c.fillRect(t.x0 + 3, t.y + t.lip, t.x1 - t.x0, 0.012 * H);
    // トレイの端のキャップ
    c.fillStyle = '#a7a39b';
    c.fillRect(t.x0 - 0.006 * W, top - 2, 0.006 * W, t.y + t.lip - top + 2);
  }

  function drawWindowFrame(c, L) {
    const { W, H } = L;
    const P = (u, v) => L.winPt(u, v);
    // 窓の下の壁のくぼみ・枠（外側）
    const o = 0.035;
    c.fillStyle = '#c9c4ba';
    quad(c, [P(-o, -o * 1.6), P(1 + o, -o * 1.6), P(1 + o, 1 + o * 1.2), P(-o, 1 + o * 1.2)]); c.fill();
    c.fillStyle = '#e4e0d8';
    quad(c, [P(-o * 0.4, -o * 0.8), P(1 + o * 0.4, -o * 0.8), P(1 + o * 0.4, 1 + o * 0.4), P(-o * 0.4, 1 + o * 0.4)]); c.fill();
    // 窓台
    c.fillStyle = '#b6ab98';
    quad(c, [P(-o, 1 + o * 1.2), P(1 + o, 1 + o * 1.2), [L.win.xf + 0.01 * W, L.proj(L.win.xf, L.win.wb) + 0.045 * H], [-2, L.proj(0, L.win.wb) + 0.07 * H]]);
    c.fill();
    // ガラス部分を抜く
    c.save();
    c.globalCompositeOperation = 'destination-out';
    for (const p of L.panes) { quad(c, [P(p[0], p[2]), P(p[1], p[2]), P(p[1], p[3]), P(p[0], p[3])]); c.fill(); }
    c.restore();
    // 引き違い窓のサッシのかげ
    c.strokeStyle = 'rgba(90,85,75,0.5)'; c.lineWidth = 1.5;
    for (const p of L.panes) { quad(c, [P(p[0], p[2]), P(p[1], p[2]), P(p[1], p[3]), P(p[0], p[3])]); c.stroke(); }
    // カーテンレール
    const r0 = [-2, L.proj(0, L.railY)], r1 = [L.cx - 0.008 * W, L.proj(L.cx - 0.008 * W, L.railY)];
    c.strokeStyle = '#9a958c'; c.lineWidth = 0.012 * H; c.lineCap = 'round';
    c.beginPath(); c.moveTo(r0[0], r0[1]); c.lineTo(r1[0], r1[1]); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(r0[0], r0[1] - 0.004 * H); c.lineTo(r1[0], r1[1] - 0.003 * H); c.stroke();
  }

  // 窓の外の空（夕焼け）。雲と小鳥は毎フレーム。
  G.drawSkyStatic = function (c, L, bx, by, bw, bh) {
    let g = c.createLinearGradient(0, by, 0, by + bh);
    g.addColorStop(0, '#a9c0e0'); g.addColorStop(0.35, '#d9cde0'); g.addColorStop(0.62, '#f8cfa6');
    g.addColorStop(0.82, '#ffbe84'); g.addColorStop(1, '#ffd9a6');
    c.fillStyle = g; c.fillRect(bx, by, bw, bh);
    // 手前側（太陽のある側）のまぶしさ
    g = c.createRadialGradient(bx - bw * 0.1, by + bh * 0.82, 4, bx - bw * 0.1, by + bh * 0.82, bw * 1.1);
    g.addColorStop(0, 'rgba(255,250,225,0.95)'); g.addColorStop(0.3, 'rgba(255,215,150,0.55)'); g.addColorStop(1, 'rgba(255,200,140,0)');
    c.fillStyle = g; c.fillRect(bx, by, bw, bh);
    // 遠くの山と町
    const hy = by + bh * 0.78;
    c.fillStyle = '#b39bb3';
    c.beginPath(); c.moveTo(bx, hy);
    for (let i = 0; i <= 12; i++) c.lineTo(bx + bw * i / 12, hy - bh * (0.03 + 0.05 * Math.sin(i * 1.3 + 0.5) * Math.sin(i * 0.7)));
    c.lineTo(bx + bw, by + bh); c.lineTo(bx, by + bh); c.fill();
    c.fillStyle = '#8c7d99';
    let x = bx;
    while (x < bx + bw) {
      const w = bw * (0.06 + Math.random() * 0.1), h = bh * (0.02 + Math.random() * 0.06);
      c.fillRect(x, hy + bh * 0.04 - h, w, h + bh * 0.3);
      if (Math.random() < 0.5) { c.beginPath(); c.moveTo(x - 2, hy + bh * 0.04 - h); c.lineTo(x + w / 2, hy + bh * 0.04 - h - bh * 0.025); c.lineTo(x + w + 2, hy + bh * 0.04 - h); c.fill(); }
      x += w + bw * 0.01;
    }
    // 木
    c.fillStyle = '#7b6f86';
    for (let i = 0; i < 5; i++) {
      const tx = bx + bw * Math.random(), ty = hy + bh * 0.06;
      c.beginPath(); c.ellipse(tx, ty - bh * 0.03, bw * 0.06, bh * 0.045, 0, 0, 6.3); c.fill();
    }
    // 地平のかすみ
    g = c.createLinearGradient(0, hy - bh * 0.1, 0, by + bh);
    g.addColorStop(0, 'rgba(255,210,160,0)'); g.addColorStop(1, 'rgba(255,210,160,0.45)');
    c.fillStyle = g; c.fillRect(bx, hy - bh * 0.1, bw, bh * 0.4);
  };

  G.makeCloudSprite = function (w, h) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    for (let i = 0; i < 9; i++) {
      const x = w * (0.15 + 0.7 * Math.random()), y = h * (0.4 + 0.25 * Math.random()), r = h * (0.18 + 0.2 * Math.random());
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,214,200,0.55)'); g.addColorStop(0.6, 'rgba(250,190,180,0.25)'); g.addColorStop(1, 'rgba(250,190,180,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
    return cv;
  };
})();
