/* おひさま写真屋さん — 日光写真（サイアノタイプ）のベランダ
   タップとドラッグだけで遊べる。文字・数字なし。 */
'use strict';
(function () {

// ============================================================ utils
const TAU = Math.PI * 2, PI = Math.PI;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const eo = t => { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t) * (1 - t); };
const eio = t => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const angLerp = (a, b, t) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return a + d * t; };
const QS = new URLSearchParams(location.search);
const SPEED = Math.max(0.1, parseFloat(QS.get('speed')) || 1);

function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
function rrect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
let seed = 1;
function srand(a, b) { seed = (seed * 16807) % 2147483647; return a + (b - a) * ((seed - 1) / 2147483646); }

function makeNoise(n) {
  const c = mk(n, n), g = c.getContext('2d'), id = g.createImageData(n, n), d = id.data;
  for (let i = 0; i < n * n; i++) { const v = (Math.random() * 255) | 0; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0); return c;
}
const NOISE = makeNoise(128);
function texture(g, path, a, op, x, y, w, h) {
  g.save(); if (path) g.clip(path);
  g.globalAlpha = a; g.globalCompositeOperation = op || 'overlay';
  g.fillStyle = g.createPattern(NOISE, 'repeat');
  if (x === undefined) g.fillRect(-400, -400, 800, 800); else g.fillRect(x, y, w, h);
  g.restore();
}
function shadeOver(g, path, x0, y0, x1, y1, a) {
  g.save(); g.clip(path);
  const lg = g.createLinearGradient(x0, y0, x1, y1);
  lg.addColorStop(0, 'rgba(255,255,255,' + a + ')'); lg.addColorStop(0.5, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(0,0,0,' + (a * 0.9) + ')');
  g.fillStyle = lg; g.fillRect(-400, -400, 800, 800); g.restore();
}
// blurred copy (downscale→upscale), recolored
function blurred(src, outW, outH, factor, color) {
  let cur = src;
  const steps = [];
  let w = src.width, h = src.height;
  while (w * 0.5 > outW * factor) { w *= 0.5; h *= 0.5; steps.push([w, h]); }
  for (const [sw, sh] of steps) { const c = mk(sw, sh); c.getContext('2d').drawImage(cur, 0, 0, c.width, c.height); cur = c; }
  const tiny = mk(outW * factor, outH * factor); tiny.getContext('2d').drawImage(cur, 0, 0, tiny.width, tiny.height);
  const out = mk(outW, outH), g = out.getContext('2d');
  g.imageSmoothingEnabled = true; g.drawImage(tiny, 0, 0, out.width, out.height);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, out.width, out.height);
  return out;
}

// ============================================================ screen
const cvs = document.getElementById('c');
const ctx = cvs.getContext('2d');
let SW = 0, SH = 0, DPR = 1, S = 1, W = 1366, H = 1024, K = 1, CX = 683, SK = 2;
const PW = 440, PH = 330, ER = 1.5, EW = Math.round(PW * ER), EH = Math.round(PH * ER);
const EXPO_COLOR = '#55708a', COAT_COLOR = '#d6d769', PRUSSIAN = '#0b3787';
const BS = 0.7; // scale in basket
const L = {};

function layout() {
  const oldPaper = L.paper ? { x: L.paper.x, y: L.paper.y } : null;
  CX = W / 2;
  L.sun = { x: CX - 488, y: 84 };
  L.poleY = 112;
  L.ropeY = 292; L.ropeSag = 26; L.ropeL = 30; L.ropeR = W - 30;
  L.railTop = 446; L.floorY = 616;
  L.board = { x: CX - 225, y: 642, w: 500, h: 372 };
  L.paper = { x: CX - 195, y: 663, w: PW, h: PH };
  L.basket = { x: CX - 668, y: 650, w: 406, h: 358 };
  L.canHome = { x: CX + 420, y: 690 };
  L.box = { x: CX + 548, y: 900, rot: -0.1 };
  L.pile = { x: Math.min(W - 90, CX + 600), y: 965 };
  L.tomato = { x: 78, y: 588 };
  L.sunflower = { x: W - 84, y: 590 };
  L.furin = { x: W - 68, y: L.poleY + 6 };
  if (oldPaper) {
    const dx = L.paper.x - oldPaper.x, dy = L.paper.y - oldPaper.y;
    for (const o of objs) if (o.state === 'paper') { o.x += dx; o.y += dy; }
  }
}

function slotPos(row, idx) {
  if (row === 0) { const x = lerp(CX - 350, CX + 515, idx / 5); return { x, y: L.poleY + 4, w: 156, h: 117, k: 7, c: 1.2, g: 1 }; }
  if (row === 1) { const x = lerp(CX - 500, CX + 480, idx / 5); return { x, y: ropeY(x) + 1, w: 144, h: 108, k: 8, c: 1.3, g: 0.9 }; }
  const x = lerp(CX - 420, CX + 420, idx / 5); return { x, y: L.railTop + 2, w: 118, h: 88, k: 16, c: 2.2, g: 0.45 };
}
function ropeY(x) {
  const t = clamp((x - L.ropeL) / (L.ropeR - L.ropeL), 0, 1);
  return L.ropeY + 4 * t * (1 - t) * (L.ropeSag + wind.ropeBob);
}

// ============================================================ object drawings (centered at 0,0)
function drawMaple(g, m, c1, c2, c3) {
  const lobes = [[-90, 66, 11], [-51, 61, 10.5], [-129, 61, 10.5], [-13, 48, 9], [-167, 48, 9], [24, 30, 7], [156, 30, 7]];
  const by = 12, p = new Path2D(), veins = [];
  for (const [ad, Lb, wd] of lobes) {
    const a = ad * PI / 180, ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca, N = 34, A = [], B = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      let hw = s < 0.42 ? wd * Math.pow(Math.sin(s / 0.42 * PI / 2), 0.7) : wd * Math.pow(Math.cos((s - 0.42) / 0.58 * PI / 2), 0.8);
      if (s > 0.28 && s < 0.96) hw += 1.9 * ((s * 16) % 1) * (1 - s * 0.4);
      const x0 = ca * s * Lb, y0 = by + sa * s * Lb;
      A.push([x0 + nx * hw, y0 + ny * hw]); B.push([x0 - nx * hw, y0 - ny * hw]);
    }
    p.moveTo(A[0][0], A[0][1]); for (const q of A) p.lineTo(q[0], q[1]);
    for (let i = B.length - 1; i >= 0; i--) p.lineTo(B[i][0], B[i][1]); p.closePath();
    veins.push([ca * Lb * 0.93, by + sa * Lb * 0.93, a, Lb]);
  }
  p.moveTo(14, by); p.arc(0, by, 14, 0, TAU, true);
  const stem = () => { g.beginPath(); g.moveTo(0, by + 4); g.quadraticCurveTo(1, by + 30, 7, by + 54); g.stroke(); };
  g.lineCap = 'round';
  if (m) {
    g.fillStyle = 'rgba(0,0,0,0.96)'; g.fill(p);
    g.strokeStyle = '#000'; g.lineWidth = 2.6; stem();
    g.globalCompositeOperation = 'destination-out'; g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1.4;
    for (const v of veins) { g.beginPath(); g.moveTo(0, by); g.lineTo(v[0], v[1]); g.stroke(); }
    g.globalCompositeOperation = 'source-over'; return;
  }
  g.strokeStyle = c3; g.lineWidth = 2.6; stem();
  const rg = g.createRadialGradient(-10, -16, 4, 0, 0, 88); rg.addColorStop(0, c1); rg.addColorStop(1, c2);
  g.fillStyle = rg; g.fill(p);
  texture(g, p, 0.28);
  g.strokeStyle = 'rgba(255,220,170,0.5)'; g.lineWidth = 1.2;
  for (const v of veins) {
    g.beginPath(); g.moveTo(0, by); g.lineTo(v[0], v[1]); g.stroke();
    g.lineWidth = 0.6;
    for (let s = 0.3; s < 0.85; s += 0.14) {
      const x0 = Math.cos(v[2]) * s * v[3], y0 = by + Math.sin(v[2]) * s * v[3];
      for (const sd of [-1, 1]) { const a2 = v[2] + sd * 0.7; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a2) * 6, y0 + Math.sin(a2) * 6); g.stroke(); }
    }
    g.lineWidth = 1.2;
  }
  shadeOver(g, p, -60, -70, 60, 70, 0.16);
  g.strokeStyle = 'rgba(90,20,10,0.35)'; g.lineWidth = 0.8; g.stroke(p);
}

function drawGinkgo(g, m) {
  const by = 40;
  const R = d => { const u = d + 90; return 63 + 1.5 * Math.sin(u * PI / 180 * 15) - 16 * Math.exp(-(u / 5.5) * (u / 5.5)) + 3 * Math.cos(u / 66 * PI / 2); };
  const P = d => { const a = d * PI / 180, r = R(d); return [Math.cos(a) * r, by + Math.sin(a) * r]; };
  const a0 = -90 - 64, a1 = -90 + 64, p = new Path2D();
  p.moveTo(0, by); let q = P(a0); p.quadraticCurveTo(-12, by - 20, q[0], q[1]);
  for (let d = a0; d <= a1; d += 1) { q = P(d); p.lineTo(q[0], q[1]); }
  p.quadraticCurveTo(12, by - 20, 0, by); p.closePath();
  g.lineCap = 'round';
  const stem = () => { g.beginPath(); g.moveTo(0, by - 2); g.quadraticCurveTo(-1, by + 18, 4, by + 38); g.stroke(); };
  if (m) {
    g.fillStyle = 'rgba(0,0,0,0.95)'; g.fill(p); g.strokeStyle = '#000'; g.lineWidth = 2.4; stem();
    g.globalCompositeOperation = 'destination-out'; g.strokeStyle = 'rgba(0,0,0,0.14)'; g.lineWidth = 0.9;
    for (let i = 0; i <= 30; i++) { const d = lerp(a0 + 3, a1 - 3, i / 30), a = d * PI / 180, r = R(d) - 4; g.beginPath(); g.moveTo(0, by - 6); g.lineTo(Math.cos(a) * r, by + Math.sin(a) * r); g.stroke(); }
    g.globalCompositeOperation = 'source-over'; return;
  }
  g.strokeStyle = '#c8951c'; g.lineWidth = 2.4; stem();
  const rg = g.createRadialGradient(0, -6, 5, 0, 0, 72);
  rg.addColorStop(0, '#fde76c'); rg.addColorStop(0.6, '#f6ca2a'); rg.addColorStop(1, '#e2a215');
  g.fillStyle = rg; g.fill(p);
  const bg = g.createRadialGradient(0, by, 2, 0, by, 34); bg.addColorStop(0, 'rgba(160,165,40,0.55)'); bg.addColorStop(1, 'rgba(160,165,40,0)');
  g.save(); g.clip(p); g.fillStyle = bg; g.fillRect(-80, -40, 160, 100); g.restore();
  texture(g, p, 0.25);
  g.strokeStyle = 'rgba(185,128,10,0.3)'; g.lineWidth = 0.55;
  for (let i = 0; i <= 46; i++) { const d = lerp(a0 + 2, a1 - 2, i / 46), a = d * PI / 180, r = R(d) - 2; g.beginPath(); g.moveTo(0, by - 4); g.lineTo(Math.cos(a) * r, by + Math.sin(a) * r); g.stroke(); }
  shadeOver(g, p, -50, -30, 50, 40, 0.14);
  g.strokeStyle = 'rgba(170,110,10,0.4)'; g.lineWidth = 0.7; g.stroke(p);
}

function drawFern(g, m) {
  const top = -96, bot = 96;
  const rach = s => [7 * Math.sin(s * PI * 0.9) - 2, bot - s * (bot - top)];
  const tang = s => { const a = rach(s), b = rach(Math.min(1, s + 0.01)); const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [dx / l, dy / l]; };
  const pins = [];
  for (let i = 0; i < 19; i++) {
    const s0 = 0.14 + i * 0.045;
    for (const side of [-1, 1]) {
      const s = s0 + (side > 0 ? 0.02 : 0); if (s > 0.975) continue;
      const Lp = 46 * Math.pow(Math.sin(PI * Math.min(1, (s + 0.02) / 1.02)), 0.6) * (1 - 0.55 * s); if (Lp < 3) continue;
      const [tx, ty] = tang(s), ang = side * 60 * PI / 180;
      const dx = tx * Math.cos(ang) - ty * Math.sin(ang), dy = tx * Math.sin(ang) + ty * Math.cos(ang);
      const nx = -dy, ny = dx, base = rach(s), wp = Math.max(2.4, Lp * 0.19), n = Math.max(2, Math.round(Lp / 5.5)), N = Math.max(10, n * 5);
      const U = [], D = [];
      for (let j = 0; j <= N; j++) {
        const t = j / N;
        const hw = wp * (1 - Math.pow(t, 1.6)) * Math.min(1, t * 4 + 0.35) * (0.7 + 0.3 * Math.abs(Math.sin(t * n * PI)));
        const cu = -side * 5 * t * t; // slight upward curl
        const x0 = base[0] + dx * t * Lp + nx * cu * 0, y0 = base[1] + dy * t * Lp + cu;
        U.push([x0 + nx * hw, y0 + ny * hw]); D.push([x0 - nx * hw, y0 - ny * hw]);
      }
      pins.push({ U, D, base, tip: [U[N][0], U[N][1]] });
    }
  }
  g.lineCap = 'round';
  // stipe + rachis
  const segs = 40;
  for (let i = 0; i < segs; i++) {
    const s = i / segs, a = rach(s), b = rach((i + 1) / segs);
    g.strokeStyle = m ? '#000' : (s < 0.14 ? '#7a6a35' : '#4f7a2c'); g.lineWidth = lerp(3.6, 0.9, s);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }
  for (const pn of pins) {
    const path = new Path2D(); path.moveTo(pn.U[0][0], pn.U[0][1]);
    for (const q of pn.U) path.lineTo(q[0], q[1]);
    for (let i = pn.D.length - 1; i >= 0; i--) path.lineTo(pn.D[i][0], pn.D[i][1]); path.closePath();
    if (m) { g.fillStyle = 'rgba(0,0,0,0.95)'; g.fill(path); continue; }
    const lg = g.createLinearGradient(pn.base[0], pn.base[1], pn.tip[0], pn.tip[1]);
    lg.addColorStop(0, '#3a8436'); lg.addColorStop(1, '#79bd5a');
    g.fillStyle = lg; g.fill(path);
    g.strokeStyle = 'rgba(30,80,25,0.55)'; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(pn.base[0], pn.base[1]); g.lineTo(lerp(pn.base[0], pn.tip[0], 0.85), lerp(pn.base[1], pn.tip[1], 0.85)); g.stroke();
    g.strokeStyle = 'rgba(25,70,20,0.35)'; g.stroke(path);
  }
}

function drawLace(g, m) {
  const p = new Path2D();
  for (let i = 0; i <= 720; i++) {
    const a = i / 720 * TAU, r = 64 + 8.5 * Math.pow(Math.abs(Math.sin(12 * a)), 0.55);
    if (i === 0) p.moveTo(r, 0); else p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  p.closePath();
  if (m) { g.fillStyle = 'rgba(0,0,0,0.93)'; g.fill(p); }
  else {
    const rg = g.createRadialGradient(-10, -10, 8, 0, 0, 76); rg.addColorStop(0, '#fffefa'); rg.addColorStop(1, '#efe8d8');
    g.fillStyle = rg; g.fill(p); texture(g, p, 0.3);
  }
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.beginPath(); g.ellipse(Math.cos(a) * 16.5, Math.sin(a) * 16.5, 6.2, 3.3, a, 0, TAU); g.fill(); }
  for (let k = 0; k < 16; k++) { const a = (k + 0.5) / 16 * TAU; g.beginPath(); g.arc(Math.cos(a) * 28.5, Math.sin(a) * 28.5, 3.2, 0, TAU); g.fill(); }
  for (let row = 0; row < 3; row++) {
    const r0 = 37 + row * 5.8, n = 30 + row * 4;
    for (let k = 0; k < n; k++) {
      const a = (k + (row % 2) * 0.5) / n * TAU, x = Math.cos(a) * r0, y = Math.sin(a) * r0, s = 2.2;
      g.beginPath(); g.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s); g.lineTo(x - Math.sin(a) * s * 0.9, y + Math.cos(a) * s * 0.9);
      g.lineTo(x - Math.cos(a) * s, y - Math.sin(a) * s); g.lineTo(x + Math.sin(a) * s * 0.9, y - Math.cos(a) * s * 0.9); g.closePath(); g.fill();
    }
  }
  for (let k = 0; k < 12; k++) { const a = (k + 0.25) / 12 * TAU; g.beginPath(); g.ellipse(Math.cos(a) * 57, Math.sin(a) * 57, 3.2, 5.6, a, 0, TAU); g.fill(); }
  for (let k = 0; k < 24; k++) { const a = (PI / 2 + k * PI) / 12; g.beginPath(); g.arc(Math.cos(a) * 67.5, Math.sin(a) * 67.5, 2.1, 0, TAU); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  if (!m) {
    g.strokeStyle = 'rgba(200,188,165,0.6)'; g.lineWidth = 0.7;
    for (const r of [8.5, 23, 33.5, 52.5, 61.5]) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
    g.fillStyle = 'rgba(214,202,178,0.9)';
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.beginPath(); g.arc(Math.cos(a) * 4, Math.sin(a) * 4, 1.6, 0, TAU); g.fill(); }
    g.save(); g.globalCompositeOperation = 'source-atop';
    const sh = g.createLinearGradient(-60, -60, 60, 60); sh.addColorStop(0, 'rgba(255,255,255,0.2)'); sh.addColorStop(1, 'rgba(120,100,70,0.12)');
    g.fillStyle = sh; g.fillRect(-80, -80, 160, 160); g.restore();
  }
}

