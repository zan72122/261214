/* もうふの うえの せいでんき パレード
 * 冬の子ども部屋。毛布の上で透明な下敷きをこすって静電気をため、
 * 花紙やリボンを吸い付けて遊ぶ。タップで弾く。45秒ほどで暖房の風が横切る。
 * 文字・数字なし / タップとドラッグだけ / 失敗なし。
 */
(() => {
'use strict';

// ------------------------------------------------------------ 基本
const TAU = Math.PI * 2;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d', { alpha: false });
const Q = new URLSearchParams(location.search);
const START_T = parseFloat(Q.get('t') || '0') || 0;   // テスト用: 開始時刻をずらす
const NOHINT = Q.has('nohint');
const SPEED = clamp0(parseInt(Q.get('speed') || '1', 10) || 1);   // テスト用: 早送り
function clamp0(v) { return Math.max(1, Math.min(8, v)); }

const VH = 834;          // 仮想座標の高さ（幅は画面比で決まる）
const WALL = 300;        // 壁と床の境目（仮想y）
const NAP_TOP = 336;     // 撫で跡キャンバスの上端

let W = 0, H = 0, DPR = 1, U = 1, S = 1, VW = 1194;
const L = {};

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (k, dt) => 1 - Math.exp(-k * dt);
const ds = (y) => 0.82 + 0.36 * (y - WALL) / (VH - WALL);   // 奥行きによる大きさ
function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 0.75; }
function rrect(g, x, y, w, h, r) {
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function base() { ctx.setTransform(S, 0, 0, S, 0, 0); }
// 平行移動 → 縦つぶし → 回転 → 拡大
function setT(g, sx, sy, rot, sq, k, sc) {
  const c = Math.cos(rot), s = Math.sin(rot);
  g.setTransform(sc * k * c, sc * sq * k * s, -sc * k * s, sc * sq * k * c, sc * sx, sc * sy);
}

// ------------------------------------------------------------ 音
const audio = (() => {
  let AC = null, master = null, noiseBuf = null, rubGain = null, fanGain = null, fanFilter = null;
  let lastPito = 0, lastPo = 0, lastCrk = 0;
  const PENT = [784, 880, 988, 1175, 1319, 1568, 1760];
  function unlock() {
    try {
      if (!AC) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        AC = new Ctor();
        master = AC.createGain(); master.gain.value = 0.6;
        const comp = AC.createDynamicsCompressor();
        comp.threshold.value = -18; comp.ratio.value = 4;
        master.connect(comp); comp.connect(AC.destination);
        noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // こすれる音（ずっと鳴らして音量で制御）
        const rs = AC.createBufferSource(); rs.buffer = noiseBuf; rs.loop = true;
        const rf = AC.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 2100; rf.Q.value = 0.6;
        const rl = AC.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 5200;
        rubGain = AC.createGain(); rubGain.gain.value = 0;
        rs.connect(rf); rf.connect(rl); rl.connect(rubGain); rubGain.connect(master); rs.start();
        // ファンヒーターの送風音
        const fs = AC.createBufferSource(); fs.buffer = noiseBuf; fs.loop = true; fs.playbackRate.value = 0.7;
        fanFilter = AC.createBiquadFilter(); fanFilter.type = 'lowpass'; fanFilter.frequency.value = 300;
        fanGain = AC.createGain(); fanGain.gain.value = 0;
        fs.connect(fanFilter); fanFilter.connect(fanGain); fanGain.connect(master); fs.start();
      }
      if (AC.state !== 'running') AC.resume();
      // iOS 向けの無音再生
      const b = AC.createBuffer(1, 1, 22050), s = AC.createBufferSource();
      s.buffer = b; s.connect(AC.destination); s.start(0);
    } catch (e) { /* 音が出せなくても遊べる */ }
  }
  const ok = () => AC && master;
  function tone(freq, dur, vol, type, when, glideTo) {
    if (!ok()) return;
    const t = AC.currentTime + (when || 0);
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, freq, q, vol, type, when, sweepTo) {
    if (!ok()) return;
    const t = AC.currentTime + (when || 0);
    const s = AC.createBufferSource(); s.buffer = noiseBuf;
    const f = AC.createBiquadFilter(); f.type = type || 'bandpass';
    f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = AC.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  return {
    unlock,
    suspend() { if (AC && AC.state === 'running') AC.suspend(); },
    rub(v) { if (rubGain) rubGain.gain.setTargetAtTime(v, AC.currentTime, 0.04); },
    fan(v) {
      if (!fanGain) return;
      fanGain.gain.setTargetAtTime(v * 0.07, AC.currentTime, 0.5);
      fanFilter.frequency.setTargetAtTime(260 + v * 420, AC.currentTime, 0.6);
    },
    crackle() {
      if (!ok() || AC.currentTime - lastCrk < 0.03) return;
      lastCrk = AC.currentTime;
      noise(0.012, rand(3500, 6500), 1.5, 0.03, 'highpass');
    },
    pito() {     // 紙が下敷きに吸い付く
      if (!ok() || AC.currentTime - lastPito < 0.05) return;
      lastPito = AC.currentTime;
      const f = PENT[(Math.random() * PENT.length) | 0];
      tone(f, 0.13, 0.028, 'triangle');
      noise(0.015, 5000, 1, 0.012, 'highpass');
    },
    po() {       // 壁に貼り付く
      if (!ok() || AC.currentTime - lastPo < 0.09) return;
      lastPo = AC.currentTime;
      const f = PENT[(Math.random() * 4) | 0] * 0.5;
      tone(f, 0.2, 0.026, 'sine');
    },
    pa() {       // パッと飛ぶ
      noise(0.1, 1700, 0.7, 0.1, 'bandpass', 0, 3200);
      tone(1047, 0.4, 0.035, 'sine', 0.0);
      tone(1319, 0.4, 0.032, 'sine', 0.06);
      tone(1568, 0.5, 0.03, 'sine', 0.12);
      tone(2093, 0.55, 0.02, 'sine', 0.18);
    },
    flick() {
      noise(0.07, 2600, 0.8, 0.06, 'bandpass');
      tone(PENT[(Math.random() * PENT.length) | 0], 0.18, 0.025, 'sine', 0.02);
    },
    pon() { tone(620, 0.14, 0.03, 'sine', 0, 760); },
    beep() { tone(2050, 0.14, 0.045, 'sine'); },
    whoosh() { noise(2.4, 260, 0.9, 0.09, 'bandpass', 0, 1300); },
    rustle() { noise(0.14, 3400, 1.1, 0.02, 'bandpass'); },
  };
})();

// ------------------------------------------------------------ レイアウト
const SW = 236, SH = 168;   // 下敷きの大きさ（仮想px）
let bg, collage, cctx, nap, nctx, fog, fctx, fogBase, sunPatch, glowSpr, blobSpr, sheetShSpr, glassGrad;
let brushLight, brushDark;
const NR_F = 0.5, FR_F = 0.5;   // 撫で跡・結露キャンバスの解像度係数

function layout() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  U = H / VH; S = U * DPR; VW = W / U;

  const ww = Math.round(clamp(VW * 0.37, 300, 470));
  const wx = Math.round(clamp(VW * 0.36, 250, VW - ww - 260));
  L.win = { x: wx, y: 48, w: ww, h: 208 };
  const half = ww / 2;
  L.panes = [
    { x: wx + 8, y: L.win.y + 8, w: half + 5 - 16, h: L.win.h - 16 },
    { x: wx + half - 5 + 8, y: L.win.y + 8, w: half + 5 - 16, h: L.win.h - 16 },
  ];
  L.railY = L.win.y + L.win.h - 40;
  L.heater = { x: 20, y: 250, w: 94, h: 114, dx: 58, dy: 20 };
  L.vent = { x: L.heater.x + L.heater.w + L.heater.dx * 0.6, y: 336 };
  L.blanket = { tl: [VW * 0.16, 360], tr: [VW - 24, 349], br: [VW + 60, VH + 60], bl: [VW * 0.055, VH + 60] };
  L.shelf = { x: VW - 208, y: 150, w: 168, bot: WALL + 26 };
  // 窓から差し込む日だまり
  const w = L.win;
  L.sun = {
    t0: [w.x - 120, 470], t1: [w.x + w.w - 120, 470],
    b1: [w.x + w.w - 250, 712], b0: [w.x - 250, 712],
  };
}

// ------------------------------------------------------------ 背景
function buildBG() {
  release(bg);
  bg = mk(cv.width, cv.height);
  const g = bg.getContext('2d');
  g.setTransform(S, 0, 0, S, 0, 0);
  drawWall(g);
  drawWindow(g);
  drawCurtains(g);
  drawFloor(g);
  if (VW > 900) drawShelf(g);
  drawBlanket(g);
  drawHeater(g);
}

function drawWall(g) {
  const w = L.win;
  const lg = g.createLinearGradient(0, 0, 0, WALL);
  lg.addColorStop(0, '#f8f2e7'); lg.addColorStop(1, '#f0e6d5');
  g.fillStyle = lg; g.fillRect(0, 0, VW, WALL);
  g.fillStyle = 'rgba(206,186,160,0.10)';
  for (let x = 8; x < VW; x += 34) g.fillRect(x, 0, 14, WALL);
  g.fillStyle = 'rgba(240,150,165,0.16)';
  for (let y = 20, r = 0; y < WALL - 24; y += 30, r++) {
    for (let x = (r % 2) * 17 + 23; x < VW; x += 34) { g.beginPath(); g.arc(x, y, 2.1, 0, TAU); g.fill(); }
  }
  // 窓からの明るさ
  const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
  const rg = g.createRadialGradient(cx, cy, 60, cx, cy, VW * 0.62);
  rg.addColorStop(0, 'rgba(255,253,246,0.6)'); rg.addColorStop(1, 'rgba(255,253,246,0)');
  g.fillStyle = rg; g.fillRect(0, 0, VW, WALL);
  const hg = g.createLinearGradient(0, 0, VW, 0);
  hg.addColorStop(0, 'rgba(120,92,66,0.13)'); hg.addColorStop(0.16, 'rgba(120,92,66,0)');
  hg.addColorStop(0.84, 'rgba(120,92,66,0)'); hg.addColorStop(1, 'rgba(120,92,66,0.11)');
  g.fillStyle = hg; g.fillRect(0, 0, VW, WALL);
  const tg = g.createLinearGradient(0, 0, 0, 40);
  tg.addColorStop(0, 'rgba(140,110,80,0.10)'); tg.addColorStop(1, 'rgba(140,110,80,0)');
  g.fillStyle = tg; g.fillRect(0, 0, VW, 40);
  // 幅木
  g.fillStyle = '#ebdfcb'; g.fillRect(0, WALL - 16, VW, 16);
  g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(0, WALL - 16, VW, 2);
  g.fillStyle = 'rgba(120,90,60,0.16)'; g.fillRect(0, WALL - 3, VW, 3);
}

function drawWindow(g) {
  const { x, y, w, h } = L.win;
  // 木の窓枠
  g.save();
  g.shadowColor = 'rgba(90,60,30,0.25)'; g.shadowBlur = 10 * S; g.shadowOffsetY = 3 * S;
  g.fillStyle = '#e9d6b6';
  g.fillRect(x - 16, y - 16, w + 32, h + 32);
  g.restore();
  const fg = g.createLinearGradient(0, y - 16, 0, y + h + 16);
  fg.addColorStop(0, '#f1e2c7'); fg.addColorStop(1, '#dcc39c');
  g.fillStyle = fg; g.fillRect(x - 16, y - 16, w + 32, h + 32);

  // 外の景色
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  const sky = g.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#8fc4ee'); sky.addColorStop(0.6, '#cfe7fa'); sky.addColorStop(1, '#eef7fd');
  g.fillStyle = sky; g.fillRect(x, y, w, h);
  // 遠くの山
  g.fillStyle = '#e4edf6';
  g.beginPath(); g.moveTo(x, y + h * 0.62);
  for (let i = 0; i <= 10; i++) {
    const px = x + (w * i) / 10;
    g.lineTo(px, y + h * (0.5 + 0.1 * Math.sin(i * 1.7 + 0.4)));
  }
  g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill();
  // 家々
  const R = rng(7);
  const houses = [[0.06, 0.58, 0.26], [0.36, 0.63, 0.22], [0.66, 0.55, 0.28]];
  for (const [fx, fy, fw] of houses) {
    const hx = x + w * fx, hy = y + h * fy, hw = w * fw, hh = h * 0.26;
    g.fillStyle = '#f1e8da'; g.fillRect(hx, hy, hw, hh + 40);
    g.fillStyle = 'rgba(120,110,100,0.12)'; g.fillRect(hx + hw * 0.7, hy, hw * 0.3, hh + 40);
    g.fillStyle = '#a9c6de'; g.fillRect(hx + hw * 0.18, hy + hh * 0.3, hw * 0.2, hh * 0.28);
    g.fillStyle = '#fff6dc'; g.fillRect(hx + hw * 0.55, hy + hh * 0.3, hw * 0.16, hh * 0.28);
    // 屋根と雪
    g.fillStyle = '#6d7d92';
    g.beginPath(); g.moveTo(hx - 10, hy + 4); g.lineTo(hx + hw * 0.5, hy - hh * 0.55);
    g.lineTo(hx + hw + 10, hy + 4); g.closePath(); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(hx - 12, hy - 1); g.lineTo(hx + hw * 0.5, hy - hh * 0.62);
    g.lineTo(hx + hw + 12, hy - 1);
    for (let k = 8; k >= 0; k--) g.lineTo(hx - 12 + (hw + 24) * (k / 8), hy + 3 + R() * 5 - Math.abs(k - 4) * 1.5);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(160,190,220,0.35)';
    g.fillRect(hx - 12, hy + 2, hw + 24, 3);
  }
  // 雪をかぶった木
  const tx = x + w * 0.86, ty = y + h * 0.92;
  g.strokeStyle = '#7b6555'; g.lineCap = 'round';
  const branch = (bx, by, a, len, wd, d) => {
    const ex = bx + Math.cos(a) * len, ey = by + Math.sin(a) * len;
    g.lineWidth = wd; g.strokeStyle = '#7b6555';
    g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.stroke();
    if (d > 1) {
      g.lineWidth = wd * 0.6; g.strokeStyle = '#ffffff';
      g.beginPath(); g.moveTo(bx, by - wd * 0.5); g.lineTo(ex, ey - wd * 0.5); g.stroke();
    }
    if (d <= 0) return;
    branch(ex, ey, a - 0.45 - R() * 0.2, len * 0.72, wd * 0.68, d - 1);
    branch(ex, ey, a + 0.4 + R() * 0.2, len * 0.7, wd * 0.68, d - 1);
  };
  branch(tx, ty, -Math.PI / 2, h * 0.22, 6, 4);
  // 地面の雪
  g.fillStyle = '#fbfdff';
  g.beginPath(); g.moveTo(x, y + h * 0.86);
  g.quadraticCurveTo(x + w * 0.5, y + h * 0.8, x + w, y + h * 0.87);
  g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill();
  // ベランダの手すり
  g.fillStyle = '#a9b3bf'; g.fillRect(x, L.railY, w, 6);
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x, L.railY, w, 1.5);
  g.fillStyle = '#b8c1cc';
  for (let px = x + 10; px < x + w; px += 26) g.fillRect(px, L.railY + 6, 3, h);
  g.restore();

  // アルミのサッシ（引き違い窓）
  const half = w / 2;
  const sash = (sx, sw) => {
    g.fillStyle = '#dfe3e8';
    g.fillRect(sx, y, sw, 8); g.fillRect(sx, y + h - 8, sw, 8);
    g.fillRect(sx, y, 8, h); g.fillRect(sx + sw - 8, y, 8, h);
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillRect(sx, y, sw, 1.5); g.fillRect(sx, y, 1.5, h);
    g.fillStyle = 'rgba(80,90,105,0.25)';
    g.fillRect(sx + 7, y + 7, sw - 14, 1.2); g.fillRect(sx + 7, y + 7, 1.2, h - 14);
  };
  sash(x, half + 5);
  sash(x + half - 5, half + 5);
  g.fillStyle = '#9aa3ad'; g.fillRect(x + half - 2, y + h * 0.45, 4, 18);   // クレセント
  // ガラスの映り込み
  g.save();
  g.beginPath(); for (const p of L.panes) g.rect(p.x, p.y, p.w, p.h); g.clip();
  g.fillStyle = 'rgba(255,255,255,0.16)';
  for (const p of L.panes) {
    g.beginPath(); g.moveTo(p.x + p.w * 0.15, p.y); g.lineTo(p.x + p.w * 0.42, p.y);
    g.lineTo(p.x + p.w * 0.05, p.y + p.h); g.lineTo(p.x - p.w * 0.22, p.y + p.h); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(p.x + p.w * 0.52, p.y); g.lineTo(p.x + p.w * 0.6, p.y);
    g.lineTo(p.x + p.w * 0.23, p.y + p.h); g.lineTo(p.x + p.w * 0.15, p.y + p.h); g.closePath(); g.fill();
  }
  g.restore();
  // 内側の窓台
  g.fillStyle = '#f3e5cb'; g.fillRect(x - 28, y + h + 12, w + 56, 7);
  g.fillStyle = '#d9c29d'; g.fillRect(x - 28, y + h + 19, w + 56, 7);
  g.fillStyle = 'rgba(90,60,30,0.12)'; g.fillRect(x - 24, y + h + 26, w + 48, 4);
}

