/* コーンスープの さいごの ひとつぶ  (games/d07)
 * 缶のコーンスープを振って、最後の1粒まで出すあそび。
 * Canvas2D + WebAudio のみ。外部ファイルなし。
 */
(() => {
'use strict';

// ---------- utils ----------
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t) => { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t) * (1 - t); };
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const soft = (v, lim) => lim * Math.tanh(v / lim);
function mixRGB(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function shade(c, k) { return k >= 0 ? [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k] : [c[0] * (1 + k), c[1] * (1 + k), c[2] * (1 + k)]; }
function rgb(c, a) { return a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; }
function ell(g, x, y, rx, ry, a0, a1, ccw) { g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), 0, a0 === undefined ? 0 : a0, a1 === undefined ? TAU : a1, !!ccw); }
let seed = 1;
const srand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
function rrPath(p, x, y, w, h, r) {
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r);
  p.lineTo(x + w, y + h - r); p.arcTo(x + w, y + h, x + w - r, y + h, r);
  p.lineTo(x + r, y + h); p.arcTo(x, y + h, x, y + h - r, r);
  p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r); p.closePath();
}

// ---------- canvas / layout ----------
const cv = document.getElementById('c');
const ctx = cv.getContext('2d', { alpha: false });
const VH = 840;
let W = 0, H = 0, DPR = 1, S = 1, VW = 1200, VHt = 840, OY = 0, CX = 600;

// bowl (white porcelain, indigo line)
const BRX = 212, BRY = 78, BDEPTH = 138, BFOOT = 86, INDEPTH = 68;
// can (190g-ish steel can)
const CR = 64, CH = 236, LIDRY = 18;
const HOLE = { x: -38, y: -CH / 2 + 1, w: 17, h: 7.5 };
const THB = -2.45;          // pouring angle
const KMAX = 40;            // kernels in a can
const SOUP0 = 0.78, CLOG = 0.34;
const GRAV = 3200;          // for kernels inside the can
const PL = 150, QL = 34;    // inner travel of the kernel cluster
const LIFT_DUR = 1.1;
const KSZ = 42;             // kernel sprite draw size
const PALE = [248, 232, 176], GOLD = [246, 178, 34];

let BX = 560, BY = 598, CAN_SX = 950, CAN_SY = 624;
let ANCHOR = { x: 0, y: 0 }, MAT = { x: 0, y: 0, rx: 330, ry: 84 };
let WIN = { x: 0, y: 0, w: 320, h: 244 }, CLOCK = { x: 0, y: 0, r: 60 }, PATCH = { x: 0, y: 0 };

function layout() {
  CX = VW / 2;
  BX = CX - 40; BY = 598;
  CAN_SX = CX + 355; CAN_SY = 742 - CH / 2;
  ANCHOR = { x: BX + 18, y: 360 };
  MAT = { x: BX, y: 730, rx: 330, ry: 84 };
  WIN = { x: CX - 520, y: 58, w: 320, h: 244 };
  CLOCK = { x: CX + 410, y: 160, r: 60 };
  PATCH = { x: CX - 470, y: 508 };
}

// ---------- layers ----------
const L = {};
let KS = [], SOFT = null, HOLEP = null;
function makeLayer(x0, y0, w, h, fn, ks) {
  const k = S * DPR * (ks || 1), c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(h * k));
  const g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  fn(g);
  return { c, x0, y0, w, h };
}
function blit(g, l, x, y, sc) {
  sc = sc || 1;
  g.drawImage(l.c, x + l.x0 * sc, y + l.y0 * sc, l.w * sc, l.h * sc);
}

function resize() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  S = Math.min(H / VH, W / 1100);
  VW = W / S; VHt = H / S; OY = VHt - VH;
  layout();
  buildLayers();
  initMotes();
}

function buildLayers() {
  L.bg = makeLayer(0, -OY, VW, VHt, drawBG);
  L.bBody = makeLayer(-BRX - 40, -10, 2 * BRX + 140, BDEPTH + 50, drawBowlBody);
  L.bInner = makeLayer(-BRX, -BRY - 2, 2 * BRX, 2 * BRY + 4, drawBowlInner);
  L.bRim = makeLayer(-BRX - 3, -BRY - 3, 2 * BRX + 6, 2 * BRY + 6, drawBowlRim);
  L.can = makeLayer(-CR - 4, -CH / 2 - LIDRY - 4, 2 * CR + 8, CH + 2 * LIDRY + 8, drawCanBody);
  L.clock = makeLayer(CLOCK.x - CLOCK.r - 12, CLOCK.y - CLOCK.r - 12, CLOCK.r * 2 + 30, CLOCK.r * 2 + 32, drawClockFace);
}

// ---------- sprites ----------
function makeKernel(v) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d');
  g.translate(48, 48);
  const sx = 1 + (v % 2 ? 0.06 : -0.04), sy = 1 + (v > 1 ? 0.05 : -0.03);
  g.scale(sx * 1.45, sy * 1.45);
  const p = new Path2D();
  p.moveTo(-19, -5);
  p.bezierCurveTo(-21, -21, 21, -21, 19, -5);
  p.bezierCurveTo(18, 7, 8, 19, 0, 21);
  p.bezierCurveTo(-8, 19, -18, 7, -19, -5);
  p.closePath();
  const hue = [[255, 212, 56], [255, 202, 40], [250, 194, 34], [255, 218, 76]][v];
  let gr = g.createRadialGradient(-6, -8, 1, 0, -2, 26);
  gr.addColorStop(0, '#fff6c4'); gr.addColorStop(0.3, rgb(hue));
  gr.addColorStop(0.85, rgb(shade(hue, -0.12))); gr.addColorStop(1, rgb(shade(hue, -0.26)));
  g.fillStyle = gr; g.fill(p);
  g.save(); g.clip(p);
  gr = g.createRadialGradient(0, 20, 1, 0, 19, 11);
  gr.addColorStop(0, 'rgba(255,248,222,0.95)'); gr.addColorStop(1, 'rgba(255,248,222,0)');
  g.fillStyle = gr; g.fillRect(-20, 5, 40, 20);
  g.fillStyle = 'rgba(200,120,0,0.13)';
  g.beginPath(); g.ellipse(2, -12, 8, 3, 0.1, 0, TAU); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(185,110,0,0.45)'; g.lineWidth = 1.1; g.stroke(p);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath(); g.ellipse(-8, -11, 5.5, 2.8, -0.5, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath(); g.ellipse(8, 4, 2.2, 5, 0.3, 0, TAU); g.fill();
  return c;
}
function makeSoft() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}
function makeHolePath() {
  const p = new Path2D(), x = HOLE.x, y = HOLE.y, w = HOLE.w, h = HOLE.h;
  p.moveTo(x + w, y + 0.5);
  p.bezierCurveTo(x + w * 0.35, y - h * 1.25, x - w * 1.1, y - h * 1.15, x - w, y);
  p.bezierCurveTo(x - w * 1.1, y + h * 1.15, x + w * 0.35, y + h * 1.25, x + w, y + 0.5);
  p.closePath();
  return p;
}
function drawKernel(g, x, y, rot, size, alpha, v) {
  g.save(); g.translate(x, y); g.rotate(rot);
  if (alpha < 1) g.globalAlpha = alpha;
  g.drawImage(KS[v], -size / 2, -size / 2, size, size);
  g.restore();
}

// ---------- static background ----------
function drawBG(g) {
  seed = 20261207;
  const top = -OY, TY = 440;
  // wall
  let gr = g.createLinearGradient(0, top, 0, TY);
  gr.addColorStop(0, '#ede1cc'); gr.addColorStop(0.5, '#f6efe2'); gr.addColorStop(1, '#efe4d1');
  g.fillStyle = gr; g.fillRect(0, top, VW, TY - top + 1);
  const wcx = WIN.x + WIN.w / 2, wcy = WIN.y + WIN.h / 2;
  gr = g.createRadialGradient(wcx, wcy, 60, wcx, wcy, 760);
  gr.addColorStop(0, 'rgba(255,252,242,0.9)'); gr.addColorStop(0.45, 'rgba(255,250,236,0.35)'); gr.addColorStop(1, 'rgba(255,250,236,0)');
  g.fillStyle = gr; g.fillRect(0, top, VW, TY - top);
  // wainscot
  g.fillStyle = 'rgba(255,255,255,0.38)'; g.fillRect(0, 336, VW, TY - 336);
  for (let x = (CX % 28) - 28; x < VW; x += 28) {
    g.fillStyle = 'rgba(120,95,60,0.07)'; g.fillRect(x, 342, 1.4, TY - 342);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(x + 1.4, 342, 1, TY - 342);
  }
  gr = g.createLinearGradient(0, 326, 0, 342);
  gr.addColorStop(0, '#fffdf8'); gr.addColorStop(0.6, '#efe6d6'); gr.addColorStop(1, '#d9cbb3');
  g.fillStyle = gr; g.fillRect(0, 326, VW, 14);
  g.fillStyle = 'rgba(90,60,30,0.12)'; g.fillRect(0, 340, VW, 4);

  drawWindow(g);
  drawUtensils(g);
  drawTable(g);
  drawMat(g);
}

function drawCloud(g, x, y, s) {
  const pts = [[0, 0, 1], [-0.9, 0.15, 0.7], [0.9, 0.2, 0.75], [-0.4, -0.35, 0.75], [0.45, -0.3, 0.7], [1.6, 0.3, 0.45], [-1.6, 0.3, 0.45]];
  for (const p of pts) {
    const r = s * p[2];
    const gr = g.createRadialGradient(x + p[0] * s, y + p[1] * s, 0, x + p[0] * s, y + p[1] * s, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x + p[0] * s, y + p[1] * s, r, 0, TAU); g.fill();
  }
}

function drawWindow(g) {
  const { x, y, w, h } = WIN;
  // shadow & frame
  let p = new Path2D(); rrPath(p, x - 14 + 7, y - 14 + 10, w + 28, h + 28, 6);
  g.fillStyle = 'rgba(120,90,50,0.10)'; g.fill(p);
  p = new Path2D(); rrPath(p, x - 14, y - 14, w + 28, h + 28, 6);
  g.fillStyle = '#fdfcf8'; g.fill(p);
  g.strokeStyle = 'rgba(150,130,100,0.25)'; g.lineWidth = 1.5; g.stroke(p);
  // sky
  let gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, '#83c2ee'); gr.addColorStop(0.6, '#c2e4fa'); gr.addColorStop(1, '#e6f4fc');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  gr = g.createRadialGradient(x + 30, y + 10, 5, x + 30, y + 10, 230);
  gr.addColorStop(0, 'rgba(255,255,245,0.95)'); gr.addColorStop(1, 'rgba(255,255,245,0)');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  drawCloud(g, x + w * 0.72, y + h * 0.22, 34);
  drawCloud(g, x + w * 0.22, y + h * 0.5, 26);
  // far trees & a roof
  g.fillStyle = '#e9d8c4'; g.fillRect(x + w * 0.58, y + h * 0.66, w * 0.3, h * 0.3);
  g.fillStyle = '#c98f6a';
  g.beginPath(); g.moveTo(x + w * 0.55, y + h * 0.68); g.lineTo(x + w * 0.73, y + h * 0.56); g.lineTo(x + w * 0.91, y + h * 0.68); g.closePath(); g.fill();
  const tc = ['#a7cf8f', '#8fc17c', '#b9da9f', '#9ccb86'];
  for (let i = 0; i < 26; i++) {
    const tx = x + srand() * w, ty = y + h * (0.74 + srand() * 0.2), r = 16 + srand() * 26;
    g.fillStyle = tc[i % 4]; g.globalAlpha = 0.9;
    g.beginPath(); g.arc(tx, ty, r, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x, y, w, h);
  g.restore();
  // mullions & sash shadow
  g.fillStyle = '#fbfaf6';
  g.fillRect(x + w / 2 - 5, y, 10, h); g.fillRect(x, y + h * 0.48 - 5, w, 10);
  g.fillStyle = 'rgba(0,0,0,0.06)';
  g.fillRect(x + w / 2 + 5, y, 2, h); g.fillRect(x, y + h * 0.48 + 5, w, 2);
  g.fillRect(x, y, w, 3); g.fillRect(x, y, 3, h);
  // sill
  gr = g.createLinearGradient(0, y + h + 14, 0, y + h + 28);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#eae2d4');
  g.fillStyle = gr; g.fillRect(x - 30, y + h + 14, w + 60, 13);
  g.fillStyle = 'rgba(120,90,50,0.16)'; g.fillRect(x - 30, y + h + 27, w + 60, 5);
  drawPlant(g, x + w - 62, y + h + 14);
}