function drawRibbon(g, m) {
  const col = '#ee6f98', dark = '#b8406a', light = '#ffc4d8';
  const tailL = new Path2D(); tailL.moveTo(-5, 2); tailL.bezierCurveTo(-18, 24, -30, 40, -46, 64); tailL.lineTo(-33, 58); tailL.lineTo(-27, 73); tailL.bezierCurveTo(-14, 48, -2, 30, 7, 8); tailL.closePath();
  const tailR = new Path2D(); tailR.moveTo(5, 2); tailR.bezierCurveTo(16, 26, 26, 44, 34, 69); tailR.lineTo(43, 57); tailR.lineTo(56, 63); tailR.bezierCurveTo(40, 40, 24, 22, -5, 8); tailR.closePath();
  const loopL = new Path2D(); loopL.moveTo(-6, -4); loopL.bezierCurveTo(-26, -52, -82, -46, -71, -6); loopL.bezierCurveTo(-64, 26, -26, 21, -6, 6); loopL.closePath();
  const loopR = new Path2D(); loopR.moveTo(6, -4); loopR.bezierCurveTo(28, -50, 82, -42, 71, -4); loopR.bezierCurveTo(63, 28, 26, 22, 6, 6); loopR.closePath();
  const knot = new Path2D(); knot.ellipse(0, 1, 11, 13, 0, 0, TAU);
  if (m) { g.fillStyle = '#000'; for (const pp of [tailL, tailR, loopL, loopR, knot]) g.fill(pp); return; }
  for (const [pp, x0, y0, x1, y1] of [[tailL, 0, 0, -40, 70], [tailR, 0, 0, 46, 66]]) {
    const lg = g.createLinearGradient(x0, y0, x1, y1); lg.addColorStop(0, dark); lg.addColorStop(0.45, col); lg.addColorStop(0.7, light); lg.addColorStop(1, col);
    g.fillStyle = lg; g.fill(pp); g.strokeStyle = 'rgba(150,40,80,0.45)'; g.lineWidth = 0.8; g.stroke(pp);
  }
  for (const [pp, sx] of [[loopL, -1], [loopR, 1]]) {
    const rg = g.createRadialGradient(sx * 46, -22, 4, sx * 30, -6, 48);
    rg.addColorStop(0, light); rg.addColorStop(0.45, col); rg.addColorStop(1, dark);
    g.fillStyle = rg; g.fill(pp);
    g.save(); g.clip(pp);
    const hb = g.createLinearGradient(sx * 70, -40, sx * 20, 10);
    hb.addColorStop(0, 'rgba(255,255,255,0)'); hb.addColorStop(0.42, 'rgba(255,255,255,0)'); hb.addColorStop(0.5, 'rgba(255,255,255,0.55)'); hb.addColorStop(0.58, 'rgba(255,255,255,0)'); hb.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hb; g.fillRect(-90, -60, 180, 100);
    g.fillStyle = 'rgba(110,20,50,0.28)'; g.beginPath(); g.ellipse(sx * 26, 0, 16, 7, sx * -0.3, 0, TAU); g.fill();
    g.restore();
    texture(g, pp, 0.12);
    g.strokeStyle = 'rgba(150,40,80,0.5)'; g.lineWidth = 0.8; g.stroke(pp);
  }
  const kg = g.createLinearGradient(-10, -12, 10, 14); kg.addColorStop(0, light); kg.addColorStop(0.5, col); kg.addColorStop(1, dark);
  g.fillStyle = kg; g.fill(knot); g.strokeStyle = 'rgba(140,35,70,0.6)'; g.lineWidth = 0.9; g.stroke(knot);
  g.strokeStyle = 'rgba(150,40,80,0.35)'; g.beginPath(); g.moveTo(-7, -6); g.quadraticCurveTo(0, 2, -6, 10); g.stroke();
}

function drawKey(g, m) {
  const p = new Path2D(), bx = -58;
  p.moveTo(bx + 21, 0); p.arc(bx, 0, 21, 0, TAU);
  for (const a of [PI, PI * 0.7, PI * 1.3]) { const cx0 = bx + Math.cos(a) * 21, cy0 = Math.sin(a) * 21; p.moveTo(cx0 + 8.5, cy0); p.arc(cx0, cy0, 8.5, 0, TAU); }
  p.rect(-40, -7.5, 8, 15); p.rect(-30, -6, 5, 12); p.rect(-38, -4.5, 94, 9);
  p.moveTo(60, 0); p.arc(56, 0, 4.5, 0, TAU);
  p.rect(34, 3, 21, 21);
  const holes = () => {
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    g.beginPath(); g.arc(bx, 0, 10.5, 0, TAU); g.fill();
    for (const a of [PI, PI * 0.7, PI * 1.3]) { g.beginPath(); g.arc(bx + Math.cos(a) * 21, Math.sin(a) * 21, 3, 0, TAU); g.fill(); }
    g.fillRect(39, 14, 4, 11); g.fillRect(47, 9, 3.5, 16);
    g.globalCompositeOperation = 'source-over';
  };
  if (m) { g.fillStyle = '#000'; g.fill(p); holes(); return; }
  const lg = g.createLinearGradient(0, -24, 0, 26);
  lg.addColorStop(0, '#f7df8c'); lg.addColorStop(0.35, '#d8ad48'); lg.addColorStop(0.7, '#a67a27'); lg.addColorStop(1, '#6e4e17');
  g.fillStyle = lg; g.fill(p);
  texture(g, p, 0.35);
  holes();
  g.strokeStyle = 'rgba(90,62,15,0.75)'; g.lineWidth = 0.9; g.stroke(p);
  g.beginPath(); g.arc(bx, 0, 10.5, 0, TAU); g.stroke();
  g.strokeStyle = 'rgba(255,246,200,0.75)'; g.lineWidth = 1.3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-24, -3); g.lineTo(52, -3); g.stroke();
  g.beginPath(); g.arc(bx, 0, 16, PI * 1.1, PI * 1.6); g.stroke();
  g.fillStyle = 'rgba(70,110,90,0.18)'; g.beginPath(); g.arc(bx + 6, 10, 5, 0, TAU); g.fill();
}

function drawFeather(g, m) {
  const R = s => [-5 * s + 7 * Math.sin(s * PI) * 0.7, 90 - 180 * s];
  const Tn = s => { const a = R(s), b = R(Math.min(1, s + 0.01)); const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [dx / l, dy / l]; };
  const wv = (s, side) => { const base = 27 * Math.pow(Math.sin(PI * clamp((s - 0.1) / 0.9, 0, 1)), 0.62); return base * (side > 0 ? 1 : 0.74); };
  const edge = (s, side) => { const r = R(s), t = Tn(s), n = [-t[1] * side, t[0] * side]; const w = wv(s, side); return [r[0] + n[0] * w + t[0] * w * 0.35, r[1] + n[1] * w + t[1] * w * 0.35]; };
  const vane = new Path2D(); const N = 70;
  let q = R(0.1); vane.moveTo(q[0], q[1]);
  for (let i = 0; i <= N; i++) { q = edge(lerp(0.1, 1, i / N), 1); vane.lineTo(q[0], q[1]); }
  for (let i = N; i >= 0; i--) { q = edge(lerp(0.1, 1, i / N), -1); vane.lineTo(q[0], q[1]); }
  vane.closePath();
  const splits = () => {
    g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; g.lineWidth = 1.3;
    for (const [s, sd] of [[0.42, 1], [0.6, 1], [0.35, -1], [0.72, -1], [0.82, 1]]) {
      const e = edge(s, sd), r = R(s - 0.03); g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(lerp(e[0], r[0], 0.55), lerp(e[1], r[1], 0.55)); g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  };
  g.lineCap = 'round';
  if (m) {
    g.fillStyle = 'rgba(0,0,0,0.8)'; g.fill(vane); splits();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.8;
    for (let i = 0; i < 26; i++) { const s = rand(0.0, 0.14), r = R(s), sd = i % 2 ? 1 : -1, l = rand(10, 22); g.beginPath(); g.moveTo(r[0], r[1]); g.quadraticCurveTo(r[0] + sd * l * 0.6, r[1] - 4, r[0] + sd * l, r[1] + rand(2, 10)); g.stroke(); }
    g.strokeStyle = '#000'; g.lineWidth = 2;
    q = R(0); g.beginPath(); g.moveTo(q[0], q[1]); for (let i = 1; i <= 30; i++) { q = R(i / 30); g.lineTo(q[0], q[1]); } g.stroke();
    return;
  }
  const lg = g.createLinearGradient(-30, 0, 30, 0); lg.addColorStop(0, '#e6e6ea'); lg.addColorStop(0.5, '#ffffff'); lg.addColorStop(1, '#e0e1e6');
  g.fillStyle = lg; g.fill(vane);
  g.save(); g.clip(vane);
  const tg = g.createLinearGradient(0, -90, 0, 40); tg.addColorStop(0, 'rgba(150,155,165,0.55)'); tg.addColorStop(0.4, 'rgba(180,182,190,0.15)'); tg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = tg; g.fillRect(-50, -100, 100, 200);
  g.strokeStyle = 'rgba(160,162,172,0.45)'; g.lineWidth = 0.45;
  for (let s = 0.1; s < 1; s += 0.011) for (const sd of [-1, 1]) { const r = R(s), e = edge(s, sd); g.beginPath(); g.moveTo(r[0], r[1]); g.quadraticCurveTo(lerp(r[0], e[0], 0.5), lerp(r[1], e[1], 0.5) + 2, e[0], e[1]); g.stroke(); }
  g.restore();
  splits();
  g.strokeStyle = 'rgba(225,225,230,0.8)'; g.lineWidth = 0.8;
  for (let i = 0; i < 30; i++) { const s = rand(0.0, 0.14), r = R(s), sd = i % 2 ? 1 : -1, l = rand(10, 22); g.beginPath(); g.moveTo(r[0], r[1]); g.quadraticCurveTo(r[0] + sd * l * 0.6, r[1] - 4, r[0] + sd * l, r[1] + rand(2, 10)); g.stroke(); }
  for (let i = 0; i < 30; i++) {
    const a = R(i / 30), b = R((i + 1) / 30); g.strokeStyle = i < 5 ? 'rgba(235,232,222,0.95)' : '#cfcbc0'; g.lineWidth = lerp(2.6, 0.6, i / 30);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }
}

function drawDaisy(g, m) {
  const cy = -14, petals = new Path2D(), back = new Path2D(), n = 22;
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU + Math.sin(k * 7.3) * 0.05, len = 21 + Math.sin(k * 3.1) * 1.8, pp = (k % 2) ? back : petals;
    pp.ellipse(Math.cos(a) * (len + 6), cy + Math.sin(a) * (len + 6), len, 5.6, a, 0, TAU);
  }
  const stem = () => { g.beginPath(); g.moveTo(0, cy + 8); g.quadraticCurveTo(-2, cy + 50, 7, cy + 86); g.stroke(); };
  g.lineCap = 'round';
  if (m) {
    g.strokeStyle = '#000'; g.lineWidth = 3.2; stem();
    g.fillStyle = 'rgba(0,0,0,0.9)'; g.fill(back); g.fill(petals);
    g.fillStyle = '#000'; g.beginPath(); g.arc(0, cy, 13, 0, TAU); g.fill(); return;
  }
  g.strokeStyle = '#4c8c38'; g.lineWidth = 3.2; stem();
  g.fillStyle = '#5c9c43'; g.beginPath(); g.ellipse(-8, cy + 58, 11, 3.6, -0.6, 0, TAU); g.fill();
  const pg = g.createRadialGradient(0, cy, 8, 0, cy, 52); pg.addColorStop(0, '#d9d8cf'); pg.addColorStop(0.35, '#f6f5f0'); pg.addColorStop(1, '#ffffff');
  g.fillStyle = pg; g.fill(back); g.fillStyle = 'rgba(120,120,110,0.12)'; g.fill(back);
  g.strokeStyle = 'rgba(150,150,140,0.45)'; g.lineWidth = 0.6; g.stroke(back);
  g.fillStyle = pg; g.fill(petals); g.stroke(petals);
  texture(g, petals, 0.12);
  const dg = g.createRadialGradient(-3, cy - 3, 2, 0, cy, 13); dg.addColorStop(0, '#ffe066'); dg.addColorStop(0.7, '#f0b21c'); dg.addColorStop(1, '#c98410');
  g.fillStyle = dg; g.beginPath(); g.arc(0, cy, 13, 0, TAU); g.fill();
  g.fillStyle = 'rgba(160,100,10,0.55)';
  for (let i = 1; i < 60; i++) { const r = 1.6 * Math.sqrt(i), a = i * 2.39996; g.beginPath(); g.arc(Math.cos(a) * r, cy + Math.sin(a) * r, 0.75, 0, TAU); g.fill(); }
}

function drawLeafG(g, m) {
  const L0 = 44, L1 = -58, N = 60, A = [], B = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N; let hw = 26 * Math.pow(Math.sin(PI * Math.pow(t, 0.8)), 0.95);
    if (t > 0.08 && t < 0.95) hw += 1.5 * ((t * 24) % 1);
    const y = lerp(L0, L1, t), x = Math.sin(t * PI) * 3;
    A.push([x + hw, y]); B.push([x - hw, y]);
  }
  const p = new Path2D(); p.moveTo(A[0][0], A[0][1]); for (const q of A) p.lineTo(q[0], q[1]);
  for (let i = B.length - 1; i >= 0; i--) p.lineTo(B[i][0], B[i][1]); p.closePath();
  g.lineCap = 'round';
  const stem = () => { g.beginPath(); g.moveTo(0, L0 - 2); g.lineTo(-2, L0 + 18); g.stroke(); };
  if (m) { g.fillStyle = 'rgba(0,0,0,0.95)'; g.fill(p); g.strokeStyle = '#000'; g.lineWidth = 2; stem(); return; }
  g.strokeStyle = '#5b7f2a'; g.lineWidth = 2; stem();
  const lg = g.createLinearGradient(-30, -40, 30, 40); lg.addColorStop(0, '#8fcb58'); lg.addColorStop(1, '#3f8a2c');
  g.fillStyle = lg; g.fill(p); texture(g, p, 0.25);
  g.strokeStyle = 'rgba(225,245,190,0.55)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, L0); for (let t = 0; t <= 1; t += 0.05) g.lineTo(Math.sin(t * PI) * 3, lerp(L0, L1, t)); g.stroke();
  g.lineWidth = 0.6;
  for (let i = 1; i < 9; i++) { const t = i / 10, y = lerp(L0, L1, t), x = Math.sin(t * PI) * 3; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + sd * 10, y - 8, x + sd * 20 * Math.sin(PI * t), y - 16); g.stroke(); } }
  shadeOver(g, p, -30, -40, 30, 40, 0.12);
}

const OT = {
  maple: { w: 150, h: 160, hit: 60, draw: (g, m) => drawMaple(g, m, '#f2702e', '#b8241a', '#8e2216') },
  mapleS: { w: 150, h: 160, hit: 58, draw: (g, m) => drawMaple(g, m, '#f9d04a', '#e8861e', '#b3651a') },
  ginkgo: { w: 140, h: 150, hit: 56, draw: drawGinkgo },
  fern: { w: 120, h: 208, hit: 64, draw: drawFern },
  lace: { w: 156, h: 156, hit: 68, draw: drawLace },
  ribbon: { w: 150, h: 150, hit: 60, draw: drawRibbon },
  key: { w: 180, h: 64, hit: 62, draw: drawKey },
  feather: { w: 84, h: 192, hit: 60, draw: drawFeather },
  daisy: { w: 120, h: 164, hit: 56, draw: drawDaisy },
  leafG: { w: 76, h: 132, hit: 52, draw: drawLeafG },
};
function buildObjSprites() {
  for (const k in OT) {
    const t = OT[k], pad = 8, fw = t.w + pad * 2, fh = t.h + pad * 2; t.fw = fw; t.fh = fh;
    const img = mk(fw * SK, fh * SK), g = img.getContext('2d');
    g.setTransform(SK, 0, 0, SK, img.width / 2, img.height / 2); t.draw(g, false);
    const mask = mk(fw * ER, fh * ER), mg = mask.getContext('2d');
    mg.setTransform(ER, 0, 0, ER, mask.width / 2, mask.height / 2); t.draw(mg, true);
    t.img = img; t.mask = mask;
    t.shad = blurred(mask, fw * 1.0, fh * 1.0, 0.28, '#000');
  }
}

// ============================================================ other sprites
const SPR = {};
function spriteCanvas(w, h, ax, ay, fn, res) {
  const r = res || SK, c = mk(w * r, h * r), g = c.getContext('2d');
  g.setTransform(r, 0, 0, r, ax * r, ay * r); g.lineCap = 'round'; g.lineJoin = 'round'; fn(g);
  return { c, w, h, ax, ay };
}
function blitSpr(sp, x, y, rot, s, alpha, flip) {
  s = s || 1; rot = rot || 0;
  const c = Math.cos(rot) * s, sn = Math.sin(rot) * s, f = flip ? -1 : 1;
  ctx.setTransform(K * c * f, K * sn * f, -K * sn, K * c, K * x, K * y);
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.drawImage(sp.c, -sp.ax, -sp.ay, sp.w, sp.h);
  if (alpha !== undefined) ctx.globalAlpha = 1;
}

function paintCan(g) {
  // spout
  const sp = new Path2D(); sp.moveTo(-32, 2); sp.lineTo(-40, 30); sp.lineTo(-97, -31); sp.lineTo(-104, -40); sp.closePath();
  const sg = g.createLinearGradient(-60, -20, -50, 0); sg.addColorStop(0, '#6cc879'); sg.addColorStop(1, '#2b7d3f');
  g.fillStyle = sg; g.fill(sp); g.strokeStyle = 'rgba(20,70,30,0.6)'; g.lineWidth = 1; g.stroke(sp);
  g.save(); g.translate(-103, -38); g.rotate(-2.43);
  g.fillStyle = '#2f8a43'; g.beginPath(); g.ellipse(-4, 0, 9, 15, 0, 0, TAU); g.fill();
  g.fillStyle = '#1f6a32'; g.beginPath(); g.ellipse(-8, 0, 5, 14, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(190,240,200,0.7)'; for (let i = -10; i <= 10; i += 4) { g.beginPath(); g.arc(-8, i, 0.9, 0, TAU); g.fill(); }
  g.restore();
  // handle
  g.strokeStyle = '#2f8f45'; g.lineWidth = 10;
  g.beginPath(); g.moveTo(-22, -33); g.bezierCurveTo(-18, -84, 56, -82, 50, -12); g.stroke();
  g.strokeStyle = 'rgba(170,240,180,0.6)'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(-20, -40); g.bezierCurveTo(-14, -80, 46, -80, 46, -30); g.stroke();
  // body
  rrect(g, -46, -38, 96, 82, 20);
  const bg = g.createLinearGradient(-46, 0, 50, 0); bg.addColorStop(0, '#7fd38b'); bg.addColorStop(0.3, '#46ad58'); bg.addColorStop(0.75, '#2c8a42'); bg.addColorStop(1, '#1d6a33');
  g.fillStyle = bg; g.fill(); g.strokeStyle = 'rgba(15,60,25,0.6)'; g.lineWidth = 1.2; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)'; rrect(g, -36, -28, 8, 62, 4); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(-44, 30, 92, 6);
  // opening
  g.fillStyle = '#6fca7c'; g.beginPath(); g.ellipse(16, -38, 24, 7, 0, 0, TAU); g.fill();
  g.fillStyle = '#1b5a2c'; g.beginPath(); g.ellipse(16, -37, 19, 4.5, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(140,200,235,0.6)'; g.beginPath(); g.ellipse(18, -36, 13, 2.6, 0, 0, TAU); g.fill();
}

function drawPin(g, col, dark) {
  rrect(g, -5, -15, 10, 36, 3.5);
  const lg = g.createLinearGradient(-5, 0, 5, 0); lg.addColorStop(0, col); lg.addColorStop(0.5, '#ffffff'); lg.addColorStop(0.62, col); lg.addColorStop(1, dark);
  g.fillStyle = lg; g.fill(); g.strokeStyle = dark; g.lineWidth = 0.7; g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, -14); g.lineTo(0, 20); g.stroke();
  g.strokeStyle = '#9aa3aa'; g.lineWidth = 1.4; g.beginPath(); g.arc(0, -3, 3.4, 0, TAU); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(-3.5, -13, 1.4, 8);
}