function drawCurtains(g) {
  const { x, y, w, h } = L.win;
  // カーテンレール
  g.fillStyle = '#c49a6c'; g.fillRect(x - 118, y - 34, w + 236, 7);
  g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x - 118, y - 34, w + 236, 2);
  g.fillStyle = '#b48858';
  g.beginPath(); g.arc(x - 120, y - 30.5, 6, 0, TAU); g.arc(x + w + 120, y - 30.5, 6, 0, TAU); g.fill();
  const bottom = WALL - 24;
  const one = (x0, x1, flip) => {
    const outer = flip ? x1 : x0, inner = flip ? x0 : x1, dir = flip ? -1 : 1;
    const tieY = y + h * 0.62;
    g.save();
    g.beginPath();
    g.moveTo(outer, y - 28);
    g.lineTo(inner, y - 28);
    g.bezierCurveTo(inner, y + 40, outer + dir * 44, tieY - 40, outer + dir * 40, tieY);
    g.bezierCurveTo(outer + dir * 36, tieY + 30, inner - dir * 8, bottom - 30, inner - dir * 4, bottom);
    g.lineTo(outer, bottom);
    g.closePath();
    g.shadowColor = 'rgba(110,60,60,0.22)'; g.shadowBlur = 8 * S; g.shadowOffsetX = 2 * S * dir; g.shadowOffsetY = 2 * S;
    const cg = g.createLinearGradient(x0, 0, x1, 0);
    const n = 7;
    for (let i = 0; i <= n; i++) {
      cg.addColorStop(i / n, i % 2 ? '#f6cfd5' : '#ecb6bf');
    }
    g.fillStyle = cg; g.fill();
    g.restore();
    // タッセル
    g.fillStyle = '#e39aa8';
    g.beginPath(); g.ellipse(outer + dir * 22, tieY, 26, 6, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.ellipse(outer + dir * 22, tieY - 2, 22, 2, 0, 0, TAU); g.fill();
  };
  one(x - 104, x - 18, false);
  one(x + w + 18, x + w + 104, true);
}

function drawFloor(g) {
  const fg = g.createLinearGradient(0, WALL, 0, VH);
  fg.addColorStop(0, '#dfc19a'); fg.addColorStop(1, '#cfa77c');
  g.fillStyle = fg; g.fillRect(0, WALL, VW, VH - WALL);
  const R = rng(3);
  let y = WALL, h = 15;
  while (y < VH) {
    g.fillStyle = 'rgba(115,78,42,0.22)'; g.fillRect(0, y, VW, 1.2);
    g.fillStyle = 'rgba(255,240,215,0.18)'; g.fillRect(0, y + 1.2, VW, 1);
    let x = -R() * 200;
    while (x < VW) {
      x += 160 + R() * 160;
      g.fillStyle = 'rgba(115,78,42,0.18)'; g.fillRect(x, y, 1.2, h);
    }
    for (let k = 0; k < 5; k++) {
      g.fillStyle = R() < 0.5 ? 'rgba(255,240,215,0.07)' : 'rgba(120,80,40,0.06)';
      g.fillRect(R() * VW, y + 2 + R() * (h - 4), 60 + R() * 200, 1);
    }
    y += h; h *= 1.09;
  }
  // 壁際の影
  const sg = g.createLinearGradient(0, WALL, 0, WALL + 22);
  sg.addColorStop(0, 'rgba(90,60,30,0.22)'); sg.addColorStop(1, 'rgba(90,60,30,0)');
  g.fillStyle = sg; g.fillRect(0, WALL, VW, 22);
}

function drawShelf(g) {
  const s = L.shelf, x = s.x, y = s.y, w = s.w, b = s.bot;
  g.save();
  g.shadowColor = 'rgba(80,50,20,0.28)'; g.shadowBlur = 10 * S; g.shadowOffsetX = -3 * S; g.shadowOffsetY = 3 * S;
  g.fillStyle = '#f5efe5'; g.fillRect(x, y, w, b - y);
  g.restore();
  // 天板と側面
  g.fillStyle = '#fbf8f2';
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w + 10, y - 12); g.lineTo(x + 10, y - 12); g.closePath(); g.fill();
  g.fillStyle = '#e3d9c9';
  g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w + 10, y - 12); g.lineTo(x + w + 10, b - 12); g.lineTo(x + w, b); g.closePath(); g.fill();
  const mid = (y + b) / 2;
  const inner = (iy, ih) => {
    const ig = g.createLinearGradient(0, iy, 0, iy + ih);
    ig.addColorStop(0, '#c9b9a0'); ig.addColorStop(0.3, '#e0d3bf'); ig.addColorStop(1, '#e6dbc9');
    g.fillStyle = ig; g.fillRect(x + 9, iy, w - 18, ih);
  };
  inner(y + 9, mid - y - 14);
  inner(mid + 5, b - mid - 14);
  // 絵本
  const R = rng(11);
  const cols = ['#e5554f', '#3f7fd0', '#f2c43d', '#4bb071', '#f08bb0', '#7a5bd0', '#f39a3b', '#2fa6a8'];
  let bx = x + 13;
  const shelfBottom = mid - 5;
  for (let i = 0; i < 9 && bx < x + w - 30; i++) {
    const bw = 9 + R() * 8, bh = (mid - y - 22) * (0.7 + R() * 0.28);
    g.fillStyle = cols[i % cols.length];
    g.fillRect(bx, shelfBottom - bh, bw, bh);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(bx + 1.5, shelfBottom - bh + 4, 1.5, bh - 8);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(bx, shelfBottom - bh * 0.75, bw, 3);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(bx + bw - 1.5, shelfBottom - bh, 1.5, bh);
    bx += bw + 1;
  }
  // 斜めに立てかけた本
  g.save(); g.translate(bx + 4, shelfBottom); g.rotate(0.32);
  g.fillStyle = '#f2c43d'; g.fillRect(0, -(mid - y - 26), 14, mid - y - 26);
  g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(2, -(mid - y - 30), 2, mid - y - 34);
  g.restore();
  // 下段：花紙の袋と積み木
  const py = b - 14;
  const layers = ['#ff7eb0', '#ffd23f', '#7ed957', '#45cfc0', '#9b6cf0', '#ff9248', '#ff5a6e', '#ffc2d9'];
  for (let i = 0; i < layers.length; i++) {
    g.fillStyle = layers[i];
    g.fillRect(x + 16, py - 6 - i * 3.6, 72, 3.6);
  }
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(x + 13, py - 40, 78, 34);
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(x + 20, py - 38, 5, 30);
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1; g.strokeRect(x + 13, py - 40, 78, 34);
  g.fillStyle = '#e8c48c'; g.fillRect(x + 100, py - 22, 22, 22);
  g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(x + 100, py - 22, 22, 3);
  g.fillStyle = '#d9a86a';
  g.beginPath(); g.moveTo(x + 126, py); g.lineTo(x + 138, py - 22); g.lineTo(x + 150, py); g.closePath(); g.fill();
}