function drawUtensils(g) {
  const ry = 226, x0 = CX + 140, x1 = CX + 330;
  // shadow pass then real pass
  for (let pass = 0; pass < 2; pass++) {
    const sx = pass ? 0 : 6, sy = pass ? 0 : 8;
    g.save(); g.translate(sx, sy);
    const sh = pass ? null : 'rgba(110,80,40,0.13)';
    const metal = (xa, xb) => { if (sh) return sh; const gr = g.createLinearGradient(xa, 0, xb, 0); gr.addColorStop(0, '#9aa3ab'); gr.addColorStop(0.4, '#f4f6f8'); gr.addColorStop(1, '#8c959e'); return gr; };
    // rail
    g.fillStyle = sh || '#b58a58'; g.fillRect(x0, ry - 5, x1 - x0, 10);
    if (!sh) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x0, ry - 5, x1 - x0, 2); g.fillStyle = '#8e6535'; g.beginPath(); g.arc(x0, ry, 6, 0, TAU); g.arc(x1, ry, 6, 0, TAU); g.fill(); }
    // ladle
    let hx = CX + 172;
    g.strokeStyle = sh || '#7d868f'; g.lineWidth = 2.5; g.beginPath(); g.arc(hx, ry + 9, 6, 0, TAU); g.stroke();
    g.fillStyle = metal(hx - 3, hx + 3); g.fillRect(hx - 3, ry + 14, 6, 92);
    g.fillStyle = metal(hx - 24, hx + 24); g.beginPath(); ell(g, hx, ry + 118, 24, 16); g.fill();
    if (!sh) { g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); ell(g, hx - 9, ry + 112, 6, 3); g.fill(); }
    // turner
    hx = CX + 234;
    g.strokeStyle = sh || '#7d868f'; g.lineWidth = 2.5; g.beginPath(); g.arc(hx, ry + 9, 5, 0, TAU); g.stroke();
    const wood = new Path2D(); rrPath(wood, hx - 5.5, ry + 13, 11, 58, 5);
    g.fillStyle = sh || '#9b6a3c'; g.fill(wood);
    g.fillStyle = metal(hx - 2.5, hx + 2.5); g.fillRect(hx - 2.5, ry + 70, 5, 16);
    const blade = new Path2D(); rrPath(blade, hx - 18, ry + 84, 36, 46, 6);
    g.fillStyle = metal(hx - 18, hx + 18); g.fill(blade);
    if (!sh) { g.fillStyle = 'rgba(80,70,60,0.35)'; for (let i = -1; i <= 1; i++) { const sl = new Path2D(); rrPath(sl, hx + i * 9 - 2, ry + 92, 4, 30, 2); g.fill(sl); } }
    // whisk
    hx = CX + 296;
    g.strokeStyle = sh || '#7d868f'; g.lineWidth = 2.5; g.beginPath(); g.arc(hx, ry + 9, 5, 0, TAU); g.stroke();
    const hd = new Path2D(); rrPath(hd, hx - 4.5, ry + 13, 9, 50, 4.5);
    g.fillStyle = metal(hx - 4.5, hx + 4.5); g.fill(hd);
    g.strokeStyle = sh || 'rgba(120,128,136,0.9)'; g.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) { const w = 6 + i * 4.5; g.beginPath(); g.moveTo(hx - 2, ry + 62); g.bezierCurveTo(hx - w, ry + 90, hx - w, ry + 128, hx, ry + 132); g.bezierCurveTo(hx + w, ry + 128, hx + w, ry + 90, hx + 2, ry + 62); g.stroke(); }
    g.restore();
  }
}

function drawPlant(g, px, py) {
  // leaves
  const leaves = [[-26, -48, -0.9], [-14, -64, -0.4], [4, -70, 0.05], [20, -60, 0.5], [30, -44, 0.95], [-30, -30, -1.3], [34, -28, 1.3], [-6, -52, -0.15], [12, -48, 0.3]];
  const lc = ['#5f9f42', '#75b553', '#4c8b35', '#6aab4b'];
  g.strokeStyle = '#4f7f2f'; g.lineWidth = 2;
  for (const l of leaves) { g.beginPath(); g.moveTo(px, py - 26); g.quadraticCurveTo(px + l[0] * 0.3, py - 40, px + l[0] * 0.8, py + l[1] * 0.8); g.stroke(); }
  leaves.forEach((l, i) => {
    g.save(); g.translate(px + l[0], py + l[1]); g.rotate(l[2]);
    const gr = g.createLinearGradient(-10, 0, 10, 0);
    gr.addColorStop(0, lc[i % 4]); gr.addColorStop(1, rgb(shade([95, 160, 66], 0.25)));
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(0, 0, 11, 17, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 14); g.lineTo(0, -14); g.stroke();
    g.restore();
  });
  // pot
  const gr = g.createLinearGradient(px - 28, 0, px + 28, 0);
  gr.addColorStop(0, '#d98a5a'); gr.addColorStop(0.4, '#cf7442'); gr.addColorStop(1, '#a5532b');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(px - 26, py - 34); g.lineTo(px + 26, py - 34); g.lineTo(px + 20, py); g.lineTo(px - 20, py); g.closePath(); g.fill();
  g.fillStyle = '#d27b4b'; g.fillRect(px - 29, py - 40, 58, 9);
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(px - 29, py - 40, 58, 2);
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(px - 26, py - 31, 52, 2);
}

function drawTable(g) {
  const TY = 440;
  let gr = g.createLinearGradient(0, TY, 0, VH);
  gr.addColorStop(0, '#efd4a8'); gr.addColorStop(0.45, '#e4bd88'); gr.addColorStop(1, '#d6a76f');
  g.fillStyle = gr; g.fillRect(0, TY, VW, VH - TY);
  const vy = -320, PW = 200, f = (TY - vy) / (VH - vy);
  const nP = Math.ceil(VW / PW) + 4;
  for (let i = -nP; i <= nP; i++) {
    const xb0 = CX + i * PW - PW / 2, xb1 = xb0 + PW;
    const xt0 = CX + (xb0 - CX) * f, xt1 = CX + (xb1 - CX) * f;
    if (Math.max(xb1, xt1) < -60 || Math.min(xb0, xt0) > VW + 60) continue;
    const tone = srand();
    g.fillStyle = tone < 0.5 ? `rgba(130,80,25,${0.03 + srand() * 0.05})` : `rgba(255,240,210,${0.05 + srand() * 0.07})`;
    g.beginPath(); g.moveTo(xt0, TY); g.lineTo(xt1, TY); g.lineTo(xb1, VH); g.lineTo(xb0, VH); g.closePath(); g.fill();
    for (let j = 0; j < 12; j++) {
      const s = srand(), amp = 1 + srand() * 3.5, fr = 2 + srand() * 6, ph = srand() * TAU;
      g.strokeStyle = srand() < 0.72 ? `rgba(115,65,20,${0.05 + srand() * 0.08})` : `rgba(255,242,218,${0.08 + srand() * 0.1})`;
      g.lineWidth = 0.6 + srand() * 1.7;
      g.beginPath();
      for (let k = 0; k <= 24; k++) {
        const t = k / 24, yy = TY + (VH - TY) * t, ff = (yy - vy) / (VH - vy);
        const xx = lerp(CX + (xb0 - CX) * ff, CX + (xb1 - CX) * ff, s) + Math.sin(t * fr + ph) * amp * ff;
        if (k) g.lineTo(xx, yy); else g.moveTo(xx, yy);
      }
      g.stroke();
    }
    if (srand() < 0.3) {
      const t = 0.25 + srand() * 0.6, yy = TY + (VH - TY) * t, ff = (yy - vy) / (VH - vy);
      const xx = lerp(CX + (xb0 - CX) * ff, CX + (xb1 - CX) * ff, 0.2 + srand() * 0.6);
      g.fillStyle = 'rgba(120,70,25,0.14)'; g.beginPath(); ell(g, xx, yy, 4 * ff, 9 * ff); g.fill();
      g.strokeStyle = 'rgba(120,70,25,0.08)'; g.lineWidth = 1; g.beginPath(); ell(g, xx, yy, 8 * ff, 16 * ff); g.stroke();
    }
    g.strokeStyle = 'rgba(95,55,20,0.22)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(xt0, TY); g.lineTo(xb0, VH); g.stroke();
    g.strokeStyle = 'rgba(255,240,215,0.28)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(xt0 + 1.5, TY); g.lineTo(xb0 + 2, VH); g.stroke();
  }
  // light from window
  gr = g.createRadialGradient(WIN.x + WIN.w * 0.55, 540, 20, WIN.x + WIN.w * 0.55, 540, 600);
  gr.addColorStop(0, 'rgba(255,250,236,0.38)'); gr.addColorStop(1, 'rgba(255,250,236,0)');
  g.fillStyle = gr; g.fillRect(0, TY, VW, VH - TY);
  // wall contact shadow
  gr = g.createLinearGradient(0, TY, 0, TY + 18);
  gr.addColorStop(0, 'rgba(80,50,20,0.26)'); gr.addColorStop(1, 'rgba(80,50,20,0)');
  g.fillStyle = gr; g.fillRect(0, TY, VW, 18);
  g.fillStyle = 'rgba(255,245,225,0.6)'; g.fillRect(0, TY - 1, VW, 1.5);
  // front darkening
  gr = g.createLinearGradient(0, VH - 140, 0, VH);
  gr.addColorStop(0, 'rgba(90,55,20,0)'); gr.addColorStop(1, 'rgba(90,55,20,0.12)');
  g.fillStyle = gr; g.fillRect(0, VH - 140, VW, 140);
}

function drawMat(g) {
  const { x, y, rx, ry } = MAT;
  g.save(); g.translate(x + 12, y + 9); g.scale(1, ry / rx);
  let gr = g.createRadialGradient(0, 0, rx * 0.86, 0, 0, rx * 1.05);
  gr.addColorStop(0, 'rgba(90,55,20,0.24)'); gr.addColorStop(1, 'rgba(90,55,20,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx * 1.05, 0, TAU); g.fill();
  g.restore();
  gr = g.createLinearGradient(0, y - ry, 0, y + ry);
  gr.addColorStop(0, '#f1dfb6'); gr.addColorStop(1, '#dcc08b');
  g.fillStyle = gr; g.beginPath(); ell(g, x, y, rx, ry); g.fill();
  for (let r = rx - 5; r > 12; r -= 9) {
    g.strokeStyle = 'rgba(150,105,45,0.22)'; g.lineWidth = 2.6;
    g.beginPath(); ell(g, x, y, r, r * ry / rx); g.stroke();
    g.strokeStyle = 'rgba(255,246,220,0.4)'; g.lineWidth = 1;
    g.beginPath(); ell(g, x, y - 1, r - 3, (r - 3) * ry / rx); g.stroke();
  }
  // weave stitches
  g.strokeStyle = 'rgba(140,95,40,0.16)'; g.lineWidth = 1.2;
  for (let a = 0; a < TAU; a += TAU / 64) {
    g.beginPath();
    g.moveTo(x + Math.cos(a) * rx * 0.25, y + Math.sin(a) * ry * 0.25);
    g.lineTo(x + Math.cos(a) * (rx - 8), y + Math.sin(a) * (ry - 3));
    g.stroke();
  }
  g.strokeStyle = '#c69d5a'; g.lineWidth = 5;
  g.beginPath(); ell(g, x, y, rx - 2, ry - 1); g.stroke();
  g.strokeStyle = 'rgba(255,240,210,0.45)'; g.lineWidth = 1.2;
  g.beginPath(); ell(g, x, y - 1.5, rx - 3, ry - 2, Math.PI, TAU); g.stroke();
}

function drawClockFace(g) {
  const { x, y, r } = CLOCK;
  g.fillStyle = 'rgba(110,80,40,0.14)'; g.beginPath(); g.arc(x + 6, y + 8, r + 5, 0, TAU); g.fill();
  let gr = g.createLinearGradient(x - r, y - r, x + r, y + r);
  gr.addColorStop(0, '#d9b07c'); gr.addColorStop(1, '#9e7140');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r + 5, 0, TAU); g.fill();
  gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 5, x, y, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#f1ede4');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r - 2, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r - 3, 0, TAU); g.stroke();
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * TAU, big = i % 5 === 0;
    const r0 = r - (big ? 15 : 8), r1 = r - 7;
    g.strokeStyle = big ? '#4a3c30' : 'rgba(74,60,48,0.5)'; g.lineWidth = big ? 4 : 1.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x + Math.sin(a) * r0, y - Math.cos(a) * r0); g.lineTo(x + Math.sin(a) * r1, y - Math.cos(a) * r1); g.stroke();
  }
  gr = g.createLinearGradient(x, y - r, x, y + r);
  gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r - 4, 0, TAU); g.fill();
}