function paintSparrow(g, pose) {
  const peck = pose === 3, hx = peck ? 15 : 11, hy = peck ? -1 : -9;
  g.fillStyle = '#5c3b22';
  g.beginPath(); g.moveTo(-9, 3); g.lineTo(-31, -2); g.lineTo(-31, 6); g.lineTo(-9, 10); g.closePath(); g.fill();
  if (pose === 0 || pose === 3) {
    g.strokeStyle = '#a77d63'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-1, 12); g.lineTo(-2, 20); g.moveTo(5, 12); g.lineTo(6, 20); g.moveTo(-5, 20); g.lineTo(2, 20); g.moveTo(3, 20); g.lineTo(9, 20); g.stroke();
  }
  g.save(); g.translate(0, 4); g.rotate(-0.15);
  const bg = g.createLinearGradient(0, -12, 0, 12); bg.addColorStop(0, '#8c5c36'); bg.addColorStop(0.45, '#a88462'); bg.addColorStop(1, '#e2dacb');
  g.fillStyle = bg; g.beginPath(); g.ellipse(0, 0, 15.5, 11.5, 0, 0, TAU); g.fill(); g.restore();
  if (pose === 1 || pose === 2) {
    g.fillStyle = '#7b4a28';
    g.beginPath(); if (pose === 1) { g.moveTo(2, -1); g.lineTo(-16, -27); g.lineTo(-6, -27); g.lineTo(10, -4); } else { g.moveTo(2, 4); g.lineTo(-14, 25); g.lineTo(-4, 24); g.lineTo(10, 5); }
    g.closePath(); g.fill();
    g.strokeStyle = '#2e1c10'; g.lineWidth = 1; g.stroke();
  } else {
    g.save(); g.translate(-3, 2); g.rotate(-0.25);
    g.fillStyle = '#7b4a28'; g.beginPath(); g.ellipse(0, 0, 12.5, 7.5, 0, 0, TAU); g.fill();
    g.strokeStyle = '#2b190d'; g.lineWidth = 1.1; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(-9, i * 3); g.quadraticCurveTo(0, i * 3 - 2, 9, i * 3 + 1); g.stroke(); }
    g.strokeStyle = '#efe6d6'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-6, -4); g.lineTo(5, -5); g.stroke();
    g.restore();
  }
  g.fillStyle = '#e4dccd'; g.beginPath(); g.arc(hx, hy, 8.5, 0, TAU); g.fill();
  g.fillStyle = '#7a3e1e'; g.beginPath(); g.arc(hx, hy, 8.7, PI * 1.02, PI * 2.02); g.closePath(); g.fill();
  g.fillStyle = '#1d1d1d'; g.beginPath(); g.ellipse(hx - 1, hy + 2.8, 2.6, 2, 0, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(hx + 3.5, hy + 7.2, 3.6, 3, 0, 0, TAU); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(hx + 3.6, hy - 1.4, 1.7, 0, TAU); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(hx + 4.1, hy - 2, 0.55, 0, TAU); g.fill();
  g.fillStyle = '#3a3a3a'; g.beginPath(); g.moveTo(hx + 7.5, hy - 2.2); g.lineTo(hx + 13.5, hy + 0.6); g.lineTo(hx + 7.5, hy + 2.6); g.closePath(); g.fill();
}

function drawTomato(g) {
  g.fillStyle = '#cdb37a'; g.fillRect(16, -178, 4, 182);
  g.fillStyle = 'rgba(120,90,40,0.5)'; for (let y = -170; y < 0; y += 34) g.fillRect(15, y, 6, 2);
  g.strokeStyle = '#4f7f2f'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-6, -50, 10, -100, 8, -162); g.stroke();
  g.strokeStyle = '#d9c9a0'; g.lineWidth = 1; for (const y of [-40, -90, -140]) { g.beginPath(); g.moveTo(4, y); g.lineTo(18, y - 3); g.stroke(); }
  const leaf = (x, y, ang, len) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.strokeStyle = '#4f7f2f'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke();
    for (let i = 0; i < 4; i++) {
      const t = 0.3 + i * 0.22, lx = len * t, sz = len * (0.2 - i * 0.02);
      for (const sd of [-1, 1]) {
        if (i === 3 && sd < 0) continue;
        const cy0 = i === 3 ? 0 : sd * sz * 0.6, cx0 = i === 3 ? len + sz * 0.6 : lx;
        const lg = g.createLinearGradient(cx0, cy0 - sz, cx0, cy0 + sz); lg.addColorStop(0, '#78b552'); lg.addColorStop(1, '#3d7a2a');
        g.fillStyle = lg; g.beginPath(); g.ellipse(cx0, cy0, sz, sz * 0.52, i === 3 ? 0 : sd * 0.6, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(30,70,20,0.4)'; g.lineWidth = 0.6; g.stroke();
      }
    }
    g.restore();
  };
  leaf(2, -30, -2.6, 62); leaf(4, -60, -0.4, 66); leaf(6, -96, -2.7, 58); leaf(7, -122, -0.5, 54); leaf(8, -150, -2.2, 40); leaf(8, -158, -0.9, 34);
  const tom = (x, y, r, c1, c2) => {
    const rg = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); rg.addColorStop(0, c1); rg.addColorStop(1, c2);
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.ellipse(x - r * 0.35, y - r * 0.4, r * 0.25, r * 0.15, -0.6, 0, TAU); g.fill();
    g.strokeStyle = '#3f7a2a'; g.lineWidth = 1.4; for (let k = 0; k < 5; k++) { const a = k / 5 * TAU - PI / 2; g.beginPath(); g.moveTo(x, y - r + 1); g.lineTo(x + Math.cos(a) * 5, y - r + 1 + Math.sin(a) * 3); g.stroke(); }
  };
  g.strokeStyle = '#4f7f2f'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(4, -76); g.quadraticCurveTo(-14, -80, -26, -70); g.stroke();
  tom(-26, -58, 9, '#ff7a5a', '#c8200e'); tom(-14, -54, 8.5, '#ff8a62', '#d0280f'); tom(-36, -48, 8, '#ffb070', '#e05a14'); tom(-22, -42, 8, '#c8e07a', '#7fa63a');
  g.beginPath(); g.moveTo(8, -118); g.quadraticCurveTo(26, -120, 34, -108); g.stroke();
  tom(34, -97, 8.5, '#ff7a5a', '#c8200e'); tom(26, -88, 8, '#ff9466', '#d4320f');
  g.fillStyle = '#f7d43a'; for (const [x, y] of [[-6, -170], [14, -166], [2, -176]]) { for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; g.beginPath(); g.ellipse(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2.6, 1.2, a, 0, TAU); g.fill(); } }
}

function drawSunflower(g) {
  g.strokeStyle = '#5a8a2e'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(6, -120, -10, -212); g.stroke();
  g.strokeStyle = 'rgba(190,220,150,0.6)'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(-2, -2); g.quadraticCurveTo(4, -120, -12, -210); g.stroke();
  const leaf = (x, y, ang, s) => {
    g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s);
    const p = new Path2D(); p.moveTo(0, 0); p.bezierCurveTo(14, -24, 52, -26, 62, 2); p.bezierCurveTo(48, 24, 16, 22, 0, 0);
    const lg = g.createLinearGradient(0, -20, 0, 20); lg.addColorStop(0, '#7ab84a'); lg.addColorStop(1, '#3d7a2a');
    g.fillStyle = lg; g.fill(p); texture(g, p, 0.2);
    g.strokeStyle = 'rgba(210,240,170,0.6)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(30, -2, 60, 2); g.stroke();
    g.lineWidth = 0.6; for (let i = 1; i < 5; i++) { const x0 = i * 12; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + 8, sd * 12); g.stroke(); } }
    g.strokeStyle = 'rgba(30,70,20,0.4)'; g.stroke(p);
    g.restore();
  };
  leaf(3, -62, -0.3, 0.9); leaf(1, -110, PI + 0.35, 0.85); leaf(-4, -160, -0.5, 0.7); leaf(-8, -178, PI + 0.6, 0.55);
  const hx = -12, hy = -228;
  for (let pass = 0; pass < 2; pass++) {
    const n = 22;
    for (let k = 0; k < n; k++) {
      const a = (k + pass * 0.5) / n * TAU, len = pass ? 30 : 34, r0 = 27;
      g.save(); g.translate(hx + Math.cos(a) * (r0 + len * 0.45), hy + Math.sin(a) * (r0 + len * 0.45) * 0.92); g.rotate(a);
      const lg = g.createLinearGradient(-len / 2, 0, len / 2, 0); lg.addColorStop(0, pass ? '#f3a10c' : '#d88a0a'); lg.addColorStop(1, pass ? '#ffd23a' : '#f2b324');
      g.fillStyle = lg; g.beginPath(); g.ellipse(0, 0, len / 2, 6.5, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(170,100,0,0.35)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-len / 2 + 3, 0); g.lineTo(len / 2 - 3, 0); g.stroke();
      g.restore();
    }
  }
  const dg = g.createRadialGradient(hx - 6, hy - 6, 3, hx, hy, 29); dg.addColorStop(0, '#6b4520'); dg.addColorStop(0.75, '#3b220d'); dg.addColorStop(1, '#5a3a14');
  g.fillStyle = dg; g.beginPath(); g.ellipse(hx, hy, 29, 27, 0, 0, TAU); g.fill();
  for (let i = 1; i < 220; i++) {
    const r = 1.85 * Math.sqrt(i), a = i * 2.39996; if (r > 27) break;
    g.fillStyle = i % 3 ? 'rgba(30,16,6,0.8)' : 'rgba(130,90,35,0.7)';
    g.beginPath(); g.arc(hx + Math.cos(a) * r, hy + Math.sin(a) * r * 0.93, 0.95, 0, TAU); g.fill();
  }
}