function blanketPath(g) {
  const b = L.blanket;
  g.beginPath();
  g.moveTo(b.tl[0], b.tl[1]);
  g.bezierCurveTo(lerp(b.tl[0], b.tr[0], 0.33), b.tl[1] - 7, lerp(b.tl[0], b.tr[0], 0.66), b.tr[1] + 8, b.tr[0], b.tr[1]);
  g.quadraticCurveTo(b.tr[0] + 30, (b.tr[1] + b.br[1]) / 2, b.br[0], b.br[1]);
  g.lineTo(b.bl[0], b.bl[1]);
  g.quadraticCurveTo(lerp(b.tl[0], b.bl[0], 0.5) - 14, (b.tl[1] + b.bl[1]) / 2, b.tl[0], b.tl[1]);
  g.closePath();
}
function blanketTopY(x) {
  const b = L.blanket;
  const t = clamp((x - b.tl[0]) / (b.tr[0] - b.tl[0]), 0, 1);
  // ベジェの近似
  const y0 = b.tl[1], y3 = b.tr[1], y1 = b.tl[1] - 7, y2 = b.tr[1] + 8;
  const it = 1 - t;
  return it * it * it * y0 + 3 * it * it * t * y1 + 3 * it * t * t * y2 + t * t * t * y3;
}
function onBlanket(x, y) {
  const b = L.blanket;
  const left = lerp(b.tl[0], b.bl[0], clamp((y - b.tl[1]) / (b.bl[1] - b.tl[1]), 0, 1)) - 6;
  return x > left && x < b.tr[0] + 10 && y > blanketTopY(x) + 4;
}

function softStroke(g, path, color, width, blur) {
  g.save();
  g.shadowColor = color; g.shadowBlur = blur * S; g.shadowOffsetX = 10000 * S; g.shadowOffsetY = 0;
  g.translate(-10000, 0);
  path(g);
  g.lineWidth = width; g.strokeStyle = '#000'; g.lineCap = 'round'; g.stroke();
  g.restore();
}

function drawBlanket(g) {
  const b = L.blanket;
  // 床への影
  g.save();
  g.shadowColor = 'rgba(70,50,30,0.35)'; g.shadowBlur = 14 * S; g.shadowOffsetY = 4 * S;
  blanketPath(g); g.fillStyle = '#bac7ee'; g.fill();
  g.restore();
  g.save();
  blanketPath(g); g.clip();
  const bgG = g.createLinearGradient(0, b.tl[1], 0, VH);
  bgG.addColorStop(0, '#d5ddf7'); bgG.addColorStop(1, '#b9c6ee');
  g.fillStyle = bgG; g.fillRect(0, b.tr[1] - 10, VW, VH);
  // 光のあたり
  const lg = g.createRadialGradient(L.win.x + L.win.w * 0.3, 560, 40, L.win.x, 560, VW * 0.6);
  lg.addColorStop(0, 'rgba(255,255,255,0.22)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lg; g.fillRect(0, 300, VW, VH);
  // しわ（やわらかい起伏）
  const R = rng(5);
  for (let i = 0; i < 6; i++) {
    const x0 = VW * (0.12 + R() * 0.7), y0 = 390 + R() * 360;
    const x1 = x0 + 140 + R() * 220, y1 = y0 + (R() - 0.5) * 120;
    const cx = (x0 + x1) / 2 + (R() - 0.5) * 80, cy = (y0 + y1) / 2 + (R() - 0.5) * 70;
    softStroke(g, (h) => { h.beginPath(); h.moveTo(x0, y0 + 9); h.quadraticCurveTo(cx, cy + 9, x1, y1 + 9); }, 'rgba(80,92,160,0.10)', 16, 18);
    softStroke(g, (h) => { h.beginPath(); h.moveTo(x0, y0); h.quadraticCurveTo(cx, cy, x1, y1); }, 'rgba(255,255,255,0.34)', 12, 12);
  }
  // 毛並み（デバイス解像度のパターン）
  const nz = mk(128, 128), ng = nz.getContext('2d');
  const RN = rng(9);
  for (let i = 0; i < 2600; i++) {
    ng.fillStyle = RN() < 0.55 ? `rgba(255,255,255,${0.05 + RN() * 0.12})` : `rgba(60,70,140,${0.04 + RN() * 0.09})`;
    ng.fillRect(RN() * 128, RN() * 128, 1 + RN(), 1 + RN());
  }
  ng.lineWidth = 0.8;
  for (let i = 0; i < 160; i++) {
    const px = RN() * 128, py = RN() * 128;
    ng.strokeStyle = RN() < 0.6 ? 'rgba(255,255,255,0.16)' : 'rgba(60,70,140,0.12)';
    ng.beginPath(); ng.moveTo(px, py); ng.quadraticCurveTo(px + 2, py - 2, px + 3 + RN() * 2, py + RN() * 2); ng.stroke();
  }
  const pat = g.createPattern(nz, 'repeat');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = pat; g.fillRect(0, 0, bg.width, bg.height);
  g.setTransform(S, 0, 0, S, 0, 0);
  // 縁のサテン（毛布のヘリ）
  const bandH = 26;
  const top = (h, off) => {
    h.moveTo(b.tl[0] - 30, b.tl[1] + off);
    h.bezierCurveTo(lerp(b.tl[0], b.tr[0], 0.33), b.tl[1] - 7 + off, lerp(b.tl[0], b.tr[0], 0.66), b.tr[1] + 8 + off, b.tr[0] + 40, b.tr[1] + off);
  };
  g.beginPath(); top(g, -4);
  g.lineTo(b.tr[0] + 40, b.tr[1] + bandH);
  g.bezierCurveTo(lerp(b.tl[0], b.tr[0], 0.66), b.tr[1] + 8 + bandH, lerp(b.tl[0], b.tr[0], 0.33), b.tl[1] - 7 + bandH, b.tl[0] - 30, b.tl[1] + bandH);
  g.closePath();
  const sg = g.createLinearGradient(0, b.tr[1] - 8, 0, b.tl[1] + bandH);
  sg.addColorStop(0, '#eef0fc'); sg.addColorStop(0.3, '#ffffff'); sg.addColorStop(0.55, '#dfe3f7');
  sg.addColorStop(0.8, '#f4f5fe'); sg.addColorStop(1, '#c9d0ef');
  g.fillStyle = sg; g.fill();
  g.beginPath(); top(g, bandH - 3);
  g.setLineDash([5, 4]); g.lineWidth = 1; g.strokeStyle = 'rgba(110,120,175,0.45)'; g.stroke();
  g.setLineDash([]);
  g.beginPath(); top(g, bandH + 1);
  g.lineWidth = 2; g.strokeStyle = 'rgba(80,92,160,0.12)'; g.stroke();
  g.restore();
  blanketPath(g); g.lineWidth = 1.5; g.strokeStyle = 'rgba(90,100,160,0.22)'; g.stroke();
}

function heaterGeom() {
  const h = L.heater;
  const x = h.x, y = h.y, w = h.w, hh = h.h, dx = h.dx, dy = h.dy;
  return {
    side: [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]],
    top: [[x, y], [x + w, y], [x + w + dx, y - dy], [x + dx, y - dy]],
    front: [[x + w, y], [x + w + dx, y - dy], [x + w + dx, y + hh - dy], [x + w, y + hh]],
    grille: (t0, t1) => {
      const a = y + hh * t0, b2 = y + hh * t1;
      return [[x + w + 6, a], [x + w + dx - 6, a - dy + 4], [x + w + dx - 6, b2 - dy + 2], [x + w + 6, b2 - 2]];
    },
    lamp: [x + w + dx * 0.62, y + hh * 0.2 - dy * 0.62],
  };
}
function poly(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }

function drawHeater(g) {
  const hg = heaterGeom(), h = L.heater;
  // 床の影
  g.save();
  g.shadowColor = 'rgba(60,40,20,0.4)'; g.shadowBlur = 12 * S; g.shadowOffsetY = 4 * S;
  poly(g, [[h.x - 4, h.y + h.h], [h.x + h.w, h.y + h.h], [h.x + h.w + h.dx + 4, h.y + h.h - h.dy], [h.x + h.dx, h.y + h.h - h.dy]]);
  g.fillStyle = 'rgba(60,40,20,0.3)'; g.fill();
  g.restore();
  // 側面
  poly(g, hg.side);
  const sg = g.createLinearGradient(h.x, 0, h.x + h.w, 0);
  sg.addColorStop(0, '#e7e2d8'); sg.addColorStop(1, '#f2eee6');
  g.fillStyle = sg; g.fill();
  // 天面
  poly(g, hg.top); g.fillStyle = '#fbf9f5'; g.fill();
  g.fillStyle = '#9a9286';
  g.beginPath(); g.ellipse(h.x + h.w * 0.32 + h.dx * 0.5, h.y - h.dy * 0.5, 18, 3.4, -0.08, 0, TAU); g.fill();
  // 正面
  poly(g, hg.front); g.fillStyle = '#ece6da'; g.fill();
  poly(g, hg.grille(0.42, 0.9)); g.fillStyle = '#5b4d45'; g.fill();
  // ルーバー
  const gr = hg.grille(0.42, 0.9);
  g.strokeStyle = 'rgba(210,195,180,0.55)'; g.lineWidth = 1.4;
  for (let i = 1; i < 7; i++) {
    const t = i / 7;
    g.beginPath();
    g.moveTo(lerp(gr[0][0], gr[3][0], t), lerp(gr[0][1], gr[3][1], t));
    g.lineTo(lerp(gr[1][0], gr[2][0], t), lerp(gr[1][1], gr[2][1], t));
    g.stroke();
  }
  // 操作パネル（文字なし）
  const pX = h.x + h.w + 8, pY = h.y + 10;
  g.fillStyle = '#d8d0c2';
  poly(g, [[pX, pY], [pX + h.dx - 16, pY - h.dy + 6], [pX + h.dx - 16, pY - h.dy + 26], [pX, pY + 20]]); g.fill();
  g.fillStyle = '#4e5a52';
  poly(g, [[pX + 4, pY + 6], [pX + 22, pY], [pX + 22, pY + 9], [pX + 4, pY + 15]]); g.fill();
  // 輪郭
  g.lineWidth = 1; g.strokeStyle = 'rgba(120,100,80,0.35)';
  poly(g, hg.side); g.stroke(); poly(g, hg.top); g.stroke(); poly(g, hg.front); g.stroke();
  // 側面のスリット
  g.fillStyle = 'rgba(120,105,90,0.25)';
  for (let i = 0; i < 5; i++) g.fillRect(h.x + 14, h.y + 18 + i * 7, h.w * 0.4, 2);
  g.fillStyle = '#5c544c'; g.fillRect(h.x, h.y + h.h - 4, h.w, 4);
}

// ------------------------------------------------------------ スプライト
const TS = 112;
const TCOL = ['#ff7eb0', '#ffd23f', '#ff9248', '#7ed957', '#45cfc0', '#9b6cf0', '#ff5a6e', '#ffc2d9'];
const RCOL = ['#e63950', '#ff6fa5', '#f2b632', '#3d8fe0', '#2fb86b', '#8b5cf6'];
let tSprites = [];