// ---------- bowl (local coords: rim centre at 0,0) ----------
function drawBowlBody(g) {
  g.save(); g.translate(48, BDEPTH - 4); g.scale(1, 0.24);
  let gr = g.createRadialGradient(0, 0, 10, 0, 0, BRX * 1.05);
  gr.addColorStop(0, 'rgba(80,50,15,0.36)'); gr.addColorStop(0.55, 'rgba(80,50,15,0.15)'); gr.addColorStop(1, 'rgba(80,50,15,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, BRX * 1.05, 0, TAU); g.fill();
  g.restore();
  g.save(); g.translate(8, BDEPTH - 2); g.scale(1, 0.2);
  gr = g.createRadialGradient(0, 0, BFOOT * 0.6, 0, 0, BFOOT * 1.25);
  gr.addColorStop(0, 'rgba(60,35,10,0.36)'); gr.addColorStop(1, 'rgba(60,35,10,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, BFOOT * 1.25, 0, TAU); g.fill();
  g.restore();
  const fy = BDEPTH - 12;
  // foot ring
  g.beginPath(); g.moveTo(-BFOOT, fy); g.lineTo(-BFOOT + 3, BDEPTH - 3);
  ell(g, 0, BDEPTH - 3, BFOOT - 3, 12, Math.PI, 0, true);
  g.lineTo(BFOOT, fy); g.closePath();
  gr = g.createLinearGradient(-BFOOT, 0, BFOOT, 0);
  gr.addColorStop(0, '#f4f5f6'); gr.addColorStop(0.6, '#d6dbe0'); gr.addColorStop(1, '#b9c0c8');
  g.fillStyle = gr; g.fill();
  // body
  const body = new Path2D();
  body.moveTo(-BRX, 0);
  body.bezierCurveTo(-BRX + 4, BDEPTH * 0.62, -BFOOT - 46, fy - 2, -BFOOT + 2, fy + 3);
  body.ellipse(0, fy + 3, BFOOT - 2, 12, 0, Math.PI, 0, true);
  body.bezierCurveTo(BFOOT + 46, fy - 2, BRX - 4, BDEPTH * 0.62, BRX, 0);
  body.ellipse(0, 0, BRX, BRY, 0, 0, Math.PI, false);
  body.closePath();
  gr = g.createLinearGradient(-BRX, 0, BRX, 0);
  gr.addColorStop(0, '#fbfcfc'); gr.addColorStop(0.25, '#ffffff'); gr.addColorStop(0.62, '#e8ecef'); gr.addColorStop(1, '#c8cfd7');
  g.fillStyle = gr; g.fill(body);
  g.save(); g.clip(body);
  gr = g.createLinearGradient(0, BRY * 0.5, 0, BDEPTH);
  gr.addColorStop(0, 'rgba(70,85,105,0)'); gr.addColorStop(1, 'rgba(70,85,105,0.2)');
  g.fillStyle = gr; g.fillRect(-BRX, 0, 2 * BRX, BDEPTH);
  gr = g.createLinearGradient(0, BDEPTH - 40, 0, BDEPTH);
  gr.addColorStop(0, 'rgba(230,180,110,0)'); gr.addColorStop(1, 'rgba(230,180,110,0.2)');
  g.fillStyle = gr; g.fillRect(-BRX, BDEPTH - 40, 2 * BRX, 40);
  g.save(); g.translate(-BRX * 0.56, BRY + 18); g.rotate(0.3); g.scale(1, 3.0);
  gr = g.createRadialGradient(0, 0, 1, 0, 0, 15);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 15, 0, TAU); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(44,72,140,0.78)'; g.lineWidth = 2.6;
  g.beginPath(); ell(g, 0, 16, BRX * 0.985, BRY * 0.98, 0.02 * Math.PI, 0.98 * Math.PI); g.stroke();
  g.strokeStyle = 'rgba(44,72,140,0.45)'; g.lineWidth = 1.2;
  g.beginPath(); ell(g, 0, 24, BRX * 0.97, BRY * 0.97, 0.03 * Math.PI, 0.97 * Math.PI); g.stroke();
  g.restore();
}
function drawBowlInner(g) {
  g.save(); g.beginPath(); ell(g, 0, 0.8, BRX - 6, BRY - 3.5); g.clip();
  let gr = g.createLinearGradient(0, -BRY, 0, BRY);
  gr.addColorStop(0, '#dde3ea'); gr.addColorStop(0.35, '#f2f4f6'); gr.addColorStop(1, '#fbfcfd');
  g.fillStyle = gr; g.fillRect(-BRX, -BRY, 2 * BRX, 2 * BRY);
  g.save(); g.translate(0, INDEPTH * 0.62); g.scale(1, BRY / BRX);
  gr = g.createRadialGradient(0, 0, 10, 0, 0, BRX * 0.55);
  gr.addColorStop(0, 'rgba(165,175,192,0.3)'); gr.addColorStop(1, 'rgba(165,175,192,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, BRX * 0.55, 0, TAU); g.fill();
  g.restore();
  gr = g.createRadialGradient(-BRX * 0.95, -BRY * 0.1, 10, -BRX * 0.95, -BRY * 0.1, BRX * 0.9);
  gr.addColorStop(0, 'rgba(110,120,140,0.28)'); gr.addColorStop(1, 'rgba(110,120,140,0)');
  g.fillStyle = gr; g.fillRect(-BRX, -BRY, 2 * BRX, 2 * BRY);
  gr = g.createRadialGradient(BRX * 0.55, -BRY * 0.25, 5, BRX * 0.55, -BRY * 0.25, BRX * 0.6);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(-BRX, -BRY, 2 * BRX, 2 * BRY);
  g.strokeStyle = 'rgba(90,100,120,0.18)'; g.lineWidth = 5;
  g.beginPath(); ell(g, 0, 3, BRX - 6, BRY - 4, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  g.restore();
}
function drawBowlRim(g) {
  const p = new Path2D();
  p.ellipse(0, 0, BRX, BRY, 0, 0, TAU);
  p.ellipse(0, 0.8, BRX - 6, BRY - 3.5, 0, 0, TAU);
  let gr = g.createLinearGradient(0, -BRY, 0, BRY);
  gr.addColorStop(0, '#e6eaee'); gr.addColorStop(0.5, '#f7f9fa'); gr.addColorStop(1, '#ffffff');
  g.fillStyle = gr; g.fill(p, 'evenodd');
  g.strokeStyle = 'rgba(120,130,150,0.38)'; g.lineWidth = 1;
  g.beginPath(); ell(g, 0, 0, BRX, BRY); g.stroke();
  g.strokeStyle = 'rgba(140,150,165,0.32)';
  g.beginPath(); ell(g, 0, 0.8, BRX - 6, BRY - 3.5); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 2;
  g.beginPath(); ell(g, 0, 0.6, BRX - 3, BRY - 1.8, 0.12 * Math.PI, 0.88 * Math.PI); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2.5;
  g.beginPath(); ell(g, 0, 0, BRX - 3, BRY - 1.6, 1.12 * Math.PI, 1.3 * Math.PI); g.stroke();
}

// ---------- can (local coords: centre 0,0, top = -y) ----------
function canBand(g, y0, y1) {
  g.beginPath(); g.moveTo(-CR, y0);
  ell(g, 0, y0, CR, LIDRY, Math.PI, 0, true);
  g.lineTo(CR, y1);
  ell(g, 0, y1, CR, LIDRY, 0, Math.PI, false);
  g.closePath();
}
function drawCob(g, x, y) {
  g.save(); g.translate(x, y); g.rotate(-0.32);
  // husk behind
  g.fillStyle = '#5d9b38';
  g.beginPath(); g.moveTo(0, 46); g.bezierCurveTo(-40, 20, -34, -30, -12, -58); g.bezierCurveTo(-18, -20, -10, 20, 0, 46); g.fill();
  g.fillStyle = '#76b54c';
  g.beginPath(); g.moveTo(2, 46); g.bezierCurveTo(40, 22, 36, -24, 16, -52); g.bezierCurveTo(18, -16, 12, 20, 2, 46); g.fill();
  // cob
  let gr = g.createLinearGradient(-18, 0, 18, 0);
  gr.addColorStop(0, '#f2b21c'); gr.addColorStop(0.45, '#ffe066'); gr.addColorStop(1, '#eea316');
  g.fillStyle = gr; g.beginPath(); ell(g, 0, -4, 17, 44); g.fill();
  for (let j = -7; j <= 7; j++) {
    for (let i = -2; i <= 2; i++) {
      const kx = i * 6.6 + (j % 2 ? 3.3 : 0), ky = -4 + j * 5.8;
      if ((kx / 16) ** 2 + ((ky + 4) / 43) ** 2 > 0.82) continue;
      g.fillStyle = 'rgba(255,236,120,0.95)';
      g.beginPath(); ell(g, kx, ky, 2.8, 2.4); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath(); ell(g, kx - 0.8, ky - 0.8, 0.9, 0.7); g.fill();
    }
  }
  // husk front
  g.fillStyle = '#4e8a2e';
  g.beginPath(); g.moveTo(-2, 48); g.bezierCurveTo(-26, 30, -22, 8, -16, -6); g.bezierCurveTo(-10, 14, -4, 30, 6, 48); g.fill();
  g.fillStyle = '#69aa42';
  g.beginPath(); g.moveTo(4, 48); g.bezierCurveTo(24, 34, 22, 14, 18, 2); g.bezierCurveTo(12, 18, 8, 32, -4, 48); g.fill();
  g.restore();
}
function drawCupIcon(g, x, y) {
  g.save(); g.translate(x, y);
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(-15, -4); g.bezierCurveTo(-15, 14, 15, 14, 15, -4); g.closePath(); g.fill();
  g.fillStyle = '#f6bd2b'; g.beginPath(); ell(g, 0, -4, 15, 4); g.fill();
  g.strokeStyle = 'rgba(160,110,40,0.4)'; g.lineWidth = 1; g.beginPath(); ell(g, 0, -4, 15, 4); g.stroke();
  g.strokeStyle = 'rgba(200,150,60,0.55)'; g.lineWidth = 1.5;
  for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(i * 6, -10); g.bezierCurveTo(i * 6 - 3, -14, i * 6 + 3, -17, i * 6, -21); g.stroke(); }
  g.restore();
}
function drawCanBody(g) {
  const r = CR, h2 = CH / 2, ry = LIDRY;
  const body = new Path2D();
  body.moveTo(-r, -h2); body.lineTo(-r, h2);
  body.ellipse(0, h2, r, ry, 0, Math.PI, 0, true);
  body.lineTo(r, -h2);
  body.ellipse(0, -h2, r, ry, 0, 0, Math.PI, true);
  body.closePath();
  g.save(); g.clip(body);
  let gr = g.createLinearGradient(0, -h2, 0, h2);
  gr.addColorStop(0, '#fbd548'); gr.addColorStop(1, '#f1ac1b');
  g.fillStyle = gr; g.fillRect(-r - 2, -h2 - ry - 2, 2 * r + 4, CH + 2 * ry + 4);
  g.fillStyle = '#fff3d4'; canBand(g, h2 - 80, h2 - 50); g.fill();
  g.fillStyle = '#f1dba8'; canBand(g, h2 - 50, h2 - 45); g.fill();
  g.fillStyle = '#d6452a'; canBand(g, -h2 + 16, -h2 + 30); g.fill();
  g.fillStyle = '#b5321b'; canBand(g, -h2 + 30, -h2 + 33); g.fill();
  drawCob(g, 12, -14);
  drawCupIcon(g, -30, h2 - 60);
  g.fillStyle = '#d6dbdf'; canBand(g, -h2 - ry - 2, -h2 + 15); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.14)'; canBand(g, -h2 + 8, -h2 + 10); g.fill();
  g.fillStyle = '#d6dbdf'; canBand(g, h2 - 14, h2 + ry + 2); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.12)'; canBand(g, h2 - 8, h2 - 6); g.fill();
  gr = g.createLinearGradient(-r, 0, r, 0);
  gr.addColorStop(0, 'rgba(60,35,0,0.42)'); gr.addColorStop(0.16, 'rgba(60,35,0,0.1)');
  gr.addColorStop(0.28, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.08)');
  gr.addColorStop(0.72, 'rgba(60,35,0,0.05)'); gr.addColorStop(1, 'rgba(60,35,0,0.48)');
  g.fillStyle = gr; g.fillRect(-r - 2, -h2 - ry - 2, 2 * r + 4, CH + 2 * ry + 4);
  g.restore();
  // lid
  gr = g.createLinearGradient(-r, 0, r, 0);
  gr.addColorStop(0, '#b6bdc5'); gr.addColorStop(0.35, '#f6f8fa'); gr.addColorStop(1, '#9ea6af');
  g.fillStyle = gr; g.beginPath(); ell(g, 0, -h2, r + 0.5, ry + 0.8); g.fill();
  gr = g.createLinearGradient(0, -h2 - ry, 0, -h2 + ry);
  gr.addColorStop(0, '#98a0a9'); gr.addColorStop(1, '#e9edf0');
  g.fillStyle = gr; g.beginPath(); ell(g, 0, -h2 + 1.8, r - 6, ry - 3); g.fill();
  g.lineWidth = 1.2;
  g.strokeStyle = 'rgba(60,70,80,0.28)'; g.beginPath(); ell(g, 0, -h2 + 1.8, r - 6, ry - 3, Math.PI, TAU); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); ell(g, 0, -h2 + 1.8, r - 6, ry - 3, 0, Math.PI); g.stroke();
  g.strokeStyle = 'rgba(90,100,110,0.22)'; g.lineWidth = 1;
  g.beginPath(); ell(g, 4, -h2 + 2.5, r - 20, ry - 7); g.stroke();
  // stay-on tab (lying flat)
  const tab = new Path2D(); rrPath(tab, -4, -h2 - 3.5, 42, 11, 5.5); rrPath(tab, 16, -h2 - 1.2, 17, 5.5, 2.7);
  gr = g.createLinearGradient(0, -h2 - 4, 0, -h2 + 8);
  gr.addColorStop(0, '#f4f6f8'); gr.addColorStop(1, '#a7afb7');
  g.fillStyle = gr; g.fill(tab, 'evenodd');
  g.strokeStyle = 'rgba(70,80,90,0.35)'; g.lineWidth = 0.8; g.stroke(tab);
  g.fillStyle = '#c3c9cf'; g.beginPath(); ell(g, 2, -h2 + 2, 4, 2.2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); ell(g, 1, -h2 + 1.3, 1.6, 0.8); g.fill();
}