function drawCloud(g, w, h, sd) {
  seed = sd;
  const base = h * 0.8, puffs = [];
  const nd = 3 + Math.floor(srand(0, 2.99));
  for (let i = 0; i < nd; i++) {
    const cx = w * (0.24 + 0.52 * i / (nd - 1)) + srand(-14, 14);
    const r = h * srand(0.26, 0.36) * (Math.abs(i - (nd - 1) / 2) < 0.6 ? 1.2 : 1);
    puffs.push([cx, base - r * 0.8, r]);
  }
  for (let i = 0; i < 18; i++) {
    const t = srand(0.1, 0.9), r = h * srand(0.13, 0.22), prof = Math.sin(t * PI);
    puffs.push([w * t, base - r * 0.55 - prof * h * srand(0.05, 0.3), r]);
  }
  for (const [px, py, pr] of puffs) {
    const rg = g.createRadialGradient(px, py, pr * 0.3, px, py, pr);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.78, 'rgba(255,255,255,0.97)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(px, py, pr, 0, TAU); g.fill();
  }
  g.globalCompositeOperation = 'destination-out';
  const fg = g.createLinearGradient(0, base - 6, 0, base + h * 0.1); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fg; g.fillRect(0, base - 6, w, h);
  g.globalCompositeOperation = 'source-atop';
  const lg = g.createLinearGradient(0, h * 0.3, 0, base);
  lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(168,188,214,0.62)');
  g.fillStyle = lg; g.fillRect(0, 0, w, h);
  const sg = g.createLinearGradient(0, 0, w * 0.7, h * 0.6); sg.addColorStop(0, 'rgba(255,250,232,0.45)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sg; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
}

function drawFurinBell(g) {
  // glass dome (origin at top of dome)
  const p = new Path2D(); p.moveTo(-17, 26); p.bezierCurveTo(-18, 6, -10, 0, 0, 0); p.bezierCurveTo(10, 0, 18, 6, 17, 26); p.closePath();
  const rg = g.createLinearGradient(-17, 0, 17, 0); rg.addColorStop(0, 'rgba(230,250,255,0.75)'); rg.addColorStop(0.35, 'rgba(255,255,255,0.45)'); rg.addColorStop(1, 'rgba(160,205,225,0.6)');
  g.fillStyle = rg; g.fill(p);
  g.save(); g.clip(p);
  g.fillStyle = 'rgba(225,60,50,0.85)'; // goldfish
  g.beginPath(); g.ellipse(-5, 15, 5, 3, 0.3, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(-9, 13); g.lineTo(-14, 9); g.lineTo(-13, 17); g.closePath(); g.fill();
  g.beginPath(); g.ellipse(7, 9, 4, 2.4, -0.4, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(10, 8); g.lineTo(14, 4); g.lineTo(14, 10); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(60,140,200,0.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-16, 21); g.quadraticCurveTo(0, 18, 16, 21); g.stroke();
  g.restore();
  g.strokeStyle = 'rgba(120,170,190,0.9)'; g.lineWidth = 1; g.stroke(p);
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(-9, 9, 2, 6, 0.25, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(150,200,215,0.95)'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(0, 26, 17, 2.6, 0, 0, TAU); g.stroke();
}

function buildSprites() {
  buildObjSprites();
  SPR.can = spriteCanvas(240, 160, 130, 92, paintCan);
  SPR.pins = [['#ff9ab8', '#c45c7e'], ['#8fd0ff', '#3f88bf'], ['#ffe27a', '#c79a1c'], ['#b8f0a8', '#5fa04c']].map(([a, b]) => spriteCanvas(14, 40, 7, 16, g => drawPin(g, a, b)));
  SPR.sparrow = [0, 1, 2, 3].map(p => spriteCanvas(68, 58, 36, 30, g => paintSparrow(g, p)));
  SPR.tomato = spriteCanvas(150, 190, 75, 184, drawTomato);
  SPR.sunflower = spriteCanvas(170, 300, 90, 296, drawSunflower);
  SPR.bell = spriteCanvas(40, 34, 20, 2, drawFurinBell);
  const cr = Math.min(1.4, K * 0.7);
  SPR.clouds = [[360, 150, 11], [280, 120, 23], [420, 160, 37], [240, 100, 51]].map(([w, h, s]) => spriteCanvas(w, h, 0, 0, g => drawCloud(g, w, h, s), cr));
  SPR.star = spriteCanvas(40, 40, 20, 20, g => {
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 18); rg.addColorStop(0, 'rgba(255,255,240,0.95)'); rg.addColorStop(0.25, 'rgba(255,250,210,0.5)'); rg.addColorStop(1, 'rgba(255,250,210,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 18, 0, TAU); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, -17); g.quadraticCurveTo(1.5, -1.5, 17, 0); g.quadraticCurveTo(1.5, 1.5, 0, 17); g.quadraticCurveTo(-1.5, 1.5, -17, 0); g.quadraticCurveTo(-1.5, -1.5, 0, -17); g.fill();
  }, Math.min(2, K));
  SPR.rays = spriteCanvas(700, 700, 350, 350, g => {
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU + (i % 2) * 0.05, w = i % 2 ? 0.035 : 0.06, len = i % 3 ? 330 : 270;
      const lg = g.createRadialGradient(0, 0, 30, 0, 0, len); lg.addColorStop(0, 'rgba(255,250,220,0.55)'); lg.addColorStop(1, 'rgba(255,250,220,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, len, a - w, a + w); g.closePath(); g.fill();
    }
  }, 0.5);
  SPR.brush = (() => { const c = mk(64, 64), g = c.getContext('2d'); const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.55, 'rgba(255,255,255,0.75)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64); return c; })();
  SPR.gloss = (() => {
    const c = mk(220, 165), g = c.getContext('2d');
    const lg = g.createLinearGradient(0, 0, 220, 165);
    lg.addColorStop(0, 'rgba(255,255,255,0.0)'); lg.addColorStop(0.3, 'rgba(255,255,255,0.32)'); lg.addColorStop(0.42, 'rgba(255,255,255,0.05)'); lg.addColorStop(0.62, 'rgba(255,255,255,0.18)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.fillRect(0, 0, 220, 165);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 26; i++) { g.beginPath(); g.ellipse(rand(10, 210), rand(10, 155), rand(1, 3), rand(0.8, 2), rand(0, 3), 0, TAU); g.fill(); }
    return c;
  })();
  const wetSpr = (r0, g0, b0) => { const c = mk(64, 64), g = c.getContext('2d'); const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(' + r0 + ',' + g0 + ',' + b0 + ',1)'); rg.addColorStop(0.62, 'rgba(' + r0 + ',' + g0 + ',' + b0 + ',0.95)'); rg.addColorStop(1, 'rgba(' + r0 + ',' + g0 + ',' + b0 + ',0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64); return c; };
  SPR.wet0 = wetSpr(170, 176, 188); SPR.wet1 = wetSpr(198, 190, 118);
  SPR.glow = blurred((() => { const c = mk(PW + 100, PH + 100), g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 18; g.strokeRect(50, 50, PW, PH); return c; })(), PW + 100, PH + 100, 0.1, '#fff6d6');
  SPR.paperShadow = blurred((() => { const c = mk(PW + 40, PH + 40), g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(20, 20, PW, PH); return c; })(), PW + 40, PH + 40, 0.12, 'rgba(40,30,15,1)');
}

// ============================================================ paper (cyanotype) canvases
let paperBase, coatMask, coatCol, expo, eg, tmpC, tg, view, vg, latentC, devFull, wetM, wmg;
function makePaperBase() {
  const c = mk(EW, EH), g = c.getContext('2d');
  g.fillStyle = '#f7f5ef'; g.fillRect(0, 0, EW, EH);
  const small = mk(48, 36), sg = small.getContext('2d'), id = sg.createImageData(48, 36);
  for (let i = 0; i < 48 * 36; i++) { const v = 200 + Math.random() * 55; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
  sg.putImageData(id, 0, 0);
  g.globalAlpha = 0.18; g.globalCompositeOperation = 'multiply'; g.drawImage(small, 0, 0, EW, EH);
  g.globalAlpha = 0.16; g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(NOISE, 'repeat'); g.fillRect(0, 0, EW, EH);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.strokeStyle = 'rgba(150,140,120,0.35)'; g.lineWidth = 1.5; g.strokeRect(0.75, 0.75, EW - 1.5, EH - 1.5);
  return c;
}
function makeCoat() {
  const c = mk(EW, EH), g = c.getContext('2d'); g.setTransform(ER, 0, 0, ER, 0, 0);
  const m = 22, rows = 7, rh = (PH - 2 * m) / rows;
  g.fillStyle = '#000';
  for (let i = 0; i < rows; i++) {
    const y = m + i * rh - 3, x0 = m + rand(-8, 10), x1 = PW - m + rand(-10, 8);
    g.globalAlpha = 1; g.fillRect(x0 + 12, y, x1 - x0 - 24, rh + 6);
    for (let k = 0; k < rh + 6; k += 1.1) {
      const yy = y + k, l0 = rand(0, 26) * (0.5 + 0.5 * Math.sin(k * 0.3 + i)), l1 = rand(0, 26) * (0.5 + 0.5 * Math.cos(k * 0.25 + i));
      g.globalAlpha = rand(0.55, 1); g.fillRect(x0 + 12 - l0, yy, l0 + 2, 1.15); g.fillRect(x1 - 14, yy, l1 + 2, 1.15);
    }
  }
  g.globalAlpha = 1;
  for (let x = m; x < PW - m; x += 1.5) { g.fillRect(x, m - 3 - rand(0, 4), 1.6, 5); g.fillRect(x, PH - m - 2, 1.6, rand(0, 5)); }
  g.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 46; k++) { g.globalAlpha = rand(0.03, 0.1); g.fillRect(rand(m, PW - m - 120), rand(m, PH - m), rand(60, 260), rand(0.8, 3.5)); }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  return c;
}
function makeCoatCol(mask) {
  const c = mk(EW, EH), g = c.getContext('2d');
  g.fillStyle = COAT_COLOR; g.fillRect(0, 0, EW, EH);
  g.globalAlpha = 0.22; g.fillStyle = g.createPattern(NOISE, 'repeat'); g.globalCompositeOperation = 'overlay'; g.fillRect(0, 0, EW, EH);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  for (let k = 0; k < 30; k++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(160,170,60,0.12)' : 'rgba(240,235,140,0.14)'; g.fillRect(rand(0, EW - 100), rand(0, EH), rand(80, 400), rand(1, 5)); }
  g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-over';
  return c;
}
function initPaperCanvases() {
  paperBase = makePaperBase();
  expo = mk(EW, EH); eg = expo.getContext('2d');
  tmpC = mk(EW, EH); tg = tmpC.getContext('2d');
  view = mk(EW, EH); vg = view.getContext('2d');
  latentC = mk(EW, EH); devFull = mk(EW, EH);
  wetM = mk(EW, EH); wmg = wetM.getContext('2d');
  freshPaper();
}
function freshPaper() {
  coatMask = makeCoat(); coatCol = makeCoatCol(coatMask);
  eg.setTransform(1, 0, 0, 1, 0, 0); eg.globalCompositeOperation = 'source-over'; eg.globalAlpha = 1; eg.clearRect(0, 0, EW, EH);
  updateView();
}
function updateView() {
  vg.setTransform(1, 0, 0, 1, 0, 0); vg.globalAlpha = 1; vg.globalCompositeOperation = 'source-over';
  vg.clearRect(0, 0, EW, EH); vg.drawImage(coatCol, 0, 0);
  tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 1; tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, EW, EH);
  tg.drawImage(expo, 0, 0); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = EXPO_COLOR; tg.fillRect(0, 0, EW, EH);
  tg.globalCompositeOperation = 'source-over';
  vg.globalCompositeOperation = 'source-atop'; vg.drawImage(tmpC, 0, 0); vg.globalCompositeOperation = 'source-over';
}
function maskTo(g, o, alpha, ox, oy) {
  const t = o.t, s = o.s, c = Math.cos(o.rot) * s, sn = Math.sin(o.rot) * s;
  const px = (o.x + ox - L.paper.x) * ER, py = (o.y + oy - L.paper.y) * ER;
  g.globalAlpha = alpha; g.setTransform(c, sn, -sn, c, px, py);
  g.drawImage(t.mask, -t.mask.width / 2, -t.mask.height / 2);
}
function overPaper(o) { const p = L.paper, r = o.t.hit * o.s; return o.x > p.x - r && o.x < p.x + PW + r && o.y > p.y - r && o.y < p.y + PH + r; }
function exposeTick() {
  const k1 = 0.022 * (G.sunBoost > 0 ? 2 : 1), k2 = 0.034;
  tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 1; tg.globalCompositeOperation = 'source-over';
  tg.clearRect(0, 0, EW, EH); tg.globalAlpha = k1; tg.fillStyle = '#ffffff'; tg.fillRect(0, 0, EW, EH);
  tg.globalCompositeOperation = 'destination-out';
  const casters = [];
  for (const o of objs) {
    if (o.state === 'gone' || o.state === 'basket') continue;
    if (!overPaper(o)) continue;
    casters.push(o);
    const lift = o.lift;
    maskTo(tg, o, 1 - 0.45 * lift, 6 * lift, 12 * lift);
  }
  tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 1; tg.globalCompositeOperation = 'source-over';
  eg.setTransform(1, 0, 0, 1, 0, 0); eg.globalAlpha = 1; eg.globalCompositeOperation = 'source-over'; eg.drawImage(tmpC, 0, 0);
  eg.globalCompositeOperation = 'destination-out';
  for (const o of casters) if (o.lift < 0.3) maskTo(eg, o, k2, 0, 0);
  eg.setTransform(1, 0, 0, 1, 0, 0); eg.globalAlpha = 1; eg.globalCompositeOperation = 'source-over';
  updateView();
}
function buildDeveloped() {
  // latent snapshot
  const lg = latentC.getContext('2d'); lg.clearRect(0, 0, EW, EH); lg.drawImage(view, 0, 0);
  // developed
  const dg = devFull.getContext('2d');
  dg.globalCompositeOperation = 'source-over'; dg.globalAlpha = 1; dg.clearRect(0, 0, EW, EH);
  dg.fillStyle = 'rgba(226,236,248,0.3)'; dg.fillRect(0, 0, EW, EH);
  // blue layer: textured prussian blue, masked by the exposure
  tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 1; tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, EW, EH);
  tg.fillStyle = PRUSSIAN; tg.fillRect(0, 0, EW, EH);
  tg.globalAlpha = 0.22; tg.fillStyle = tg.createPattern(NOISE, 'repeat'); tg.globalCompositeOperation = 'overlay'; tg.fillRect(0, 0, EW, EH);
  tg.globalAlpha = 1; tg.globalCompositeOperation = 'destination-in'; tg.drawImage(expo, 0, 0);
  tg.globalCompositeOperation = 'source-over';
  dg.drawImage(tmpC, 0, 0);
  dg.globalAlpha = 0.5; dg.drawImage(tmpC, 0, 0); dg.globalAlpha = 1;
  dg.globalCompositeOperation = 'destination-in'; dg.drawImage(coatMask, 0, 0);
  dg.globalCompositeOperation = 'source-over';
  wmg.setTransform(1, 0, 0, 1, 0, 0); wmg.globalAlpha = 1; wmg.globalCompositeOperation = 'source-over'; wmg.clearRect(0, 0, EW, EH);
}
function renderWashView() {
  vg.setTransform(1, 0, 0, 1, 0, 0); vg.globalAlpha = 1;
  vg.globalCompositeOperation = 'source-over'; vg.clearRect(0, 0, EW, EH); vg.drawImage(latentC, 0, 0);
  vg.globalCompositeOperation = 'destination-out'; vg.drawImage(wetM, 0, 0);
  tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 1; tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, EW, EH);
  tg.drawImage(devFull, 0, 0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(wetM, 0, 0); tg.globalCompositeOperation = 'source-over';
  vg.globalCompositeOperation = 'source-over'; vg.drawImage(tmpC, 0, 0);
}
function paintWet(x, y, r, a) { // paper-local design units
  wmg.globalAlpha = a; wmg.drawImage(SPR.brush, (x - r) * ER, (y - r) * ER, r * 2 * ER, r * 2 * ER); wmg.globalAlpha = 1;
}
function makePrint() {
  const pr = 0.82, c = mk(PW * pr, PH * pr), g = c.getContext('2d');
  g.drawImage(paperBase, 0, 0, c.width, c.height); g.drawImage(devFull, 0, 0, c.width, c.height);
  return c;
}

// ============================================================ layers (static backgrounds)
let LSKY, LFAR, LNEAR, WETV, wvg;
function makeLayer(x, y, w, h, res) {
  const r = res || K, c = mk(w * r, h * r), g = c.getContext('2d');
  g.setTransform(r, 0, 0, r, -x * r, -y * r); g.lineCap = 'round'; g.lineJoin = 'round';
  return { c, g, x, y, w, h, r };
}
function blit(Ly) { ctx.drawImage(Ly.c, Ly.x, Ly.y, Ly.c.width / Ly.r, Ly.c.height / Ly.r); }

function drawSkyLayer(g) {
  const gr = g.createLinearGradient(0, 0, 0, 620);
  gr.addColorStop(0, '#3e8fdc'); gr.addColorStop(0.45, '#74b7ea'); gr.addColorStop(0.85, '#b8dbf3'); gr.addColorStop(1, '#d6ebf8');
  g.fillStyle = gr; g.fillRect(0, 0, W, 640);
  const s = L.sun;
  let rg = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, 460);
  rg.addColorStop(0, 'rgba(255,253,238,0.95)'); rg.addColorStop(0.08, 'rgba(255,251,228,0.8)'); rg.addColorStop(0.25, 'rgba(255,247,218,0.34)'); rg.addColorStop(0.6, 'rgba(255,243,215,0.07)'); rg.addColorStop(1, 'rgba(255,243,215,0)');
  g.fillStyle = rg; g.fillRect(0, 0, W, 640);
  rg = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, 44);
  rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.75, '#fffbe8'); rg.addColorStop(1, 'rgba(255,250,225,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(s.x, s.y, 44, 0, TAU); g.fill();
}

function drawFarLayer(g) {
  seed = 4242;
  // far mountains
  g.beginPath(); g.moveTo(-10, 610);
  for (let x = -10; x <= W + 10; x += 6) g.lineTo(x, 470 + 16 * Math.sin(x * 0.0045 + 0.8) + 9 * Math.sin(x * 0.013 + 2) + 4 * Math.sin(x * 0.037));
  g.lineTo(W + 10, 610); g.closePath();
  let gr = g.createLinearGradient(0, 450, 0, 560); gr.addColorStop(0, '#a3bcd4'); gr.addColorStop(1, '#c4d6e3'); g.fillStyle = gr; g.fill();
  g.beginPath(); g.moveTo(-10, 610);
  for (let x = -10; x <= W + 10; x += 6) g.lineTo(x, 518 + 10 * Math.sin(x * 0.006 + 3) + 6 * Math.sin(x * 0.019 + 1));
  g.lineTo(W + 10, 610); g.closePath();
  gr = g.createLinearGradient(0, 505, 0, 580); gr.addColorStop(0, '#93b3a4'); gr.addColorStop(1, '#b4cbc0'); g.fillStyle = gr; g.fill();
  // town
  bldg(g, 26, 462, 196, 150, '#ebe4d7'); bldg(g, W - 300, 482, 176, 130, '#e6dfd3'); bldg(g, CX + 40, 500, 120, 110, '#efe9de');
  let x = -30;
  while (x < W + 30) {
    if (srand(0, 1) < 0.36) { tree(g, x + srand(14, 30), 604, srand(15, 26)); x += srand(26, 50); }
    else { const w = srand(64, 104), h = srand(30, 46); house(g, x, 604, w, h); x += w + srand(4, 14); }
  }
  for (let i = 0; i < 7; i++) tree(g, srand(0, W), 610, srand(18, 30));
  // utility pole & wires
  const ux = CX + 150;
  g.fillStyle = '#8d9091'; g.fillRect(ux - 3, 474, 6, 140); g.fillRect(ux - 22, 484, 44, 4);
  g.strokeStyle = 'rgba(60,62,66,0.5)'; g.lineWidth = 1;
  for (const [a, b] of [[-18, 494], [0, 489], [18, 497]]) {
    g.beginPath(); g.moveTo(-10, b + 6); g.quadraticCurveTo((ux + a) / 2, b + 22, ux + a, 486); g.quadraticCurveTo((ux + a + W) / 2, b + 22, W + 10, b + 2); g.stroke();
  }
  // haze
  gr = g.createLinearGradient(0, 440, 0, 610); gr.addColorStop(0, 'rgba(214,232,246,0.45)'); gr.addColorStop(1, 'rgba(214,232,246,0.08)');
  g.fillStyle = gr; g.fillRect(0, 380, W, 240);
  // railing
  const top = L.railTop;
  for (let bx = 6; bx < W; bx += 26) {
    const lg = g.createLinearGradient(bx, 0, bx + 7, 0); lg.addColorStop(0, '#f3f6f8'); lg.addColorStop(0.45, '#c1c9d0'); lg.addColorStop(1, '#8a949d');
    g.fillStyle = lg; g.fillRect(bx, top + 16, 7, 588 - top - 16);
  }
  gr = g.createLinearGradient(0, 586, 0, 598); gr.addColorStop(0, '#d5dbe0'); gr.addColorStop(1, '#8b949c'); g.fillStyle = gr; g.fillRect(-10, 586, W + 20, 11);
  gr = g.createLinearGradient(0, top - 5, 0, top + 18);
  gr.addColorStop(0, '#fdfeff'); gr.addColorStop(0.3, '#e0e6eb'); gr.addColorStop(0.7, '#aab4bd'); gr.addColorStop(1, '#7d8892');
  g.fillStyle = gr; rrect(g, -12, top - 5, W + 24, 23, 9); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(-10, top - 2, W + 20, 2);
  // curb
  gr = g.createLinearGradient(0, 596, 0, L.floorY); gr.addColorStop(0, '#e9e5de'); gr.addColorStop(1, '#cbc6bd'); g.fillStyle = gr; g.fillRect(-10, 596, W + 20, L.floorY - 596);
  texture(g, null, 0.2, 'overlay', 0, 596, W, 20);
  // floor
  gr = g.createLinearGradient(0, L.floorY, 0, H); gr.addColorStop(0, '#d6d2ca'); gr.addColorStop(1, '#c4bfb6');
  g.fillStyle = gr; g.fillRect(-10, L.floorY, W + 20, H - L.floorY + 10);
  texture(g, null, 0.22, 'overlay', 0, L.floorY, W, H - L.floorY);
  g.fillStyle = 'rgba(255,248,230,0.12)'; g.beginPath(); g.ellipse(W * 0.3, 820, W * 0.6, 240, 0, 0, TAU); g.fill();
  // gutter
  g.fillStyle = '#b1aba1'; g.fillRect(-10, L.floorY, W + 20, 16);
  g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(-10, L.floorY, W + 20, 3);
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(-10, L.floorY + 15, W + 20, 2);
  const dx = CX - 330;
  g.fillStyle = '#6f6a62'; rrect(g, dx, L.floorY + 2, 40, 12, 3); g.fill();
  g.fillStyle = '#4a4640'; for (let i = 0; i < 6; i++) g.fillRect(dx + 4 + i * 6, L.floorY + 4, 3, 8);
  // railing shadows on floor (sun beyond the railing)
  g.fillStyle = 'rgba(70,65,60,0.07)';
  for (let bx = 6; bx < W; bx += 26) { g.beginPath(); g.moveTo(bx, L.floorY + 16); g.lineTo(bx + 7, L.floorY + 16); g.lineTo(bx + 19, L.floorY + 40); g.lineTo(bx + 12, L.floorY + 40); g.closePath(); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,0.18)'; for (const y of [760, 900]) g.fillRect(-10, y, W + 20, 1.2);
  g.fillStyle = 'rgba(0,0,0,0.05)'; for (const y of [761, 901]) g.fillRect(-10, y, W + 20, 1.2);
  // pots
  pot(g, L.tomato.x, L.tomato.y, 82, 62, 54, '#cf7445', '#97461f');
  pot(g, L.sunflower.x, L.sunflower.y, 96, 74, 62, '#d07a4a', '#984822');
}
function bldg(g, x, top, w, h, col) {
  g.fillStyle = col; g.fillRect(x, top, w, h);
  g.fillStyle = 'rgba(110,100,90,0.16)'; g.fillRect(x + w * 0.8, top, w * 0.2, h);
  for (let y = top + 14; y < top + h; y += 19) {
    g.fillStyle = 'rgba(120,138,156,0.45)'; for (let xx = x + 8; xx < x + w * 0.8 - 10; xx += 22) g.fillRect(xx, y - 10, 14, 9);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x + 3, y, w * 0.8, 3);
  }
  g.fillStyle = 'rgba(90,90,90,0.25)'; g.fillRect(x - 2, top - 3, w + 4, 4);
}
function house(g, x, base, w, h) {
  const walls = ['#f4efe6', '#ece5d8', '#f7f3ec', '#e2d9c9', '#efe8df', '#e9e0d0'];
  const roofs = ['#5a6470', '#6b4f42', '#46607e', '#7b7f84', '#8a5a44', '#4f5a52'];
  const wc = walls[Math.floor(srand(0, walls.length))], rc = roofs[Math.floor(srand(0, roofs.length))], top = base - h;
  g.fillStyle = wc; g.fillRect(x, top, w, h);
  g.fillStyle = 'rgba(90,80,70,0.15)'; g.fillRect(x + w * 0.65, top, w * 0.35, h);
  const nwin = Math.floor(w / 32);
  for (let i = 0; i < nwin; i++) { const wx = x + 9 + i * 30, wy = top + 9; g.fillStyle = '#a4b9ca'; g.fillRect(wx, wy, 14, 11); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(wx, wy, 14, 2); }
  const rh = srand(12, 22);
  g.save();
  g.beginPath(); g.moveTo(x - 6, top + 2); g.lineTo(x + w + 6, top + 2); g.lineTo(x + w - 9, top - rh); g.lineTo(x + 9, top - rh); g.closePath();
  g.fillStyle = rc; g.fill(); g.clip();
  g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(x, top - rh, w, 3);
  g.strokeStyle = 'rgba(0,0,0,0.13)'; g.lineWidth = 0.8;
  for (let ty = top - rh + 6; ty < top + 2; ty += 4) { g.beginPath(); g.moveTo(x - 6, ty); g.lineTo(x + w + 6, ty); g.stroke(); }
  g.restore();
}
function tree(g, x, base, r) {
  g.fillStyle = '#6d5a44'; g.fillRect(x - 2, base - r * 1.2, 4, r * 1.2);
  const cy = base - r * 1.5;
  const blobs = [[0, 0, 1], [-0.7, 0.3, 0.75], [0.7, 0.25, 0.8], [0.1, -0.55, 0.75], [-0.35, -0.35, 0.6]];
  for (const [bx, by, br] of blobs) { g.fillStyle = '#4a8540'; g.beginPath(); g.arc(x + bx * r, cy + by * r, br * r, 0, TAU); g.fill(); }
  for (const [bx, by, br] of blobs) { g.fillStyle = 'rgba(140,195,100,0.45)'; g.beginPath(); g.arc(x + bx * r - br * r * 0.25, cy + by * r - br * r * 0.3, br * r * 0.55, 0, TAU); g.fill(); }
  g.fillStyle = 'rgba(30,70,30,0.25)'; g.beginPath(); g.ellipse(x + r * 0.2, cy + r * 0.6, r * 0.9, r * 0.35, 0, 0, TAU); g.fill();
}
function pot(g, x, top, tw, bw, h, c1, c2) {
  g.fillStyle = 'rgba(60,50,40,0.2)'; g.beginPath(); g.ellipse(x + 10, top + h + 2, bw * 0.7, 7, 0, 0, TAU); g.fill();
  const lg = g.createLinearGradient(x - tw / 2, 0, x + tw / 2, 0); lg.addColorStop(0, c1); lg.addColorStop(0.35, '#e8956a'); lg.addColorStop(1, c2);
  g.fillStyle = lg; g.beginPath(); g.moveTo(x - tw / 2 + 4, top + 10); g.lineTo(x + tw / 2 - 4, top + 10); g.lineTo(x + bw / 2, top + h); g.lineTo(x - bw / 2, top + h); g.closePath(); g.fill();
  g.fillStyle = lg; rrect(g, x - tw / 2, top, tw, 13, 3); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(x - tw / 2 + 4, top + 13, tw - 8, 3);
  g.fillStyle = '#4a3424'; g.beginPath(); g.ellipse(x, top + 2, tw / 2 - 4, 4, 0, 0, TAU); g.fill();
  texture(g, null, 0.15, 'overlay', x - tw / 2, top, tw, h);
}

function drawNearLayer(g) {
  const b = L.board, k = LNEAR.r;
  // shadows
  g.save();
  g.shadowColor = 'rgba(60,45,25,0.35)'; g.shadowBlur = 16 * k; g.shadowOffsetX = 8 * k; g.shadowOffsetY = 12 * k;
  g.fillStyle = '#cdb38a'; g.fillRect(b.x, b.y, b.w, b.h);
  const bk = L.basket; rrect(g, bk.x, bk.y, bk.w, bk.h, 46); g.fillStyle = '#a8763e'; g.fill();
  g.restore();
  // board (plywood)
  g.fillStyle = '#b89a6a'; g.fillRect(b.x, b.y + b.h - 9, b.w, 9);
  g.fillStyle = '#c4a575'; g.fillRect(b.x + b.w - 5, b.y, 5, b.h);
  const bg = g.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h); bg.addColorStop(0, '#ead3a8'); bg.addColorStop(1, '#d4b88a');
  g.fillStyle = bg; g.fillRect(b.x, b.y, b.w - 5, b.h - 9);
  g.save(); g.beginPath(); g.rect(b.x, b.y, b.w - 5, b.h - 9); g.clip();
  seed = 99;
  for (let i = 0; i < 60; i++) {
    const y0 = b.y + srand(-20, b.h); g.strokeStyle = srand(0, 1) < 0.5 ? 'rgba(160,120,70,0.18)' : 'rgba(255,240,210,0.25)'; g.lineWidth = srand(0.6, 2.2);
    g.beginPath(); g.moveTo(b.x - 10, y0);
    for (let xx = b.x; xx <= b.x + b.w + 10; xx += 20) g.lineTo(xx, y0 + Math.sin(xx * 0.01 + i) * 4 + Math.sin(xx * 0.043 + i * 2) * 1.5);
    g.stroke();
  }
  g.fillStyle = 'rgba(140,100,55,0.35)'; g.beginPath(); g.ellipse(b.x + 70, b.y + b.h - 40, 9, 5, 0.2, 0, TAU); g.fill();
  texture(g, null, 0.2, 'overlay', b.x, b.y, b.w, b.h);
  g.restore();
  drawBasket(g);
  drawBox(g);
}
function drawBasket(g) {
  const b = L.basket;
  // inner weave
  g.save(); rrect(g, b.x + 18, b.y + 18, b.w - 36, b.h - 36, 30); g.clip();
  g.fillStyle = '#7d5326'; g.fillRect(b.x, b.y, b.w, b.h);
  const rowH = 11;
  for (let r = 0, y = b.y + 10; y < b.y + b.h; r++, y += rowH) {
    for (let x = b.x - 22 + (r % 2) * 11; x < b.x + b.w + 22; x += 22) {
      const lg = g.createLinearGradient(0, y, 0, y + rowH - 1.5); lg.addColorStop(0, '#d9ad6c'); lg.addColorStop(0.5, '#e8c488'); lg.addColorStop(1, '#a87a40');
      g.fillStyle = lg; rrect(g, x + 1, y + 0.8, 20, rowH - 2, 4.5); g.fill();
    }
  }
  texture(g, null, 0.22, 'overlay', b.x, b.y, b.w, b.h);
  const ig = g.createRadialGradient(b.x + b.w / 2, b.y + b.h / 2, 60, b.x + b.w / 2, b.y + b.h / 2, b.w * 0.62);
  ig.addColorStop(0, 'rgba(0,0,0,0)'); ig.addColorStop(1, 'rgba(60,35,10,0.35)');
  g.fillStyle = ig; g.fillRect(b.x, b.y, b.w, b.h);
  g.restore();
  // rim
  rrect(g, b.x + 9, b.y + 9, b.w - 18, b.h - 18, 38);
  g.lineWidth = 20; g.strokeStyle = '#a97a40'; g.stroke();
  g.setLineDash([6, 4]); g.lineWidth = 16; g.strokeStyle = '#ddb072'; g.stroke();
  g.setLineDash([3, 7]); g.lineDashOffset = 2; g.lineWidth = 12; g.strokeStyle = '#f0cf95'; g.stroke();
  g.setLineDash([]); g.lineDashOffset = 0;
  g.lineWidth = 1.5; g.strokeStyle = 'rgba(80,50,20,0.6)';
  rrect(g, b.x, b.y, b.w, b.h, 46); g.stroke();
  rrect(g, b.x + 19, b.y + 19, b.w - 38, b.h - 38, 29); g.stroke();
}
function drawBox(g) {
  const bx = L.box, k = LNEAR.r;
  g.save(); g.translate(bx.x, bx.y); g.rotate(bx.rot);
  g.save(); g.shadowColor = 'rgba(50,35,20,0.35)'; g.shadowBlur = 14 * k; g.shadowOffsetX = 8 * k; g.shadowOffsetY = 12 * k;
  g.fillStyle = '#b48852'; rrect(g, -250, -180, 500, 360, 5); g.fill(); g.restore();
  const lg = g.createLinearGradient(-250, -180, 250, 180); lg.addColorStop(0, '#d6ae78'); lg.addColorStop(1, '#a87c46');
  g.fillStyle = lg; rrect(g, -250, -180, 500, 360, 5); g.fill();
  texture(g, null, 0.3, 'overlay', -250, -180, 500, 360);
  g.strokeStyle = 'rgba(120,85,40,0.5)'; g.lineWidth = 1; g.strokeRect(-243, -173, 486, 346);
  // inner well
  g.fillStyle = '#8c6436'; g.fillRect(-236, -166, 472, 332);
  const ig = g.createLinearGradient(0, -166, 0, -130); ig.addColorStop(0, 'rgba(50,30,10,0.5)'); ig.addColorStop(1, 'rgba(50,30,10,0)');
  // stack of sheets
  for (let i = 4; i >= 1; i--) { g.fillStyle = i % 2 ? '#e7e3d8' : '#f5f2ea'; g.fillRect(-224 + i * 1.2, -160 + i * 1.4, PW, PH); }
  g.drawImage(paperBase, -224, -160, PW, PH);
  g.drawImage(makeCoatCol(makeCoat()), -224, -160, PW, PH);
  g.fillStyle = ig; g.fillRect(-236, -166, 472, 40);
  // black light-proof paper folded over the right part
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 8 * k; g.shadowOffsetX = -4 * k;
  g.fillStyle = '#202227';
  g.beginPath(); g.moveTo(-34, -168); g.quadraticCurveTo(-52, 0, -40, 168); g.lineTo(240, 168); g.lineTo(240, -168); g.closePath(); g.fill();
  g.restore();
  const bg = g.createLinearGradient(-50, 0, 120, 0); bg.addColorStop(0, 'rgba(255,255,255,0.22)'); bg.addColorStop(0.25, 'rgba(255,255,255,0.04)'); bg.addColorStop(1, 'rgba(255,255,255,0.1)');
  g.fillStyle = bg; g.beginPath(); g.moveTo(-34, -168); g.quadraticCurveTo(-52, 0, -40, 168); g.lineTo(240, 168); g.lineTo(240, -168); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-34, -168); g.quadraticCurveTo(-52, 0, -40, 168); g.stroke();
  g.restore();
}

function buildLayers() {
  LSKY = makeLayer(0, 0, W, 640); drawSkyLayer(LSKY.g);
  { const g = LSKY.g, sp = SPR.rays; g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.24; g.translate(L.sun.x, L.sun.y); g.scale(0.9, 0.9); g.drawImage(sp.c, -sp.ax, -sp.ay, sp.w, sp.h); g.restore(); }
  LFAR = makeLayer(0, 380, W, H - 380); drawFarLayer(LFAR.g);
  LNEAR = makeLayer(0, 630, W, H - 630); drawNearLayer(LNEAR.g);
  WETV = makeLayer(0, 600, W, H - 600, 0.5); wvg = WETV.g;
}

// ============================================================ world state
const G = { T: 0, state: 'expose', st: 0, expT: 0, expDur: 40, cycle: 0, idle: 0, sinceVisitor: 0, demo: false,
  sunBoost: 0, sunPulse: 0, hintCD: 5, canHintCD: 0, boardWet: 0, expAcc: 0, clearDur: 1, firstTap: true };
const objs = [], prints = [], drops = [], parts = [], wets = [], waters = [], streaks = [];
const slots = [[], [], []];
const FILL_ORDER = [];
for (const row of [0, 1, 2]) for (const i of [2, 3, 1, 4, 0, 5]) FILL_ORDER.push([row, i]);
let zc = 1, flight = null, slide = null, pile = [], pileFly = [];
const wind = { v: 0.4, gust: 0, gustT: 0, gustD: 0, gustA: 0, next: 7, ropeBob: 0 };
const can = { x: 0, y: 0, rot: 0, wig: 0, wigT: 0 };
const furin = { a: 0, va: 0, b: 0, vb: 0, cd: 0 };
const plants = [{ a: 0, v: 0, ph: 0 }, { a: 0, v: 0, ph: 1.7 }];
const sparrow = { state: 'away', t: 0, next: 18, x: 0, y: 0, dir: 1, pose: 0, act: 0, actT: 0, x0: 0, y0: 0, x1: 0, y1: 0, hopFrom: 0, hopTo: 0, stay: 0, flap: 0 };
const bfly = { on: false, next: 62, x: 0, y: 0, vx: 0, ph: 0, t: 0, fast: 0 };
const clouds = [];
const wash = { u: 0, P: [0, 0], ripT: 0, dropAcc: 0, runAcc: 0, path: [[70, 58], [380, 62], [374, 166], [64, 170], [70, 272], [380, 270]] };

const BASKET = [
  { type: 'maple', fx: 0.18, fy: 0.2, r: -0.3 },
  { type: 'lace', fx: 0.52, fy: 0.19, r: 0.2 },
  { type: 'ginkgo', fx: 0.85, fy: 0.21, r: 0.4 },
  { type: 'fern', fx: 0.15, fy: 0.62, r: -0.45 },
  { type: 'ribbon', fx: 0.5, fy: 0.52, r: 0.1 },
  { type: 'daisy', fx: 0.85, fy: 0.56, r: -0.2 },
  { type: 'key', fx: 0.4, fy: 0.86, r: -0.12 },
  { type: 'feather', fx: 0.76, fy: 0.86, r: 1.4 },
];
function homePos(i) { const b = L.basket, h = BASKET[i]; return { x: b.x + 34 + h.fx * (b.w - 68), y: b.y + 34 + h.fy * (b.h - 68), r: h.r }; }
function newObj(type, x, y, rot, s, state) {
  const o = { type, t: OT[type], x, y, rot, s, state, home: -1, z: zc++, visitor: false, lift: 0, hop: 0, anim: null, drag: null };
  objs.push(o); return o;
}

// ============================================================ audio (WebAudio, gentle)
const AU = { c: null, m: null, nb: null, wind: null, pour: null, ready: false, lastPlip: 0, lastPop: 0, upd: 0 };
function audioUnlock() {
  try {
    if (!AU.c) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      AU.c = new AC();
      const c = AU.c;
      AU.m = c.createGain(); AU.m.gain.value = 0.7;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
      AU.m.connect(comp); comp.connect(c.destination);
      const len = (c.sampleRate * 2) | 0, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      AU.nb = b;
    }
    const c = AU.c;
    if (c.state !== 'running') c.resume();
    const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0);
    if (!AU.ready) { AU.ready = true; startAmbient(); }
  } catch (e) { /* audio unavailable */ }
}
function startAmbient() {
  const c = AU.c;
  const loop = () => { const s = c.createBufferSource(); s.buffer = AU.nb; s.loop = true; return s; };
  const s1 = loop(), f1 = c.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.value = 380; f1.Q.value = 0.4;
  AU.wind = c.createGain(); AU.wind.gain.value = 0; s1.connect(f1); f1.connect(AU.wind); AU.wind.connect(AU.m); s1.start(0);
  const s2 = loop(), f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1600; f2.Q.value = 0.6;
  const f3 = c.createBiquadFilter(); f3.type = 'highpass'; f3.frequency.value = 450;
  AU.pour = c.createGain(); AU.pour.gain.value = 0; s2.connect(f2); f2.connect(f3); f3.connect(AU.pour); AU.pour.connect(AU.m); s2.start(0, 0.7);
}
function tone(f, dur, o) {
  if (!AU.ready) return; o = o || {};
  const c = AU.c, t = c.currentTime + (o.delay || 0), vol = o.vol || 0.08, att = o.att || 0.005;
  const osc = c.createOscillator(); osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(f, t); if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(AU.m); osc.start(t); osc.stop(t + dur + 0.05);
}
function noiseHit(dur, o) {
  if (!AU.ready) return; o = o || {};
  const c = AU.c, t = c.currentTime + (o.delay || 0), vol = o.vol || 0.06, att = o.att || 0.005;
  const s = c.createBufferSource(); s.buffer = AU.nb;
  const f = c.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.freq || 1000, t); f.Q.value = o.q || 0.8;
  if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(AU.m); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function bell(f, vol, dur, delay) {
  for (const [m, a] of [[1, 1], [2.01, 0.32], [2.76, 0.2], [5.4, 0.07]]) tone(f * m, dur * (m > 2 ? 0.45 : 1), { vol: vol * a, att: 0.004, delay: delay || 0 });
}
const SND = {
  pick() { tone(520, 0.13, { f2: 860, vol: 0.07 }); },
  drop() { noiseHit(0.09, { freq: 900, q: 0.7, vol: 0.07 }); tone(330, 0.16, { type: 'triangle', vol: 0.045 }); },
  spin() { tone(640, 0.12, { f2: 980, vol: 0.05 }); },
  home() { if (G.T - AU.lastPop < 0.08) return; AU.lastPop = G.T; tone(760, 0.1, { f2: 520, vol: 0.035 }); },
  leaf() { noiseHit(0.7, { freq: 700, q: 0.5, vol: 0.035, att: 0.25 }); },
  furin(s) { const f = rand(2350, 2650); bell(f, 0.04 * s, 2.6); bell(f * 1.06, 0.022 * s, 2.0, 0.17); },
  ding() { bell(1568, 0.035, 1.2); },
  plip() { if (G.T - AU.lastPlip < 0.12) return; AU.lastPlip = G.T; tone(rand(950, 1500), 0.06, { f2: 420, vol: 0.018 }); },
  reveal() { [1047, 1319, 1568, 2093, 2637].forEach((f, i) => bell(f, 0.05, 1.4, i * 0.14)); tone(523, 1.8, { vol: 0.03, att: 0.35 }); tone(784, 1.8, { vol: 0.02, att: 0.4 }); },
  clip() { noiseHit(0.035, { freq: 3200, q: 1.2, vol: 0.1, type: 'highpass' }); tone(1900, 0.04, { type: 'square', vol: 0.012 }); },
  slide() { noiseHit(0.55, { freq: 1300, q: 0.5, vol: 0.045, att: 0.18, f2: 700 }); },
  chirp() { tone(4300, 0.07, { f2: 3200, vol: 0.022 }); tone(4700, 0.06, { f2: 3500, vol: 0.02, delay: 0.13 }); },
  sun() { [1760, 2217, 2637, 3520].forEach((f, i) => tone(f, 0.5, { vol: 0.022, delay: i * 0.07, att: 0.02 })); },
  flap() { noiseHit(0.18, { freq: 1500, q: 0.6, vol: 0.05, att: 0.02 }); bell(1320, 0.025, 0.6); },
  canNo() { noiseHit(0.2, { freq: 500, q: 1, vol: 0.05, type: 'lowpass' }); tone(420, 0.12, { f2: 520, type: 'triangle', vol: 0.04 }); },
  rustle() { noiseHit(0.35, { freq: 2600, q: 0.5, vol: 0.035, att: 0.05 }); },
  bfly() { tone(1500, 0.18, { f2: 2300, vol: 0.022 }); },
};