function makeTissue(col, seed) {
  const R = rng(seed);
  const ar = 0.75 + R() * 0.5;
  const hw = TS * 0.36 * Math.sqrt(ar), hh = TS * 0.36 / Math.sqrt(ar);
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [x + (R() - 0.5) * TS * 0.12, y + (R() - 0.5) * TS * 0.12]);
  const pts = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    const nx = -(b[1] - a[1]), ny = b[0] - a[0], nl = Math.hypot(nx, ny) || 1;
    for (let j = 0; j < 6; j++) {
      const t = j / 6, jit = j === 0 ? 0 : (R() - 0.5) * TS * 0.035;
      pts.push([lerp(a[0], b[0], t) + (nx / nl) * jit, lerp(a[1], b[1], t) + (ny / nl) * jit]);
    }
  }
  const c = mk(TS, TS), g = c.getContext('2d');
  g.translate(TS / 2, TS / 2);
  const path = (h, k) => { h.beginPath(); pts.forEach((p, i) => (i ? h.lineTo(p[0] * k, p[1] * k) : h.moveTo(p[0] * k, p[1] * k))); h.closePath(); };
  path(g, 1); g.globalAlpha = 0.93; g.fillStyle = col; g.fill(); g.globalAlpha = 1;
  g.save(); path(g, 1); g.clip();
  const lg = g.createLinearGradient(-TS / 2, -TS / 2, TS / 2, TS / 2);
  lg.addColorStop(0, 'rgba(255,255,255,0.34)'); lg.addColorStop(0.5, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(50,20,40,0.13)');
  g.fillStyle = lg; g.fillRect(-TS / 2, -TS / 2, TS, TS);
  for (let k = 0; k < 10; k++) {   // 花紙のしわ
    let x = (R() - 0.5) * TS * 0.8, y = (R() - 0.5) * TS * 0.8, a = R() * TAU;
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 4; s++) { a += (R() - 0.5) * 1.0; x += Math.cos(a) * TS * 0.08; y += Math.sin(a) * TS * 0.08; g.lineTo(x, y); }
    g.strokeStyle = R() < 0.55 ? 'rgba(255,255,255,0.4)' : 'rgba(60,30,50,0.14)';
    g.lineWidth = 1 + R() * 1.5; g.stroke();
  }
  g.restore();
  path(g, 1); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.8; g.stroke();
  // 壁に貼ったときの影
  const sc = mk(TS, TS), sg = sc.getContext('2d');
  sg.translate(TS / 2 - 4000, TS / 2);
  sg.shadowColor = 'rgba(80,50,30,0.42)'; sg.shadowBlur = 5; sg.shadowOffsetX = 4000;
  path(sg, 0.96); sg.fillStyle = '#000'; sg.fill();
  return { img: c, sh: sc };
}

function buildSprites() {
  tSprites = [];
  for (let ci = 0; ci < TCOL.length; ci++) for (let v = 0; v < 3; v++) tSprites.push(makeTissue(TCOL[ci], ci * 7 + v * 131 + 17));
  // 下敷きの光
  glowSpr = mk(128, 96);
  let g = glowSpr.getContext('2d');
  let rg = g.createRadialGradient(64, 48, 10, 64, 48, 64);
  rg.addColorStop(0, 'rgba(205,232,255,0.75)'); rg.addColorStop(0.6, 'rgba(215,236,255,0.35)'); rg.addColorStop(1, 'rgba(225,240,255,0)');
  g.fillStyle = rg; g.setTransform(1, 0, 0, 0.75, 0, 12); g.fillRect(0, -20, 128, 140);
  // 影の丸
  blobSpr = mk(64, 64);
  g = blobSpr.getContext('2d');
  rg = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  rg.addColorStop(0, 'rgba(60,62,120,0.9)'); rg.addColorStop(1, 'rgba(60,62,120,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  // 下敷きの影
  sheetShSpr = mk(160, 120);
  g = sheetShSpr.getContext('2d');
  g.translate(-3000, 0);
  g.shadowColor = 'rgba(40,40,80,0.85)'; g.shadowBlur = 14; g.shadowOffsetX = 3000;
  g.beginPath(); rrect(g, 22, 22, 116, 76, 12); g.fillStyle = '#000'; g.fill();
  // 撫で跡のブラシ
  brushLight = makeBrush(true);
  brushDark = makeBrush(false);
}

function makeBrush(light) {
  const B = 48, c = mk(B, B), g = c.getContext('2d');
  const R = rng(light ? 21 : 33);
  const rg = g.createRadialGradient(B / 2, B / 2, 2, B / 2, B / 2, B / 2);
  rg.addColorStop(0, light ? 'rgba(255,255,255,0.06)' : 'rgba(150,165,228,0.07)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, B, B);
  g.lineCap = 'round';
  for (let i = 0; i < 30; i++) {
    const a = R() * TAU, r = Math.sqrt(R()) * B * 0.4;
    const x = B / 2 + Math.cos(a) * r, y = B / 2 + Math.sin(a) * r * 0.8;
    const len = 7 + R() * 12;
    const white = light ? R() < 0.9 : R() < 0.35;
    g.strokeStyle = white ? `rgba(255,255,255,${0.2 + R() * 0.3})` : `rgba(140,156,225,${0.18 + R() * 0.2})`;
    g.lineWidth = 0.7 + R() * 0.7;
    g.beginPath(); g.moveTo(x - len / 2, y); g.quadraticCurveTo(x, y - 1 + R() * 2, x + len / 2, y + (R() - 0.5) * 1.4); g.stroke();
  }
  return c;
}

function release(c) { if (c) { c.width = 1; c.height = 1; } }   // iOS Safari のキャンバスメモリを早めに返す
function buildNap() {
  const NR = S * NR_F, old = nap;
  nap = mk(VW * NR, (VH - NAP_TOP) * NR);
  nctx = nap.getContext('2d');
  nctx.setTransform(NR, 0, 0, NR, 0, -NAP_TOP * NR);
  blanketPath(nctx); nctx.clip();
  if (old && old.width > 1) {   // 画面サイズが変わっても撫で跡は引き継ぐ
    nctx.save(); nctx.setTransform(1, 0, 0, 1, 0, 0);
    nctx.drawImage(old, 0, 0, nap.width, nap.height); nctx.restore();
    release(old);
  }
}

function buildCollage() {
  release(collage);
  collage = mk(cv.width, Math.ceil(WALL * S));
  cctx = collage.getContext('2d');
  for (const p of wallList) bakeWall(p);
}

function paintFog(alpha) {
  const w = L.win;
  fctx.globalAlpha = alpha;
  const g = fctx.createLinearGradient(0, w.y + w.h * 0.4, 0, w.y + w.h);
  g.addColorStop(0, 'rgba(238,244,250,0)'); g.addColorStop(0.45, 'rgba(238,244,250,0.32)'); g.addColorStop(1, 'rgba(238,244,250,0.66)');
  fctx.fillStyle = g; fctx.fillRect(w.x, w.y + w.h * 0.4, w.w, w.h * 0.6);
  fctx.globalAlpha = 1;
}
function buildFog() {
  const w = L.win, FR = S * FR_F;
  release(fog); release(fogBase);
  fog = mk(w.w * FR, w.h * FR);
  fctx = fog.getContext('2d');
  fctx.setTransform(FR, 0, 0, FR, -w.x * FR, -w.y * FR);
  paintFog(1);
  for (let i = 0; i < 150; i++) {   // 細かな水滴
    const x = w.x + Math.random() * w.w;
    const y = w.y + w.h * (0.55 + Math.pow(Math.random(), 0.7) * 0.45);
    const r = 0.5 + Math.random() * 1.5;
    fctx.fillStyle = 'rgba(150,175,200,0.28)';
    fctx.beginPath(); fctx.arc(x, y + 0.4, r, 0, TAU); fctx.fill();
    fctx.fillStyle = 'rgba(255,255,255,0.55)';
    fctx.beginPath(); fctx.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, TAU); fctx.fill();
  }
  fogBase = mk(fog.width, fog.height);
  fogBase.getContext('2d').drawImage(fog, 0, 0);
}
// 曇りがゆっくり元に戻る（fog = lerp(fog, fogBase, g)）
function reformFog(g) {
  fctx.save();
  fctx.setTransform(1, 0, 0, 1, 0, 0);
  fctx.globalCompositeOperation = 'destination-out';
  fctx.fillStyle = `rgba(0,0,0,${g})`; fctx.fillRect(0, 0, fog.width, fog.height);
  fctx.globalCompositeOperation = 'lighter';
  fctx.globalAlpha = g; fctx.drawImage(fogBase, 0, 0);
  fctx.restore();
}

function buildSun() {
  const s = L.sun;
  const minX = Math.min(s.b0[0], s.t0[0]) - 30, maxX = Math.max(s.t1[0], s.b1[0]) + 30;
  const minY = s.t0[1] - 30, maxY = s.b0[1] + 30;
  L.sunBox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  release(sunPatch);
  sunPatch = mk(L.sunBox.w * S * 0.5, L.sunBox.h * S * 0.5);
  const g = sunPatch.getContext('2d');
  const k = S * 0.5;
  g.setTransform(k, 0, 0, k, -minX * k, -minY * k);
  // 二枚のガラス分の光（真ん中にサッシの影）
  const pane = (a, b) => {
    const p0 = [lerp(s.t0[0], s.t1[0], a), s.t0[1]], p1 = [lerp(s.t0[0], s.t1[0], b), s.t1[1]];
    const p2 = [lerp(s.b0[0], s.b1[0], b), s.b1[1]], p3 = [lerp(s.b0[0], s.b1[0], a), s.b0[1]];
    g.save();
    g.shadowColor = 'rgba(255,236,196,0.95)'; g.shadowBlur = 16 * k; g.shadowOffsetX = 6000 * k;
    g.translate(-6000, 0);
    poly(g, [p0, p1, p2, p3]); g.fillStyle = '#000'; g.fill();
    g.restore();
  };
  pane(0.03, 0.47);
  pane(0.53, 0.97);
}

// ------------------------------------------------------------ 紙
const F_FLOOR = 0, F_AIR = 1, F_JUMP = 2, F_STUCK = 3, F_WALL = 4, F_WANIM = 5;
let papers = [];
const wallList = [];
const MAXSTUCK = 34, MAXWALL = 170;

function basePaper(kind) {
  return {
    kind, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rot: rand(0, TAU), vrot: 0, rise: 0,
    mode: F_FLOOR, flip: rand(0, TAU), flipSpd: 5, phase: rand(0, TAU), launch: -1,
    wallBias: rand(0.1, 1.3), liftK: rand(0.55, 1.15), driftX: 0, noCatch: 0, noWall: 0, leanTo: 0, sq: 0.5, u: 0, v: 0, lrot: 0, jt: 0, jx: 0, jy: 0,
    jrot: 0, jsq: 0.5, jsc: 1, wx: 0, wy: 0, at: 0, spr: null, size: 30,
    len: 0, wid: 0, amp: 0, waves: 0, ph: 0, col: '#fff',
  };
}
function placeOnBlanket(p, clusters) {
  for (let i = 0; i < 40; i++) {
    let x, y;
    if (Math.random() < 0.62) {
      const c = clusters[(Math.random() * clusters.length) | 0];
      x = c.x + gauss() * 85; y = c.y + gauss() * 55;
    } else { x = rand(VW * 0.17, VW - 50); y = rand(405, VH - 30); }
    if (onBlanket(x, y) && y > 405 && y < VH - 26 && x > 70 && x < VW - 40) { p.x = x; p.y = y; return; }
  }
  p.x = VW * 0.5 + rand(-100, 100); p.y = rand(500, 700);
}
function makePapers() {
  papers = [];
  const clusters = [];
  for (let i = 0; i < 7; i++) clusters.push({ x: rand(VW * 0.24, VW * 0.9), y: rand(440, 770) });
  for (let i = 0; i < 150; i++) {
    const p = basePaper(0);
    p.spr = tSprites[(Math.random() * tSprites.length) | 0];
    p.size = i < 112 ? rand(26, 44) : rand(15, 22);
    placeOnBlanket(p, clusters);
    papers.push(p);
  }
  for (let i = 0; i < 18; i++) {
    const p = basePaper(1);
    p.len = rand(72, 118); p.wid = rand(7, 10.5); p.amp = rand(3.5, 7.5); p.waves = rand(1.1, 2.3);
    p.ph = rand(0, TAU); p.col = RCOL[i % RCOL.length]; p.size = p.len * 0.5;
    placeOnBlanket(p, clusters);
    papers.push(p);
  }
}

function ribbonPath(g, p, wig, off) {
  const n = 14, Ln = p.len, A = p.amp;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = (u - 0.5) * Ln;
    const y = A * Math.sin(u * p.waves * Math.PI + p.ph + wig) + off;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
}
function drawRibbon(g, p, wig) {
  g.lineCap = 'butt'; g.lineJoin = 'round';
  ribbonPath(g, p, wig, 0);
  g.lineWidth = p.wid; g.strokeStyle = p.col; g.stroke();
  ribbonPath(g, p, wig, -p.wid * 0.2);
  g.lineWidth = p.wid * 0.3; g.strokeStyle = 'rgba(255,255,255,0.5)'; g.stroke();
}
function ribbonWig(p) {
  if (p.mode === F_AIR) return now * 6 + p.phase;
  if (p.mode === F_FLOOR) return Math.sin(now * 11 + p.phase) * p.rise * 0.7;
  if (p.mode === F_STUCK || p.mode === F_JUMP) return Math.sin(now * 2.5 + p.phase) * 0.35;
  return 0;
}

// 床・空中の紙の描画パラメータ
const PP = { x: 0, y: 0, rot: 0, sq: 0, sc: 1 };
function paperParams(p) {
  const sc = ds(p.y);
  PP.sc = sc; PP.x = p.x; PP.y = p.y - p.z;
  if (p.mode === F_FLOOR) {
    const r = p.rise;
    p.sq = 0.5 + 0.5 * r;
    const per = p.kind ? Math.PI : Math.PI / 2;
    const stand = p.kind ? -Math.PI / 2 + p.leanTo * 0.8 : p.leanTo * 0.6;
    const d = ((((p.rot - stand) % per) + per * 1.5) % per) - per / 2;
    PP.rot = p.rot - d * r + Math.sin(now * 26 + p.phase) * 0.07 * r;
    PP.sq = p.sq;
    PP.y -= r * (p.kind ? p.len * 0.44 : p.size * 0.44) * sc;
  } else {
    p.sq = 0.26 + 0.74 * Math.abs(Math.cos(p.flip));
    PP.rot = p.rot; PP.sq = p.sq;
  }
}
function drawPaperGeneric(p, x, y, rot, sq, sc) {
  if (p.kind === 0) {
    setT(ctx, x, y, rot, sq, (p.size * sc) / TS, S);
    ctx.drawImage(p.spr.img, -TS / 2, -TS / 2);
  } else {
    setT(ctx, x, y, rot, sq, sc, S);
    drawRibbon(ctx, p, ribbonWig(p));
  }
}

// ------------------------------------------------------------ 下敷き
const sheet = { x: 400, y: 640, z: 0, C: 0, tilt: 0, sq: 0.56, vx: 0, stuck: [], dropT: 0, spark: [], cool: 0 };
for (let i = 0; i < 9; i++) sheet.spark.push({ u: 0, v: 0, t: 1, life: 0 });
let rubLevel = 0;

function sheetMatrix() {
  const sh = sheet, sc = ds(sh.y);
  const c = Math.cos(sh.tilt), s = Math.sin(sh.tilt);
  return { a: c * sc, b: s * sc, c: -s * sc * sh.sq, d: c * sc * sh.sq, e: sh.x, f: sh.y - sh.z };
}
function sheetLocalToScreen(m, u, v) {
  return { x: m.a * u + m.c * v + m.e, y: m.b * u + m.d * v + m.f };
}
function hitSheet(x, y, pad) {
  const sc = ds(sheet.y);
  return Math.abs(x - sheet.x) < SW * sc * 0.5 + pad && Math.abs(y - (sheet.y - sheet.z)) < SH * sc * sheet.sq * 0.5 + pad;
}

// ------------------------------------------------------------ 入力
const ptr = { id: null, x: 0, y: 0, sx: 0, sy: 0, t0: 0, drag: false, ox: 0, oy: 0, far: false };
const others = new Map();
let lastInput = 0, everDragged = false, everBurst = false, lastTapAt = -10;

function toV(e) { return [e.clientX / U, e.clientY / U]; }
cv.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  lastInput = now;
  const [x, y] = toV(e);
  if (ptr.id === null) {
    ptr.id = e.pointerId; ptr.x = ptr.sx = x; ptr.y = ptr.sy = y; ptr.t0 = performance.now(); ptr.drag = false;
    if (hitSheet(x, y, 46)) { ptr.ox = sheet.x - x; ptr.oy = sheet.y - sheet.z - y; ptr.far = false; }
    else { ptr.ox = 0; ptr.oy = 0; ptr.far = true; }
  } else {
    others.set(e.pointerId, { sx: x, sy: y, t0: performance.now(), moved: false });
  }
}, { passive: false });
cv.addEventListener('pointermove', (e) => {
  e.preventDefault();
  const [x, y] = toV(e);
  if (e.pointerId === ptr.id) {
    ptr.x = x; ptr.y = y; lastInput = now;
    if (!ptr.drag && Math.hypot(x - ptr.sx, y - ptr.sy) > 10) { ptr.drag = true; everDragged = true; }
  } else {
    const o = others.get(e.pointerId);
    if (o && Math.hypot(x - o.sx, y - o.sy) > 14) o.moved = true;
  }
}, { passive: false });
function pointerEnd(e) {
  audio.unlock();
  const [x, y] = toV(e);
  if (e.pointerId === ptr.id) {
    if (!ptr.drag && e.type === 'pointerup' && performance.now() - ptr.t0 < 600) tap(x, y);
    ptr.id = null; ptr.drag = false;
  } else {
    const o = others.get(e.pointerId);
    if (o && !o.moved && e.type === 'pointerup' && performance.now() - o.t0 < 600) tap(o.sx, o.sy);
    others.delete(e.pointerId);
  }
  lastInput = now;
}
cv.addEventListener('pointerup', pointerEnd);
cv.addEventListener('pointercancel', pointerEnd);
window.addEventListener('touchend', () => audio.unlock(), { passive: true });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) audio.suspend(); });