// ---------- audio ----------
const A = { ctx: null, master: null, noise: null, pourG: null, ok: false };
let qCount = 0;
function initAudio() {
  try {
    if (!A.ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* ignore */ }
      const ac = new C(); A.ctx = ac;
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8500;
      A.master = ac.createGain(); A.master.gain.value = 0.5;
      A.master.connect(lp); lp.connect(comp); comp.connect(ac.destination);
      const len = ac.sampleRate, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      A.noise = b;
      const src = ac.createBufferSource(); src.buffer = b; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 480; f.Q.value = 0.7;
      A.pourG = ac.createGain(); A.pourG.gain.value = 0;
      src.connect(f); f.connect(A.pourG); A.pourG.connect(A.master); src.start();
    }
    const ac = A.ctx;
    if (ac.state !== 'running') { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); }
    if (!A.ok) {
      const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource();
      s.buffer = b; s.connect(ac.destination); s.start(0);
      if (ac.state === 'running') A.ok = true;
    }
  } catch (e) { /* ignore */ }
}
function canPlay() {
  if (!A.ctx) return false;
  if (A.ctx.state === 'running') { qCount = 0; return true; }
  return qCount++ < 8;
}
function env(g, t, vol, att, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function tone(f, t, dur, vol, type, f2, att) {
  const ac = A.ctx, o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur * 0.9);
  env(g, t, vol, att || 0.004, dur);
  o.connect(g); g.connect(A.master); o.start(t); o.stop(t + dur + 0.03);
}
function nz(t, dur, vol, type, freq, Q, att) {
  const ac = A.ctx, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = A.noise; f.type = type; f.frequency.value = freq; f.Q.value = Q || 1;
  env(g, t, vol, att || 0.002, dur);
  s.connect(f); f.connect(g); g.connect(A.master);
  s.start(t, Math.random() * 0.8, dur + 0.05);
}
const now = () => A.ctx.currentTime + 0.004;
const SFX = {
  click(t, bright, vol) {
    nz(t, 0.012 + Math.random() * 0.012, 0.2 * vol, 'bandpass', 2000 + bright * 2800 + Math.random() * 900, 2.5);
    tone(1700 + bright * 1700 + Math.random() * 800, t, 0.035 + bright * 0.05, 0.04 * vol, 'sine');
  },
  rattle(speed, count, kind) {
    if (!canPlay()) return;
    const t = now();
    let v = clamp((speed - 50) / 650, 0.1, 1);
    if (kind === 'side') v *= 0.55; else if (kind === 'bottom') v *= 0.8;
    if (count <= 0) {
      tone(900, t, 0.45, 0.045 * v, 'sine'); tone(1390, t, 0.3, 0.02 * v, 'sine');
      nz(t, 0.02, 0.05 * v, 'bandpass', 3200, 2);
      return;
    }
    const n = Math.min(16, 1 + Math.round(Math.sqrt(count) * 1.5 * v + count * 0.06 * v));
    const spread = 0.008 + Math.min(0.2, count * 0.005) * (0.4 + 0.6 * v);
    const bright = count <= 3 ? 1 : count < 12 ? 0.7 : 0.42;
    for (let i = 0; i < n; i++) SFX.click(t + Math.random() * spread, bright, v * (0.55 + Math.random() * 0.45));
    if (count > 6) tone(170, t, 0.09, 0.08 * v * Math.min(1, count / 30), 'sine', 110);
  },
  knock(full) {
    if (!canPlay()) return;
    const t = now(), e = 1 - full;
    tone(lerp(140, 260, e), t, lerp(0.14, 0.1, e), 0.2, 'sine', lerp(90, 170, e));
    nz(t, 0.035, 0.1, 'bandpass', lerp(650, 1600, e), 1.3);
    tone(lerp(520, 960, e), t, lerp(0.06, 0.5, e), lerp(0.025, 0.05, e), 'sine');
    if (e > 0.6) tone(1450, t, 0.35, 0.02 * e, 'sine');
  },
  lift() {
    if (!canPlay()) return;
    const t = now();
    nz(t, 0.02, 0.08, 'bandpass', 2600, 2); tone(1700, t, 0.05, 0.03);
    nz(t + 0.07, 0.02, 0.07, 'bandpass', 2100, 2); tone(1300, t + 0.07, 0.05, 0.025);
  },
  glug() { if (!canPlay()) return; tone(rand(150, 210), now(), 0.075, 0.11, 'sine', rand(330, 460), 0.008); },
  plop() {
    if (!canPlay()) return;
    const t = now();
    tone(rand(480, 700), t, 0.1, 0.1, 'sine', rand(220, 280), 0.004);
    nz(t, 0.05, 0.03, 'lowpass', 1400, 0.7);
  },
  drip() { if (!canPlay()) return; tone(rand(1100, 1500), now(), 0.08, 0.035, 'sine', rand(550, 700), 0.003); },
  burst() {
    if (!canPlay()) return;
    const t = now();
    for (let i = 0; i < 26; i++) SFX.click(t + Math.random() * 0.32 + i * 0.004, 0.45, 0.5 + Math.random() * 0.5);
    tone(120, t, 0.3, 0.14, 'sine', 70);
    nz(t + 0.05, 0.6, 0.08, 'lowpass', 900, 0.6, 0.05);
    for (let i = 0; i < 6; i++) tone(rand(140, 200), t + 0.1 + i * 0.11, 0.08, 0.1, 'sine', rand(330, 480), 0.008);
  },
  note(k) {
    if (!canPlay()) return;
    const P = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
    const f = P[Math.min(k, P.length - 1)], t = now();
    tone(f, t, 0.55, 0.07, 'triangle', null, 0.01); tone(f * 2, t, 0.3, 0.012, 'sine');
  },
  chime() {
    if (!canPlay()) return;
    const t = now();
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => {
      tone(f, t + i * 0.1, 1.5, 0.06, 'triangle', null, 0.012);
      tone(f * 2, t + i * 0.1, 0.7, 0.01, 'sine', null, 0.01);
    });
  },
  shimmer() {
    if (!canPlay()) return;
    const t = now();
    for (let i = 0; i < 4; i++) tone(rand(2300, 3300), t + 0.25 + i * 0.09, 0.3, 0.012, 'sine');
  },
  setCan() {
    if (!canPlay()) return;
    const t = now();
    tone(190, t, 0.14, 0.16, 'sine', 115); nz(t, 0.03, 0.07, 'bandpass', 1300, 1.4); tone(880, t, 0.3, 0.025, 'sine');
  },
  ceramic() {
    if (!canPlay()) return;
    const t = now();
    tone(2050, t, 0.28, 0.035, 'sine'); tone(3150, t, 0.2, 0.018, 'sine');
    tone(210, t, 0.1, 0.1, 'sine', 140); nz(t, 0.02, 0.04, 'bandpass', 2500, 2);
  },
  slide() { if (!canPlay()) return; nz(now(), 0.55, 0.03, 'bandpass', 520, 0.8, 0.18); },
  pop() { if (!canPlay()) return; tone(rand(1500, 2000), now(), 0.03, 0.012, 'sine'); },
};

// ---------- state ----------
const G = {
  t: 0, phase: 'stand', phaseT: 0, lastInput: 0, agitation: 0, pourT: 0, pourStartT: -1, pourEndT: -1,
  forceBurst: false, autoShake: null, lastAutoT: -100, flow: 0, gushT: 0, gushRate: 0, glugT: 0, streamFx: 0,
  glow: 0, glowX: 0, glowY: 0, hint: null, hintT: 0, lastRel: -10, lastProgT: -10, progStep: 0,
  lastPlop: -1, lastRattle: -1, lastHollow: -1, lastClick: -1, anim: null, cycles: 0, steamT: 0, cloud: 1,
  ev: [], bursts: 0,
};
const can = {
  x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, th: 0, om: 0, sc: 1, ox: 0, oy: 0, mode: 'stand',
  kernels: KMAX, soup: SOUP0, burstDone: false, lastProg: 0, lastWob: 0, wobPh: 0,
  p: 0, vp: 0, q: 0, vq: 0, wet: 0, drip: 0, near: 0,
};
const bowl = { level: 0, disp: 0, rich: 0.12, richDisp: 0.12, kernels: [], ripples: [], odrips: [], bubbles: [], offX: 0, hidden: false };
let fk = [], drops = [], sparks = [], steam = [], touches = [], motes = [], stains = [], relQ = [];
const canRow = [], bowlRow = [];
let flyBowl = null, drag = null;

function later(dt, fn) { G.ev.push({ t: G.t + dt, fn }); }
function setPhase(p) { G.phase = p; G.phaseT = 0; }
function resetCan() {
  Object.assign(can, {
    vx: 0, vy: 0, ax: 0, ay: 0, th: 0, om: 0, sc: 1, ox: 0, oy: 0, kernels: KMAX, soup: SOUP0, burstDone: false,
    lastProg: 0, lastWob: 0, p: 0, vp: 0, q: 0, vq: 0, wet: 0, drip: 0, near: 0,
  });
  G.agitation = 0; G.pourT = 0; G.forceBurst = false; G.progStep = 0; G.gushT = 0; G.flow = 0;
}
function resetBowl() {
  Object.assign(bowl, { level: 0, disp: 0, rich: 0.12, richDisp: 0.12, kernels: [], ripples: [], odrips: [], bubbles: [], offX: 0, hidden: false });
}
const canMass = () => 1 + can.kernels * 0.035 + can.soup * 1.7;
const fullness = () => clamp(can.kernels / KMAX * 0.65 + can.soup / SOUP0 * 0.35, 0, 1);
const pourDown = () => Math.cos(can.th) < -0.25;
function axisVec() { return { x: Math.sin(can.th), y: -Math.cos(can.th) }; }
function holeWorld() {
  const c = Math.cos(can.th), s = Math.sin(can.th);
  return { x: can.x + (HOLE.x * c - HOLE.y * s) * can.sc, y: can.y + (HOLE.x * s + HOLE.y * c) * can.sc };
}
function pourCenter(th, ox, oy) {
  const c = Math.cos(th), s = Math.sin(th);
  return { x: ANCHOR.x + ox - (HOLE.x * c - HOLE.y * s), y: ANCHOR.y + oy - (HOLE.x * s + HOLE.y * c) };
}
function soupGeom(bx, by, Lv) {
  const l = clamp(Lv, 0, 1), k = clamp(l / 0.05, 0, 1);
  const srx = BRX * (0.40 + 0.56 * Math.pow(l, 0.7)) * (0.35 + 0.65 * k);
  return { srx, sry: srx * BRY / BRX, sy: by + (1 - l) * INDEPTH };
}