// ============================================================ setup / resize
function resize() {
  SW = window.innerWidth; SH = window.innerHeight; DPR = Math.min(window.devicePixelRatio || 1, 2);
  S = Math.min(SW / 1366, SH / 1024); W = SW / S; H = SH / S; K = S * DPR;
  cvs.width = Math.round(SW * DPR); cvs.height = Math.round(SH * DPR); cvs.style.width = SW + 'px'; cvs.style.height = SH + 'px';
  const newSK = clamp(K * 1.05, 1, 2.4);
  const rebuildSprites = !OT.maple.img || Math.abs(newSK - SK) > 0.15;
  SK = newSK;
  layout();
  if (rebuildSprites) buildSprites();
  buildLayers();
  buildGradients();
  for (const o of objs) if (o.state === 'basket' && o.home >= 0) { const hp = homePos(o.home); o.x = hp.x; o.y = hp.y; }
  if (!can.x || can.mode === 'home') { can.x = L.canHome.x; can.y = L.canHome.y; }
}
function init() {
  initPaperCanvases();
  resize();
  BASKET.forEach((h, i) => { const hp = homePos(i); const o = newObj(h.type, hp.x, hp.y, hp.r, BS, 'basket'); o.home = i; o.z = 0; });
  for (let i = 0; i < 4; i++) clouds.push({ i, x: rand(-100, W), y: [190, 250, 330, 160][i], v: rand(5, 9) });
  clouds[0].x = CX - 120; clouds[1].x = CX + 300; clouds[2].x = 40; clouds[3].x = W - 200;
  can.x = L.canHome.x; can.y = L.canHome.y; can.mode = 'home';
  sparrow.next = 16;
}