// ------------------------------------------------------------ 効果
const ripples = [], sparks = [], rings = [];
function ripple(x, y) { ripples.push({ x, y, t: 0 }); }
function sparkle(x, y, s) { if (sparks.length < 60) sparks.push({ x, y, t: 0, life: rand(0.25, 0.45), s: s || rand(5, 9) }); }

function tap(x, y) {
  lastTapAt = now;
  if (sheet.stuck.length && hitSheet(x, y, 70)) { burst(); return; }
  let n = 0;
  for (const p of papers) {
    if (p.mode !== F_FLOOR) continue;
    const py = p.y - p.rise * p.size * 0.4;
    const d = Math.hypot(p.x - x, (py - y) * 1.2);
    if (d < 92) { flick(p, x, y, d); n++; }
  }
  ripple(x, y);
  if (n) audio.flick(); else audio.pon();
}
function flick(p, x, y, d) {
  p.mode = F_AIR; p.z = 2 + p.rise * 8; p.launch = -1;
  const a = Math.atan2(p.y - y + 0.01, p.x - x);
  const f = 1 - d / 130;
  p.vx = Math.cos(a) * rand(40, 130); p.vy = Math.sin(a) * rand(30, 90) - rand(50, 170);
  p.vz = rand(200, 330) * f + 60;
  p.vrot = rand(-5, 5); p.flipSpd = rand(5, 9);
}
function burst() {
  const sh = sheet, m = sheetMatrix();
  for (const p of sh.stuck) {
    const t = sheetLocalToScreen(m, p.u, p.v);
    const f = p.mode === F_JUMP ? p.jt : 1;
    const sx = lerp(p.jx, t.x, f), sy = lerp(p.jy, t.y, f);
    p.mode = F_AIR;
    p.y = clamp(sh.y + rand(-12, 12), WALL + 6, VH - 14);
    p.x = sx; p.z = Math.max(4, p.y - sy);
    const dir = p.u / (SW * 0.5);
    p.vx = dir * rand(150, 280) + rand(-60, 60);
    p.vy = rand(-320, -70);
    p.vz = rand(180, 340);
    p.vrot = rand(-6, 6); p.flipSpd = rand(5, 10);
    p.rot = p.lrot + sh.tilt; p.launch = -1; p.noCatch = now + 2.5;
  }
  sh.stuck.length = 0;
  sh.C *= 0.4;
  sh.cool = now + 0.9;
  rings.push({ x: sh.x, y: sh.y - sh.z, sc: ds(sh.y), sq: sh.sq, t: 0 });
  for (let i = 0; i < 6; i++) sparkle(sh.x + rand(-110, 110), sh.y - sh.z + rand(-50, 50), rand(7, 12));
  audio.pa();
  everBurst = true;
  quietUntil = Math.max(quietUntil, now + 3);
}

// ------------------------------------------------------------ 環境（風・雪・結露・ほこり）
const wind = { phase: 0, at: 45, front: -1e9, W: 0, lamp: 0, lampOn: false, count: 0 };
let quietUntil = 0, nextPeel = 12;
const flakes = [], motes = [], lint = [], drips = [], chunks = [];
let mound = 2, nextDrip = 6, nextFog = 0, napFadeT = 0;

function initAmbient() {
  flakes.length = 0;
  const w = L.win;
  for (let i = 0; i < 46; i++) {
    const near = Math.random();
    flakes.push({ x: w.x + Math.random() * w.w, y: w.y + Math.random() * w.h, r: 0.8 + near * 2.0, v: 12 + near * 26, ph: rand(0, TAU) });
  }
  motes.length = 0;
  for (let i = 0; i < 26; i++) motes.push({ u: Math.random(), v: Math.random(), du: rand(-0.01, 0.01), dv: rand(-0.008, 0.008), ph: rand(0, TAU) });
}

function updateWind(dt) {
  const t = now - wind.at;
  if (wind.phase === 0 && t > -2.4) {
    wind.phase = 1; wind.lampOn = true; audio.beep(); audio.fan(0.5);
    hint.on = false;
  }
  if (wind.phase === 1 && t >= 0) {
    wind.phase = 2; wind.front = L.vent.x; audio.whoosh(); audio.fan(1);
    // 壁まで飛んでいく紙と、舞って毛布に戻る紙を半分ずつくらいに
    const share = wind.count === 0 ? 0.5 : 0.32;
    wind.count++;
    for (const p of papers) {
      p.wallBias = Math.random() < share ? rand(0.75, 1.35) : rand(-0.25, 0.05);
      p.driftX = rand(-80, 45) - 40 * (p.x / VW - 0.5);
    }
  }
  if (wind.phase === 2) {
    wind.front += 560 * dt;
    wind.W = t < 0.4 ? t / 0.4 : t < 8 ? 1 : t < 12 ? 1 - (t - 8) / 4 : 0;
    if (t > 8 && t < 8.1) audio.fan(0.35);
    if (t > 12) {
      wind.phase = 0; wind.W = 0; wind.front = -1e9; wind.lampOn = false;
      wind.at = now + rand(52, 70);
      audio.fan(0);
      quietUntil = now + 3; nextPeel = now + rand(6, 10);
    }
    // 吹き出し口から舞う糸くず
    if (wind.W > 0.3 && lint.length < 60 && Math.random() < dt * 30) {
      lint.push({ x: L.vent.x, y: L.vent.y + rand(-14, 14), vx: rand(260, 480), vy: rand(-60, 60), life: rand(2, 3.2), t: 0 });
    }
  }
  wind.lamp += ((wind.lampOn ? 1 : 0) - wind.lamp) * ease(10, dt);
}