// ---------- game flow ----------
function startLift(auto) {
  setPhase('lift'); can.mode = 'lift'; can.vx = can.vy = 0; can.ox = can.oy = 0; can.om = 0;
  if (drag) { drag.bx = 0; drag.by = 0; }
  G.pourStartT = G.t; G.hint = null; G.autoLifted = !!auto;
  SFX.lift();
}
function knock() {
  SFX.knock(fullness());
  const a = axisVec();
  can.vx += a.x * 70; can.vy += a.y * 70; can.om += rand(-0.6, 0.6);
  if (Math.cos(can.th) < 0) can.vp -= rand(300, 380);
  G.agitation += 0.3;
  if (G.forceBurst && !can.burstDone && G.pourT > 1.5) doBurst();
}
function onPress() {
  if (G.phase === 'stand') { startLift(false); return; }
  if (can.mode === 'held') knock();
}
function startAutoShake(dur, strong) {
  G.autoShake = { t: 0, dur, amp: strong ? 46 : 34, f: strong ? 4.6 : 4, k0: can.kernels };
  G.lastAutoT = G.t;
  if (strong) G.agitation = Math.max(G.agitation, 0.6);
}
function releaseKernel(delay, special) {
  if (can.kernels <= 0) return;
  can.kernels--;
  relQ.push({ t: G.t + (delay || 0), special: !!special });
}
function spawnKernel(special) {
  const h = holeWorld(), a = axisVec();
  const sp = special ? 150 : rand(90, 200);
  fk.push({
    x: h.x + a.x * 4, y: h.y + a.y * 4,
    vx: clamp(can.vx * 0.12, -70, 70) + a.x * sp * 0.7 + rand(-25, 25), vy: clamp(can.vy * 0.12, -60, 60) + a.y * sp + (special ? -260 : 0),
    rot: rand(0, TAU), vr: rand(-8, 8), v: special ? 0.05 : rand(-0.35, 0.45), special, var: (Math.random() * 4) | 0, t: 0,
  });
  if (A.ctx && G.t - G.lastClick > 0.05) { G.lastClick = G.t; if (canPlay()) SFX.click(now(), 1, 0.35); }
}
function doBurst() {
  can.burstDone = true; G.forceBurst = false; G.agitation = 0; G.bursts++;
  const n = Math.max(0, can.kernels - 9);
  for (let i = 0; i < n; i++) releaseKernel(0.04 + i * 0.018 + Math.random() * 0.03);
  G.gushRate = Math.max(0, can.soup - 0.035) / 0.85; G.gushT = 0.85;
  bowl.rich = 0.9;
  SFX.burst();
  later(0.45, () => {
    const bx = BX + bowl.offX, geo = soupGeom(bx, BY, bowl.disp);
    G.glow = 1; G.glowX = bx; G.glowY = geo.sy;
    for (let i = 0; i < 9; i++) {
      const a = rand(0, TAU), r = Math.sqrt(Math.random()) * 0.8;
      sparks.push({ x: bx + Math.cos(a) * r * geo.srx, y: geo.sy + Math.sin(a) * r * geo.sry, vx: 0, vy: -6, life: -i * 0.12, max: rand(0.7, 1.1), size: rand(7, 12) });
    }
    SFX.shimmer();
    for (let i = 0; i < 3; i++) {
      const phi = rand(0.22, 0.78) * Math.PI;
      bowl.odrips.push({ x: BRX * Math.cos(phi) * 0.99, y0: BRY * Math.sin(phi) + 1, len: 0, max: rand(18, 46), sp: rand(10, 18), s: rand(3.5, 5.5) });
    }
    const L0 = streamLand();
    for (const side of [-1, 1]) {
      if (Math.random() < 0.75) {
        const tx = bx + side * rand(250, 290), ty = MAT.y + rand(10, 55);
        const T = rand(0.55, 0.7);
        drops.push({ kind: 'mat', x: L0.x, y: L0.y - 4, vx: (tx - L0.x) / T, vy: (ty - L0.y - 0.5 * 1900 * T * T) / T, r: rand(3, 4.5), t: 0, T, tx, ty });
      }
    }
  });
  if (G.phase === 'pour') { setPhase('shake'); G.pourEndT = G.t; }
}
function celebrate(x, y, u, v) {
  bowl.rich = 1; G.glow = 1; G.glowX = x; G.glowY = y;
  addRipple(u, v, 3.2, 2.4); later(0.3, () => addRipple(u, v, 3.2, 2.4));
  for (let i = 0; i < 14; i++) {
    const a = rand(0, TAU), s = rand(60, 200);
    sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6 - 70, life: 0, max: rand(0.8, 1.4), size: rand(7, 13) });
  }
  SFX.chime();
  setPhase('done');
}
function impactLid(s) {
  rattleSound(s, 'lid');
  if (can.mode !== 'held' || !pourDown()) return;
  if (!can.burstDone) { if (G.forceBurst && s > 120 && G.pourT > 1.5) doBurst(); return; }
  if (can.kernels <= 0) return;
  const t = G.t;
  if (can.kernels > 3) {
    if (t - G.lastRel < 0.12) return;
    const P = clamp((s - 130) / 380, 0, 0.92);
    if (Math.random() < P) {
      let n = 1 + (s > 450 && Math.random() < 0.5 ? 1 : 0) + (s > 800 && Math.random() < 0.5 ? 1 : 0);
      n = Math.min(n, can.kernels - 3);
      for (let i = 0; i < n; i++) releaseKernel(i * 0.07);
      G.lastRel = t;
    }
  } else if (can.kernels > 1) {
    can.lastWob = 0.4;
    if (t - G.lastRel < 0.6) return;
    const P = clamp((s - 130) / 800, 0, 0.35);
    if (Math.random() < P) { releaseKernel(0); G.lastRel = t; }
  } else {
    if (s < 100 || t - G.lastProgT < 0.32) return;
    G.lastProgT = t;
    can.lastProg = Math.min(1, can.lastProg + 0.11 + Math.min(0.05, s / 8000));
    can.lastWob = 0.7;
    SFX.note(G.progStep++);
    if (can.lastProg < 1) { const h = holeWorld(); drops.push({ kind: 'drip', x: h.x, y: h.y + 6, vx: can.vx * 0.2, vy: 40, r: 2.6 }); }
    if (can.lastProg >= 1) releaseKernel(0.12, true);
  }
}
function rattleSound(s, kind) {
  if (!A.ctx) return;
  if (can.kernels <= 0) {
    if (s > 260 && G.t - G.lastHollow > 0.22) { G.lastHollow = G.t; SFX.rattle(s, 0, kind); }
    return;
  }
  if (G.t - G.lastRattle < 0.035) return;
  G.lastRattle = G.t;
  SFX.rattle(s, can.kernels, kind);
}
function streamLand() {
  const bx = BX + bowl.offX, geo = soupGeom(bx, BY, bowl.disp);
  const h = holeWorld(), a = axisVec();
  const reach = 14 + G.flow * 110;
  const ex = clamp(h.x + a.x * (reach + 10), bx - geo.srx * 0.8, bx + geo.srx * 0.8);
  const v = 0.12;
  return { x: ex, y: geo.sy + v * geo.sry, u: (ex - bx) / Math.max(1, geo.srx), v };
}
function addRipple(u, v, sp, scale) { bowl.ripples.push({ u, v, r: 2, sp: (sp || 3) * 10 * (scale || 1), life: 0, max: 1.1 * (scale ? Math.sqrt(scale) : 1) }); }
function addBubble(u, v) { if (bowl.bubbles.length < 40) bowl.bubbles.push({ u, v, r: rand(1.8, 4.5), life: 0, max: rand(1.5, 5), du: rand(-0.03, 0.03), dv: rand(-0.03, 0.03) }); }
function splash(x, y, n) {
  for (let i = 0; i < n; i++) drops.push({ kind: 'splash', x: x + rand(-4, 4), y, vx: rand(-70, 70), vy: rand(-190, -90), r: rand(1.6, 2.8), ly: y + rand(-3, 3) });
}
function landKernel(k, geo, bx) {
  let u = (k.x - bx) / Math.max(1, geo.srx), v = k.v;
  const rr = Math.hypot(u, v); if (rr > 0.86) { u *= 0.86 / rr; v *= 0.86 / rr; }
  let n = 0;
  for (const o of bowl.kernels) { const du = o.u - u, dv = (o.v - v) * 1.6; if (du * du + dv * dv < 0.02) n++; }
  const h = Math.min(28, n * 4.5);
  const a = Math.random() * TAU;
  bowl.kernels.push({ u, v, h, rot: k.rot, var: k.var, d: 0, dT: rand(0.12, 0.5), su: Math.cos(a) * 0.035, sv: Math.sin(a) * 0.03, fall: rand(3, 6) });
  if (n >= 3) {
    for (const o of bowl.kernels) {
      const du = o.u - u, dv = (o.v - v) * 1.6;
      if (o.h > 4 && du * du + dv * dv < 0.02 && Math.random() < 0.5) { o.fall += 6; o.su += du * 0.6; o.sv += dv * 0.4; }
    }
  }
  const y = geo.sy + v * geo.sry;
  addRipple(u, v, 3, 1);
  splash(k.x, y, 2);
  bowl.level = Math.min(0.95, bowl.level + 0.0032);
  if (G.t - G.lastPlop > 0.035) { G.lastPlop = G.t; SFX.plop(); }
  if (bowl.kernels.length > 140) bowl.kernels.shift();
  if (k.special) celebrate(k.x, y, u, v);
}

// ---------- input ----------
function toV(e) { return { x: e.clientX / S, y: e.clientY / S - OY }; }
cv.addEventListener('pointerdown', (e) => {
  e.preventDefault(); initAudio();
  const p = toV(e);
  G.lastInput = G.t;
  touches.push({ x: p.x, y: p.y, t: 0 });
  if (!drag) {
    drag = { id: e.pointerId, sx: p.x, sy: p.y, bx: can.ox, by: can.oy, lx: p.x, ly: p.y };
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  }
  onPress();
}, { passive: false });
cv.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  e.preventDefault();
  const p = toV(e);
  drag.lx = p.x; drag.ly = p.y;
  G.lastInput = G.t;
  can.ox = soft(drag.bx + (p.x - drag.sx) * 0.95, 150);
  can.oy = soft(drag.by + (p.y - drag.sy) * 0.85, 85);
}, { passive: false });
function endDrag(e) { initAudio(); if (drag && e.pointerId === drag.id) drag = null; }
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
window.addEventListener('touchstart', (e) => { initAudio(); if (e.target === cv) e.preventDefault(); }, { passive: false });
window.addEventListener('touchend', initAudio, { passive: true });
window.addEventListener('mousedown', initAudio);
window.addEventListener('keydown', initAudio);
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (!A.ctx) return;
  if (document.hidden) A.ctx.suspend().catch(() => {}); else A.ctx.resume().catch(() => {});
});

// ---------- update ----------
function updatePhase(dt) {
  const idle = G.t - G.lastInput;
  switch (G.phase) {
    case 'stand':
      if (idle > 9 && G.phaseT > 9) startLift(true);
      break;
    case 'lift':
      if (G.phaseT >= LIFT_DUR) { setPhase('pour'); G.pourT = 0; can.mode = 'held'; }
      break;
    case 'pour': {
      const p0 = G.pourT; G.pourT += dt;
      for (const tt of [0.8, 1.6, 2.4, 3.1]) if (p0 < tt && G.pourT >= tt && !can.burstDone) releaseKernel(0);
      if (can.soup <= CLOG + 1e-4 || G.pourT > 7) { setPhase('shake'); G.pourEndT = G.t; }
      break;
    }
    case 'shake':
      G.pourT += dt;
      if (!can.burstDone) {
        if (G.t - G.pourEndT > 5 && idle > 5 && !G.autoShake) startAutoShake(1.0, true);
        if (G.t - G.pourStartT > 20) G.forceBurst = true;
      } else if (can.kernels > 0) {
        if (idle > 10 && !G.autoShake && G.t - G.lastAutoT > 9.5) startAutoShake(0.9, false);
      }
      break;
    case 'done':
      if (G.phaseT > 3.4) {
        setPhase('putdown'); can.mode = 'away';
        G.anim = { sx: can.x, sy: can.y, sth: can.th, slot: nextCanSlot() };
      }
      break;
    case 'putdown': {
      const a = G.anim, u = easeInOut(G.phaseT / 1.5);
      can.x = lerp(a.sx, a.slot.x, u); can.y = lerp(a.sy, a.slot.y, u) - Math.sin(Math.PI * u) * 70;
      can.th = lerp(a.sth, 0, u); can.sc = lerp(1, 0.4, u);
      if (G.phaseT >= 1.5) {
        canRow.push({ x: a.slot.x, tx: a.slot.x, y: a.slot.y, a: 1, ta: 1 });
        can.mode = 'none'; SFX.setCan();
        setPhase('bowlAway');
        const slot = nextBowlSlot();
        flyBowl = { snap: snapshotBowl(), sx: BX, sy: BY, tx: slot.x, ty: slot.y, x: BX, y: BY, sc: 1 };
        bowl.hidden = true; SFX.slide();
      }
      break;
    }
    case 'bowlAway': {
      const f = flyBowl, u = easeInOut(G.phaseT / 1.5);
      f.x = lerp(f.sx, f.tx, u); f.y = lerp(f.sy, f.ty, u) - Math.sin(Math.PI * u) * 50; f.sc = lerp(1, 0.36, u);
      if (G.phaseT >= 1.5) {
        bowlRow.push({ snap: f.snap, x: f.tx, tx: f.tx, y: f.ty, a: 1, ta: 1 });
        flyBowl = null; SFX.ceramic();
        resetBowl(); bowl.offX = -(BX + BRX + 160);
        setPhase('newBowl'); later(0.15, () => SFX.slide());
      }
      break;
    }
    case 'newBowl': {
      const u = easeOut(G.phaseT / 1.2);
      bowl.offX = lerp(-(BX + BRX + 160), 0, u);
      if (G.phaseT >= 1.2) {
        bowl.offX = 0; SFX.ceramic();
        setPhase('newCan'); resetCan(); can.mode = 'arrive'; can.x = VW + 120; can.y = CAN_SY;
      }
      break;
    }
    case 'newCan': {
      const u = easeOut(G.phaseT / 1.0);
      can.x = lerp(VW + 120, CAN_SX, u); can.y = CAN_SY; can.th = Math.sin(u * Math.PI) * -0.06;
      if (G.phaseT >= 1.0) { can.mode = 'stand'; setPhase('stand'); SFX.setCan(); G.cycles++; }
      break;
    }
  }
  if (!can.burstDone && (G.phase === 'pour' || G.phase === 'shake') && G.pourT > 2.2 && G.agitation >= 1) doBurst();
}
function nextCanSlot() {
  const alive = canRow.filter((c) => c.ta > 0);
  if (alive.length >= 5) { alive[0].ta = 0; alive.slice(1).forEach((c) => { c.tx -= 60; }); }
  const n = Math.min(alive.length, 4);
  return { x: CX + 228 + n * 60, y: 494 - CH / 2 * 0.4 };
}
function nextBowlSlot() {
  const alive = bowlRow.filter((b) => b.ta > 0);
  if (alive.length >= 3) { alive[0].ta = 0; alive.slice(1).forEach((b) => { b.tx -= 150; }); }
  const n = Math.min(alive.length, 2);
  return { x: CX - 468 + n * 150, y: 470 };
}
function snapshotBowl() {
  const x0 = BX - BRX - 40, y0 = BY - BRY - 46, w = 2 * BRX + 140, h = BRY + 46 + BDEPTH + 40;
  const l = makeLayer(x0, y0, w, h, (g) => drawBowl(g, BX, BY), 0.75);
  l.rx = BX; l.ry = BY;
  return l;
}
function blitSnap(g, s, x, y, sc) {
  g.drawImage(s.c, x + (s.x0 - s.rx) * sc, y + (s.y0 - s.ry) * sc, s.w * sc, s.h * sc);
}