// ============================================================ helpers
function paperCount() { let n = 0; for (const o of objs) if (o.state === 'paper' || (o.anim && o.anim.then === 'paper')) n++; return n; }
function visitorsOnPaper() { let n = 0; for (const o of objs) if (o.visitor && o.state !== 'gone') n++; return n; }
function anyDrag() { for (const o of objs) if (o.state === 'drag') return true; return false; }
function freeSpot() {
  const p = L.paper; let best = null, bd = -1;
  for (let i = 0; i < 28; i++) {
    const x = p.x + rand(70, PW - 70), y = p.y + rand(60, PH - 60); let md = 1e9;
    for (const o of objs) if (o.state === 'paper' || (o.anim && o.anim.then === 'paper')) { const tx = o.anim ? o.anim.x1 : o.x, ty = o.anim ? o.anim.y1 : o.y; md = Math.min(md, Math.hypot(tx - x, ty - y)); }
    if (md > bd) { bd = md; best = { x, y }; }
  }
  return best;
}
function flyTo(o, x1, y1, r1, s1, d, arc, then, delay) {
  o.anim = { kind: 'fly', t: -(delay || 0), d, x0: o.x, y0: o.y, r0: o.rot, s0: o.s, x1, y1, r1, s1, arc, then, started: false };
  o.state = 'fly'; o.drag = null;
}
function flyHome(o, delay) {
  if (o.visitor) { blowAway(o, delay); return; }
  const hp = homePos(o.home); flyTo(o, hp.x, hp.y, hp.r, BS, 0.75, 70, 'basket', delay);
}
function blowAway(o, delay) {
  o.anim = { kind: 'flutter', t: -(delay || 0), d: 2.6, x0: o.x, y0: o.y, x1: W + 140, y1: rand(150, 330), cx: o.x + 200, cy: o.y - 360, r0: o.rot, s0: o.s, s1: 0.7, then: 'gone', spin: rand(2, 4), started: false };
  o.state = 'fly'; o.drag = null;
}
function spawnVisitor() {
  const type = pick(['leafG', 'mapleS', 'ginkgo', 'leafG', 'mapleS', 'feather']);
  const target = freeSpot();
  const sx = rand(-80, -40), sy = rand(220, 360);
  const o = newObj(type, sx, sy, rand(0, TAU), 0.5, 'fly');
  o.visitor = true; o.lift = 1;
  o.anim = { kind: 'flutter', t: 0, d: 3.4, x0: sx, y0: sy, x1: target.x, y1: target.y, cx: lerp(sx, target.x, 0.55), cy: Math.min(sy, target.y) - 120, r0: o.rot, s0: 0.5, s1: type === 'leafG' ? 0.9 : (type === 'feather' ? 0.62 : 0.72), r1: rand(-0.8, 0.8), then: 'paper', spin: 0, started: true };
  G.sinceVisitor = 0;
  SND.leaf();
}
function sparkle(x, y, n, spread, size) {
  for (let i = 0; i < n; i++) parts.push({ k: 'star', x: x + rand(-spread, spread), y: y + rand(-spread, spread), t: -i * 0.06, life: rand(0.6, 1.0), s: (size || 1) * rand(0.6, 1.1), rot: rand(0, 1) });
}
function addWet(x, y, R, life, tint, grow) {
  if (wets.length > 140) wets.shift();
  wets.push({ x, y, r: Math.min(3, R), R, life, age: 0, tint: tint || 0, grow: grow || 40, fresh: R > 14 });
}

// ============================================================ state machine
function startClear() {
  G.state = 'clear'; G.st = 0;
  let i = 0;
  const onP = objs.filter(o => o.state === 'paper' || (o.state === 'fly' && o.anim && o.anim.then === 'paper'));
  onP.sort((a, b) => b.z - a.z);
  for (const o of onP) { flyHome(o, 0.15 + i * 0.16); i++; }
  G.clearDur = 0.5 + i * 0.16 + 0.8;
  SND.ding();
}
function startWash() {
  G.state = 'wash'; G.st = 0;
  buildDeveloped();
  wash.u = 0; wash.dropAcc = 0; wash.runAcc = 0; wash.ripT = 0;
  can.mode = 'wash'; can.tx = can.x; can.ty = can.y; can.trot = can.rot;
}
function washPoint(u) {
  const P = wash.path; let total = 0; const seg = [];
  for (let i = 0; i < P.length - 1; i++) { const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); seg.push(l); total += l; }
  let d = clamp(u, 0, 1) * total;
  for (let i = 0; i < seg.length; i++) { if (d <= seg[i]) { const t = d / seg[i]; return [lerp(P[i][0], P[i + 1][0], t), lerp(P[i][1], P[i + 1][1], t)]; } d -= seg[i]; }
  return P[P.length - 1].slice();
}
function roseWorld() {
  const c = Math.cos(can.rot), s = Math.sin(can.rot), rx = -104, ry = -42;
  return [can.x + rx * c - ry * s, can.y + rx * s + ry * c];
}
function startReveal() {
  G.state = 'reveal'; G.st = 0;
  G.printC = makePrint();
  SND.reveal();
  const p = L.paper;
  for (let i = 0; i < 16; i++) parts.push({ k: 'star', x: p.x + rand(30, PW - 30), y: p.y + rand(30, PH - 30), t: -i * 0.09, life: rand(0.7, 1.1), s: rand(0.7, 1.3), rot: rand(0, 1) });
}
function nextSlot() {
  for (const [row, i] of FILL_ORDER) if (!slots[row][i]) return [row, i];
  return null;
}
function startHang() {
  G.state = 'hang'; G.st = 0;
  let sl = nextSlot();
  if (!sl) {
    const old = prints.shift(); slots[old.row][old.idx] = null;
    const sp = slotPos(old.row, old.idx);
    pileFly.push({ c: old.c, t: 0, d: 1.2, x0: sp.x, y0: sp.y + sp.h / 2, w0: sp.w, x1: L.pile.x, y1: L.pile.y, w1: 120, rot: rand(-0.2, 0.2) });
    sl = [old.row, old.idx];
  }
  const p = L.paper;
  flight = { t: 0, d: 2.1, c: G.printC, row: sl[0], idx: sl[1], x0: p.x + PW / 2, y0: p.y + PH / 2, dripT: 0.1 };
  slots[sl[0]][sl[1]] = 'reserved';
  G.boardWet = 1;
  noiseHit(0.3, { freq: 1100, q: 0.5, vol: 0.05, att: 0.05 });
}
function startNewPaper() {
  G.state = 'newpaper'; G.st = 0;
  freshPaper();
  slide = { t: 0, d: 1.35 };
  SND.slide();
}

function update(dt) {
  G.T += dt; G.st += dt; G.idle += dt; G.sinceVisitor += dt;
  if (G.sunBoost > 0) G.sunBoost -= dt;
  if (G.sunPulse > 0) G.sunPulse = Math.max(0, G.sunPulse - dt);
  G.boardWet = Math.max(0, G.boardWet - dt / 16);
  updateWind(dt);

  switch (G.state) {
    case 'expose': {
      G.expT += dt;
      G.expAcc += dt;
      let n = 0;
      while (G.expAcc >= 0.1 && n < 3) { G.expAcc -= 0.1; exposeTick(); n++; }
      if (G.expAcc > 0.3) G.expAcc = 0;
      if (!G.demo && G.T > 2.4) { G.demo = true; spawnVisitor(); }
      else if (G.demo && G.expT < G.expDur - 7 && paperCount() < 3 && G.idle > 6 && G.sinceVisitor > 7 && visitorsOnPaper() < 3) spawnVisitor();
      if ((G.expT >= G.expDur && !anyDrag()) || G.expT >= G.expDur + 5) startClear();
      break;
    }
    case 'clear': if (G.st >= G.clearDur) { G.state = 'latent'; G.st = 0; } break;
    case 'latent': if (G.st >= 0.7) startWash(); break;
    case 'wash': updateWash(dt); break;
    case 'reveal': if (G.st >= 2.4) startHang(); break;
    case 'hang': updateFlight(dt); break;
    case 'newpaper':
      slide.t += dt;
      if (slide.t >= slide.d) { slide = null; G.state = 'expose'; G.st = 0; G.expT = 0; G.expDur = 30; G.cycle++; G.expAcc = 0; SND.drop(); }
      break;
  }
  updateObjects(dt);
  updateCan(dt);
  updatePrints(dt);
  updateDrops(dt);
  updateParts(dt);
  updateWets(dt);
  updateFurin(dt);
  updatePlants(dt);
  updateSparrow(dt);
  updateBfly(dt);
  updateHints(dt);
  for (const c of clouds) { c.x -= c.v * dt * (0.7 + wind.v * 0.6); const sp = SPR.clouds[c.i]; if (c.x < -sp.w - 20) { c.x = W + rand(40, 220); c.y = rand(150, 340); } }
  for (let i = pileFly.length - 1; i >= 0; i--) { const f = pileFly[i]; f.t += dt; if (f.t >= f.d) { pile.push({ c: f.c, rot: f.rot }); if (pile.length > 6) pile.shift(); pileFly.splice(i, 1); SND.drop(); } }
  // audio ambience
  if (AU.ready && G.T - AU.upd > 0.1) {
    AU.upd = G.T; const now = AU.c.currentTime;
    AU.wind.gain.setTargetAtTime(0.012 + 0.04 * clamp(wind.v, 0, 1.4), now, 0.3);
    AU.pour.gain.setTargetAtTime(G.state === 'wash' && G.st > 0.9 && G.st < 5.2 ? 0.07 : 0, now, 0.12);
  }
}

function updateWind(dt) {
  wind.next -= dt;
  if (wind.next <= 0) { wind.next = rand(8, 16); wind.gustT = 0; wind.gustD = rand(3, 5); wind.gustA = rand(0.5, 1.0); if (Math.random() < 0.7) furin.vb += rand(1.2, 2.2) * (Math.random() < 0.5 ? -1 : 1); }
  wind.gustT += dt;
  const gt = wind.gustT, gd = wind.gustD;
  wind.gust = gt < gd ? wind.gustA * Math.sin(Math.min(1, gt / 1.0) * PI / 2) * (gt > 1 ? 1 - (gt - 1) / (gd - 1) : 1) : 0;
  wind.v = 0.32 + 0.14 * Math.sin(G.T * 0.23) + 0.08 * Math.sin(G.T * 0.71 + 1) + wind.gust;
  wind.ropeBob = 3 * Math.sin(G.T * 1.2) * wind.v;
}

function updateWash(dt) {
  const st = G.st, p = L.paper;
  if (st < 0.9) { const P0 = washPoint(0); can.tx = p.x + P0[0] + 145; can.ty = p.y + P0[1] - 150; can.trot = -0.78 * sm(st / 0.9); }
  else if (st < 5.1) {
    wash.u = (st - 0.9) / 4.2;
    const P = washPoint(wash.u); wash.P = P;
    can.tx = p.x + P[0] + 145; can.ty = p.y + P[1] - 150; can.trot = -0.78 + Math.sin(st * 9) * 0.03;
    // drops from the rose
    wash.dropAcc += dt * 120;
    const [rx, ry] = roseWorld();
    while (wash.dropAcc >= 1) {
      wash.dropAcc -= 1;
      waters.push({ x: rx + rand(-5, 5), y: ry + rand(-8, 8), vx: rand(-115, -65), vy: rand(-20, 40), landY: p.y + P[1] + rand(-28, 28), life: 1.2 });
    }
    paintWet(P[0] - 10, P[1], 46, 0.06);
    wash.ripT -= dt; if (wash.ripT <= 0) { wash.ripT = 0.11; parts.push({ k: 'ripple', x: p.x + P[0] + rand(-20, 20), y: p.y + P[1] + rand(-20, 20), t: 0, life: 0.7, r: rand(10, 18) }); }
    // runoff onto the floor
    wash.runAcc += dt * 3.2;
    while (wash.runAcc >= 1) {
      wash.runAcc -= 1; const b = L.board, side = Math.random();
      if (side < 0.6) addWet(clamp(p.x + P[0] + rand(-60, 60), b.x + 10, b.x + b.w - 10), b.y + b.h + rand(2, 14), rand(26, 54), rand(34, 46), clamp(1.2 - st / 4, 0, 1), rand(25, 40));
      else if (side < 0.8) addWet(b.x - rand(2, 12), b.y + rand(80, b.h), rand(20, 40), rand(30, 42), 0.6, 25);
      else addWet(b.x + b.w + rand(2, 12), b.y + rand(80, b.h), rand(20, 40), rand(30, 42), 0.6, 25);
    }
  } else {
    can.tx = L.canHome.x; can.ty = L.canHome.y; can.trot = 0;
    wmg.setTransform(1, 0, 0, 1, 0, 0); wmg.globalCompositeOperation = 'source-over'; wmg.globalAlpha = Math.min(1, dt * 5); wmg.fillStyle = '#fff'; wmg.fillRect(0, 0, EW, EH); wmg.globalAlpha = 1;
  }
  // water drops in flight
  for (let i = waters.length - 1; i >= 0; i--) {
    const w = waters[i]; w.vy += 1100 * dt; w.x += w.vx * dt; w.y += w.vy * dt; w.life -= dt;
    if (w.y >= w.landY || w.life <= 0) {
      const lx = w.x - p.x, ly = w.y - p.y;
      if (lx > -10 && lx < PW + 10 && ly > -10 && ly < PH + 10) {
        paintWet(lx, ly, rand(22, 34), 0.24); paintWet(lx + rand(-6, 6), ly + rand(10, 46), rand(18, 28), 0.12);
        if (Math.random() < 0.3) streaks.push({ x: w.x, y: w.y, vy: rand(26, 60), life: rand(1.2, 2.0), age: 0, len: rand(8, 22) });
      }
      if (Math.random() < 0.45) parts.push({ k: 'splash', x: w.x, y: w.y, vx: rand(-70, 70), vy: rand(-130, -40), t: 0, life: rand(0.25, 0.4), gy: w.y });
      if (Math.random() < 0.1) SND.plip();
      waters.splice(i, 1);
    }
  }
  renderWashView();
  if (st >= 6.2 && waters.length === 0) startReveal();
}

function updateFlight(dt) {
  const f = flight; if (!f) return;
  f.t += dt;
  const sp = slotPos(f.row, f.idx), p = eio(f.t / f.d);
  f.x = lerp(f.x0, sp.x, p); f.y = lerp(f.y0, sp.y + 4 + sp.h / 2, p) - Math.sin(p * PI) * 150;
  f.w = lerp(PW, sp.w, p); f.h = lerp(PH, sp.h, p); f.rot = Math.sin(p * PI * 2) * 0.14 * (1 - p);
  f.dripT -= dt;
  if (f.dripT <= 0) { f.dripT = rand(0.08, 0.2); drops.push({ x: f.x + rand(-f.w / 2, f.w / 2) * 0.9, y: f.y + f.h / 2, vy: 30, floorY: L.floorY + rand(4, 30) + (f.y > 600 ? 300 : 0) }); }
  if (f.t >= f.d) {
    const pr = { c: f.c, row: f.row, idx: f.idx, th: rand(-0.1, 0.1), om: rand(-1.4, 1.4), wet: 1, dripT: 0.2, ph: rand(0, TAU), bump: 0.4, born: G.T };
    prints.push(pr); slots[f.row][f.idx] = pr;
    SND.clip(); flight = null;
    sparkle(sp.x, sp.y + sp.h / 2, 5, sp.w * 0.35, 0.9);
    startNewPaper();
  }
}

function updateObjects(dt) {
  for (let i = objs.length - 1; i >= 0; i--) {
    const o = objs[i];
    if (o.hop > 0) o.hop = Math.max(0, o.hop - dt);
    if (o.state === 'drag') {
      const d = o.drag, k = Math.min(1, dt * 22);
      const nx = lerp(o.x, d.tx, k), ny = lerp(o.y, d.ty, k);
      const vx = (nx - o.x) / Math.max(dt, 1e-3);
      o.x = nx; o.y = ny;
      o.s = lerp(o.s, 1.1, Math.min(1, dt * 12)); o.lift = lerp(o.lift, 1, Math.min(1, dt * 10));
      o.rot += clamp(vx * 0.00004, -0.02, 0.02);
      continue;
    }
    if (o.anim) {
      const a = o.anim; a.t += dt;
      if (a.t < 0) continue;
      if (!a.started) { a.started = true; a.x0 = o.x; a.y0 = o.y; a.r0 = o.rot; a.s0 = o.s; if (a.then === 'basket') SND.home(); }
      if (a.kind === 'fly') {
        const p = eio(a.t / a.d);
        o.x = lerp(a.x0, a.x1, p); o.y = lerp(a.y0, a.y1, p) - Math.sin(p * PI) * a.arc;
        o.rot = angLerp(a.r0, a.r1, p); o.s = lerp(a.s0, a.s1, p) * (1 + Math.sin(p * PI) * 0.1);
        o.lift = Math.sin(p * PI) * (a.arc > 10 ? 1 : 0.4);
      } else {
        const p = sm(a.t / a.d), q = 1 - p;
        const bx = q * q * a.x0 + 2 * q * p * a.cx + p * p * a.x1, by = q * q * a.y0 + 2 * q * p * a.cy + p * p * a.y1;
        const fl = a.then === 'gone' ? p : q;
        o.x = bx + Math.sin(a.t * 5.2) * 22 * fl; o.y = by + Math.sin(a.t * 8.3) * 9 * fl;
        if (a.then === 'gone') o.rot = a.r0 + a.t * a.spin + Math.sin(a.t * 4) * 0.6;
        else o.rot = a.r1 + Math.sin(a.t * 4.3) * 1.1 * q + q * 2.5;
        o.s = lerp(a.s0, a.s1, p);
        o.lift = a.then === 'gone' ? Math.min(1, a.t * 2) : q;
      }
      if (a.t >= a.d) {
        o.anim = null; o.lift = 0;
        if (a.then === 'gone') { objs.splice(i, 1); continue; }
        if (a.then === 'paper') {
          if (G.state !== 'expose') { o.state = 'paper'; flyHome(o, 0); continue; }
          o.state = 'paper'; o.z = zc++; SND.drop();
        } else if (a.then === 'basket') { o.state = 'basket'; o.z = 0; }
        else o.state = a.then;
      }
    }
  }
}