function updateAmbient(dt) {
  const w = L.win;
  for (const f of flakes) {
    f.y += f.v * dt; f.x += Math.sin(now * 0.8 + f.ph) * 8 * dt + (wind.W > 0 ? 0 : 0);
    if (f.y > w.y + w.h + 3) { f.y = w.y - 4; f.x = w.x + Math.random() * w.w; }
  }
  // 手すりに積もる雪 → ときどき崩れる
  mound += dt * 0.09;
  if (mound > 11) {
    const cx = w.x + rand(0.15, 0.85) * w.w;
    for (let i = 0; i < 5; i++) chunks.push({ x: cx + rand(-14, 14), y: L.railY - rand(2, 8), vy: rand(-10, 10), vx: rand(-8, 8), r: rand(2.5, 5) });
    mound = 5.5;
  }
  for (let i = chunks.length - 1; i >= 0; i--) {
    const c = chunks[i]; c.vy += 420 * dt; c.y += c.vy * dt; c.x += c.vx * dt;
    if (c.y > w.y + w.h + 10) chunks.splice(i, 1);
  }
  // 結露のしずく
  if (now > nextDrip && drips.length < 2) {
    const pane = L.panes[(Math.random() * 2) | 0];
    drips.push({ x: pane.x + rand(10, pane.w - 10), y: w.y + w.h * rand(0.55, 0.68), v: 0, r: rand(1.7, 2.6), go: 0, ph: rand(0, TAU) });
    nextDrip = now + rand(6, 13);
  }
  for (let i = drips.length - 1; i >= 0; i--) {
    const d = drips[i];
    d.go -= dt;
    if (d.go <= 0) { d.v = d.v > 0 ? 0 : rand(18, 46); d.go = d.v ? rand(0.3, 0.9) : rand(0.15, 0.5); }
    const py = d.y, px = d.x;
    d.y += d.v * dt; d.x += Math.sin(now * 2.3 + d.ph) * 3 * dt;
    // 通ったあとは曇りが取れる
    fctx.save(); fctx.globalCompositeOperation = 'destination-out';
    fctx.strokeStyle = 'rgba(0,0,0,0.9)'; fctx.lineWidth = d.r * 1.7; fctx.lineCap = 'round';
    fctx.beginPath(); fctx.moveTo(px, py); fctx.lineTo(d.x, d.y + 0.01); fctx.stroke();
    fctx.restore();
    if (d.y > w.y + w.h - 10) {
      fctx.fillStyle = 'rgba(160,185,210,0.4)'; fctx.beginPath(); fctx.arc(d.x, d.y, d.r * 1.2, 0, TAU); fctx.fill();
      fctx.fillStyle = 'rgba(255,255,255,0.7)'; fctx.beginPath(); fctx.arc(d.x - 0.6, d.y - 0.6, d.r * 0.5, 0, TAU); fctx.fill();
      drips.splice(i, 1);
    }
  }
  if (now > nextFog) { reformFog(0.05); nextFog = now + 3; }
  // ほこり（日だまり）
  for (const m of motes) {
    m.du += rand(-0.02, 0.02) * dt; m.dv += rand(-0.02, 0.02) * dt;
    m.du = clamp(m.du, -0.02, 0.02); m.dv = clamp(m.dv, -0.015, 0.015);
    m.u += (m.du + (wind.W * 0.25)) * dt; m.v += m.dv * dt;
    if (m.u < 0) m.u += 1; if (m.u > 1) m.u -= 1; if (m.v < 0) m.v += 1; if (m.v > 1) m.v -= 1;
  }
  for (let i = lint.length - 1; i >= 0; i--) {
    const l = lint[i]; l.t += dt;
    l.x += l.vx * dt; l.y += l.vy * dt + Math.sin(l.t * 5 + i) * 30 * dt; l.vx *= 1 - dt * 0.3;
    if (l.t > l.life || l.x > VW + 10) lint.splice(i, 1);
  }
  // 撫で跡はゆっくり薄れる
  napFadeT += dt;
  if (napFadeT > 1.5) {
    napFadeT = 0;
    nctx.save(); nctx.setTransform(1, 0, 0, 1, 0, 0);
    nctx.globalCompositeOperation = 'destination-out'; nctx.fillStyle = 'rgba(0,0,0,0.03)';
    nctx.fillRect(0, 0, nap.width, nap.height); nctx.restore();
  }
  for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > 0.5) ripples.splice(i, 1); }
  for (let i = sparks.length - 1; i >= 0; i--) { sparks[i].t += dt; if (sparks[i].t > sparks[i].life) sparks.splice(i, 1); }
  for (let i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > 0.5) rings.splice(i, 1); }
}

// ------------------------------------------------------------ 撫で跡
function stampNap(x0, y0, x1, y1, dist) {
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const light = (x1 - x0) + (y1 - y0) * 0.6 >= 0;
  const br = light ? brushLight : brushDark;
  const sc = ds(y1);
  const hw = SW * 0.46 * sc, hh = SH * 0.46 * sc * 0.56;
  const n = Math.min(14, 1 + Math.floor(dist / 3));
  const NR = S * NR_F;
  const c = Math.cos(ang), s = Math.sin(ang);
  const size = 46 * sc;
  for (let i = 0; i < n; i++) {
    const f = Math.random();
    const px = lerp(x0, x1, f) + rand(-1, 1) * hw, py = lerp(y0, y1, f) + rand(-1, 1) * hh;
    nctx.setTransform(NR * c, NR * s * 0.6, -NR * s, NR * c * 0.6, NR * px, NR * (py - NAP_TOP));
    nctx.drawImage(br, -size / 2, -size / 2, size, size);
  }
}

// ------------------------------------------------------------ 更新
let papersOnFloor = 0;

function updateSheet(dt) {
  const sh = sheet;
  let tx = sh.x, ty = sh.y, tz = 0;
  if (ptr.drag) {
    const fx = clamp(ptr.x + ptr.ox, 70, VW - 70), fy = clamp(ptr.y + ptr.oy, 70, VH - 40);
    const fmin = WALL + 86;
    tx = fx;
    if (fy >= fmin) { ty = fy; tz = 2; } else { ty = fmin; tz = fmin - fy + 2; }
    if (ptr.far && Math.hypot(tx - sh.x, ty - tz - (sh.y - sh.z)) < 30) ptr.far = false;
  }
  const k = ease(ptr.drag ? (ptr.far ? 9 : 24) : 5, dt);
  const ox = sh.x, oy = sh.y;
  sh.x += (tx - sh.x) * k; sh.y += (ty - sh.y) * k; sh.z += (tz - sh.z) * k;
  const mx = sh.x - ox, my = sh.y - oy, md = Math.hypot(mx, my);
  sh.vx = lerp(sh.vx, dt > 0 ? mx / dt : 0, ease(8, dt));
  sh.tilt += (clamp(sh.vx * 0.0003, -0.2, 0.2) - sh.tilt) * ease(6, dt);
  sh.sq = 0.56 + 0.34 * clamp(sh.z / 140, 0, 1);
  const rubbing = ptr.drag && sh.z < 14 && onBlanket(sh.x, sh.y);
  if (rubbing && md > 0.15) {
    sh.C = Math.min(1, sh.C + md * 0.0008);
    stampNap(ox, oy, sh.x, sh.y, md);
    if (Math.random() < sh.C * md * 0.025) audio.crackle();
  } else {
    sh.C -= (sh.C * dt) / 34;
  }
  const spd = rubbing && dt > 0 ? md / dt : 0;
  rubLevel = lerp(rubLevel, Math.min(1, spd / 900), ease(12, dt));
  audio.rub(rubLevel * 0.09);
  // 電気が弱まると紙がひらりと落ちる
  if (sh.stuck.length && sh.C < 0.1) {
    sh.dropT -= dt;
    if (sh.dropT <= 0) {
      sh.dropT = rand(0.35, 1.0);
      const i = (Math.random() * sh.stuck.length) | 0, p = sh.stuck[i];
      if (p.mode === F_STUCK) {
        const m = sheetMatrix(), t = sheetLocalToScreen(m, p.u, p.v);
        sh.stuck.splice(i, 1);
        p.mode = F_AIR; p.y = clamp(sh.y + rand(-8, 8), WALL + 6, VH - 14); p.x = t.x; p.z = Math.max(3, p.y - t.y);
        p.vx = rand(-20, 20); p.vy = rand(-10, 10); p.vz = rand(-5, 20); p.vrot = rand(-2, 2); p.flipSpd = rand(3, 6);
        p.rot = p.lrot + sh.tilt;
      }
    }
  }
  // 帯電のきらめき
  for (const s of sh.spark) {
    s.t += dt;
    if (s.t > s.life) {
      s.t = 0; s.life = rand(0.2, 0.5);
      const e = Math.random();
      if (e < 0.5) { s.u = rand(-0.5, 0.5) * SW; s.v = (Math.random() < 0.5 ? -0.5 : 0.5) * SH; }
      else { s.u = (Math.random() < 0.5 ? -0.5 : 0.5) * SW; s.v = rand(-0.5, 0.5) * SH; }
    }
  }
}

function startJump(p) {
  const sh = sheet;
  paperParams(p);
  p.jx = PP.x; p.jy = PP.y; p.jrot = PP.rot; p.jsq = PP.sq; p.jsc = PP.sc;
  p.mode = F_JUMP; p.jt = 0; p.launch = -1;
  const sc = ds(sh.y);
  const lu = clamp((p.x - sh.x) / sc, -SW * 0.6, SW * 0.6);
  const lv = clamp((p.y - p.z - (sh.y - sh.z)) / (sc * sh.sq), -SH * 0.6, SH * 0.6);
  p.u = clamp(lu * 0.55 + rand(-0.28, 0.28) * SW, -SW * 0.42, SW * 0.42);
  p.v = clamp(lv * 0.5 + rand(-0.28, 0.28) * SH, -SH * 0.38, SH * 0.38);
  p.lrot = p.rot + rand(-0.3, 0.3);
  sh.stuck.push(p);
  sh.C = Math.max(0, sh.C - 0.004);
}

function land(p) {
  p.mode = F_FLOOR; p.z = 0; p.rise = 0.3; p.vx = p.vy = p.vz = 0; p.launch = -1;
  if (p.y < WALL + 8) p.y = WALL + 8;
}

function stickWall(p) {
  p.mode = F_WANIM; p.wx = p.x; p.wy = WALL - p.z; p.at = 0;
  p.wy = clamp(p.wy, 16, WALL - 22);
  audio.po();
}

function bakeWall(p) {
  const g = cctx, sc = ds(WALL);
  const onGlass = p.wx > L.win.x && p.wx < L.win.x + L.win.w && p.wy > L.win.y && p.wy < L.win.y + L.win.h;
  if (p.kind === 0) {
    const k = (p.size * sc) / TS;
    setT(g, p.wx + 1.8, p.wy + 2.8, p.rot, 1, k, S);
    g.globalAlpha = onGlass ? 0.25 : 0.6; g.drawImage(p.spr.sh, -TS / 2, -TS / 2);
    setT(g, p.wx, p.wy, p.rot, 1, k, S);
    g.globalAlpha = onGlass ? 0.86 : 1; g.drawImage(p.spr.img, -TS / 2, -TS / 2);
    g.globalAlpha = 1;
  } else {
    setT(g, p.wx + 1.6, p.wy + 2.6, p.rot, 1, sc, S);
    g.globalAlpha = 0.18; g.lineCap = 'butt'; g.lineJoin = 'round';
    ribbonPath(g, p, p.phase, 0); g.lineWidth = p.wid; g.strokeStyle = '#3a2a20'; g.stroke();
    g.globalAlpha = 1;
    setT(g, p.wx, p.wy, p.rot, 1, sc, S);
    drawRibbon(g, p, p.phase);
  }
}
function rebuildCollage() {
  cctx.setTransform(1, 0, 0, 1, 0, 0);
  cctx.clearRect(0, 0, collage.width, collage.height);
  for (const p of wallList) bakeWall(p);
}
function peel(p) {
  const i = wallList.indexOf(p);
  if (i < 0) return;
  wallList.splice(i, 1);
  rebuildCollage();
  p.mode = F_AIR; p.x = p.wx; p.y = WALL + 5; p.z = WALL - p.wy;
  p.vx = rand(-25, 25); p.vy = rand(50, 130); p.vz = rand(0, 25);
  p.vrot = rand(-2.5, 2.5); p.flipSpd = rand(3, 6); p.launch = -1;
  p.noWall = now + 7;   // はがれた紙はしばらく壁に戻らない
  audio.rustle();
}