function updateCan(dt) {
  if (!drag) { const k = Math.exp(-2.5 * dt); can.ox *= k; can.oy *= k; }
  if (can.mode === 'stand') {
    const idle = G.t - G.lastInput;
    let wob = 0;
    if (G.phaseT > 3 && idle > 3) {
      const c = G.t % 3.6;
      if (c < 0.7) wob = Math.sin(c / 0.7 * Math.PI * 3) * 0.05 * Math.sin(c / 0.7 * Math.PI);
    }
    can.x = CAN_SX; can.y = CAN_SY; can.th = wob; can.vx = can.vy = can.ax = can.ay = 0; can.om = 0; can.sc = 1;
    return;
  }
  if (can.mode !== 'lift' && can.mode !== 'held') { can.ax = can.ay = 0; return; }
  const m = canMass();
  let ox = can.ox, oy = can.oy;
  if (G.autoShake) {
    const a = G.autoShake; a.t += dt;
    const e = Math.sin(Math.PI * clamp(a.t / a.dur, 0, 1));
    ox += a.amp * e * Math.sin(TAU * a.f * a.t);
    oy += a.amp * 0.35 * e * Math.sin(TAU * a.f * 0.5 * a.t + 1);
    if (a.t >= a.dur) {
      G.autoShake = null;
      if (can.burstDone && can.kernels === a.k0 && can.kernels >= 2 && Math.random() < 0.75) releaseKernel(0);
    }
  }
  let tth, tx, ty;
  if (can.mode === 'lift') {
    const u = easeInOut(G.phaseT / LIFT_DUR);
    tth = lerp(0, THB, u);
    const pc = pourCenter(THB, 0, 0);
    tx = lerp(CAN_SX, pc.x, u); ty = lerp(CAN_SY, pc.y, u) - Math.sin(Math.PI * u) * 90;
  } else {
    tth = THB + clamp(ox * 0.0016, -0.3, 0.3);
    const pc = pourCenter(tth, ox, oy);
    tx = pc.x; ty = pc.y + (m - 1) * 13;
  }
  const k = 250, c = 2 * Math.sqrt(k * m) * 0.45, sub = 2, h = dt / sub;
  let axs = 0, ays = 0;
  for (let i = 0; i < sub; i++) {
    const ax = (k * (tx - can.x) - c * can.vx) / m, ay = (k * (ty - can.y) - c * can.vy) / m;
    can.vx += ax * h; can.vy += ay * h; can.x += can.vx * h; can.y += can.vy * h;
    axs += ax; ays += ay;
    const aa = 70 * (tth - can.th) - 7.5 * can.om + (-ax * 0.0007 + ay * 0.0002) / m;
    can.om += aa * h; can.th += can.om * h;
  }
  can.ax = axs / sub; can.ay = ays / sub;
  if (can.mode === 'held' && (drag || G.autoShake)) G.agitation += Math.hypot(can.ax, can.ay) * dt / 2600;
  G.agitation = Math.max(0, G.agitation - dt * 0.22);
}

function updateCluster(dt) {
  const sub = 3, h = dt / sub;
  const sn = Math.sin(can.th), cs = Math.cos(can.th);
  const gx = -can.ax, gy = GRAV - can.ay;
  const aA = gx * sn + gy * -cs, aN = gx * cs + gy * sn;
  for (let i = 0; i < sub; i++) {
    can.vp += aA * h; can.vp *= 1 - 1.0 * h; can.p += can.vp * h;
    if (can.p > PL) { const s = can.vp; can.p = PL; can.vp = -s * 0.2; if (s > 80) impactLid(s); }
    else if (can.p < 0) { const s = -can.vp; can.p = 0; can.vp = s * 0.2; if (s > 80) rattleSound(s, 'bottom'); }
    can.vq += aN * h; can.vq *= 1 - 1.4 * h; can.q += can.vq * h;
    if (can.q > QL) { const s = can.vq; can.q = QL; can.vq = -s * 0.2; if (s > 140) rattleSound(s, 'side'); }
    else if (can.q < -QL) { const s = -can.vq; can.q = -QL; can.vq = s * 0.2; if (s > 140) rattleSound(s, 'side'); }
  }
  can.near = smooth((can.p - (PL - 35)) / 35);
  can.lastWob *= Math.exp(-3 * dt); can.wobPh += dt * 18;
}

function updatePour(dt) {
  let target = 0;
  if ((can.mode === 'held' || can.mode === 'lift') && Math.cos(can.th) < -0.25) {
    if (G.gushT > 0) { target = G.gushRate; G.gushT -= dt; }
    else if (!can.burstDone && can.soup > CLOG) target = 0.125;
  } else if (G.gushT > 0) G.gushT -= dt;
  G.flow += (target - G.flow) * Math.min(1, dt * (target > G.flow ? 5 : 3));
  if (G.flow < 0.004 && target === 0) G.flow = 0;
  const amt = Math.min(can.soup, G.flow * dt);
  can.soup -= amt; bowl.level = Math.min(0.95, bowl.level + amt);
  if (G.flow > 0.01) can.wet = Math.min(0.9, can.wet + dt * 0.5);
  if (A.ctx && A.pourG) A.pourG.gain.setTargetAtTime(Math.min(0.5, G.flow * 1.6), A.ctx.currentTime, 0.06);
  if (G.flow > 0.03) {
    G.glugT -= dt;
    if (G.glugT <= 0) { SFX.glug(); G.glugT = rand(0.1, 0.17) / (0.7 + G.flow * 2.5); }
    G.streamFx -= dt;
    if (G.streamFx <= 0) {
      G.streamFx = 0.09;
      const L0 = streamLand();
      addRipple(L0.u, L0.v, 4, 1);
      if (Math.random() < 0.6) addBubble(L0.u + rand(-0.1, 0.1), L0.v + rand(-0.08, 0.08));
      if (Math.random() < 0.5) splash(L0.x, L0.y, G.flow > 0.2 ? 3 : 1);
    }
  }
  // hanging drip at the hole
  if (can.mode === 'held' && pourDown() && G.flow < 0.02) {
    can.drip += (can.soup > 0.001 ? 3.0 : 0.8) * dt;
    if (can.drip >= 6.5) {
      const h = holeWorld();
      drops.push({ kind: 'drip', x: h.x, y: h.y + 8, vx: can.vx * 0.2, vy: 30, r: 3.4 });
      can.drip = 0; can.soup = Math.max(0, can.soup - 0.0025);
    }
  } else if (can.mode !== 'held') can.drip = 0;
}

function updateRelease() {
  for (let i = relQ.length - 1; i >= 0; i--) {
    if (G.t >= relQ[i].t) { const r = relQ[i]; relQ.splice(i, 1); spawnKernel(r.special); }
  }
}
function updateFalling(dt) {
  const bx = BX + bowl.offX, geo = soupGeom(bx, BY, bowl.disp);
  for (let i = fk.length - 1; i >= 0; i--) {
    const k = fk[i];
    k.vy += (k.special ? 1500 : 2300) * dt; k.x += k.vx * dt; k.y += k.vy * dt; k.rot += k.vr * dt; k.t += dt;
    const lim = geo.srx * 0.72, dx = k.x - bx;
    if (Math.abs(dx) > lim) k.vx -= Math.sign(dx) * 1600 * dt;
    k.vx *= Math.exp(-0.8 * dt);
    if (k.special && Math.random() < 0.6) sparks.push({ x: k.x + rand(-8, 8), y: k.y + rand(-8, 8), vx: 0, vy: 0, life: 0, max: rand(0.35, 0.6), size: rand(4, 7) });
    if (k.vy > 0 && k.y >= geo.sy + k.v * geo.sry) { fk.splice(i, 1); landKernel(k, geo, bx); }
  }
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.vy += 1900 * dt; d.x += d.vx * dt; d.y += d.vy * dt;
    if (d.kind === 'splash') { if (d.vy > 0 && d.y >= d.ly) drops.splice(i, 1); }
    else if (d.kind === 'drip') {
      const dx = d.x - bx;
      if (Math.abs(dx) > geo.srx * 0.7) d.vx -= Math.sign(dx) * 800 * dt;
      const ly = geo.sy + 0.1 * geo.sry;
      if (d.vy > 0 && d.y >= ly) {
        drops.splice(i, 1);
        const u = clamp(dx / Math.max(1, geo.srx), -0.8, 0.8);
        addRipple(u, 0.1, 2.6, 1.3); SFX.drip();
        bowl.level = Math.min(0.95, bowl.level + 0.0015);
      }
    } else if (d.kind === 'mat') {
      d.t += dt;
      if (d.t >= d.T) {
        drops.splice(i, 1);
        stains.push({ x: d.tx, y: d.ty, r: d.r * 2.2, a: 0.95 });
        if (stains.length > 10) stains.shift();
        SFX.drip();
      }
    }
  }
}
function updateBowl(dt) {
  bowl.disp += (bowl.level - bowl.disp) * Math.min(1, dt * 2.5);
  bowl.richDisp += (bowl.rich - bowl.richDisp) * Math.min(1, dt * 1.1);
  const sw = 0.012 * dt, cw = Math.cos(sw), sw2 = Math.sin(sw);
  for (const k of bowl.kernels) {
    if (k.h > 0) {
      k.h = Math.max(0, k.h - k.fall * dt); k.u += k.su * dt; k.v += k.sv * dt; k.rot += k.su * dt * 4;
    } else {
      k.d += (k.dT - k.d) * Math.min(1, dt * 0.06);
      const u = k.u * cw - k.v * sw2, v = k.u * sw2 + k.v * cw; k.u = u; k.v = v;
    }
    const rr = k.u * k.u + k.v * k.v;
    if (rr > 0.76) { const f = Math.sqrt(0.76 / rr); k.u *= f; k.v *= f; }
  }
  for (let i = bowl.ripples.length - 1; i >= 0; i--) {
    const r = bowl.ripples[i]; r.life += dt; r.r += r.sp * dt * (1 - 0.5 * r.life / r.max);
    if (r.life >= r.max) bowl.ripples.splice(i, 1);
  }
  for (let i = bowl.bubbles.length - 1; i >= 0; i--) {
    const b = bowl.bubbles[i]; b.life += dt; b.u += b.du * dt; b.v += b.dv * dt;
    if (b.life >= b.max) { bowl.bubbles.splice(i, 1); if (Math.random() < 0.5) addRipple(b.u, b.v, 1.2, 0.6); if (Math.random() < 0.25) SFX.pop(); }
  }
  for (const d of bowl.odrips) {
    if (d.len < d.max) { d.len = Math.min(d.max, d.len + d.sp * dt); d.sp = Math.max(1.5, d.sp * Math.exp(-0.22 * dt)); }
  }
}
function updateParticles(dt) {
  // steam
  G.steamT -= dt;
  if (G.steamT <= 0) {
    G.steamT = 0.16;
    if (!bowl.hidden && bowl.disp > 0.06) {
      const bx = BX + bowl.offX, geo = soupGeom(bx, BY, bowl.disp);
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 0.75;
      steam.push({ x: bx + Math.cos(a) * r * geo.srx, y: geo.sy + Math.sin(a) * r * geo.sry, vx: rand(-5, 5), vy: rand(-36, -24), life: 0, max: rand(3.2, 4.6), s: rand(26, 42), ph: rand(0, TAU), k: Math.min(1, bowl.disp * 1.6) });
    }
    if (can.mode === 'stand' && Math.random() < 0.55) {
      const h = holeWorld();
      steam.push({ x: h.x + rand(-6, 6), y: h.y - 4, vx: rand(-3, 3), vy: rand(-30, -20), life: 0, max: rand(2.2, 3.2), s: rand(12, 18), ph: rand(0, TAU), k: 0.7 });
    }
  }
  for (let i = steam.length - 1; i >= 0; i--) { const s = steam[i]; s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; if (s.life > s.max) steam.splice(i, 1); }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]; s.life += dt; if (s.life < 0) continue;
    s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 120 * dt; s.vx *= Math.exp(-2 * dt);
    if (s.life > s.max) sparks.splice(i, 1);
  }
  for (let i = touches.length - 1; i >= 0; i--) { touches[i].t += dt; if (touches[i].t > 0.55) touches.splice(i, 1); }
  for (const m of motes) {
    m.x += (m.vx + Math.sin(G.t * 0.3 + m.ph) * 4) * dt; m.y += (m.vy + Math.cos(G.t * 0.23 + m.ph) * 3) * dt;
    if (m.x < WIN.x - 20) m.x = PATCH.x + 300; if (m.x > PATCH.x + 300) m.x = WIN.x - 20;
    if (m.y < WIN.y) m.y = PATCH.y + 40; if (m.y > PATCH.y + 40) m.y = WIN.y;
  }
  for (const st of stains) st.a = Math.max(0.55, st.a - dt * 0.004);
  // rows
  for (const arr of [canRow, bowlRow]) {
    for (let i = arr.length - 1; i >= 0; i--) {
      const it = arr[i];
      it.x += (it.tx - it.x) * Math.min(1, dt * 3);
      it.a += (it.ta - it.a) * Math.min(1, dt * 2.5);
      if (it.ta === 0 && it.a < 0.02) arr.splice(i, 1);
    }
  }
  // events
  for (let i = G.ev.length - 1; i >= 0; i--) { if (G.t >= G.ev[i].t) { const e = G.ev[i]; G.ev.splice(i, 1); e.fn(); } }
  G.glow = Math.max(0, G.glow - dt / 1.8);
  // hint
  const idle = G.t - G.lastInput;
  let want = null;
  if (G.phase === 'stand' && G.phaseT > 2.5 && idle > 2.5) want = 'lift';
  else if (G.phase === 'shake' && can.burstDone && can.kernels > 0 && idle > 6 && !G.autoShake) want = 'shake';
  if (want !== G.hint) { G.hint = want; G.hintT = 0; } else G.hintT += dt;
}
function initMotes() {
  motes = [];
  for (let i = 0; i < 30; i++) motes.push({ x: rand(WIN.x - 20, PATCH.x + 300), y: rand(WIN.y, PATCH.y + 40), vx: rand(-4, 4), vy: rand(-3, 5), ph: rand(0, TAU), s: rand(0.9, 2) });
}