function updateCan(dt) {
  if (can.mode === 'wash') {
    const k = Math.min(1, dt * 7);
    can.x = lerp(can.x, can.tx, k); can.y = lerp(can.y, can.ty, k); can.rot = lerp(can.rot, can.trot, Math.min(1, dt * 8));
    if (G.state !== 'wash' && Math.hypot(can.x - L.canHome.x, can.y - L.canHome.y) < 2) { can.mode = 'home'; can.rot = 0; }
    if (G.state !== 'wash') { can.x = lerp(can.x, L.canHome.x, k); can.y = lerp(can.y, L.canHome.y, k); can.rot = lerp(can.rot, 0, k); }
  } else { can.x = L.canHome.x; can.y = L.canHome.y; can.rot = 0; }
  if (can.wig > 0) can.wig = Math.max(0, can.wig - dt);
}

function updatePrints(dt) {
  for (const pr of prints) {
    const sp = slotPos(pr.row, pr.idx);
    const F = -wind.v * sp.g * (0.55 + 0.45 * Math.sin(G.T * 1.6 + pr.ph)) * 1.6;
    pr.om += (-sp.k * pr.th - sp.c * pr.om + F) * dt;
    pr.th += pr.om * dt; pr.th = clamp(pr.th, -0.6, 0.6);
    pr.wet = Math.max(0, pr.wet - dt / 45);
    if (pr.bump > 0) pr.bump = Math.max(0, pr.bump - dt);
    if (pr.wet > 0.3) {
      pr.dripT -= dt;
      if (pr.dripT <= 0) {
        pr.dripT = rand(0.35, 1.0) / (pr.wet * pr.wet + 0.15);
        const bx = rand(-sp.w * 0.45, sp.w * 0.45), by = 4 + sp.h;
        const c = Math.cos(pr.th), s = Math.sin(pr.th);
        drops.push({ x: sp.x + bx * c - by * s, y: sp.y + bx * s + by * c, vy: 0, floorY: L.floorY + rand(6, 34), hang: 0.25 });
      }
    }
  }
}
function updateDrops(dt) {
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    if (d.hang > 0) { d.hang -= dt; continue; }
    d.vy += 1300 * dt; d.y += d.vy * dt;
    if (d.y >= d.floorY) {
      addWet(d.x, d.floorY, rand(4, 8), rand(18, 28), 0, 60);
      for (let k = 0; k < 3; k++) parts.push({ k: 'splash', x: d.x, y: d.floorY, vx: rand(-50, 50), vy: rand(-90, -30), t: 0, life: rand(0.2, 0.32), gy: d.floorY });
      parts.push({ k: 'ring', x: d.x, y: d.floorY, t: 0, life: 0.45, r: rand(6, 10) });
      SND.plip();
      drops.splice(i, 1);
    }
  }
  for (let i = streaks.length - 1; i >= 0; i--) {
    const s = streaks[i]; s.age += dt; s.y += s.vy * dt;
    if (s.y > L.paper.y + PH + 4) { if (Math.random() < 0.5) addWet(s.x, L.board.y + L.board.h + rand(4, 14), rand(14, 30), rand(30, 40), 1, 30); streaks.splice(i, 1); continue; }
    if (s.age >= s.life) streaks.splice(i, 1);
  }
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.t += dt;
    if (p.k === 'splash') { p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    if (p.t >= p.life) parts.splice(i, 1);
  }
}
function updateWets(dt) {
  for (let i = wets.length - 1; i >= 0; i--) {
    const w = wets[i]; w.age += dt;
    if (w.r < w.R) w.r = Math.min(w.R, w.r + w.grow * dt * (1 - w.r / (w.R * 1.15)) + dt * 2);
    if (w.age >= w.life) wets.splice(i, 1);
  }
}
function updateFurin(dt) {
  const f = furin;
  const F = wind.v * 0.35 + Math.sin(G.T * 2.3) * wind.v * 0.25;
  f.va += (-9 * f.a - 1.0 * f.va + F * 0.6) * dt; f.a += f.va * dt;
  f.vb += (-14 * f.b - 0.9 * f.vb + F * 1.6 - f.va * 0.5) * dt; f.b += f.vb * dt;
  f.b = clamp(f.b, -0.9, 0.9);
  f.cd -= dt;
  if (f.cd <= 0 && Math.abs(f.vb) > 1.6) { f.cd = rand(1.8, 3.5); SND.furin(0.55); }
}
function updatePlants(dt) {
  for (const p of plants) {
    const F = wind.v * 0.05 * (0.6 + 0.4 * Math.sin(G.T * 1.3 + p.ph));
    p.v += (-10 * p.a - 1.6 * p.v + F * 10) * dt; p.a += p.v * dt;
  }
}
function updateSparrow(dt) {
  const s = sparrow, busy = G.state === 'wash' || G.state === 'reveal' || G.state === 'latent';
  s.t += dt; s.flap += dt;
  if (s.state === 'away') {
    s.next -= dt;
    if (s.next <= 0) {
      if (busy || bfly.on) { s.next = 4; return; }
      s.dir = Math.random() < 0.5 ? 1 : -1;
      s.x0 = s.dir > 0 ? -50 : W + 50; s.y0 = rand(200, 300);
      s.x1 = clamp(CX + rand(-420, 420), 80, W - 80); s.y1 = L.railTop - 1;
      s.state = 'in'; s.t = 0; s.stay = rand(7, 13);
    }
  } else if (s.state === 'in') {
    const p = sm(s.t / 1.7); s.x = lerp(s.x0, s.x1, p); s.y = lerp(s.y0, s.y1, p) - Math.sin(p * PI) * 40;
    s.pose = (Math.floor(s.flap * 14) % 2) ? 1 : 2;
    if (s.t >= 1.7) { s.state = 'perch'; s.t = 0; s.pose = 0; s.actT = 0.8; s.act = 0; SND.chirp(); }
  } else if (s.state === 'perch') {
    s.actT -= dt;
    if (s.act === 1) { const p = clamp(1 - s.actT / 0.35, 0, 1); s.x = lerp(s.hopFrom, s.hopTo, p); s.y = s.y1 - Math.sin(p * PI) * 12; }
    if (s.actT <= 0) {
      s.y = s.y1;
      const r = Math.random();
      if (r < 0.4) { s.act = 1; s.actT = 0.35; s.hopFrom = s.x; s.hopTo = clamp(s.x + rand(-40, 40), 60, W - 60); if (s.hopTo !== s.x) s.dir = s.hopTo > s.x ? 1 : -1; s.pose = 0; }
      else if (r < 0.7) { s.act = 2; s.actT = 0.45; s.pose = 3; }
      else { s.act = 0; s.actT = rand(0.6, 1.4); s.pose = 0; if (Math.random() < 0.5) SND.chirp(); if (Math.random() < 0.3) s.dir *= -1; }
    }
    if (s.t > s.stay || busy) leaveSparrow();
  } else if (s.state === 'out') {
    const p = s.t / 1.5; s.x = lerp(s.x0, s.x1, sm(p)); s.y = lerp(s.y0, s.y1, p * p);
    s.pose = (Math.floor(s.flap * 14) % 2) ? 1 : 2;
    if (s.t >= 1.5) { s.state = 'away'; s.next = rand(22, 40); }
  }
}
function leaveSparrow() {
  const s = sparrow; if (s.state !== 'perch' && s.state !== 'in') return;
  s.state = 'out'; s.t = 0; s.x0 = s.x; s.y0 = s.y; s.dir = Math.random() < 0.5 ? 1 : -1; s.x1 = s.x + s.dir * rand(400, 700); s.y1 = rand(-60, 60);
}
function updateBfly(dt) {
  const b = bfly, busy = G.state === 'wash' || G.state === 'reveal' || G.state === 'latent';
  if (!b.on) {
    b.next -= dt;
    if (b.next <= 0) { if (busy || sparrow.state !== 'away') { b.next = 5; return; } b.on = true; b.t = 0; b.dir = Math.random() < 0.5 ? 1 : -1; b.x = b.dir > 0 ? -30 : W + 30; b.y = rand(330, 560); b.vx = b.dir * rand(55, 75); b.fast = 0; }
    return;
  }
  b.t += dt; b.ph += dt * (b.fast > 0 ? 30 : 17);
  if (b.fast > 0) b.fast -= dt;
  b.x += b.vx * dt * (b.fast > 0 ? 2.5 : 1);
  b.y += (Math.sin(b.t * 1.7) * 40 + Math.sin(b.t * 5.3) * 30 - (b.fast > 0 ? 160 : 0)) * dt;
  b.y = clamp(b.y, 120, 900);
  if (b.x < -60 || b.x > W + 60) { b.on = false; b.next = rand(40, 70); }
}
function updateHints(dt) {
  if (G.state !== 'expose') return;
  G.hintCD -= dt; G.canHintCD -= dt;
  const canReady = G.expT > Math.max(14, G.expDur - 12);
  if (canReady && G.canHintCD <= 0) { G.canHintCD = 3.4; can.wig = 0.7; return; }
  if (!canReady && G.idle > 5 && G.hintCD <= 0) {
    const cands = objs.filter(o => o.state === 'basket');
    if (cands.length) { const o = pick(cands); o.hop = 0.55; sparkle(o.x, o.y - 10, 2, 20, 0.7); }
    G.hintCD = rand(5.5, 8);
  }
}