function airStep(p, dt) {
  let ax = Math.sin(p.flip * 0.5 + p.phase) * 55, ay = 0, az = -70;
  p.flip += p.flipSpd * dt;
  const wallOk = now > p.noWall;
  if (wallOk && p.y - WALL < (p.wallBias > 0.5 ? 90 : 30) && p.z > 24) ay -= 70;   // 壁ぎわは静電気で引き寄せられる
  if (wind.W > 0 && wind.front > p.x) {
    const f = wind.W;
    ax += f * (p.driftX + 110 * Math.sin(p.y * 0.012 + now * 1.7 + p.phase));
    ay += f * (-100 * p.wallBias + 45 * Math.sin(p.x * 0.01 - now * 1.3 + p.phase));
    az += f * p.liftK * (150 + 100 * Math.sin(p.x * 0.009 + now * 2.2 + p.phase * 2)) * Math.max(0, 1 - p.z / 330);
  }
  const k = p.kind ? 1.6 : 1.4;
  p.vx += (ax - k * p.vx) * dt; p.vy += (ay - k * p.vy) * dt; p.vz += (az - k * p.vz) * dt;
  p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  p.rot += p.vrot * dt;
  if (p.x < 16) { p.x = 16; p.vx = Math.abs(p.vx) * 0.4; }
  if (p.x > VW - 16) { p.x = VW - 16; p.vx = -Math.abs(p.vx) * 0.4; }
  if (p.y > VH - 12) { p.y = VH - 12; p.vy = -Math.abs(p.vy) * 0.3; }
  const zmax = p.y - 18;
  if (p.z > zmax) { p.z = zmax; if (p.vz > 0) p.vz = 0; }
  if (p.y <= WALL + 3) {
    const sy = WALL - p.z;
    const behindHeater = p.x < L.heater.x + L.heater.w + L.heater.dx + 10 && sy > L.heater.y - L.heater.dy - 14;
    if (wallOk && p.z > 24 && sy > 14 && !behindHeater) { stickWall(p); return; }
    p.y = WALL + 3; p.vy = Math.abs(p.vy) * 0.2;
  }
  if (p.z <= 0) { land(p); }
}

function updatePapers(dt) {
  const sh = sheet;
  const pow = now < sh.cool ? 0 : clamp((sh.C - 0.05) * 3.2, 0, 1);
  const sc = ds(sh.y);
  const hw = SW * 0.5 * sc, hh = SH * 0.5 * sc * sh.sq;
  const R = 30 + 135 * sh.C;
  const room = sh.stuck.length < MAXSTUCK;
  const windOn = wind.W > 0.2;
  let floorN = 0;
  for (const p of papers) {
    switch (p.mode) {
      case F_FLOOR: {
        floorN++;
        let tr = 0;
        if (pow > 0) {
          const dx = Math.max(0, Math.abs(p.x - sh.x) - hw);
          const dy = Math.max(0, Math.abs(p.y - sh.y) - hh);
          const d = Math.hypot(dx, dy * 1.2, sh.z * 0.9);
          if (d < R) {
            const prox = 1 - d / R;
            tr = clamp(prox * 1.8, 0, 1) * pow;
            p.leanTo = clamp((sh.x - p.x) / 220, -0.5, 0.5);
            if (room && prox > 0.3 && p.rise > 0.55 && Math.random() < dt * (2 + 7 * prox * pow)) { startJump(p); continue; }
          }
        }
        if (windOn && wind.front > p.x) {
          tr = 1; p.leanTo = 0.4;
          if (p.launch < 0) p.launch = now + rand(0.03, 0.45);
          else if (now >= p.launch) {
            p.mode = F_AIR; p.z = 3 + p.rise * p.size * 0.3;
            p.vx = rand(60, 190); p.vy = rand(-70, 20); p.vz = rand(150, 270);
            p.vrot = rand(-3, 3); p.flipSpd = rand(3, 7); p.launch = -1;
            continue;
          }
        } else p.launch = -1;
        p.rise += (tr - p.rise) * ease(tr > p.rise ? 9 : 3.5, dt);
        break;
      }
      case F_AIR: {
        airStep(p, dt);
        if (p.mode === F_AIR && pow > 0.3 && room && now > p.noCatch) {
          const dx = Math.max(0, Math.abs(p.x - sh.x) - hw);
          const dy = Math.max(0, Math.abs(p.y - sh.y) - hh);
          const d = Math.hypot(dx, dy * 1.2, (p.z - sh.z) * 0.8);
          if (d < R * 0.55 && Math.random() < dt * 6) startJump(p);
        }
        break;
      }
      case F_JUMP: {
        p.jt += dt / 0.15;
        if (p.jt >= 1) {
          p.jt = 1; p.mode = F_STUCK;
          const m = sheetMatrix(), t = sheetLocalToScreen(m, p.u, p.v);
          sparkle(t.x, t.y, rand(5, 8));
          audio.pito();
        }
        break;
      }
      case F_WANIM: {
        p.at += dt / 0.22;
        if (p.at >= 1) {
          p.mode = F_WALL; wallList.push(p); bakeWall(p);
          if (wallList.length > MAXWALL) peel(wallList[0]);
        }
        break;
      }
    }
  }
  papersOnFloor = floorN;
  // 壁の紙がときどき はがれて舞い落ちる
  if (wind.phase === 0 && now > quietUntil && now > nextPeel && wallList.length) {
    const i = (Math.random() * Math.min(wallList.length, 14)) | 0;
    peel(wallList[i]);
    nextPeel = now + (floorN < 45 ? rand(1.2, 2.4) : floorN < 70 ? rand(3, 5.5) : rand(6, 10));
  }
}

// ------------------------------------------------------------ ヒント（手のかたち）
const hint = { on: false, t: 0, kind: 0, next: 3.5, a: 0 };
function updateHint(dt) {
  if (NOHINT) return;
  const idle = now - lastInput;
  if (!hint.on) {
    const wantTap = everDragged && !everBurst && sheet.stuck.length > 4;
    const need = wantTap ? 3.5 : everDragged ? 32 : 3;
    if (idle > need && now > hint.next && wind.phase === 0 && now > quietUntil) {
      hint.on = true; hint.t = 0; hint.kind = wantTap ? 1 : 0;
    }
  } else {
    hint.t += dt;
    if (hint.t > 3.6 || idle < 0.05 || wind.phase !== 0) {
      hint.on = false; hint.next = now + (everDragged ? 20 : 5);
    }
  }
  hint.a += ((hint.on && hint.t < 3.2 ? 1 : 0) - hint.a) * ease(8, dt);
}