function update(dt) {
  G.t += dt; G.phaseT += dt;
  updatePhase(dt);
  updateCan(dt);
  updateCluster(dt);
  updatePour(dt);
  updateRelease();
  updateFalling(dt);
  updateBowl(dt);
  updateParticles(dt);
}

// ---------- render ----------
function drawLight(g) {
  const t = G.t;
  const cloud = 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(t * 0.07) * Math.sin(t * 0.031 + 1.3));
  G.cloud = cloud;
  const ox = PATCH.x + Math.sin(t * 0.012) * 28, oy = PATCH.y;
  const { x, y, w, h } = WIN;
  const gr = g.createLinearGradient(x + w * 0.5, y + h * 0.4, ox + 100, oy + 60);
  gr.addColorStop(0, `rgba(255,248,225,${0.15 * cloud})`); gr.addColorStop(1, `rgba(255,248,225,${0.04 * cloud})`);
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(x + 24, y + 40); g.lineTo(x + w - 10, y + 24); g.lineTo(ox + 270, oy + 70); g.lineTo(ox - 10, oy + 82); g.closePath(); g.fill();
  const U = 104, V = { x: 28, y: 31 }, gap = 9;
  for (let pass = 0; pass < 2; pass++) {
    g.fillStyle = `rgba(255,246,215,${(pass ? 0.24 : 0.1) * cloud})`;
    const e = pass ? 0 : 5;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const px = ox + i * (U + gap) + j * (V.x + gap * 0.8), py = oy + j * (V.y + gap * 0.6);
      g.beginPath();
      g.moveTo(px - e, py - e); g.lineTo(px + U + e, py - e); g.lineTo(px + U + V.x + e, py + V.y + e); g.lineTo(px + V.x - e, py + V.y + e);
      g.closePath(); g.fill();
    }
  }
}
function drawMotes(g) {
  const ox = PATCH.x + Math.sin(G.t * 0.012) * 28;
  for (const m of motes) {
    const f = clamp((m.y - WIN.y) / (PATCH.y + 70 - WIN.y), 0, 1);
    const left = lerp(WIN.x + 24, ox - 10, f), right = lerp(WIN.x + WIN.w - 10, ox + 270, f);
    const mask = clamp((m.x - left) / 40, 0, 1) * clamp((right - m.x) / 40, 0, 1);
    if (mask <= 0) continue;
    const a = mask * 0.65 * (0.45 + 0.55 * Math.sin(G.t * 1.7 + m.ph)) * G.cloud;
    if (a <= 0.02) continue;
    g.fillStyle = `rgba(255,250,230,${a})`;
    g.beginPath(); g.arc(m.x, m.y, m.s, 0, TAU); g.fill();
  }
}
function drawCurtains(g) {
  const { x, y, w, h } = WIN, t = G.t;
  for (const side of [-1, 1]) {
    const outer = side < 0 ? x - 46 : x + w + 46, inner = side < 0 ? x + 34 : x + w - 34;
    const top = y - 30, bot = y + h + 36;
    const s1 = Math.sin(t * 0.45 + (side > 0 ? 1.7 : 0)) * 5, s2 = Math.sin(t * 0.8 + (side > 0 ? 0.4 : 2)) * 3;
    g.beginPath(); g.moveTo(outer, top); g.lineTo(inner, top);
    g.bezierCurveTo(inner + s2, top + h * 0.35, inner - side * 10 + s1, top + h * 0.7, inner - side * 16 + s1 * 1.4, bot);
    g.lineTo(outer - side * 4 + s1 * 0.4, bot); g.closePath();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fill();
    for (let i = 1; i < 6; i++) {
      const f = i / 6, xt = lerp(outer, inner, f), xb = lerp(outer - side * 4, inner - side * 16, f) + s1 * f;
      g.strokeStyle = i % 2 ? 'rgba(200,188,165,0.16)' : 'rgba(255,255,255,0.55)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(xt, top); g.quadraticCurveTo(lerp(xt, xb, 0.5) + s2 * f, top + h * 0.5, xb, bot); g.stroke();
    }
  }
  // rod
  const gr = g.createLinearGradient(0, y - 38, 0, y - 30);
  gr.addColorStop(0, '#c9a273'); gr.addColorStop(1, '#8e6535');
  g.fillStyle = gr; g.fillRect(x - 64, y - 38, w + 128, 7);
  g.fillStyle = '#8e6535';
  g.beginPath(); g.arc(x - 66, y - 34.5, 6, 0, TAU); g.arc(x + w + 66, y - 34.5, 6, 0, TAU); g.fill();
}
function hand(g, x, y, a, len, w, col, tail) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, tail || 6); g.lineTo(0, -len); g.stroke();
  g.restore();
}
function drawClock(g) {
  blit(g, L.clock, 0, 0);
  const { x, y, r } = CLOCK, d = new Date();
  const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, hh = (d.getHours() % 12) + m / 60;
  const sh = 'rgba(0,0,0,0.13)';
  hand(g, x + 2, y + 3, hh / 12 * TAU, r * 0.5, 6, sh); hand(g, x + 2, y + 3, m / 60 * TAU, r * 0.74, 4, sh);
  hand(g, x, y, hh / 12 * TAU, r * 0.5, 6, '#3a2e24'); hand(g, x, y, m / 60 * TAU, r * 0.74, 4, '#3a2e24');
  hand(g, x, y, s / 60 * TAU, r * 0.8, 1.6, '#d2452f', r * 0.18);
  g.fillStyle = '#3a2e24'; g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill();
}
function drawRows(g) {
  for (const b of bowlRow) { g.globalAlpha = b.a; blitSnap(g, b.snap, b.x, b.y, 0.36); }
  for (const c of canRow) {
    g.globalAlpha = c.a * 0.9;
    g.fillStyle = 'rgba(80,50,20,0.2)'; g.beginPath(); ell(g, c.x + 12, 496, 34, 7); g.fill();
    g.globalAlpha = c.a;
    blit(g, L.can, c.x, c.y, 0.4);
    g.save(); g.translate(c.x, c.y); g.scale(0.4, 0.4); g.fillStyle = '#2a1d0e'; g.fill(HOLEP); g.restore();
  }
  g.globalAlpha = 1;
}
function drawStains(g) {
  for (const s of stains) {
    g.fillStyle = rgb(GOLD, s.a * 0.85); g.beginPath(); ell(g, s.x, s.y, s.r, s.r * 0.5); g.fill();
    g.fillStyle = `rgba(255,255,255,${0.5 * s.a})`; g.beginPath(); ell(g, s.x - s.r * 0.35, s.y - s.r * 0.15, s.r * 0.3, s.r * 0.12); g.fill();
  }
}
function drawCanShadow(g) {
  let a = 0;
  if (can.mode === 'stand' || can.mode === 'arrive') a = 1;
  else if (can.mode === 'lift') a = 1 - clamp(G.phaseT / 0.5, 0, 1);
  if (a <= 0) return;
  const x = can.mode === 'lift' ? CAN_SX : can.x, y = CAN_SY + CH / 2 + 4;
  g.save(); g.globalAlpha = a; g.translate(x + 30, y); g.scale(1, 0.22);
  const gr = g.createRadialGradient(0, 0, 10, 0, 0, 92);
  gr.addColorStop(0, 'rgba(70,40,10,0.34)'); gr.addColorStop(1, 'rgba(70,40,10,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 92, 0, TAU); g.fill();
  g.restore();
}
function drawBowl(g, bx, by) {
  blit(g, L.bBody, bx, by);
  g.save(); g.beginPath(); ell(g, bx, by + 0.8, BRX - 6, BRY - 3.5); g.clip();
  blit(g, L.bInner, bx, by);
  drawSoup(g, bx, by);
  g.restore();
  blit(g, L.bRim, bx, by);
  const col = mixRGB(PALE, GOLD, bowl.richDisp);
  for (const d of bowl.odrips) {
    const x = bx + d.x, y0 = by + d.y0, y1 = y0 + Math.max(d.len, d.s), s0 = d.s;
    const nw = s0 * 0.32, bulb = s0 * (d.len < d.max ? 0.68 : 0.55);
    g.fillStyle = rgb(col, 0.95);
    g.beginPath();
    g.moveTo(x - s0 * 1.5, y0 - 1.5);
    g.quadraticCurveTo(x - nw, y0, x - nw, Math.min(y1, y0 + s0 * 1.6));
    g.lineTo(x - nw, y1 - bulb * 0.6);
    g.bezierCurveTo(x - bulb * 1.2, y1, x - bulb * 0.8, y1 + bulb * 1.2, x, y1 + bulb * 1.2);
    g.bezierCurveTo(x + bulb * 0.8, y1 + bulb * 1.2, x + bulb * 1.2, y1, x + nw, y1 - bulb * 0.6);
    g.lineTo(x + nw, Math.min(y1, y0 + s0 * 1.6));
    g.quadraticCurveTo(x + nw, y0, x + s0 * 1.5, y0 - 1.5);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.65)'; g.beginPath(); ell(g, x - bulb * 0.35, y1 + bulb * 0.4, bulb * 0.22, bulb * 0.32); g.fill();
  }
}
function drawSoup(g, bx, by) {
  const Lv = bowl.disp; if (Lv < 0.003) return;
  const { srx, sry, sy } = soupGeom(bx, by, Lv);
  const col = mixRGB(PALE, GOLD, bowl.richDisp);
  let gr = g.createRadialGradient(bx - srx * 0.25, sy - sry * 0.5, srx * 0.05, bx, sy, srx);
  gr.addColorStop(0, rgb(shade(col, 0.32))); gr.addColorStop(0.55, rgb(col)); gr.addColorStop(1, rgb(shade(col, -0.1)));
  g.fillStyle = gr; g.beginPath(); ell(g, bx, sy, srx, sry); g.fill();
  g.strokeStyle = rgb(shade(col, 0.4), 0.75); g.lineWidth = 2.2;
  g.beginPath(); ell(g, bx, sy - 1, srx, sry, Math.PI, TAU); g.stroke();
  g.save(); g.beginPath(); ell(g, bx, sy, srx, sry); g.clip();
  g.globalAlpha = 0.3 + 0.06 * Math.sin(G.t * 0.7);
  g.drawImage(SOFT, bx - srx * 0.68 + Math.sin(G.t * 0.4) * 6, sy - sry * 0.85, srx * 0.6, sry * 0.55);
  g.globalAlpha = 1;
  const hl = rgb(shade(col, 0.5));
  for (const r of bowl.ripples) {
    const a = 1 - r.life / r.max; if (a <= 0) continue;
    g.strokeStyle = hl; g.globalAlpha = 0.6 * a; g.lineWidth = 1.8;
    g.beginPath(); ell(g, bx + r.u * srx, sy + r.v * sry, r.r, r.r * BRY / BRX); g.stroke();
  }
  g.globalAlpha = 1;
  for (const b of bowl.bubbles) {
    const x = bx + b.u * srx, y = sy + b.v * sry, a = Math.min(1, (b.max - b.life) * 2);
    g.strokeStyle = `rgba(255,250,225,${0.75 * a})`; g.lineWidth = 1;
    g.beginPath(); ell(g, x, y, b.r, b.r * 0.6); g.stroke();
    g.fillStyle = `rgba(255,255,255,${0.7 * a})`; g.beginPath(); g.arc(x - b.r * 0.35, y - b.r * 0.2, b.r * 0.25, 0, TAU); g.fill();
  }
  g.restore();
  const ks = bowl.kernels;
  ks.sort((a, b) => a.v - b.v);
  for (const k of ks) {
    const x = bx + k.u * srx, ys = sy + k.v * sry, y = ys - k.h;
    const sub = k.h > 0 ? 0 : k.d;
    g.fillStyle = `rgba(150,90,10,${0.2 * (1 - sub)})`;
    g.beginPath(); ell(g, x + 3 + k.h * 0.15, ys + 5, 10, 4); g.fill();
    drawKernel(g, x, y, k.rot, KSZ, 1 - 0.55 * sub, k.var);
  }
}
function drawSteam(g) {
  for (const s of steam) {
    const f = s.life / s.max;
    const a = 0.24 * Math.sin(Math.PI * f) * s.k;
    if (a <= 0.003) continue;
    const size = s.s * (1 + f * 1.6);
    g.globalAlpha = a;
    g.drawImage(SOFT, s.x + Math.sin(s.life * 1.3 + s.ph) * 12 - size / 2, s.y - size / 2, size, size);
  }
  g.globalAlpha = 1;
}
function drawCan(g) {
  if (can.mode === 'none') return;
  g.save();
  g.translate(can.x, can.y); g.rotate(can.th); g.scale(can.sc, can.sc);
  blit(g, L.can, 0, 0);
  // soup wetness around the hole
  if (can.wet > 0.01) {
    g.globalAlpha = can.wet;
    g.fillStyle = rgb(mixRGB(PALE, GOLD, 0.85));
    g.beginPath(); ell(g, HOLE.x - 5, HOLE.y + 1.5, HOLE.w + 6, HOLE.h + 3.5); g.fill();
    g.beginPath(); g.moveTo(HOLE.x - HOLE.w + 2, HOLE.y - 3);
    g.quadraticCurveTo(-CR + 2, HOLE.y - 3, -CR + 1, HOLE.y + 7);
    g.quadraticCurveTo(-CR + 9, HOLE.y + 9, HOLE.x - HOLE.w + 5, HOLE.y + 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); ell(g, HOLE.x - 12, HOLE.y - 3.5, 5, 1.5); g.fill();
    g.globalAlpha = 1;
  }
  const gr = g.createRadialGradient(HOLE.x - 2, HOLE.y + 1, 1, HOLE.x, HOLE.y, HOLE.w);
  gr.addColorStop(0, '#120b04'); gr.addColorStop(1, '#3d2c17');
  g.fillStyle = gr; g.fill(HOLEP);
  const holding = can.mode === 'held' || can.mode === 'lift';
  if (can.kernels > 0 && holding && Math.cos(can.th) < -0.1) {
    let peek, vis;
    if (can.kernels === 1) { peek = 0.3 + 0.7 * can.lastProg; vis = 1; }
    else { peek = can.near; vis = Math.min(2, can.kernels); }
    const wob = Math.sin(can.wobPh) * can.lastWob;
    if (peek > 0.02) {
      g.save(); g.clip(HOLEP);
      for (let i = 0; i < vis; i++) {
        const kx = HOLE.x + (i ? 8 : -4) + (1 - peek) * 10, ky = HOLE.y + (i ? 2 : -1) + (1 - peek) * 4;
        drawKernel(g, kx, ky, 0.4 + i * 1.3 + wob * 0.6, 27, 0.35 + 0.65 * peek, i);
      }
      g.restore();
      if (can.kernels === 1 && can.lastProg > 0.3) {
        const pp = (can.lastProg - 0.3) / 0.7;
        g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.45 * smooth(pp * 1.5) * (0.75 + 0.25 * Math.sin(G.t * 5));
        g.drawImage(SOFT, HOLE.x - 30 - pp * 6, HOLE.y - 30 - pp * 9, 56, 56); g.restore();
        drawKernel(g, HOLE.x - 3 - pp * 6 + wob * 4, HOLE.y - 2 - pp * 9, 0.5 + wob * 1.0, 28 + pp * 8, smooth(pp * 1.8) * 0.98, 0);
      }
    }
  }
  g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1; g.stroke(HOLEP);
  g.restore();
  // hanging drop
  if (can.drip > 0.4 && can.mode === 'held') {
    const h = holeWorld(), r = 1.2 + can.drip * 0.42;
    const col = mixRGB(PALE, GOLD, 0.85);
    g.fillStyle = rgb(col);
    g.beginPath(); g.moveTo(h.x - r * 0.6, h.y + 2);
    g.quadraticCurveTo(h.x - r * 1.05, h.y + 3 + r * 1.6, h.x, h.y + 3 + r * 2.2);
    g.quadraticCurveTo(h.x + r * 1.05, h.y + 3 + r * 1.6, h.x + r * 0.6, h.y + 2); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(h.x - r * 0.35, h.y + 3 + r * 1.3, r * 0.22, 0, TAU); g.fill();
  }
}
function drawStream(g) {
  if (G.flow < 0.01) return;
  const h = holeWorld(), a = axisVec(), L0 = streamLand();
  const w = 2.5 + G.flow * 34;
  const reach = 14 + G.flow * 110;
  const sx = h.x + a.x * 3, sy = h.y + a.y * 3;
  const cx = sx + a.x * reach, cy = sy + a.y * reach * 0.6 + 12;
  const wob = 1 + Math.sin(G.t * 23) * 0.15 + Math.sin(G.t * 37) * 0.1;
  const rich = can.burstDone ? 0.95 : 0.3;
  const col = mixRGB(PALE, GOLD, rich);
  g.lineCap = 'round';
  g.strokeStyle = rgb(shade(col, -0.06)); g.lineWidth = w * wob;
  g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(cx, cy, L0.x, L0.y); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.38)'; g.lineWidth = Math.max(1, w * 0.22);
  g.beginPath(); g.moveTo(sx - w * 0.2, sy); g.quadraticCurveTo(cx - w * 0.25, cy, L0.x - w * 0.15, L0.y - 2); g.stroke();
  g.fillStyle = rgb(shade(col, 0.2), 0.8);
  g.beginPath(); ell(g, L0.x, L0.y, w * 1.4, w * 0.45); g.fill();
}
function drawFalling(g) {
  for (const k of fk) {
    if (k.special) {
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.55;
      g.drawImage(SOFT, k.x - 34, k.y - 34, 68, 68); g.restore();
      drawKernel(g, k.x, k.y, k.rot, KSZ * 1.15, 1, k.var);
    } else drawKernel(g, k.x, k.y, k.rot, KSZ, 1, k.var);
  }
  const col = rgb(mixRGB(PALE, GOLD, Math.max(0.5, bowl.richDisp)));
  g.fillStyle = col;
  for (const d of drops) { g.beginPath(); g.arc(d.x, d.y, d.r, 0, TAU); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,0.6)';
  for (const d of drops) { if (d.r > 2.5) { g.beginPath(); g.arc(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.3, 0, TAU); g.fill(); } }
}
function drawSparks(g) {
  for (const s of sparks) {
    if (s.life < 0) continue;
    const f = s.life / s.max, a = Math.sin(Math.PI * clamp(f, 0, 1));
    const r = s.size * 1.25 * (0.6 + 0.4 * a);
    g.save(); g.translate(s.x, s.y);
    g.globalAlpha = 0.5 * a; g.drawImage(SOFT, -r * 1.3, -r * 1.3, r * 2.6, r * 2.6); g.globalAlpha = 1;
    g.rotate(s.life * 2);
    g.fillStyle = `rgba(255,246,190,${0.98 * a})`;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const an = i * Math.PI / 2;
      g.lineTo(Math.cos(an) * r, Math.sin(an) * r);
      g.lineTo(Math.cos(an + Math.PI / 4) * r * 0.25, Math.sin(an + Math.PI / 4) * r * 0.25);
    }
    g.closePath(); g.fill();
    g.restore();
  }
}
function drawGlow(g) {
  if (G.glow <= 0) return;
  const a = G.glow * G.glow;
  g.save(); g.globalCompositeOperation = 'lighter';
  g.translate(G.glowX, G.glowY); g.scale(1, 0.55);
  const gr = g.createRadialGradient(0, 0, 10, 0, 0, 330);
  gr.addColorStop(0, `rgba(255,190,60,${0.32 * a})`); gr.addColorStop(0.5, `rgba(255,180,50,${0.14 * a})`); gr.addColorStop(1, 'rgba(255,180,50,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 330, 0, TAU); g.fill();
  g.restore();
}
function drawFinger(g, x, y, a, press) {
  g.save(); g.globalAlpha = a * 0.9;
  g.fillStyle = 'rgba(60,40,20,0.16)'; g.beginPath(); g.arc(x + 4, y + 7, 28, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(x, y, 28 - press * 4, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 4; g.stroke();
  if (press > 0 && press < 1) { g.globalAlpha = a * (1 - press) * 0.8; g.beginPath(); g.arc(x, y, 28 + press * 24, 0, TAU); g.stroke(); }
  g.restore();
}
function drawHint(g) {
  if (!G.hint) return;
  const t = G.hintT;
  if (G.hint === 'lift') {
    if (t < 0.4) return;
    const c = (t - 0.4) % 3.0;
    const p0 = { x: CAN_SX + 6, y: CAN_SY + 10 }, p1 = { x: ANCHOR.x + 70, y: ANCHOR.y - 60 };
    let x = p0.x, y = p0.y, a = 0, press = 0;
    if (c < 0.4) { a = c / 0.4; }
    else if (c < 0.75) { a = 1; press = (c - 0.4) / 0.35; }
    else if (c < 2.0) { a = 1; press = 1; const u = easeInOut((c - 0.75) / 1.25); x = lerp(p0.x, p1.x, u); y = lerp(p0.y, p1.y, u) - Math.sin(Math.PI * u) * 70; }
    else if (c < 2.4) { a = 1 - (c - 2.0) / 0.4; press = 1; x = p1.x; y = p1.y; }
    else return;
    drawFinger(g, x, y, a, press);
  } else if (G.hint === 'shake') {
    const c = t % 2.8; if (c > 1.9) return;
    const a = Math.min(1, c / 0.3) * Math.min(1, (1.9 - c) / 0.3);
    drawFinger(g, can.x + 40 + Math.sin(c * TAU * 2.2) * 50, can.y - 30, a, 1);
  }
}
function drawTouches(g) {
  for (const t of touches) {
    const f = t.t / 0.55;
    g.strokeStyle = `rgba(255,255,255,${0.75 * (1 - f)})`; g.lineWidth = 3;
    g.beginPath(); g.arc(t.x, t.y, 12 + f * 34, 0, TAU); g.stroke();
  }
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(L.bg.c, 0, 0);
  const k = S * DPR;
  ctx.setTransform(k, 0, 0, k, 0, OY * k);
  const g = ctx;
  drawLight(g);
  drawCurtains(g);
  drawClock(g);
  drawRows(g);
  drawStains(g);
  drawCanShadow(g);
  if (!bowl.hidden) drawBowl(g, BX + bowl.offX, BY);
  if (flyBowl) blitSnap(g, flyBowl.snap, flyBowl.x, flyBowl.y, flyBowl.sc);
  drawSteam(g);
  drawCan(g);
  drawStream(g);
  drawFalling(g);
  drawSparks(g);
  drawGlow(g);
  drawMotes(g);
  drawHint(g);
  drawTouches(g);
}

// ---------- main loop ----------
let last = 0;
function frame(ts) {
  if (!last) last = ts;
  let dt = (ts - last) / 1000; last = ts;
  if (dt > 0.05) dt = 0.05; if (dt < 0) dt = 0;
  const c0 = performance.now();
  update(dt);
  render();
  G.cost = (G.cost || 0) * 0.95 + (performance.now() - c0) * 0.05;
  requestAnimationFrame(frame);
}
function init() {
  KS = [0, 1, 2, 3].map(makeKernel);
  SOFT = makeSoft();
  HOLEP = makeHolePath();
  resize();
  resetCan(); can.mode = 'stand';
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(resize, 120); });
  window.addEventListener('orientationchange', () => setTimeout(resize, 300));
  requestAnimationFrame(frame);
}
window.__d07 = { G, can, bowl, canRow, bowlRow, get fk() { return fk; } };
init();
})();