// ============================================================ input
const ptrs = new Map();
function toWorld(e) { return [e.clientX / S, e.clientY / S]; }
function pickObj(x, y) {
  let best = null, bs = 1e9;
  for (const o of objs) {
    if (!(o.state === 'paper' || o.state === 'basket')) continue;
    const d = Math.hypot(x - o.x, y - o.y), r = o.t.hit * o.s;
    if (d > r + 28) continue;
    const score = d / r - (o.state === 'paper' ? 0.2 : 0) - o.z * 0.00001;
    if (score < bs) { bs = score; best = o; }
  }
  return best;
}
function onDown(e) {
  e.preventDefault();
  audioUnlock();
  if (G.firstTap) { G.firstTap = false; SND.furin(0.8); furin.vb += 1.5; }
  G.idle = 0;
  const [x, y] = toWorld(e);
  try { cvs.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  const o = pickObj(x, y);
  if (o) {
    const wasState = o.state;
    o.state = 'drag'; o.anim = null; o.z = zc++;
    o.drag = { pid: e.pointerId, ox: clamp(o.x - x, -30, 30), oy: clamp(o.y - y, -30, 30), tx: o.x, ty: o.y, sx: x, sy: y, t0: G.T, moved: false, from: wasState };
    ptrs.set(e.pointerId, { o });
    SND.pick();
    return;
  }
  ptrs.set(e.pointerId, { o: null });
  tapScene(x, y);
}
function onMove(e) {
  const p = ptrs.get(e.pointerId); if (!p || !p.o) return;
  e.preventDefault();
  const [x, y] = toWorld(e), d = p.o.drag; if (!d) return;
  d.tx = x + d.ox; d.ty = y + d.oy;
  if (Math.hypot(x - d.sx, y - d.sy) > 12) d.moved = true;
  G.idle = 0;
}
function onUp(e) {
  const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
  if (!p || !p.o) return;
  const o = p.o, d = o.drag; if (!d || o.state !== 'drag') return;
  G.idle = 0;
  const isTap = !d.moved && (G.T - d.t0) < 0.45;
  o.drag = null;
  if (isTap) {
    if (d.from === 'basket') {
      if (G.state === 'expose') { const sp = freeSpot(); o.state = 'basket'; flyTo(o, sp.x, sp.y, rand(-0.7, 0.7), 1, 0.6, 90, 'paper'); }
      else { o.state = 'basket'; flyHome(o, 0); o.hop = 0.55; }
    } else {
      if (G.state === 'expose') { flyTo(o, o.x, o.y, o.rot + 0.7, 1, 0.38, 26, 'paper'); SND.spin(); }
      else flyHome(o, 0);
    }
    return;
  }
  const P = L.paper, m = 110;
  const inside = o.x > P.x - m && o.x < P.x + PW + m && o.y > P.y - m && o.y < P.y + PH + m;
  if (G.state === 'expose' && (inside || (o.visitor && o.y > L.floorY))) {
    const tx = clamp(o.x, P.x + 26, P.x + PW - 26), ty = clamp(o.y, P.y + 26, P.y + PH - 26);
    flyTo(o, tx, ty, o.rot, 1, 0.2, 0, 'paper');
  } else flyHome(o, 0);
}
function tapScene(x, y) {
  // watering can
  if (Math.hypot(x - can.x, y - can.y) < 90 && can.mode === 'home') {
    if (G.state === 'expose' && G.expT >= 8) { G.expT = G.expDur; startClear(); }
    else { can.wig = 0.6; SND.canNo(); }
    return;
  }
  // prints
  for (let i = prints.length - 1; i >= 0; i--) {
    const pr = prints[i], sp = slotPos(pr.row, pr.idx);
    const cx = sp.x - Math.sin(pr.th) * (sp.h / 2 + 4), cy = sp.y + Math.cos(pr.th) * (sp.h / 2 + 4);
    if (Math.abs(x - cx) < sp.w / 2 + 10 && Math.abs(y - cy) < sp.h / 2 + 14) { pr.om += (x < cx ? 1 : -1) * 2.2; pr.bump = 0.45; SND.flap(); sparkle(cx, cy, 3, sp.w * 0.3, 0.8); return; }
  }
  // sun
  if (Math.hypot(x - L.sun.x, y - L.sun.y) < 90) { G.sunBoost = 6; G.sunPulse = 1.2; SND.sun(); sparkle(L.sun.x, L.sun.y, 6, 60, 1.2); return; }
  // furin
  if (Math.abs(x - L.furin.x) < 34 && y > L.furin.y && y < L.furin.y + 140) { furin.vb += 3; furin.va += 1; SND.furin(1); furin.cd = 1; return; }
  // sparrow
  if ((sparrow.state === 'perch' || sparrow.state === 'in') && Math.hypot(x - sparrow.x, y - (sparrow.y - 12)) < 50) { SND.chirp(); leaveSparrow(); return; }
  // butterfly
  if (bfly.on && Math.hypot(x - bfly.x, y - bfly.y) < 50) { bfly.fast = 1.2; SND.bfly(); return; }
  // plants
  if (Math.abs(x - L.tomato.x) < 70 && y > L.tomato.y - 190 && y < L.tomato.y + 50) { plants[0].v += 1.6; SND.rustle(); return; }
  if (Math.abs(x - (L.sunflower.x - 12)) < 80 && y > L.sunflower.y - 300 && y < L.sunflower.y + 60) { plants[1].v += 1.2; SND.rustle(); return; }
  // anything else: a tiny glint where the finger touched
  sparkle(x, y, 1, 0, 0.6);
}

// ============================================================ render
function render() {
  ctx.setTransform(K, 0, 0, K, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  blit(LSKY);
  // sun rays
  const s = L.sun, pulse = G.sunPulse > 0 ? Math.sin(G.sunPulse / 1.2 * PI) : 0;
  if (pulse > 0) {
    ctx.globalCompositeOperation = 'lighter';
    blitSpr(SPR.rays, s.x, s.y, pulse * 0.4, 0.9 + pulse * 0.3, pulse * 0.4);
    blitSpr(SPR.star, s.x, s.y, 0, 3 + pulse * 3, pulse * 0.8);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.setTransform(K, 0, 0, K, 0, 0);
  for (const c of clouds) { const sp = SPR.clouds[c.i]; ctx.drawImage(sp.c, c.x, c.y - sp.h / 2, sp.w, sp.h); }
  blit(LFAR);
  drawWets();
  blit(LNEAR);
  // board wetness
  if (G.boardWet > 0.01) {
    ctx.fillStyle = 'rgba(95,62,28,' + (0.34 * G.boardWet) + ')'; ctx.fillRect(L.paper.x - 6, L.paper.y - 6, PW + 12, PH + 12);
    ctx.globalAlpha = 0.5 * G.boardWet; ctx.drawImage(SPR.gloss, L.paper.x, L.paper.y, PW, PH); ctx.globalAlpha = 1;
  }
  drawPile();
  // plants
  blitSpr(SPR.tomato, L.tomato.x, L.tomato.y, plants[0].a * 0.6);
  blitSpr(SPR.sunflower, L.sunflower.x, L.sunflower.y, plants[1].a);
  drawPoleRope();
  for (const row of [2, 1, 0]) for (const pr of prints) if (pr.row === row) drawPrint(pr);
  drawFurin();
  drawSparrow();
  drawPaper();
  drawStreaks();
  // objects: basket first, then paper by z, then in-air
  const list = objs.slice().sort((a, b) => {
    const la = a.state === 'basket' ? 0 : (a.state === 'paper' ? 1 : 2), lb = b.state === 'basket' ? 0 : (b.state === 'paper' ? 1 : 2);
    if (la !== lb) return la - lb; if (la === 0) return a.home - b.home; return a.z - b.z;
  });
  for (const o of list) drawObj(o);
  drawCan();
  drawWaters();
  drawDrops();
  if (flight) drawFlight();
  drawBfly();
  drawParts();
}

function drawWets() {
  if (!wets.length) return;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const w of wets) { x0 = Math.min(x0, w.x - w.r - 4); x1 = Math.max(x1, w.x + w.r + 4); y0 = Math.min(y0, w.y - w.r * 0.5 - 4); y1 = Math.max(y1, w.y + w.r * 0.5 + 4); }
  x0 = Math.max(0, Math.floor(x0)); x1 = Math.min(W, Math.ceil(x1)); y0 = Math.max(600, Math.floor(y0)); y1 = Math.min(H, Math.ceil(y1));
  if (x1 <= x0 || y1 <= y0) return;
  const r = WETV.r;
  wvg.setTransform(r, 0, 0, r, 0, -600 * r); wvg.globalCompositeOperation = 'source-over'; wvg.globalAlpha = 1;
  wvg.fillStyle = '#fff'; wvg.fillRect(x0, y0, x1 - x0, y1 - y0);
  wvg.globalCompositeOperation = 'darken';
  for (const w of wets) {
    const life = clamp(w.age < w.life * 0.45 ? 1 : 1 - (w.age - w.life * 0.45) / (w.life * 0.55), 0, 1);
    const tt = w.tint * clamp(1 - w.age / 14, 0, 1), rad = w.r * (0.8 + 0.2 * life) * 1.15;
    wvg.globalAlpha = life * (1 - tt); wvg.drawImage(SPR.wet0, w.x - rad, w.y - rad * 0.5, rad * 2, rad);
    if (tt > 0.02) { wvg.globalAlpha = life * tt; wvg.drawImage(SPR.wet1, w.x - rad, w.y - rad * 0.5, rad * 2, rad); }
  }
  wvg.globalAlpha = 1; wvg.globalCompositeOperation = 'source-over';
  const sx = x0 * r, sy = (y0 - 600) * r, sw = (x1 - x0) * r, sh = (y1 - y0) * r;
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(WETV.c, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0);
  ctx.globalCompositeOperation = 'source-over';
  // fresh puddle sheen (sky reflection)
  for (const w of wets) {
    if (!w.fresh || w.age > 14) continue;
    const a = 0.22 * (1 - w.age / 14);
    ctx.fillStyle = 'rgba(225,240,255,' + a + ')';
    ctx.beginPath(); ctx.ellipse(w.x - w.r * 0.2, w.y - w.r * 0.12, w.r * 0.55, w.r * 0.12, -0.05, 0, TAU); ctx.fill();
  }
}

const GRAD = {};
function buildGradients() {
  GRAD.br = [24, W - 24].map(bx => { const lg = ctx.createLinearGradient(bx - 4, 0, bx + 4, 0); lg.addColorStop(0, '#e9edf0'); lg.addColorStop(1, '#8a949c'); return lg; });
  const pg = ctx.createLinearGradient(0, L.poleY - 7, 0, L.poleY + 7);
  pg.addColorStop(0, '#ffffff'); pg.addColorStop(0.35, '#d6e2ec'); pg.addColorStop(0.7, '#8ea3b6'); pg.addColorStop(1, '#6b7f92'); GRAD.pole = pg;
  const fg = ctx.createLinearGradient(-9, 0, 9, 0); fg.addColorStop(0, '#bfe0f4'); fg.addColorStop(0.5, '#e7f4fc'); fg.addColorStop(1, '#a9d0ea'); GRAD.strip = fg;
}
function drawPoleRope() {
  ctx.setTransform(K, 0, 0, K, 0, 0);
  // brackets
  for (let i = 0; i < 2; i++) {
    const bx = i ? W - 24 : 24;
    ctx.fillStyle = GRAD.br[i]; ctx.fillRect(bx - 4, -5, 8, L.ropeY + 10);
    ctx.fillStyle = '#8f99a1'; ctx.beginPath(); ctx.arc(bx, L.poleY, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7d868e'; ctx.beginPath(); ctx.arc(bx, L.ropeY, 6, 0, TAU); ctx.fill();
  }
  // pole
  ctx.fillStyle = GRAD.pole; ctx.fillRect(-4, L.poleY - 7, W + 8, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(-4, L.poleY - 4.5, W + 8, 1.6);
  // rope
  const y0 = L.ropeY, mid = y0 + 2 * (L.ropeSag + wind.ropeBob);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(120,112,100,0.55)'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(L.ropeL, y0 + 1); ctx.quadraticCurveTo(W / 2, mid + 1, L.ropeR, y0 + 1); ctx.stroke();
  ctx.strokeStyle = '#f6f2ea'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(L.ropeL, y0); ctx.quadraticCurveTo(W / 2, mid, L.ropeR, y0); ctx.stroke();
}

function drawPrint(pr) {
  const sp = slotPos(pr.row, pr.idx);
  const tw = 1 - 0.08 * Math.pow(Math.sin(G.T * 1.1 + pr.ph), 2) * clamp(wind.v, 0, 1.2);
  const b = 1 + 0.06 * Math.sin(clamp(pr.bump / 0.45, 0, 1) * PI);
  const c = Math.cos(pr.th), s = Math.sin(pr.th);
  ctx.setTransform(K * c * tw * b, K * s * tw * b, -K * s * b, K * c * b, K * sp.x, K * sp.y);
  ctx.fillStyle = 'rgba(40,50,70,0.18)'; ctx.fillRect(-sp.w / 2 + 2, 6, sp.w, sp.h);
  ctx.drawImage(pr.c, -sp.w / 2, 4, sp.w, sp.h);
  if (pr.wet > 0.02) {
    ctx.globalAlpha = 0.45 * pr.wet; ctx.drawImage(SPR.gloss, -sp.w / 2, 4, sp.w, sp.h);
    ctx.fillStyle = 'rgba(20,40,80,' + (0.12 * pr.wet) + ')'; ctx.fillRect(-sp.w / 2, 4 + sp.h * 0.8, sp.w, sp.h * 0.2);
    ctx.globalAlpha = 1;
  }
  const pin = SPR.pins[(pr.row * 6 + pr.idx) % 4];
  ctx.drawImage(pin.c, -pin.ax, -pin.ay + 2, pin.w, pin.h);
}

function drawFurin() {
  const f = furin, x = L.furin.x, y = L.furin.y;
  const ca = Math.cos(f.a), sa = Math.sin(f.a);
  ctx.setTransform(K * ca, K * sa, -K * sa, K * ca, K * x, K * y);
  ctx.strokeStyle = '#d8d2c4'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 22); ctx.stroke();
  ctx.drawImage(SPR.bell.c, -SPR.bell.ax, 22 - SPR.bell.ay, SPR.bell.w, SPR.bell.h);
  ctx.fillStyle = 'rgba(200,235,250,0.9)'; ctx.fillRect(-1.2, 34, 2.4, 14);
  const cb = Math.cos(f.b), sb = Math.sin(f.b), ox = 0, oy = 48;
  ctx.setTransform(K * cb * ca - K * sb * sa, K * cb * sa + K * sb * ca, -(K * sb * ca + K * cb * sa) * 1, K * cb * ca - K * sb * sa, K * (x + ox * ca - oy * sa), K * (y + ox * sa + oy * ca));
  ctx.strokeStyle = '#d8d2c4'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 18); ctx.stroke();
  ctx.fillStyle = GRAD.strip; ctx.fillRect(-8, 18, 16, 58);
  ctx.fillStyle = 'rgba(90,150,200,0.35)'; ctx.fillRect(-8, 70, 16, 6);
}

function drawSparrow() {
  const s = sparrow; if (s.state === 'away') return;
  const sp = SPR.sparrow[s.pose];
  blitSpr(sp, s.x, s.y - 20, 0, 1, undefined, s.dir < 0);
}

function drawPaper() {
  const p = L.paper;
  ctx.setTransform(K, 0, 0, K, 0, 0);
  if (G.state === 'hang') return;
  if (G.state === 'newpaper' && slide) {
    const q = eo(slide.t / slide.d), bx = L.box;
    const x = lerp(bx.x - 220 + PW / 2 - 5, p.x + PW / 2, q), y = lerp(bx.y, p.y + PH / 2, q) - Math.sin(q * PI) * 30, rot = lerp(bx.rot, 0, q);
    const c = Math.cos(rot), s = Math.sin(rot);
    ctx.setTransform(K * c, K * s, -K * s, K * c, K * x, K * y);
    ctx.globalAlpha = 0.6; ctx.drawImage(SPR.paperShadow, -PW / 2 - 20 + 6 + 10 * Math.sin(q * PI), -PH / 2 - 20 + 8 + 16 * Math.sin(q * PI), PW + 40, PH + 40); ctx.globalAlpha = 1;
    ctx.drawImage(paperBase, -PW / 2, -PH / 2, PW, PH); ctx.drawImage(view, -PW / 2, -PH / 2, PW, PH);
    ctx.setTransform(K, 0, 0, K, 0, 0);
    return;
  }
  ctx.globalAlpha = 0.55; ctx.drawImage(SPR.paperShadow, p.x - 20 + 3, p.y - 20 + 5, PW + 40, PH + 40); ctx.globalAlpha = 1;
  ctx.drawImage(paperBase, p.x, p.y, PW, PH);
  ctx.drawImage(view, p.x, p.y, PW, PH);
  if (G.state === 'wash' || G.state === 'reveal') {
    const a = G.state === 'wash' ? clamp((G.st - 1.0) * 1.5, 0, 0.9) : 0.9 * (1 - G.st / 2.4);
    if (a > 0) { ctx.globalAlpha = a; ctx.drawImage(SPR.gloss, p.x, p.y, PW, PH); ctx.globalAlpha = 1; }
  }
  if (G.state === 'reveal') {
    const a = Math.sin(clamp(G.st / 1.8, 0, 1) * PI) * 0.7;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a * 0.6;
    ctx.drawImage(SPR.glow, p.x - 50, p.y - 50, PW + 100, PH + 100);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  if (G.state === 'expose' && G.sunBoost > 0) {
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,245,200,' + (0.08 * Math.min(1, G.sunBoost)) + ')'; ctx.fillRect(p.x, p.y, PW, PH); ctx.globalCompositeOperation = 'source-over';
  }
}

function drawStreaks() {
  if (!streaks.length) return;
  ctx.setTransform(K, 0, 0, K, 0, 0);
  for (const s of streaks) {
    const a = 0.45 * (1 - s.age / s.life);
    ctx.fillStyle = 'rgba(206,206,84,' + a + ')';
    ctx.beginPath(); ctx.ellipse(s.x, s.y - s.len / 2, 3.2, s.len / 2 + 2, 0, 0, TAU); ctx.fill();
  }
}

function drawObj(o) {
  if (o.state === 'gone') return;
  const t = o.t, hopY = o.hop > 0 ? -Math.sin((1 - o.hop / 0.55) * PI) * 16 : 0;
  const c = Math.cos(o.rot) * o.s, sn = Math.sin(o.rot) * o.s;
  const lift = o.lift, dx = 2 + 14 * lift, dy = 4 + 24 * lift, ss = 1 + 0.04 * lift;
  ctx.globalAlpha = (0.32 - 0.12 * lift) * (hopY < 0 ? 0.75 : 1);
  ctx.setTransform(K * c * ss, K * sn * ss, -K * sn * ss, K * c * ss, K * (o.x + dx), K * (o.y + dy));
  ctx.drawImage(t.shad, -t.fw / 2, -t.fh / 2, t.fw, t.fh);
  ctx.globalAlpha = 1;
  ctx.setTransform(K * c, K * sn, -K * sn, K * c, K * o.x, K * (o.y + hopY));
  ctx.drawImage(t.img, -t.fw / 2, -t.fh / 2, t.fw, t.fh);
}

function drawCan() {
  const wig = can.wig > 0 ? Math.sin(can.wig * 30) * 0.08 * (can.wig / 0.7) : 0;
  const lifted = Math.min(1, Math.hypot(can.x - L.canHome.x, can.y - L.canHome.y) / 60);
  ctx.setTransform(K, 0, 0, K, 0, 0);
  if (lifted < 1) { ctx.fillStyle = 'rgba(50,40,30,' + (0.22 * (1 - lifted)) + ')'; ctx.beginPath(); ctx.ellipse(L.canHome.x + 6, L.canHome.y + 46, 62, 12, 0, 0, TAU); ctx.fill(); }
  const shx = can.x + 30, shy = can.y + 170, pp = L.paper;
  if (lifted > 0 && shx > pp.x && shx < pp.x + PW && shy > pp.y && shy < pp.y + PH) {
    ctx.fillStyle = 'rgba(30,40,60,' + (0.12 * lifted) + ')'; ctx.beginPath(); ctx.ellipse(shx, shy, 70, 22, 0, 0, TAU); ctx.fill();
  }
  blitSpr(SPR.can, can.x, can.y, can.rot + wig, 1);
  if (can.wig > 0.5 && G.state === 'expose') {
    const [rx, ry] = roseWorld();
    ctx.setTransform(K, 0, 0, K, 0, 0); ctx.fillStyle = 'rgba(200,230,255,0.85)';
    ctx.beginPath(); ctx.ellipse(rx - 4, ry + 4 + (0.7 - can.wig) * 40, 2.4, 3.6, 0, 0, TAU); ctx.fill();
  }
}

function drawWaters() {
  if (!waters.length) return;
  ctx.setTransform(K, 0, 0, K, 0, 0); ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(215,236,255,0.75)'; ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (const w of waters) { const l = 0.018; ctx.moveTo(w.x, w.y); ctx.lineTo(w.x - w.vx * l, w.y - w.vy * l); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 0.7; ctx.stroke();
}
function drawDrops() {
  if (!drops.length) return;
  ctx.setTransform(K, 0, 0, K, 0, 0);
  for (const d of drops) {
    const st = d.hang > 0 ? 1 - d.hang / 0.25 : 1;
    const len = 3 + Math.min(10, d.vy * 0.012);
    ctx.fillStyle = 'rgba(120,165,215,0.55)';
    ctx.beginPath(); ctx.ellipse(d.x, d.y + (d.hang > 0 ? st * 4 : 0), 3.2 * st + 0.6, len * 0.6 * st + 1.2, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(225,240,255,0.9)'; ctx.beginPath(); ctx.ellipse(d.x, d.y + (d.hang > 0 ? st * 4 : 0), 2.2 * st + 0.4, len * 0.45 * st + 0.8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(d.x - 0.9, d.y - 0.6 + (d.hang > 0 ? st * 4 : 0), 0.9, 0, TAU); ctx.fill();
  }
}
function drawFlight() {
  const f = flight; if (f.x === undefined) return;
  const c = Math.cos(f.rot), s = Math.sin(f.rot);
  ctx.setTransform(K * c, K * s, -K * s, K * c, K * f.x, K * f.y);
  ctx.fillStyle = 'rgba(20,30,50,0.15)'; ctx.fillRect(-f.w / 2 + 6, -f.h / 2 + 10, f.w, f.h);
  ctx.drawImage(f.c, -f.w / 2, -f.h / 2, f.w, f.h);
  ctx.globalAlpha = 0.5; ctx.drawImage(SPR.gloss, -f.w / 2, -f.h / 2, f.w, f.h); ctx.globalAlpha = 1;
}
function drawPile() {
  if (!pile.length && !pileFly.length) return;
  for (let i = 0; i < pile.length; i++) {
    const p = pile[i], w = 120, h = 90, c = Math.cos(p.rot), s = Math.sin(p.rot);
    ctx.setTransform(K * c, K * s, -K * s, K * c, K * (L.pile.x - i * 1.5), K * (L.pile.y - i * 2));
    ctx.fillStyle = 'rgba(20,20,30,0.25)'; ctx.fillRect(-w / 2 + 3, -h / 2 + 4, w, h);
    ctx.drawImage(p.c, -w / 2, -h / 2, w, h);
  }
  for (const f of pileFly) {
    const p = eio(f.t / f.d), w = lerp(f.w0, f.w1, p), h = w * 0.75;
    const x = lerp(f.x0, f.x1, p), y = lerp(f.y0, f.y1, p) - Math.sin(p * PI) * 120, r = f.rot * p;
    const c = Math.cos(r), s = Math.sin(r);
    ctx.setTransform(K * c, K * s, -K * s, K * c, K * x, K * y);
    ctx.drawImage(f.c, -w / 2, -h / 2, w, h);
  }
}
function drawBfly() {
  const b = bfly; if (!b.on) return;
  const flap = Math.abs(Math.cos(b.ph)), dir = b.vx > 0 ? 1 : -1;
  ctx.setTransform(K * dir, 0, 0, K, K * b.x, K * b.y);
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (const sd of [-1, 1]) {
    ctx.save(); ctx.scale(1, 1); ctx.transform(1, 0, 0, 1, 0, 0);
    const sx = 0.25 + 0.75 * flap;
    ctx.fillStyle = '#fbfbf2';
    ctx.beginPath(); ctx.ellipse(-2, -sd * 7 * sx, 11, 8 * sx + 0.5, sd * 0.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-5, sd * 5 * sx, 8, 6 * sx + 0.5, -sd * 0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(0, -sd * 9 * sx, 1.6, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#3c3c34'; ctx.beginPath(); ctx.ellipse(0, 0, 7, 1.8, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3c3c34'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(6, -1); ctx.lineTo(11, -5); ctx.moveTo(6, 0); ctx.lineTo(11, -3); ctx.stroke();
}
function drawParts() {
  ctx.setTransform(K, 0, 0, K, 0, 0);
  for (const p of parts) {
    if (p.t < 0) continue;
    const q = p.t / p.life;
    if (p.k === 'star') {
      const a = Math.sin(q * PI);
      ctx.globalCompositeOperation = 'lighter';
      blitSpr(SPR.star, p.x, p.y, p.rot + q * 0.8, p.s * (0.6 + 0.6 * a), a);
      ctx.globalCompositeOperation = 'source-over';
      ctx.setTransform(K, 0, 0, K, 0, 0);
    } else if (p.k === 'splash') {
      ctx.fillStyle = 'rgba(220,238,255,' + (0.85 * (1 - q)) + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.6, 0, TAU); ctx.fill();
    } else if (p.k === 'ripple' || p.k === 'ring') {
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 * (1 - q)) + ')'; ctx.lineWidth = 1.2;
      const r = p.r * (0.3 + q * 1.4);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * (p.k === 'ring' ? 0.4 : 0.8), 0, 0, TAU); ctx.stroke();
    }
  }
}

// ============================================================ main loop
let last = performance.now();
function frame(now) {
  let dt = (now - last) / 1000; last = now;
  dt = Math.min(Math.max(dt, 0), 0.05);
  let total = dt * SPEED;
  while (total > 1e-6) { const step = Math.min(total, 0.05); update(step); total -= step; }
  render();
  requestAnimationFrame(frame);
}

init();
window.addEventListener('resize', () => { resize(); });
cvs.addEventListener('pointerdown', onDown, { passive: false });
cvs.addEventListener('pointermove', onMove, { passive: false });
cvs.addEventListener('pointerup', onUp);
cvs.addEventListener('pointercancel', onUp);
cvs.addEventListener('lostpointercapture', onUp);
document.addEventListener('touchend', () => audioUnlock(), { passive: true });
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (!AU.c) return;
  if (document.hidden) AU.c.suspend(); else AU.c.resume();
  last = performance.now();
});
window.__ohisama = { G, objs, prints, L, update: d => update(d), spawnVisitor };
requestAnimationFrame(frame);
})();