// ------------------------------------------------------------ 描画
function drawWindowDyn() {
  const w = L.win;
  ctx.save(); base();
  ctx.beginPath(); for (const p of L.panes) ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
  // 手すりに積もった雪
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(w.x, L.railY + 1);
  for (let x = w.x; x <= w.x + w.w + 8; x += 8) {
    const hgt = mound * (0.78 + 0.22 * Math.sin(x * 0.09) + 0.08 * Math.sin(x * 0.31));
    ctx.lineTo(x, L.railY + 1 - hgt);
  }
  ctx.lineTo(w.x + w.w, L.railY + 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(170,195,225,0.35)'; ctx.fillRect(w.x, L.railY - 1.5, w.w, 2.5);
  for (const c of chunks) { ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); }
  // 雪
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  for (const f of flakes) { ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, TAU); }
  ctx.fill();
  // 結露
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(fog, w.x * S, w.y * S, w.w * S, w.h * S);
  base();
  for (const d of drips) {
    ctx.fillStyle = 'rgba(150,180,210,0.5)';
    ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * 1.25, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(d.x - d.r * 0.3, d.y - d.r * 0.4, d.r * 0.42, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawHeaterDyn() {
  const lp = wind.lamp;
  const hg = heaterGeom();
  base();
  ctx.fillStyle = lp > 0.05 ? `rgb(${Math.round(lerp(110, 255, lp))},${Math.round(lerp(90, 150, lp))},${Math.round(lerp(70, 40, lp))})` : '#6e5a46';
  ctx.beginPath(); ctx.arc(hg.lamp[0], hg.lamp[1], 3.2, 0, TAU); ctx.fill();
  if (lp > 0.05) {
    const [lx, ly] = hg.lamp;
    const rg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 14);
    rg.addColorStop(0, `rgba(255,170,70,${0.55 * lp})`); rg.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = rg; ctx.fillRect(lx - 14, ly - 14, 28, 28);
    // 吹き出し口のぬくもり
    poly(ctx, hg.grille(0.42, 0.9));
    ctx.fillStyle = `rgba(255,140,60,${0.28 * lp * (0.85 + 0.15 * Math.sin(now * 9))})`; ctx.fill();
  }
}

function drawWindFx() {
  if (wind.W < 0.01) return;
  base();
  const W0 = wind.W, x0 = L.vent.x, x1 = Math.min(wind.front, VW + 30);
  if (x1 > x0 + 10) {
    ctx.lineCap = 'round'; ctx.lineWidth = 2.4; ctx.strokeStyle = '#ffffff';
    for (let i = 0; i < 7; i++) {
      const yEnd = WALL + 60 + i * 68;
      ctx.globalAlpha = 0.14 * W0;
      ctx.beginPath();
      for (let x = x0; x <= x1; x += 22) {
        const f = Math.min(1, (x - x0) / 360);
        const y = lerp(L.vent.y, yEnd, f) + Math.sin(x * 0.017 - now * 7 + i * 1.7) * (4 + 10 * f);
        if (x === x0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (const l of lint) {
    ctx.globalAlpha = Math.min(1, (l.life - l.t) * 2) * 0.8;
    ctx.fillRect(l.x, l.y, 2.2, 2.2);
  }
  ctx.globalAlpha = 1;
}

function drawShadows() {
  base();
  const sh = sheet, sc = ds(sh.y);
  const lift = 1 + sh.z / 380;
  const sw = SW * sc * lift * 1.38, shh = SH * sc * 0.56 * lift * 1.6;
  ctx.globalAlpha = 0.22 * (1 - clamp(sh.z / 300, 0, 0.75));
  ctx.drawImage(sheetShSpr, sh.x - sw / 2 + sh.z * 0.15, sh.y - shh / 2 + 5, sw, shh);
  for (const p of papers) {
    if (p.mode !== F_AIR || p.z < 3) continue;
    const s2 = ds(p.y), sz = (p.kind ? p.len * 0.75 : p.size) * s2 * (1 + p.z / 300);
    ctx.globalAlpha = 0.14 * Math.max(0, 1 - p.z / 330);
    ctx.drawImage(blobSpr, p.x - sz * 0.4, p.y - sz * 0.15, sz * 0.8, sz * 0.3);
  }
  ctx.globalAlpha = 1;
}

function drawSheetGroup() {
  const sh = sheet, m = sheetMatrix();
  // 帯電の光
  if (sh.C > 0.03) {
    ctx.setTransform(S * m.a, S * m.b, S * m.c, S * m.d, S * m.e, S * m.f);
    ctx.globalAlpha = Math.min(0.9, sh.C * 0.95) * (0.85 + 0.15 * Math.sin(now * 6));
    ctx.drawImage(glowSpr, -SW / 2 - 46, -SH / 2 - 40, SW + 92, SH + 80);
    ctx.globalAlpha = 1;
  }
  // 吸い付いた紙（下敷きの裏）
  for (const p of sh.stuck) {
    if (p.mode !== F_STUCK) continue;
    const k = p.kind === 0 ? p.size / TS : 1;
    const c = Math.cos(p.lrot) * k, s = Math.sin(p.lrot) * k;
    const a = m.a * c + m.c * s, b = m.b * c + m.d * s;
    const cc = -m.a * s + m.c * c, d = -m.b * s + m.d * c;
    const e = m.a * p.u + m.c * p.v + m.e, f = m.b * p.u + m.d * p.v + m.f;
    ctx.setTransform(S * a, S * b, S * cc, S * d, S * e, S * f);
    if (p.kind === 0) ctx.drawImage(p.spr.img, -TS / 2, -TS / 2);
    else drawRibbon(ctx, p, ribbonWig(p));
  }
  // 飛びついている途中の紙
  for (const p of sh.stuck) {
    if (p.mode !== F_JUMP) continue;
    const t = p.jt, e2 = t * t * (3 - 2 * t);
    const tg = sheetLocalToScreen(m, p.u, p.v);
    const x = lerp(p.jx, tg.x, e2), y = lerp(p.jy, tg.y, e2) - Math.sin(Math.PI * t) * 26;
    drawPaperGeneric(p, x, y, lerp(p.jrot, p.lrot + sh.tilt, e2), lerp(p.jsq, sh.sq, e2), lerp(p.jsc, ds(sh.y), e2));
  }
  // 透明な下敷き
  ctx.setTransform(S * m.a, S * m.b, S * m.c, S * m.d, S * m.e, S * m.f);
  ctx.beginPath(); rrect(ctx, -SW / 2, -SH / 2, SW, SH, 14);
  ctx.fillStyle = 'rgba(212,234,255,0.28)'; ctx.fill();
  ctx.fillStyle = glassGrad; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
  ctx.beginPath(); rrect(ctx, -SW / 2 + 3, -SH / 2 + 3, SW - 6, SH - 6, 11);
  ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(110,150,200,0.55)'; ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const x = -SW / 2 + 16 + (i * (SW - 32)) / 24, len = i % 6 === 0 ? 11 : i % 2 === 0 ? 7 : 4;
    ctx.moveTo(x, SH / 2 - 6); ctx.lineTo(x, SH / 2 - 6 - len);
  }
  ctx.lineWidth = 1.1; ctx.strokeStyle = 'rgba(80,115,160,0.42)'; ctx.stroke();
  // きらめき
  if (sh.C > 0.12) {
    base();
    const n = Math.round(sh.C * sh.spark.length);
    for (let i = 0; i < n; i++) {
      const s = sh.spark[i], q = 1 - Math.abs((2 * s.t) / s.life - 1);
      const pt = sheetLocalToScreen(m, s.u, s.v);
      star(pt.x, pt.y, 3 + 5 * q * sh.C, q);
    }
  }
}

function star(x, y, r, a) {
  if (a <= 0.01) return;
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(230,245,255,0.55)';
  ctx.beginPath(); ctx.arc(x, y, r * 0.9, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.5); ctx.quadraticCurveTo(x, y, x + r * 1.5, y);
  ctx.quadraticCurveTo(x, y, x, y + r * 1.5); ctx.quadraticCurveTo(x, y, x - r * 1.5, y);
  ctx.quadraticCurveTo(x, y, x, y - r * 1.5); ctx.fill();
  ctx.globalAlpha = 1;
}

const dlist = [];
function drawWorld() {
  dlist.length = 0;
  for (const p of papers) if (p.mode === F_FLOOR || p.mode === F_AIR) dlist.push(p);
  dlist.sort((a, b) => a.y - b.y);
  const sh = sheet, sc = ds(sh.y);
  const hw = SW * 0.5 * sc, hh = SH * 0.5 * sc * sh.sq;
  const low = sh.z < 40;
  const before = (p) => p.y <= sh.y + 4 || (low && p.mode === F_FLOOR && Math.abs(p.x - sh.x) < hw && p.y < sh.y + hh);
  for (const p of dlist) {
    if (!before(p)) continue;
    paperParams(p);
    if (p.mode === F_AIR && Math.cos(p.flip) < 0) ctx.globalAlpha = 0.86;
    drawPaperGeneric(p, PP.x, PP.y, PP.rot, PP.sq, PP.sc);
    ctx.globalAlpha = 1;
  }
  drawSheetGroup();
  for (const p of dlist) {
    if (before(p)) continue;
    paperParams(p);
    if (p.mode === F_AIR && Math.cos(p.flip) < 0) ctx.globalAlpha = 0.86;
    drawPaperGeneric(p, PP.x, PP.y, PP.rot, PP.sq, PP.sc);
    ctx.globalAlpha = 1;
  }
}

function drawWallAnims() {
  const sc = ds(WALL);
  for (const p of papers) {
    if (p.mode !== F_WANIM) continue;
    const t = clamp(p.at, 0, 1);
    drawPaperGeneric(p, p.wx, p.wy, p.rot, lerp(p.sq, 1, t), sc * (1 + 0.16 * Math.sin(Math.PI * t)));
  }
}

function drawSun() {
  const b = L.sunBox;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.3 + 0.04 * Math.sin(now * 0.2);
  ctx.drawImage(sunPatch, b.x * S, b.y * S, b.w * S, b.h * S);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  // 光の筋とほこり
  base();
  const s = L.sun, w = L.win;
  const top0 = [w.x + 6, w.y + 10], top1 = [w.x + w.w - 6, w.y + 10];
  const lg = ctx.createLinearGradient(0, w.y, 0, s.b0[1]);
  lg.addColorStop(0, 'rgba(255,246,222,0.10)'); lg.addColorStop(1, 'rgba(255,246,222,0)');
  ctx.fillStyle = lg;
  poly(ctx, [top0, top1, s.b1, s.b0]); ctx.fill();
  ctx.fillStyle = '#fffaf0';
  for (const m of motes) {
    const tx = lerp(top0[0], top1[0], m.u), ty = top0[1];
    const bx = lerp(s.b0[0], s.b1[0], m.u), by = s.b0[1];
    const x = lerp(tx, bx, m.v), y = lerp(ty, by, m.v);
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(now * 2 + m.ph);
    ctx.fillRect(x, y, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;
}

function drawFx() {
  base();
  for (const r of ripples) {
    const q = r.t / 0.5;
    ctx.globalAlpha = 0.5 * (1 - q);
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(r.x, r.y, 12 + 50 * q, (12 + 50 * q) * 0.6, 0, 0, TAU); ctx.stroke();
  }
  for (const r of rings) {
    const q = r.t / 0.5, k = 1 + q * 0.5;
    ctx.globalAlpha = 0.6 * (1 - q);
    ctx.lineWidth = 4 * (1 - q) + 1; ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); rrect(ctx, r.x - SW * r.sc * k / 2, r.y - SH * r.sc * r.sq * k / 2, SW * r.sc * k, SH * r.sc * r.sq * k, 16); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const s of sparks) {
    const q = 1 - Math.abs((2 * s.t) / s.life - 1);
    star(s.x, s.y, s.s * q, q);
  }
}

function drawHand(x, y, a, pressed) {
  if (a < 0.02) return;
  base();
  ctx.save();
  ctx.translate(x, y); ctx.rotate(-0.38);
  ctx.globalAlpha = a;
  const shapes = (g) => {
    g.beginPath(); rrect(g, -9, -1, 18, 54, 9);
    rrect(g, -15, 34, 52, 48, 17);
    g.moveTo(24, 40); g.arc(15, 40, 9, 0, TAU);
    g.moveTo(35, 46); g.arc(27, 46, 8.5, 0, TAU);
    g.moveTo(42, 56); g.arc(35, 56, 7.5, 0, TAU);
    g.ellipse(-14, 58, 8, 15, -0.5, 0, TAU);
  };
  ctx.translate(3, 4); shapes(ctx); ctx.fillStyle = 'rgba(60,50,80,0.18)'; ctx.fill(); ctx.translate(-3, -4);
  shapes(ctx); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(90,90,115,0.55)'; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.fillStyle = 'rgba(240,200,200,0.5)';
  ctx.beginPath(); ctx.ellipse(0, 5, 5, 3.5, 0, 0, TAU); ctx.fill();
  ctx.restore();
  if (pressed > 0.01) {
    ctx.globalAlpha = a * pressed * 0.7;
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(x, y, 16, 10, 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
function drawHint() {
  if (hint.a < 0.02) return;
  const t = hint.t, sh = sheet;
  const cx = sh.x, cy = sh.y - sh.z;
  if (hint.kind === 0) {
    const x = cx + Math.sin(t * 3.4) * 85, y = cy + Math.sin(t * 6.8) * 12;
    drawHand(x, y, hint.a, 1);
  } else {
    const ph = (t * 1.4) % 1;
    const down = ph > 0.45 && ph < 0.65;
    const lift = down ? 0 : 18 * Math.sin(Math.PI * Math.min(1, ph / 0.45));
    drawHand(cx + 10, cy - lift, hint.a, down ? 1 : 0);
  }
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(bg, 0, 0);
  drawWindowDyn();
  drawHeaterDyn();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(collage, 0, 0);
  drawWallAnims();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(nap, 0, NAP_TOP * S, VW * S, (VH - NAP_TOP) * S);
  drawShadows();
  drawWorld();
  drawSun();
  drawWindFx();
  drawFx();
  drawHint();
  if (fadeIn > 0) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = fadeIn; ctx.fillStyle = '#fffaf2'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------ ループ
let now = START_T, last = 0, fadeIn = 1;
const perf = { u: 0, r: 0 };
lastInput = now;
if (START_T > 0) { wind.at = Math.max(45, START_T + 2.6); }

function frame(ts) {
  let dt = last ? (ts - last) / 1000 : 0.016;
  last = ts;
  if (dt > 0.05) dt = 0.05; if (dt < 0) dt = 0;
  fadeIn = Math.max(0, fadeIn - dt * 0.9);
  const t0 = performance.now();
  for (let i = 0; i < SPEED; i++) {
    now += dt;
    updateSheet(dt);
    updateWind(dt);
    updatePapers(dt);
    updateAmbient(dt);
    updateHint(dt);
  }
  const t1 = performance.now();
  render();
  const t2 = performance.now();
  perf.u = perf.u * 0.95 + (t1 - t0) * 0.05; perf.r = perf.r * 0.95 + (t2 - t1) * 0.05;
  requestAnimationFrame(frame);
}

function setupAll(first) {
  const prevVW = VW;
  layout();
  if (!first && prevVW > 0 && Math.abs(prevVW - VW) > 1) {
    // 画面の向きが変わったら、横位置を比率で合わせる
    const k = VW / prevVW;
    for (const p of papers) { p.x *= k; p.wx *= k; p.jx *= k; }
    sheet.x *= k;
  }
  buildBG();
  buildNap();
  buildFog();
  buildSun();
  buildCollage();   // wallList から貼り絵を描き直す
  glassGrad = ctx.createLinearGradient(-SW / 2, -SH / 2, SW / 2, SH / 2);
  glassGrad.addColorStop(0, 'rgba(255,255,255,0.05)');
  glassGrad.addColorStop(0.16, 'rgba(255,255,255,0.4)');
  glassGrad.addColorStop(0.24, 'rgba(255,255,255,0.04)');
  glassGrad.addColorStop(0.4, 'rgba(255,255,255,0.22)');
  glassGrad.addColorStop(0.46, 'rgba(255,255,255,0)');
  glassGrad.addColorStop(1, 'rgba(255,255,255,0.14)');
  initAmbient();
  if (first) {
    makePapers();
    sheet.x = VW * 0.34; sheet.y = 650; sheet.z = 0;
  } else {
    for (const p of papers) p.x = clamp(p.x, 16, VW - 16);
    sheet.x = clamp(sheet.x, 70, VW - 70);
  }
}

buildSprites();
setupAll(true);
let rzT = 0;
window.addEventListener('resize', () => {
  clearTimeout(rzT);
  rzT = setTimeout(() => setupAll(false), 120);
});
requestAnimationFrame(frame);

// テスト用フック
window.__d05 = { sheet, get papers() { return papers; }, wind, wallList, perf, get now() { return now; } };
})();
