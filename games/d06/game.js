/* あさの しもばしら — 朝の霜柱くずし
   冬の早朝、公園の花壇わきの土。霜柱をタップ（足でふむ）・ドラッグ（小枝でなぞる）で崩す。
   約45秒で建物の影が退いて朝日が差し込み、霜柱がきらめきながら溶けて湯気が立つ。
   崩した場所は土が濃く湿って、足跡や渦巻きとして残る。夜をはさんで霜柱がまた育ち、くり返す。 */
(function () {
'use strict';

const cv = document.getElementById('c');
const ctx = cv.getContext('2d', { alpha: false });
const Q = new URLSearchParams(location.search);
const SPEED = parseFloat(Q.get('speed') || '1') || 1;
const CYCLE = 135;
const R = Math.random;
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const rgb = (c, a) => a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function smoothClosed(g, P) {
  const n = P.length; g.beginPath(); g.moveTo(P[0][0], P[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  g.closePath();
}

/* =====================================================================
   SOUND (WebAudio, gentle)
   ===================================================================== */
const Snd = (function () {
  let ac = null, master = null, windG = null, crunchB = [], grainB = [], noiseB = null;
  let unlockedAt = -1e9, silentOk = false, lastGrain = 0, lastPlink = 0, lastTink = 0;
  function mkCrunch(sr, dur, n) {
    const len = Math.floor(sr * dur), b = ac.createBuffer(1, len, sr), d = b.getChannelData(0);
    for (let k = 0; k < n; k++) {
      const t = Math.pow(Math.random(), 1.7) * dur * 0.85;
      const p = Math.floor(t * sr), amp = (0.25 + Math.random() * 0.75) * Math.pow(1 - t / dur, 1.4);
      const dl = Math.floor(sr * (0.0005 + Math.random() * 0.0028));
      for (let j = 0; j < dl && p + j < len; j++) d[p + j] += (Math.random() * 2 - 1) * amp * Math.exp(-j / (dl * 0.3));
    }
    let prev = 0, mx = 0;
    for (let i = 0; i < len; i++) { const v = d[i] - prev * 0.55; prev = d[i]; d[i] = v; if (Math.abs(v) > mx) mx = Math.abs(v); }
    for (let i = 0; i < len; i++) d[i] /= (mx || 1);
    const fo = Math.floor(sr * 0.004); for (let i = 0; i < fo; i++) d[len - 1 - i] *= i / fo;
    return b;
  }
  function mkNoise(sr, dur) {
    const len = Math.floor(sr * dur), b = ac.createBuffer(1, len, sr), d = b.getChannelData(0);
    let l = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; l = l * 0.6 + w * 0.4; d[i] = l * 1.6; }
    return b;
  }
  function init() {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
    try { ac = new C({ latencyHint: 'interactive' }); } catch (e) { try { ac = new C(); } catch (e2) { ac = null; return; } }
    master = ac.createGain(); master.gain.value = 0.62;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
    master.connect(comp); comp.connect(ac.destination);
    const sr = ac.sampleRate;
    for (let i = 0; i < 6; i++) crunchB.push(mkCrunch(sr, 0.26, 70 + i * 12));
    for (let i = 0; i < 8; i++) grainB.push(mkCrunch(sr, 0.05, 5 + (i % 4) * 3));
    noiseB = mkNoise(sr, 2.0);
    const src = ac.createBufferSource(); src.buffer = noiseB; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 0.3;
    windG = ac.createGain(); windG.gain.value = 0;
    src.connect(lp); lp.connect(windG); windG.connect(master); src.start(0);
    windG.gain.setTargetAtTime(0.03, ac.currentTime + 0.05, 1.5);
  }
  function unlock() {
    if (!ac) init(); if (!ac) return;
    if (ac.state !== 'running') { try { ac.resume(); } catch (e) { } unlockedAt = performance.now(); }
    if (!silentOk) {
      try { const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0); } catch (e) { }
      if (ac.state === 'running') silentOk = true;
    }
  }
  const ok = () => ac && (ac.state === 'running' || performance.now() - unlockedAt < 700);
  function out(vol, pan) {
    const g = ac.createGain(); g.gain.value = vol;
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan || 0, -0.8, 0.8); g.connect(p); p.connect(master); }
    else g.connect(master);
    return g;
  }
  function crunch(vol, pan, rate, delay) {
    if (!ok()) return;
    const t = ac.currentTime + (delay || 0);
    const s = ac.createBufferSource(); s.buffer = crunchB[(Math.random() * crunchB.length) | 0];
    s.playbackRate.value = (rate || 1) * (0.9 + Math.random() * 0.2);
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 320;
    const pk = ac.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2800; pk.Q.value = 0.7; pk.gain.value = 3;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    s.connect(hp); hp.connect(pk); pk.connect(lp); lp.connect(out(vol, pan)); s.start(t);
  }
  function thud(vol, delay) {
    if (!ok()) return;
    const t = ac.currentTime + (delay || 0);
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.14);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.22);
  }
  function grain(vol, pan) {
    if (!ok()) return;
    const n = performance.now(); if (n - lastGrain < 32) return; lastGrain = n;
    const s = ac.createBufferSource(); s.buffer = grainB[(Math.random() * grainB.length) | 0];
    s.playbackRate.value = 0.85 + Math.random() * 0.35;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7500;
    s.connect(hp); hp.connect(lp); lp.connect(out(vol, pan)); s.start();
  }
  function scrape(vol, pan) {
    if (!ok()) return;
    const n = performance.now(); if (n - lastGrain < 60) return; lastGrain = n;
    const s = ac.createBufferSource(); s.buffer = grainB[(Math.random() * grainB.length) | 0];
    s.playbackRate.value = 0.5 + Math.random() * 0.2;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    s.connect(lp); lp.connect(out(vol, pan)); s.start();
  }
  function squelch(vol, pan) {
    if (!ok()) return;
    const t = ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noiseB;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(1300, t); bp.frequency.exponentialRampToValueAtTime(260, t + 0.2);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    s.connect(bp); bp.connect(g); g.connect(out(1, pan)); s.start(t, Math.random() * 1.5, 0.3);
    thud(vol * 0.5);
  }
  function plink(vol, pan) {
    if (!ok()) return;
    const n = performance.now(); if (n - lastPlink < 380) return; lastPlink = n;
    const t = ac.currentTime, f = 1300 + Math.random() * 700;
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.08);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(out(1, pan)); o.start(t); o.stop(t + 0.25);
  }
  function tink(vol, f, delay) {
    if (!ok()) return;
    const t = ac.currentTime + (delay || 0);
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = ac.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.76;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    const g2 = ac.createGain(); g2.gain.value = 0.25;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(master); o.start(t); o2.start(t); o.stop(t + 1); o2.stop(t + 1);
  }
  function sparkle() {
    const n = performance.now(); if (n - lastTink < 700) return; lastTink = n;
    tink(0.012, 2600 + Math.random() * 1800);
  }
  function chirp(pan) {
    if (!ok()) return;
    const t0 = ac.currentTime;
    for (let k = 0; k < 2; k++) {
      const t = t0 + k * 0.14 + Math.random() * 0.02;
      const o = ac.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(3900, t); o.frequency.linearRampToValueAtTime(5400, t + 0.025); o.frequency.linearRampToValueAtTime(3700, t + 0.075);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(g); g.connect(out(1, pan)); o.start(t); o.stop(t + 0.1);
    }
  }
  function sunrise() {
    if (!ac) return;
    const t0 = ac.currentTime + 0.05;
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66];
    notes.forEach((f, i) => {
      const t = t0 + i * 0.16;
      const o = ac.createOscillator(); o.type = i < 2 ? 'triangle' : 'sine'; o.frequency.value = f;
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 6.5);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 6.6);
    });
    const s = ac.createBufferSource(); s.buffer = noiseB; s.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(200, t0); lp.frequency.exponentialRampToValueAtTime(1400, t0 + 2.2); lp.frequency.exponentialRampToValueAtTime(300, t0 + 5);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.03, t0 + 1.8); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 5);
    s.connect(lp); lp.connect(g); g.connect(master); s.start(t0); s.stop(t0 + 5.1);
  }
  function regrow() {
    if (!ac) return;
    for (let i = 0; i < 14; i++) tink(0.014, 1800 + i * 140 + Math.random() * 200, 1 + i * 0.5 + Math.random() * 0.3);
  }
  function wind(level) { if (ac && windG) windG.gain.setTargetAtTime(level, ac.currentTime, 0.7); }
  return { unlock, crunch, thud, grain, scrape, squelch, plink, sparkle, chirp, sunrise, regrow, wind, get ready() { return !!ac; } };
})();

['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'].forEach(ev =>
  window.addEventListener(ev, () => Snd.unlock(), { capture: true, passive: true }));

/* =====================================================================
   LAYOUT / LAYERS
   ===================================================================== */
let W = 0, H = 0, DPR = 1, U = 1, qual = 1, SPR = 2;
let brickTopY = 0, brickTopH = 0, brickFrontY = 0, brickFrontH = 0, fieldTop = 0;
const ps = y => U * (0.8 + 0.38 * clamp((y - fieldTop) / (H - fieldTop), 0, 1));

let tiles = null;
let bgC, wetC, wetG, debC, debG, grC, grG, frC, frG, rimeC, lightC, lightG, sunC, holeC, holeG, HS = 1, holesAny = false;
let dampPat, damp = 0, dampDrawn = 0;
let wetPat, deepPat, midPat;
let SP = [], capIdx = [], bareIdx = [], DEB = [], BLOT, STEAM, SPARK, TW, BIRD = {}, LEAF = [];
let clumps = [];

function noiseField(size, rng, octs) {
  const out = new Float32Array(size * size);
  for (const [f, a] of octs) {
    const gg = new Float32Array(f * f); for (let i = 0; i < gg.length; i++) gg[i] = rng();
    const cs = size / f;
    for (let y = 0; y < size; y++) {
      const gy = y / cs, y0 = Math.floor(gy), ty = sm(gy - y0), r0 = (y0 % f) * f, r1 = ((y0 + 1) % f) * f;
      for (let x = 0; x < size; x++) {
        const gx = x / cs, x0 = Math.floor(gx), tx = sm(gx - x0), c0 = x0 % f, c1 = (x0 + 1) % f;
        const a0 = gg[r0 + c0] + (gg[r0 + c1] - gg[r0 + c0]) * tx, a1 = gg[r1 + c0] + (gg[r1 + c1] - gg[r1 + c0]) * tx;
        out[y * size + x] += a * (a0 + (a1 - a0) * ty);
      }
    }
  }
  return out;
}
function soilTile(size, seed, dark, light, o) {
  const rng = mulberry(seed);
  const n = noiseField(size, rng, [[4, 0.3], [8, 0.25], [16, 0.2], [32, 0.13], [128, 0.12]]);
  const c = mk(size, size), g = c.getContext('2d'), img = g.createImageData(size, size), d = img.data;
  for (let i = 0; i < size * size; i++) {
    const v = clamp((n[i] - 0.5) * o.contrast + 0.5, 0, 1);
    let r = lerp(dark[0], light[0], v), gg = lerp(dark[1], light[1], v), b = lerp(dark[2], light[2], v);
    const j = (rng() - 0.5) * o.jit; r += j; gg += j; b += j;
    const q = rng();
    if (q < o.grain) { const k = o.grainAmt * (0.5 + rng()); r += k; gg += k * 0.94; b += k * 0.84; }
    else if (q < o.grain * 2.2) { const k = -o.darkAmt * (0.5 + rng()); r += k; gg += k; b += k; }
    d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
function buildTiles() {
  tiles = {
    field: soilTile(512, 11, [92, 71, 54], [156, 128, 102], { contrast: 1.5, jit: 14, grain: 0.03, grainAmt: 44, darkAmt: 30 }),
    bed: soilTile(512, 23, [54, 40, 31], [106, 82, 63], { contrast: 1.5, jit: 12, grain: 0.03, grainAmt: 30, darkAmt: 22 }),
    wet: soilTile(512, 37, [46, 32, 24], [92, 68, 51], { contrast: 1.4, jit: 10, grain: 0.022, grainAmt: 46, darkAmt: 18 }),
    mid: soilTile(512, 39, [36, 25, 18], [74, 54, 40], { contrast: 1.35, jit: 9, grain: 0.02, grainAmt: 40, darkAmt: 14 }),
    deep: soilTile(512, 41, [30, 21, 15], [62, 45, 33], { contrast: 1.3, jit: 8, grain: 0.015, grainAmt: 30, darkAmt: 10 }),
  };
}
function fillPat(g, tile, x, y, w, h) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = g.createPattern(tile, 'repeat');
  g.fillRect(Math.floor(x * DPR), Math.floor(y * DPR), Math.ceil(w * DPR), Math.ceil(h * DPR)); g.restore();
}

/* ---------- background: field soil, flower bed with pansies, brick edge ---------- */
function buildBG() {
  const rng = mulberry(777);
  bgC = mk(W * DPR, H * DPR); const g = bgC.getContext('2d');
  fillPat(g, tiles.field, 0, 0, W, H);
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  // large tonal variation
  for (let i = 0; i < 46; i++) {
    const x = rng() * W, y = fieldTop + rng() * (H - fieldTop), r = (60 + rng() * 170) * U, dk = rng() < 0.55;
    g.save(); g.translate(x, y); g.scale(1, 0.62);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, dk ? 'rgba(55,38,27,0.16)' : 'rgba(200,175,150,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
  }
  // dry grass bits
  for (let i = 0; i < 46; i++) {
    const x = rng() * W, y = fieldTop + rng() * (H - fieldTop), s = ps(y), l = (8 + rng() * 18) * s, a = rng() * PI;
    g.strokeStyle = `rgba(${170 + rng() * 30 | 0},${148 + rng() * 25 | 0},${100 + rng() * 20 | 0},0.75)`;
    g.lineWidth = (0.7 + rng() * 0.8) * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.3, x + Math.cos(a) * l, y + Math.sin(a) * l * 0.6); g.stroke();
  }
  // clods
  for (let i = 0; i < 260; i++) {
    const x = rng() * W, y = fieldTop + rng() * (H - fieldTop), s = ps(y), r = (1.6 + rng() * 4.2) * s;
    const P = []; const n = 6 + (rng() * 3 | 0);
    for (let k = 0; k < n; k++) { const a = k / n * TAU, j = 0.7 + rng() * 0.5; P.push([x + Math.cos(a) * r * j, y + Math.sin(a) * r * j * 0.75]); }
    g.save(); g.translate(r * 0.3, r * 0.4); g.fillStyle = 'rgba(30,20,13,0.4)'; smoothClosed(g, P); g.fill(); g.restore();
    const b = 95 + rng() * 45; g.fillStyle = rgb([b, b * 0.78, b * 0.6]); smoothClosed(g, P); g.fill();
    g.fillStyle = 'rgba(235,210,180,0.22)'; g.beginPath(); g.ellipse(x - r * 0.25, y - r * 0.3, r * 0.45, r * 0.25, 0, 0, TAU); g.fill();
  }
  // pebbles
  for (let i = 0; i < 64; i++) {
    const x = rng() * W, y = fieldTop + 10 + rng() * (H - fieldTop), s = ps(y), r = (2.5 + rng() * 6.5) * s, rot = rng() * PI;
    const col = [150 + rng() * 70, 142 + rng() * 58, 128 + rng() * 50];
    g.fillStyle = 'rgba(28,18,11,0.4)'; g.beginPath(); g.ellipse(x + r * 0.25, y + r * 0.35, r * 1.05, r * 0.72, rot, 0, TAU); g.fill();
    const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.15);
    gr.addColorStop(0, rgb(col.map(v => Math.min(255, v + 45)))); gr.addColorStop(0.55, rgb(col)); gr.addColorStop(1, rgb(col.map(v => v * 0.55)));
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * 0.7, rot, 0, TAU); g.fill();
  }
  // flower bed soil
  fillPat(g, tiles.bed, 0, 0, W, brickTopY + 4);
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  // bark mulch chips
  for (let i = 0; i < 150; i++) {
    const x = rng() * W, y = rng() * brickTopY, l = (5 + rng() * 9) * U, w = (2 + rng() * 2.5) * U, a = rng() * PI;
    const b = 110 + rng() * 60;
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = 'rgba(20,12,8,0.35)'; rr(g, -l / 2 + 1, -w / 2 + 1, l, w, w / 2); g.fill();
    g.fillStyle = rgb([b, b * 0.62, b * 0.4]); rr(g, -l / 2, -w / 2, l, w, w / 2); g.fill();
    g.restore();
  }
  // rime layer (frost on bricks / leaves), drawn here too
  rimeC = mk(W * DPR, (fieldTop + 6) * DPR); const rg = rimeC.getContext('2d'); rg.setTransform(DPR, 0, 0, DPR, 0, 0);
  // bed rime speckles
  for (let i = 0; i < 1400; i++) {
    const x = rng() * W, y = rng() * brickTopY; rg.fillStyle = `rgba(240,246,255,${0.25 + rng() * 0.45})`;
    rg.beginPath(); rg.arc(x, y, (0.35 + rng() * 0.8) * U, 0, TAU); rg.fill();
  }
  drawPansyBed(g, rg, rng);
  drawBricks(g, rg, rng);
  // contact shadow under bricks
  const gr2 = g.createLinearGradient(0, fieldTop, 0, fieldTop + 18 * U);
  gr2.addColorStop(0, 'rgba(25,16,10,0.5)'); gr2.addColorStop(1, 'rgba(25,16,10,0)');
  g.fillStyle = gr2; g.fillRect(0, fieldTop, W, 18 * U);
}

const PANSY = [
  { up: [96, 58, 168], side: [112, 74, 182], low: [118, 80, 190], bl: [38, 18, 60] },
  { up: [248, 206, 42], side: [250, 214, 52], low: [252, 220, 64], bl: [70, 32, 46] },
  { up: [124, 76, 176], side: [244, 240, 246], low: [248, 245, 250], bl: [88, 50, 128] },
  { up: [238, 138, 40], side: [244, 152, 48], low: [246, 160, 56], bl: [92, 36, 22] },
  { up: [200, 172, 226], side: [214, 190, 236], low: [224, 204, 242], bl: [90, 60, 140] },
  { up: [250, 246, 238], side: [252, 250, 244], low: [252, 250, 244], bl: [235, 200, 60] },
];
function drawPansyBed(g, rg, rng) {
  const rows = [{ y: brickTopY * 0.2, off: 0 }, { y: brickTopY * 0.74, off: 78 * U }];
  for (const row of rows) {
    for (let x = row.off - 40 * U; x < W + 80 * U; x += 152 * U * (0.9 + rng() * 0.2)) {
      pansyPlant(g, rg, x + (rng() - 0.5) * 30 * U, row.y + (rng() - 0.5) * 14 * U, U * (0.9 + rng() * 0.22), rng);
    }
  }
}
function pLeafPath(g, len, wid) {
  g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.25, -wid * 0.95, len * 0.85, -wid * 0.8, len, 0);
  g.bezierCurveTo(len * 0.85, wid * 0.8, len * 0.25, wid * 0.95, 0, 0);
}
function pansyPlant(g, rg, x, y, s, rng) {
  const n = 9 + (rng() * 4 | 0);
  g.fillStyle = 'rgba(20,14,8,0.35)'; g.beginPath(); g.ellipse(x + 4 * s, y + 6 * s, 46 * s, 26 * s, 0, 0, TAU); g.fill();
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU, len = (26 + rng() * 16) * s, wid = len * (0.42 + rng() * 0.12);
    const ox = Math.cos(a) * 6 * s, oy = Math.sin(a) * 4 * s;
    const base = [42 + rng() * 18, 84 + rng() * 26, 40 + rng() * 14];
    g.save(); g.translate(x + ox, y + oy); g.rotate(a); g.scale(1, 0.8);
    pLeafPath(g, len, wid);
    const gr = g.createLinearGradient(0, -wid, 0, wid);
    gr.addColorStop(0, rgb(base.map(v => v * 1.35))); gr.addColorStop(1, rgb(base.map(v => v * 0.75)));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(20,40,18,0.35)'; g.lineWidth = 0.8 * s; g.stroke();
    g.strokeStyle = 'rgba(170,205,140,0.45)'; g.lineWidth = 0.9 * s; g.beginPath(); g.moveTo(len * 0.06, 0); g.lineTo(len * 0.9, 0); g.stroke();
    for (let k = 1; k < 4; k++) { const px = len * k / 4.4; g.beginPath(); g.moveTo(px, 0); g.lineTo(px + len * 0.12, -wid * 0.45); g.moveTo(px, 0); g.lineTo(px + len * 0.12, wid * 0.45); g.lineWidth = 0.5 * s; g.stroke(); }
    g.restore();
    // frost on leaf edges
    rg.save(); rg.translate(x + ox, y + oy); rg.rotate(a); rg.scale(1, 0.8);
    pLeafPath(rg, len, wid); rg.strokeStyle = 'rgba(236,243,252,0.38)'; rg.lineWidth = 1.0 * s; rg.stroke();
    rg.restore();
    for (let k = 0; k < 14; k++) { const t = 0.15 + rng() * 0.75, q = (rng() - 0.5) * wid * 0.9; rg.fillStyle = `rgba(240,246,255,${0.3 + rng() * 0.4})`; rg.beginPath(); rg.arc(x + ox + Math.cos(a) * len * t - Math.sin(a) * q, y + oy + (Math.sin(a) * len * t + Math.cos(a) * q) * 0.8, (0.4 + rng() * 0.6) * s, 0, TAU); rg.fill(); }
  }
  const nf = 2 + (rng() * 2 | 0);
  for (let i = 0; i < nf; i++) {
    const fx = x + (rng() - 0.5) * 40 * s, fy = y + (rng() - 0.6) * 24 * s, r = (16 + rng() * 5) * s;
    pansy(g, fx, fy, r, PANSY[(rng() * PANSY.length) | 0], (rng() - 0.5) * 0.6);
    for (let k = 0; k < 10; k++) { const a2 = rng() * TAU, d2 = r * (0.5 + rng() * 0.45); rg.fillStyle = `rgba(240,246,255,${0.3 + rng() * 0.35})`; rg.beginPath(); rg.arc(fx + Math.cos(a2) * d2, fy + Math.sin(a2) * d2, (0.4 + rng() * 0.5) * s, 0, TAU); rg.fill(); }
  }
}
function petal(g, x, y, rx, ry, rot, col, cx, cy) {
  g.save(); g.translate(x, y); g.rotate(rot);
  const gr = g.createRadialGradient(cx - x, cy - y, 0, 0, 0, Math.max(rx, ry) * 1.3);
  gr.addColorStop(0, rgb(col.map(v => v * 0.8))); gr.addColorStop(0.6, rgb(col)); gr.addColorStop(1, rgb(col.map(v => Math.min(255, v * 1.08 + 10))));
  g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 0.6; g.stroke();
  g.restore();
}
function pansy(g, x, y, r, P, rot) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = 'rgba(15,10,5,0.3)'; g.beginPath(); g.ellipse(2, 3, r * 1.05, r * 0.95, 0, 0, TAU); g.fill();
  petal(g, -r * 0.36, -r * 0.42, r * 0.55, r * 0.6, -0.35, P.up, 0, 0);
  petal(g, r * 0.36, -r * 0.42, r * 0.55, r * 0.6, 0.35, P.up, 0, 0);
  petal(g, -r * 0.56, r * 0.06, r * 0.5, r * 0.44, -0.2, P.side, 0, 0);
  petal(g, r * 0.56, r * 0.06, r * 0.5, r * 0.44, 0.2, P.side, 0, 0);
  petal(g, 0, r * 0.42, r * 0.64, r * 0.55, 0, P.low, 0, 0);
  const gr = g.createRadialGradient(0, r * 0.12, 0, 0, r * 0.12, r * 0.5);
  gr.addColorStop(0, rgb(P.bl, 0.95)); gr.addColorStop(0.55, rgb(P.bl, 0.6)); gr.addColorStop(1, rgb(P.bl, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(0, r * 0.12, r * 0.5, 0, TAU); g.fill();
  g.strokeStyle = rgb(P.bl, 0.7); g.lineWidth = 0.6;
  for (let i = 0; i < 9; i++) { const a = PI * 0.15 + i / 8 * PI * 0.7; g.beginPath(); g.moveTo(0, r * 0.08); g.lineTo(Math.cos(a) * r * 0.55, r * 0.08 + Math.sin(a) * r * 0.55); g.stroke(); }
  g.fillStyle = '#f2c81e'; g.beginPath(); g.ellipse(0, r * 0.06, r * 0.13, r * 0.1, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(-r * 0.12, r * 0.02, r * 0.05, 0, TAU); g.arc(r * 0.12, r * 0.02, r * 0.05, 0, TAU); g.fill();
  g.restore();
}
function drawBricks(g, rg, rng) {
  const y0 = brickTopY, th = brickTopH, fy = brickFrontY, fh = brickFrontH;
  g.fillStyle = '#a39b90'; g.fillRect(0, y0 - 1, W, th + fh + 1);
  const bw = 122 * U, gap = 3.4 * U;
  let x = -rng() * bw;
  while (x < W) {
    const w = bw * (0.95 + rng() * 0.1);
    const base = [156 + rng() * 38, 66 + rng() * 26, 46 + rng() * 18];
    if (rng() < 0.22) { base[0] -= 26; base[1] -= 12; base[2] -= 8; }
    const top = base.map((v, i) => Math.min(255, v * 1.12 + [10, 8, 8][i]));
    let gr = g.createLinearGradient(0, y0, 0, y0 + th);
    gr.addColorStop(0, rgb(top.map(v => v * 0.9))); gr.addColorStop(1, rgb(top));
    g.fillStyle = gr; rr(g, x + gap / 2, y0 + 0.5, w - gap, th - 0.5, 1.6 * U); g.fill();
    gr = g.createLinearGradient(0, fy, 0, fy + fh);
    gr.addColorStop(0, rgb(base)); gr.addColorStop(1, rgb(base.map(v => v * 0.7)));
    g.fillStyle = gr; rr(g, x + gap / 2, fy + 0.8, w - gap, fh - 1.6, 1.6 * U); g.fill();
    g.fillStyle = 'rgba(255,226,200,0.28)'; g.fillRect(x + gap / 2 + 1, fy - 0.2, w - gap - 2, 1.3 * U);
    for (let k = 0; k < 110; k++) {
      const px = x + gap / 2 + rng() * (w - gap), py = y0 + rng() * (th + fh), d = rng() < 0.55;
      g.fillStyle = d ? 'rgba(70,28,18,0.35)' : 'rgba(235,175,145,0.25)';
      g.fillRect(px, py, (0.6 + rng() * 1.5) * U, (0.6 + rng() * 1.2) * U);
    }
    if (rng() < 0.5) { // chipped corner
      const cx = x + gap / 2 + (rng() < 0.5 ? 0 : w - gap), cy = fy;
      g.fillStyle = 'rgba(120,70,55,0.9)'; g.beginPath(); g.moveTo(cx, cy - 3 * U); g.lineTo(cx + (cx > x + w / 2 ? -7 : 7) * U, cy); g.lineTo(cx, cy + 5 * U); g.fill();
    }
    // rime on top face
    for (let k = 0; k < 260; k++) {
      const px = x + gap / 2 + rng() * (w - gap), py = y0 + rng() * th;
      rg.fillStyle = `rgba(242,247,255,${0.35 + rng() * 0.5})`; rg.beginPath(); rg.arc(px, py, (0.4 + rng() * 1.0) * U, 0, TAU); rg.fill();
    }
    rg.fillStyle = 'rgba(232,240,250,0.4)'; rr(rg, x + gap / 2, y0 + 0.5, w - gap, th - 0.5, 1.6 * U); rg.fill();
    for (let k = 0; k < 70; k++) {
      const px = x + gap / 2 + rng() * (w - gap), py = fy + rng() * fh * 0.5;
      rg.fillStyle = `rgba(242,247,255,${0.25 + rng() * 0.4})`; rg.fillRect(px, py, (0.6 + rng()) * U, (0.6 + rng()) * U);
    }
    x += w;
  }
  // moss bits in joints & soil splash at bottom
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${70 + rng() * 30 | 0},${110 + rng() * 30 | 0},${50 + rng() * 20 | 0},0.7)`; g.beginPath(); g.arc(rng() * W, fy + fh - rng() * 6 * U, (0.8 + rng() * 1.6) * U, 0, TAU); g.fill(); }
  const gr = g.createLinearGradient(0, fy + fh, 0, fy + fh - 12 * U);
  gr.addColorStop(0, 'rgba(70,48,34,0.55)'); gr.addColorStop(1, 'rgba(70,48,34,0)');
  g.fillStyle = gr; g.fillRect(0, fy + fh - 12 * U, W, 12 * U);
}

/* ---------- sprites ---------- */
function pip(P, x, y) {
  let ins = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const xi = P[i][0], yi = P[i][1], xj = P[j][0], yj = P[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}
function cropSprite(c, ax, ay) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, w = c.width, h = c.height;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 3) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { c, cw: w / SPR, ch: h / SPR, ax, ay };
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(h - 1, y1 + 1);
  const n = mk(x1 - x0 + 1, y1 - y0 + 1); n.getContext('2d').drawImage(c, -x0, -y0);
  return { c: n, cw: n.width / SPR, ch: n.height / SPR, ax: ax - x0 / SPR, ay: ay - y0 / SPR };
}
/* one patch of needle ice: a bundle of thin ice needles, often carrying a lifted plate of soil crust */
function makeClumpSprite(rng, bare) {
  const cw = 124, ch = 104, ax = 62, ay = 66;
  const c = mk(cw * SPR, ch * SPR), g = c.getContext('2d'); g.scale(SPR, SPR);
  const pw = bare ? 42 + rng() * 24 : 56 + rng() * 30, pd = pw * (0.36 + rng() * 0.08), rx = pw / 2, ry = pd / 2;
  const colH = bare ? 15 + rng() * 9 : 12 + rng() * 8;
  const tilt = (rng() - 0.5) * (bare ? 0.2 : 0.42);
  const hAt = x => colH * (1 + tilt * (x - ax) / rx);
  const P = [], np = 13;
  for (let i = 0; i < np; i++) { const a = i / np * TAU + (rng() - 0.5) * 0.3, j = 0.72 + rng() * 0.36; P.push([ax + Math.cos(a) * rx * j, ay + Math.sin(a) * ry * j]); }
  const blobs = [[ax, ay, rx, ry]];
  if (bare) for (let i = 0; i < 3; i++) { const a = rng() * TAU; blobs.push([ax + Math.cos(a) * rx * 0.55, ay + Math.sin(a) * ry * 0.5, rx * (0.45 + rng() * 0.25), ry * (0.5 + rng() * 0.3)]); }
  const inside = (x, y) => bare ? blobs.some(b => ((x - b[0]) / b[2]) ** 2 + ((y - b[1]) / b[3]) ** 2 < 1) : pip(P, x, y);
  const dome = (x, y) => { let m = 0; for (const b of blobs) { const d = ((x - b[0]) / b[2]) ** 2 + ((y - b[1]) / b[3]) ** 2; m = Math.max(m, 1 - d); } return m; };
  // contact shadow on the soil
  g.save(); g.translate(ax - 2, ay + 2); g.scale(1, 0.42);
  let gr = g.createRadialGradient(0, 0, 0, 0, 0, rx + 8);
  gr.addColorStop(0, 'rgba(22,14,9,0.55)'); gr.addColorStop(0.65, 'rgba(22,14,9,0.24)'); gr.addColorStop(1, 'rgba(22,14,9,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx + 8, 0, TAU); g.fill(); g.restore();
  // shaded hollow under the crust
  if (!bare) {
    g.fillStyle = 'rgb(100,108,122)';
    const Pi = P.map(p => [ax + (p[0] - ax) * 0.88, ay + (p[1] - ay) * 0.85]);
    for (let k = 0; k <= 5; k++) { g.save(); g.translate(0, -hAt(ax) * k / 5); smoothClosed(g, Pi); g.fill(); g.restore(); }
  }
  // needles, back to front
  const nN = Math.round(pw * pd * (bare ? 0.38 : 0.2));
  const pts = []; let guard = 0;
  while (pts.length < nN && guard++ < nN * 10) { const x = ax + (rng() * 2 - 1) * rx * 1.3, y = ay + (rng() * 2 - 1) * ry * 1.3; if (inside(x, y)) pts.push([x, y]); }
  pts.sort((a, b) => a[1] - b[1]);
  const bandF = (!bare && rng() < 0.65) ? 0.35 + rng() * 0.35 : -1;
  const hn0 = rng() * 6, hn1 = rng() * 6;
  g.lineCap = 'round';
  for (const [bx, by] of pts) {
    const u = (bx - ax) / rx, v = (by - ay) / ry;
    let h = hAt(bx);
    if (bare) h *= (0.5 + 0.5 * Math.sqrt(clamp(dome(bx, by), 0, 1))) * (0.85 + 0.25 * (0.5 + 0.5 * Math.sin(u * 2.4 + hn0) * Math.cos(v * 2 + hn1))) + (rng() - 0.5) * 0.18;
    else h *= 1 + (rng() - 0.5) * 0.05;
    const lean = (rng() - 0.5) * 0.16 + u * 0.08;
    const tx = bx + lean * h, ty = by - h;
    const fr = clamp(0.5 + v * 0.5, 0, 1), lw = 0.7 + rng() * 1.1, dark = rng() < 0.12;
    g.strokeStyle = dark ? 'rgba(90,102,118,0.5)' : `rgba(${186 + fr * 32 | 0},${198 + fr * 28 | 0},${212 + fr * 24 | 0},0.84)`;
    g.lineWidth = lw; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
    if (!dark) {
      const s0 = 0.22 + rng() * 0.22;
      g.strokeStyle = 'rgba(251,253,255,0.93)'; g.lineWidth = lw * 0.75;
      g.beginPath(); g.moveTo(lerp(bx, tx, s0), lerp(by, ty, s0)); g.lineTo(tx, ty); g.stroke();
      if (rng() < 0.25) { g.strokeStyle = '#fff'; g.lineWidth = 0.45; g.beginPath(); g.moveTo(lerp(bx, tx, 0.5) + 0.3, lerp(by, ty, 0.5)); g.lineTo(tx + 0.3, ty); g.stroke(); }
    }
    g.strokeStyle = 'rgba(104,82,64,0.62)'; g.lineWidth = lw; g.beginPath(); g.moveTo(bx, by); g.lineTo(lerp(bx, tx, 0.13), lerp(by, ty, 0.13)); g.stroke();
    if (bandF > 0) { g.fillStyle = 'rgba(112,88,68,0.55)'; g.fillRect(lerp(bx, tx, bandF) - lw * 0.6, lerp(by, ty, bandF) - 0.6, lw * 1.2, 1.3); }
    if (bare) { g.fillStyle = rng() < 0.06 ? 'rgba(98,74,56,0.9)' : 'rgba(255,255,255,0.96)'; g.beginPath(); g.arc(tx, ty, 0.45 + rng() * 0.5, 0, TAU); g.fill(); }
  }
  // rounded shading on the sides of the bundle
  g.globalCompositeOperation = 'source-atop';
  gr = g.createLinearGradient(ax - rx, 0, ax + rx, 0);
  gr.addColorStop(0, 'rgba(105,124,150,0.42)'); gr.addColorStop(0.28, 'rgba(105,124,150,0)'); gr.addColorStop(0.72, 'rgba(105,124,150,0)'); gr.addColorStop(1, 'rgba(105,124,150,0.32)');
  g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
  g.globalCompositeOperation = 'source-over';
  if (!bare) {
    const Pc = P.map(p => [p[0], p[1] - hAt(p[0])]);
    g.save(); g.translate(0, 2.6); smoothClosed(g, Pc); g.fillStyle = 'rgb(98,74,56)'; g.fill(); g.restore();
    const cx = ax, cy = ay - colH;
    const sc = [122 + rng() * 20, 99 + rng() * 14, 77 + rng() * 11];
    smoothClosed(g, Pc);
    gr = g.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    gr.addColorStop(0, rgb(sc.map(v => v * 1.13))); gr.addColorStop(1, rgb(sc.map(v => v * 0.85)));
    g.fillStyle = gr; g.fill();
    g.save(); smoothClosed(g, Pc); g.clip();
    for (let k = 0; k < 7; k++) {
      const px = cx + (rng() - 0.5) * pw, py = cy + (rng() - 0.5) * pd * 1.2, r = 5 + rng() * 10, dk = rng() < 0.5;
      const bg2 = g.createRadialGradient(px, py, 0, px, py, r); bg2.addColorStop(0, dk ? 'rgba(60,42,30,0.28)' : 'rgba(190,165,138,0.25)'); bg2.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = bg2; g.fillRect(px - r, py - r, r * 2, r * 2);
    }
    for (let k = 0; k < 150; k++) {
      const px = cx + (rng() - 0.5) * pw * 1.15, py = cy + (rng() - 0.5) * pd * 1.6, b = 60 + rng() * 115, r = 0.35 + rng() * 0.95;
      g.fillStyle = rgb([b, b * 0.78, b * 0.6], 0.65); g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
      if (r > 0.9 && rng() < 0.5) { g.fillStyle = 'rgba(225,200,170,0.5)'; g.beginPath(); g.arc(px - r * 0.3, py - r * 0.35, r * 0.45, 0, TAU); g.fill(); }
    }
    for (let k = 0; k < 55; k++) {
      const px = cx + (rng() - 0.5) * pw * 1.15, py = cy + (rng() - 0.5) * pd * 1.6;
      g.fillStyle = `rgba(245,250,255,${0.3 + rng() * 0.5})`; g.beginPath(); g.arc(px, py, 0.3 + rng() * 0.6, 0, TAU); g.fill();
    }
    if (rng() < 0.45) { // a crack showing the ice underneath
      const pts2 = []; let x = cx - rx * 0.9, y = cy + (rng() - 0.5) * pd * 0.5;
      while (x < cx + rx * 0.9) { pts2.push([x, y]); x += 4 + rng() * 6; y += (rng() - 0.5) * 4; }
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(38,26,18,0.55)'; g.lineWidth = 0.9; g.beginPath(); pts2.forEach(p => g.lineTo(p[0], p[1])); g.stroke();
      g.strokeStyle = 'rgba(200,175,150,0.35)'; g.lineWidth = 0.6; g.beginPath(); pts2.forEach(p => g.lineTo(p[0], p[1] + 0.9)); g.stroke();
    }
    if (rng() < 0.3) { // a little pebble lifted up with the crust
      const px = cx + (rng() - 0.5) * pw * 0.5, py = cy + (rng() - 0.5) * pd * 0.4, r = 2 + rng() * 2.5;
      g.fillStyle = 'rgba(30,20,12,0.45)'; g.beginPath(); g.ellipse(px + 0.8, py + 1, r, r * 0.7, 0, 0, TAU); g.fill();
      const pg = g.createRadialGradient(px - r * 0.3, py - r * 0.35, 0.2, px, py, r * 1.1);
      pg.addColorStop(0, 'rgb(214,206,190)'); pg.addColorStop(1, 'rgb(128,120,108)');
      g.fillStyle = pg; g.beginPath(); g.ellipse(px, py, r, r * 0.7, 0, 0, TAU); g.fill();
    }
    g.restore();
    for (let k = 0; k < 6; k++) { const p = Pc[(rng() * np) | 0]; if (p[1] < cy) continue; g.fillStyle = 'rgba(72,52,38,0.9)'; g.beginPath(); g.arc(p[0] + (rng() - 0.5) * 6, p[1] + 4 + rng() * 2.5, 0.6 + rng() * 0.9, 0, TAU); g.fill(); }
  }
  const cr = cropSprite(c, ax, ay);
  return { c: cr.c, cw: cr.cw, ch: cr.ch, ax: cr.ax, ay: cr.ay, colH, pw, pd, bare };
}
function makeDebris(rng) {
  const cw = 46, ch = 26, c = mk(cw * SPR, ch * SPR), g = c.getContext('2d'); g.scale(SPR, SPR);
  g.save(); g.translate(23, 13); g.scale(1, 0.45);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 20); gr.addColorStop(0, 'rgba(232,238,245,0.55)'); gr.addColorStop(1, 'rgba(232,238,245,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 20, 0, TAU); g.fill(); g.restore();
  g.lineCap = 'round';
  for (let i = 0; i < 15; i++) {
    const x = 8 + rng() * 30, y = 7 + rng() * 12, a = (rng() - 0.5) * 1.3 + (rng() < 0.5 ? 0 : PI), l = 3 + rng() * 8;
    const dx = Math.cos(a) * l / 2, dy = Math.sin(a) * l / 2 * 0.6;
    g.strokeStyle = 'rgba(140,156,175,0.6)'; g.lineWidth = 1.8 + rng(); g.beginPath(); g.moveTo(x - dx, y - dy + 0.8); g.lineTo(x + dx, y + dy + 0.8); g.stroke();
    g.strokeStyle = 'rgba(250,252,255,0.95)'; g.lineWidth = 1.1 + rng() * 0.9; g.beginPath(); g.moveTo(x - dx, y - dy); g.lineTo(x + dx, y + dy); g.stroke();
  }
  for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(88,64,47,0.9)'; g.beginPath(); g.arc(6 + rng() * 34, 6 + rng() * 14, 0.6 + rng() * 1.3, 0, TAU); g.fill(); }
  return { c, cw, ch };
}
function makeRadial(size, stops) {
  const c = mk(size, size), g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const s of stops) gr.addColorStop(s[0], s[1]);
  g.fillStyle = gr; g.fillRect(0, 0, size, size); return c;
}
function makeWisp(rng) {
  const w = 96, h = 168, c = mk(w, h), g = c.getContext('2d');
  const blob = makeRadial(64, [[0, 'rgba(255,255,255,0.85)'], [0.4, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]);
  const ph = rng() * TAU;
  for (let i = 0; i < 9; i++) {
    const t = i / 8, y = h - 34 - t * (h - 70), x = w / 2 + Math.sin(t * 4 + ph) * 14 * t, r = 30 - t * 10 + rng() * 6;
    g.globalAlpha = 0.55 - t * 0.25; g.drawImage(blob, x - r, y - r, r * 2, r * 2);
  }
  return c;
}
function makeSpark() {
  const s = 64, c = mk(s, s), g = c.getContext('2d'), h = s / 2;
  let gr = g.createRadialGradient(h, h, 0, h, h, h * 0.45);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,250,235,0.7)'); gr.addColorStop(1, 'rgba(255,240,210,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
  const ray = (a, len, w) => {
    g.save(); g.translate(h, h); g.rotate(a);
    const lg = g.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -w); g.lineTo(len, 0); g.lineTo(0, w); g.closePath(); g.fill(); g.restore();
  };
  ray(0, h, 1.6); ray(PI / 2, h, 1.6); ray(PI / 4, h * 0.45, 1.1); ray(-PI / 4, h * 0.45, 1.1);
  return c;
}
function makeTwig() {
  const len = 178, w = len + 18, h = 50, tipX = 5, midY = 32;
  const c = mk(w * SPR, h * SPR), g = c.getContext('2d'); g.scale(SPR, SPR);
  const pts = []; for (let i = 0; i <= 30; i++) { const u = i / 30; pts.push([tipX + u * len, midY + Math.sin(u * 5.4) * 2.2 - u * u * 3]); }
  const wd = u => 2.4 + u * 7.4;
  const body = () => {
    g.beginPath();
    pts.forEach((p, i) => { const u = i / 30; g.lineTo(p[0], p[1] - wd(u) / 2); });
    for (let i = 30; i >= 0; i--) { const u = i / 30, p = pts[i]; g.lineTo(p[0], p[1] + wd(u) / 2); }
    g.closePath();
  };
  // side branch
  const bu = 0.6, bp = pts[18];
  g.strokeStyle = 'rgb(96,70,48)'; g.lineCap = 'round'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(bp[0], bp[1]); g.quadraticCurveTo(bp[0] - 6, bp[1] - 14, bp[0] - 18, bp[1] - 24); g.stroke();
  g.strokeStyle = 'rgba(170,135,100,0.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(bp[0] - 1, bp[1] - 2); g.quadraticCurveTo(bp[0] - 7, bp[1] - 15, bp[0] - 18, bp[1] - 25); g.stroke();
  body();
  const gr = g.createLinearGradient(0, midY - 9, 0, midY + 6);
  gr.addColorStop(0, 'rgb(170,134,98)'); gr.addColorStop(0.45, 'rgb(112,82,57)'); gr.addColorStop(1, 'rgb(62,44,31)');
  g.fillStyle = gr; g.fill();
  g.save(); body(); g.clip();
  for (let i = 0; i < 70; i++) { const u = Math.random(), p = pts[Math.floor(u * 30)]; g.strokeStyle = 'rgba(45,30,20,0.5)'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(p[0], p[1] + (Math.random() - 0.5) * wd(u) * 0.8); g.lineTo(p[0] + 3 + Math.random() * 5, p[1] + (Math.random() - 0.5) * wd(u) * 0.8); g.stroke(); }
  g.restore();
  for (const u of [0.3, 0.72, 0.88]) { const p = pts[Math.round(u * 30)]; g.fillStyle = 'rgba(70,50,35,0.9)'; g.beginPath(); g.ellipse(p[0], p[1], 1.6, wd(u) * 0.62, 0, 0, TAU); g.fill(); }
  const e = pts[30]; g.fillStyle = 'rgb(206,182,146)'; g.beginPath(); g.ellipse(e[0], e[1], 1.8, wd(1) / 2, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgb(190,165,128)'; g.beginPath(); g.ellipse(tipX + 0.5, midY, 0.9, 0.8, 0, 0, TAU); g.fill();
  const sh = mk(c.width, c.height), sg = sh.getContext('2d'); sg.drawImage(c, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#000'; sg.fillRect(0, 0, sh.width, sh.height);
  return { c, sh, w, h, tx: tipX, ty: midY };
}

/* sparrow: side view facing right, feet at (0,0) */
function sparrowWing(g, pose, far) {
  const up = pose === 'fly1';
  g.save();
  const sx = far ? 8 : 3, sy = far ? -33 : -29;
  g.beginPath(); g.moveTo(sx, sy);
  if (up) { g.bezierCurveTo(sx - 2, sy - 26, sx - 10, sy - 44, sx - 26, sy - 54); g.bezierCurveTo(sx - 28, sy - 40, sx - 26, sy - 20, sx - 20, sy + 2); }
  else { g.bezierCurveTo(sx - 4, sy + 14, sx - 12, sy + 26, sx - 28, sy + 34); g.bezierCurveTo(sx - 30, sy + 20, sx - 26, sy + 8, sx - 20, sy + 2); }
  g.closePath();
  const gr = g.createLinearGradient(sx, sy, sx - 26, up ? sy - 54 : sy + 34);
  gr.addColorStop(0, far ? 'rgb(112,80,52)' : 'rgb(152,110,70)'); gr.addColorStop(0.6, far ? 'rgb(78,56,38)' : 'rgb(110,78,50)'); gr.addColorStop(1, far ? 'rgb(52,38,28)' : 'rgb(66,47,33)');
  g.fillStyle = gr; g.fill();
  g.strokeStyle = far ? 'rgba(30,20,14,0.5)' : 'rgba(40,28,18,0.6)'; g.lineWidth = 0.9;
  for (let i = 0; i < 6; i++) {
    const t = i / 6;
    g.beginPath(); g.moveTo(sx - 8 - t * 6, up ? sy - 10 - t * 6 : sy + 4 + t * 4);
    g.lineTo(sx - 18 - t * 9, up ? sy - 38 + t * 30 : sy + 28 - t * 22); g.stroke();
  }
  if (!far) { g.strokeStyle = 'rgba(240,232,218,0.9)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx - 4, up ? sy - 8 : sy + 6); g.lineTo(sx - 12, up ? sy - 18 : sy + 14); g.stroke(); }
  g.restore();
}
function drawSparrow(g, pose) {
  const fly = pose === 'fly1' || pose === 'fly2';
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (!fly) {
    g.strokeStyle = 'rgb(140,106,90)'; g.lineWidth = 2;
    g.beginPath();
    if (pose === 'hop') { g.moveTo(-2, -11); g.lineTo(-5, -6); g.lineTo(-1, -3); g.moveTo(5, -11); g.lineTo(2, -6); g.lineTo(6, -3); }
    else { g.moveTo(-2, -12); g.lineTo(-3, 0); g.moveTo(5, -12); g.lineTo(6, 0); }
    g.stroke();
    if (pose !== 'hop') { g.lineWidth = 1.3; g.beginPath(); g.moveTo(-3, 0); g.lineTo(-9, 0.8); g.moveTo(-3, 0); g.lineTo(2, 0.8); g.moveTo(6, 0); g.lineTo(0, 0.8); g.moveTo(6, 0); g.lineTo(12, 0.8); g.stroke(); }
  }
  g.save();
  if (pose === 'peck') { g.translate(2, -12); g.rotate(0.8); g.translate(-2, 12); }
  if (pose === 'hop') g.rotate(-0.06);
  if (fly) { g.translate(0, -6); sparrowWing(g, pose, true); }
  // tail
  let gr = g.createLinearGradient(-46, -30, -18, -20);
  gr.addColorStop(0, 'rgb(66,47,34)'); gr.addColorStop(1, 'rgb(108,78,54)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(-16, -24); g.lineTo(-44, -34); g.quadraticCurveTo(-49, -31, -46, -27); g.lineTo(-18, -15); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(40,28,20,0.5)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-20, -20); g.lineTo(-45, -30); g.stroke();
  // body
  g.save(); g.translate(-2, -23); g.rotate(-0.2);
  gr = g.createRadialGradient(-6, -8, 2, 0, 0, 27);
  gr.addColorStop(0, 'rgb(182,142,102)'); gr.addColorStop(0.55, 'rgb(140,102,68)'); gr.addColorStop(1, 'rgb(96,68,46)');
  g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 25, 14.5, 0, 0, TAU); g.fill(); g.restore();
  // belly
  g.save(); g.translate(6, -16); g.rotate(-0.28);
  gr = g.createRadialGradient(2, -3, 1, 0, 0, 18);
  gr.addColorStop(0, 'rgb(226,218,204)'); gr.addColorStop(1, 'rgb(182,172,158)');
  g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 16, 8.5, 0, 0, TAU); g.fill(); g.restore();
  // back streaks
  g.strokeStyle = 'rgba(52,34,22,0.6)'; g.lineWidth = 1.4;
  for (let i = 0; i < 6; i++) { const x = 8 - i * 4.2, y = -35 + i * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 1.6); g.stroke(); }
  if (!fly) {
    g.beginPath(); g.moveTo(11, -31); g.bezierCurveTo(2, -36, -18, -34, -31, -22); g.bezierCurveTo(-20, -16, -4, -17, 8, -21); g.closePath();
    gr = g.createLinearGradient(0, -34, 0, -17); gr.addColorStop(0, 'rgb(156,112,72)'); gr.addColorStop(1, 'rgb(116,80,52)');
    g.fillStyle = gr; g.fill();
    for (let i = 0; i < 5; i++) {
      const x = 6 - i * 6.4, y = -28.5 + i * 1.7;
      g.fillStyle = 'rgba(58,38,24,0.85)'; g.beginPath(); g.ellipse(x, y, 3.5, 1.8, -0.2, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(210,172,122,0.75)'; g.lineWidth = 0.8; g.beginPath(); g.ellipse(x, y, 3.9, 2.2, -0.2, 0.2, PI); g.stroke();
    }
    g.strokeStyle = 'rgba(50,34,24,0.85)'; g.lineWidth = 1;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-6 - i * 2, -21 + i * 0.3); g.lineTo(-29 + i, -21.5 + i * 0.8); g.stroke(); }
    g.strokeStyle = 'rgba(242,236,224,0.95)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(6, -25.2); g.quadraticCurveTo(-4, -27, -14, -24.5); g.stroke();
  }
  // head
  g.save(); g.translate(17, -36);
  gr = g.createRadialGradient(-3, -4, 1, 0, 0, 12);
  gr.addColorStop(0, 'rgb(208,198,186)'); gr.addColorStop(1, 'rgb(170,160,148)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 11.5, 0, TAU); g.fill();
  gr = g.createLinearGradient(-10, -10, 8, -2); gr.addColorStop(0, 'rgb(118,64,36)'); gr.addColorStop(1, 'rgb(146,84,48)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(10.5, -3); g.arc(0, 0, 11.6, -0.3, PI * 1.08, true); g.quadraticCurveTo(-2, 1.5, 10.5, -3); g.closePath(); g.fill();
  g.fillStyle = 'rgb(240,236,228)'; g.beginPath(); g.ellipse(0.5, 5.6, 8, 5, 0.1, 0, TAU); g.fill();
  g.fillStyle = 'rgb(28,22,19)'; g.beginPath(); g.ellipse(-1.5, 6.2, 2.7, 2.3, 0, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(8.5, 2.5); g.quadraticCurveTo(12, 7, 9, 13); g.quadraticCurveTo(4, 15, 2.5, 11.5); g.quadraticCurveTo(6, 8, 8.5, 2.5); g.fill();
  g.strokeStyle = 'rgb(30,24,20)'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(4.5, -1.2); g.lineTo(10.5, -1); g.stroke();
  g.fillStyle = 'rgb(14,10,8)'; g.beginPath(); g.arc(6, -1.6, 2.1, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(6.7, -2.4, 0.65, 0, TAU); g.fill();
  g.restore();
  // beak
  g.fillStyle = 'rgb(56,50,46)'; g.beginPath(); g.moveTo(26.5, -38.5); g.quadraticCurveTo(32, -37.5, 35.5, -35.5); g.quadraticCurveTo(32, -33.5, 26.5, -32.5); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(150,140,130,0.6)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(27.5, -37.2); g.lineTo(33, -36); g.stroke();
  if (fly) sparrowWing(g, pose, false);
  g.restore();
}
function makeBird() {
  const x0 = -66, y0 = -100, w = 128, h = 114, S = DPR * U * 1.5;
  for (const pose of ['stand', 'peck', 'hop', 'fly1', 'fly2']) {
    const c = mk(w * S, h * S), g = c.getContext('2d'); g.scale(S, S); g.translate(-x0, -y0);
    drawSparrow(g, pose);
    BIRD[pose] = { c, ox: -x0, oy: -y0, w, h };
  }
}
function makeLeaves() {
  LEAF = [];
  const S = DPR * U * 1.3;
  { // ginkgo
    const w = 64, h = 64, c = mk(w * S, h * S), g = c.getContext('2d'); g.scale(S, S); g.translate(32, 40);
    g.strokeStyle = 'rgb(170,130,40)'; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(2, 10, -1, 20); g.stroke();
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-26 * Math.cos(0.45), -26 * Math.sin(0.45));
    g.quadraticCurveTo(-26, -24, -6, -31); g.lineTo(0, -24); g.lineTo(6, -31); g.quadraticCurveTo(26, -24, 26 * Math.cos(0.45), -26 * Math.sin(0.45)); g.closePath();
    const gr = g.createRadialGradient(0, -6, 2, 0, -14, 30); gr.addColorStop(0, 'rgb(236,196,70)'); gr.addColorStop(1, 'rgb(222,168,40)');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(176,130,30,0.55)'; g.lineWidth = 0.5;
    for (let i = 0; i < 16; i++) { const a = -PI * 0.86 + i / 15 * PI * 0.72; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 28, Math.sin(a) * 28); g.stroke(); }
    g.fillStyle = 'rgba(140,95,40,0.35)'; g.beginPath(); g.arc(-14, -22, 3, 0, TAU); g.arc(15, -20, 2, 0, TAU); g.fill();
    LEAF.push({ c, w, h, cx: 32, cy: 30 });
  }
  { // cherry leaf
    const w = 76, h = 40, c = mk(w * S, h * S), g = c.getContext('2d'); g.scale(S, S); g.translate(8, 20);
    const pts = []; const L = 60, Wd = 13;
    for (let i = 0; i <= 30; i++) { const u = i / 30; const r = Math.sin(Math.pow(u, 0.8) * PI) * Wd * (1 - u * 0.15) + (i % 2 ? 1.1 : 0) * Math.sin(u * PI); pts.push([u * L, -r]); }
    for (let i = 30; i >= 0; i--) { const u = i / 30; const r = Math.sin(Math.pow(u, 0.8) * PI) * Wd * (1 - u * 0.15) + (i % 2 ? 1.1 : 0) * Math.sin(u * PI); pts.push([u * L, r]); }
    g.beginPath(); pts.forEach(p => g.lineTo(p[0], p[1])); g.closePath();
    const gr = g.createLinearGradient(0, -Wd, L, Wd); gr.addColorStop(0, 'rgb(196,96,46)'); gr.addColorStop(0.5, 'rgb(170,74,40)'); gr.addColorStop(1, 'rgb(150,88,44)');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(110,40,24,0.7)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(-6, 0); g.lineTo(L, 0); g.stroke();
    g.lineWidth = 0.5; for (let i = 1; i < 9; i++) { const x = i * L / 9.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 7, -Wd * 0.7); g.moveTo(x, 0); g.lineTo(x + 7, Wd * 0.7); g.stroke(); }
    g.fillStyle = 'rgba(210,160,60,0.35)'; g.beginPath(); g.ellipse(36, -4, 8, 4, 0.3, 0, TAU); g.fill();
    LEAF.push({ c, w, h, cx: 38, cy: 20 });
  }
  { // zelkova leaf
    const w = 46, h = 26, c = mk(w * S, h * S), g = c.getContext('2d'); g.scale(S, S); g.translate(5, 13);
    const L = 36, Wd = 7.5;
    g.beginPath();
    for (let i = 0; i <= 20; i++) { const u = i / 20; g.lineTo(u * L, -Math.sin(Math.pow(u, 0.7) * PI) * Wd - (i % 2) * 0.8 * Math.sin(u * PI)); }
    for (let i = 20; i >= 0; i--) { const u = i / 20; g.lineTo(u * L, Math.sin(Math.pow(u, 0.7) * PI) * Wd + (i % 2) * 0.8 * Math.sin(u * PI)); }
    g.closePath(); g.fillStyle = 'rgb(160,112,62)'; g.fill();
    g.strokeStyle = 'rgba(90,60,30,0.7)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-3, 0); g.lineTo(L, 0); g.stroke();
    LEAF.push({ c, w, h, cx: 23, cy: 13 });
  }
}
function buildSprites() {
  const rng = mulberry(9001);
  SP = []; capIdx = []; bareIdx = [];
  for (let i = 0; i < 9; i++) { capIdx.push(SP.length); SP.push(makeClumpSprite(rng, false)); }
  for (let i = 0; i < 7; i++) { bareIdx.push(SP.length); SP.push(makeClumpSprite(rng, true)); }
  DEB = []; for (let i = 0; i < 5; i++) DEB.push(makeDebris(rng));
  BLOT = makeRadial(64, [[0, 'rgba(40,27,19,0.9)'], [0.45, 'rgba(40,27,19,0.55)'], [1, 'rgba(40,27,19,0)']]);
  STEAM = []; for (let i = 0; i < 4; i++) STEAM.push(makeWisp(rng));
  SPARK = makeSpark();
  TW = makeTwig();
  makeBird();
  makeLeaves();
}

/* ---------- frost clumps ---------- */
function buildClumps() {
  const rng = mulberry(4242);
  const gw = 10, gh = 7, grid = []; for (let i = 0; i < gw * gh; i++) grid.push(rng());
  const patch = (x, y) => {
    const fx = clamp(x / W, 0, 0.999) * (gw - 1), fy = clamp((y - fieldTop) / (H - fieldTop), 0, 0.999) * (gh - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0);
    const a = grid[y0 * gw + x0], b = grid[y0 * gw + x0 + 1], c = grid[(y0 + 1) * gw + x0], d = grid[(y0 + 1) * gw + x0 + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
  };
  clumps = [];
  let y = fieldTop + 10 * U;
  while (y < H + 30 * U) {
    const s0 = ps(y), dy = 26 * s0, dx = 46 * s0;
    let x = -rng() * dx;
    while (x < W + dx) {
      const cx = x + (rng() - 0.5) * dx * 0.5, cy = y + (rng() - 0.5) * dy * 0.55;
      const pv = patch(cx, cy);
      if (!(pv < 0.18 && rng() < 0.55)) {
        const bare = pv > 0.5 ? rng() < 0.78 : rng() < 0.32;
        const list = bare ? bareIdx : capIdx;
        clumps.push({ x: cx, y: cy, s: ps(cy) * (0.88 + rng() * 0.28), v: list[(rng() * list.length) | 0], bare, alive: true, h: 1, k: 1, m: 0, ms: 0, md: 1, gs: 0, gd: 1, drip: false });
      }
      x += dx * (0.85 + rng() * 0.3);
    }
    y += dy * (0.9 + rng() * 0.2);
  }
  clumps.sort((a, b) => a.y - b.y);
}

let frostFull = true, frostReq = false, fd = null, gd = null, groundFull = true, frostBands = 0, groundBands = 0, bandF = 0, bandG = 0, debBox = null;
function frostDirty(x0, y0, x1, y1) { if (!fd) fd = { x0, y0, x1, y1 }; else { fd.x0 = Math.min(fd.x0, x0); fd.y0 = Math.min(fd.y0, y0); fd.x1 = Math.max(fd.x1, x1); fd.y1 = Math.max(fd.y1, y1); } }
function frostDirtyClump(c) { const sp = SP[c.v]; frostDirty(c.x - sp.ax * c.s - 2, c.y - sp.ay * c.s - 2, c.x + (sp.cw - sp.ax) * c.s + 2, c.y + (sp.ch - sp.ay) * c.s + 2); }
function gdirty(x0, y0, x1, y1) { if (!gd) gd = { x0, y0, x1, y1 }; else { gd.x0 = Math.min(gd.x0, x0); gd.y0 = Math.min(gd.y0, y0); gd.x1 = Math.max(gd.x1, x1); gd.y1 = Math.max(gd.y1, y1); } }
function drawClump(g, c) {
  const sy = c.k * (0.3 + 0.7 * c.h) * (1 - 0.55 * c.m);
  const a = Math.pow(c.h, 1.3) * (1 - 0.6 * c.m - 0.3 * c.m * c.m); if (a < 0.02) return;
  const sp = SP[c.v];
  g.globalAlpha = a;
  g.drawImage(sp.c, c.x - sp.ax * c.s, c.y - sp.ay * c.s * sy, sp.cw * c.s, sp.ch * c.s * sy);
}
function redrawFrost() {
  const g = frG;
  if (frostFull) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, frC.width, frC.height);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    for (const c of clumps) if (c.alive) drawClump(g, c);
    g.globalAlpha = 1; applyHoles(g); frostFull = false; fd = null; return;
  }
  if (!fd) return;
  const r = fd; fd = null;
  redrawRegion(Math.floor(r.x0 * DPR), Math.floor(r.y0 * DPR), Math.ceil(r.x1 * DPR), Math.ceil(r.y1 * DPR));
}
function redrawRegion(x0, y0, x1, y1) {
  const g = frG;
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(frC.width, x1); y1 = Math.min(frC.height, y1);
  if (x1 <= x0 || y1 <= y0) return;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); g.clearRect(x0, y0, x1 - x0, y1 - y0);
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  const X0 = x0 / DPR, Y0 = y0 / DPR, X1 = x1 / DPR, Y1 = y1 / DPR;
  for (const c of clumps) {
    if (!c.alive) continue; const sp = SP[c.v];
    if (c.y - sp.ay * c.s > Y1 || c.y + (sp.ch - sp.ay) * c.s < Y0 || c.x + (sp.cw - sp.ax) * c.s < X0 || c.x - sp.ax * c.s > X1) continue;
    drawClump(g, c);
  }
  g.globalAlpha = 1; applyHoles(g);
  g.restore();
}
function applyHoles(g) {
  if (!holesAny) return;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out';
  g.drawImage(holeC, 0, 0, holeC.width, holeC.height, 0, 0, frC.width, frC.height);
  g.globalCompositeOperation = 'source-over';
}
function holeFoot(x, y, ang, left, sc) {
  const g = holeG; g.save(); g.setTransform(HS, 0, 0, HS, 0, 0); g.translate(x, y); g.scale(1, 0.82); g.rotate(ang); if (left) g.scale(-1, 1);
  footPath(g, 112 * sc * 1.1, 56 * sc * 1.18); g.fillStyle = '#000'; g.fill(); g.restore();
  holesAny = true; frostDirty(x - 90 * sc, y - 90 * sc, x + 90 * sc, y + 90 * sc);
}
function holeLine(x0, y0, x1, y1, w) {
  const g = holeG; g.save(); g.setTransform(HS, 0, 0, HS, 0, 0); g.lineCap = 'round'; g.strokeStyle = '#000'; g.lineWidth = w;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 + 0.01, y1); g.stroke(); g.restore();
  holesAny = true; const m = w; frostDirty(Math.min(x0, x1) - m, Math.min(y0, y1) - m, Math.max(x0, x1) + m, Math.max(y0, y1) + m);
}
function recompose(x0, y0, x1, y1) {
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(grC.width, Math.ceil(x1)); y1 = Math.min(grC.height, Math.ceil(y1));
  const w = x1 - x0, h = y1 - y0; if (w <= 0 || h <= 0) return;
  const g = grG; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.drawImage(bgC, x0, y0, w, h, x0, y0, w, h);
  if (dampDrawn > 0.01) {
    const fy = Math.max(y0, Math.floor(fieldTop * DPR)); if (y1 > fy) { g.globalAlpha = dampDrawn; g.fillStyle = dampPat; g.fillRect(x0, fy, w, y1 - fy); g.globalAlpha = 1; }
  }
  g.drawImage(wetC, x0, y0, w, h, x0, y0, w, h);
  g.drawImage(debC, x0, y0, w, h, x0, y0, w, h);
}

/* =====================================================================
   STATE
   ===================================================================== */
let T = 0, CT = clamp(parseFloat(Q.get('t') || '0') || 0, 0, CYCLE - 0.01), cycleN = 0, frameN = 0, lastInput = -99;
let sunriseDone = false, regrowDone = false;
let L = { e: 0, lit: [255, 236, 206], sh: [186, 200, 232], sun: 0 }, rimeAmt = 1;
const K_EDGE = 0.42;
let shards = [], muds = [], steams = [], sparks = [], drips = [], later = [], twigFx = [];
let leaves = [], bird = null, nextBird = 7, gust = null, nextGust = 15;
let meltList = [], meltingN = 0, aliveN = 0, lastMeltEnd = -1, lastDebrisT = -99, debFadeT = 0, wetFadeT = 0;
let footN = 0, lastStomp = { x: -999, y: -999, t: -99 };
const pointers = new Map();
let steamAcc = 0, sparkAcc = 0;

function lightAt(ct) {
  const LIT0 = [255, 236, 206], LITS = [255, 247, 232], SH = [186, 200, 232], GOLD = [255, 214, 174], TWI = [192, 196, 232];
  const eS = W + 0.03 * H, eP = W - 0.16 * H, eE = -(K_EDGE * H + 0.16 * H);
  let e, lit, sh, sun;
  if (ct < 45) { e = lerp(eS, eP, sm(ct / 45)); lit = LIT0; sh = SH; sun = 0; }
  else if (ct < 48.5) { const p = sm((ct - 45) / 3.5); e = lerp(eP, eE, p); lit = mixc(LIT0, LITS, p); sh = SH; sun = p + Math.sin(p * PI) * 0.45; }
  else if (ct < 116) { e = eE; lit = LITS; sh = SH; sun = 1; }
  else if (ct < 119.5) { const p = sm((ct - 116) / 3.5); e = eE; lit = mixc(LITS, GOLD, p); sh = lit; sun = 1 - 0.5 * p; }
  else if (ct < 123) { const p = sm((ct - 119.5) / 3.5); e = eE; lit = mixc(GOLD, TWI, p); sh = lit; sun = 0.5 * (1 - p); }
  else if (ct < 129) { e = eS; lit = TWI; sh = TWI; sun = 0; }
  else { const p = sm((ct - 129) / 6); e = eS; lit = mixc(TWI, LIT0, p); sh = mixc(TWI, SH, p); sun = 0; }
  return { e, lit, sh, sun };
}
function edgeX(e, y) { const y1 = 0.42 * H, y2 = 0.62 * H, j = 0.03 * H, n = 0.1 * H; let x = e + K_EDGE * y; if (y > y1 + j && y < y2) x += n; else if (y > y1 && y <= y1 + j) x += n * (y - y1) / j; else if (y >= y2 && y < y2 + j) x += n * (1 - (y - y2) / j); return x; }
function isLit(x, y) { return x > edgeX(L.e, y); }

/* =====================================================================
   BUILD / RESIZE
   ===================================================================== */
function layout() {
  W = Math.max(320, window.innerWidth); H = Math.max(240, window.innerHeight);
  DPR = Math.min(window.devicePixelRatio || 1, 2) * qual;
  U = Math.min(H / 834, W / 1194) * (W < H ? 1.15 : 1);
  brickTopY = 0.155 * H; brickTopH = 0.027 * H; brickFrontY = brickTopY + brickTopH; brickFrontH = 0.048 * H; fieldTop = brickFrontY + brickFrontH;
  SPR = DPR * U * 1.32;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); cv.style.width = W + 'px'; cv.style.height = H + 'px';
}
function build(keepClumps) {
  const oldWet = wetC, oldDeb = debC, oldHole = holeC;
  layout();
  if (!tiles) buildTiles();
  buildBG();
  buildSprites();
  wetC = mk(W * DPR, H * DPR); wetG = wetC.getContext('2d');
  debC = mk(W * DPR, H * DPR); debG = debC.getContext('2d');
  if (keepClumps && oldWet) { wetG.drawImage(oldWet, 0, 0, wetC.width, wetC.height); debG.drawImage(oldDeb, 0, 0, debC.width, debC.height); }
  wetPat = wetG.createPattern(tiles.wet, 'repeat'); deepPat = wetG.createPattern(tiles.deep, 'repeat'); midPat = wetG.createPattern(tiles.mid, 'repeat');
  HS = DPR * 0.5; holeC = mk(W * HS, H * HS); holeG = holeC.getContext('2d');
  if (keepClumps && oldHole) holeG.drawImage(oldHole, 0, 0, holeC.width, holeC.height); else holesAny = false;
  grC = mk(W * DPR, H * DPR); grG = grC.getContext('2d');
  dampPat = grG.createPattern(tiles.wet, 'repeat');
  frC = mk(W * DPR, H * DPR); frG = frC.getContext('2d');
  lightC = mk(Math.ceil(W / 10) + 1, Math.ceil(H / 10) + 1); lightG = lightC.getContext('2d');
  buildSun();
  if (!keepClumps) { buildClumps(); initLeaves(); applyCycleState(); }
  frostFull = true; groundFull = true;
}
function buildSun() {
  const s = 0.25; sunC = mk(W * s, H * s); const g = sunC.getContext('2d'); g.scale(s, s);
  const sx = W * 0.94, sy = -H * 0.14, rng = mulberry(55);
  let gr = g.createRadialGradient(sx, sy, 0, sx, sy, W * 1.05);
  gr.addColorStop(0, 'rgba(255,236,190,1)'); gr.addColorStop(0.3, 'rgba(255,222,170,0.6)'); gr.addColorStop(0.65, 'rgba(255,212,160,0.18)'); gr.addColorStop(1, 'rgba(255,205,150,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const base = Math.atan2(H * 0.95 - sy, W * 0.3 - sx);
  for (let i = 0; i < 10; i++) {
    const a = base + (rng() - 0.5) * 0.95, wa = 0.012 + rng() * 0.045, Ln = W * 1.6;
    gr = g.createLinearGradient(sx, sy, sx + Math.cos(a) * Ln, sy + Math.sin(a) * Ln);
    gr.addColorStop(0, 'rgba(255,238,205,0.2)'); gr.addColorStop(0.6, 'rgba(255,238,205,0.06)'); gr.addColorStop(1, 'rgba(255,238,205,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(a - wa) * Ln, sy + Math.sin(a - wa) * Ln); g.lineTo(sx + Math.cos(a + wa) * Ln, sy + Math.sin(a + wa) * Ln); g.closePath(); g.fill();
  }
}
function initLeaves() {
  leaves = [];
  const spots = [[0.22, 0.55], [0.7, 0.35], [0.82, 0.78]];
  spots.forEach((p, i) => leaves.push({ x: W * p[0], y: fieldTop + (H - fieldTop) * p[1], rot: R() * TAU, vx: 0, vy: 0, vr: 0, i, lift: 0, k: 0.6 + R() * 0.8 }));
}
/* when starting mid-cycle (?t=) bring clumps to a consistent state */
function applyCycleState() {
  if (CT >= 45 && CT < 121.5) { sunriseDone = true; startMelt(); }
  if (CT >= 121.5) { sunriseDone = true; regrowDone = true; startRegrow(); }
}

/* =====================================================================
   WORLD EVENTS
   ===================================================================== */
function startMelt() {
  const eP = W - 0.16 * H, eE = -(K_EDGE * H + 0.16 * H);
  for (const c of clumps) {
    if (!c.alive) continue;
    const ed = c.x - K_EDGE * c.y;
    const p = clamp((eP - ed) / (eP - eE), 0, 1);
    c.ms = 45 + 3.5 * p + 1 + Math.pow(R(), 1.3) * 18 + (c.y - fieldTop) / (H - fieldTop) * 4;
    c.md = 7 + R() * 11; c.drip = false;
  }
}
function startRegrow() {
  for (const c of clumps) {
    c.alive = true; c.k = 1; c.m = 0; c.ms = 0; c.drip = false; c.h = 0;
    c.gs = 122.5 + R() * 5.5; c.gd = 2.5 + R() * 3;
    const list = c.bare ? bareIdx : capIdx; c.v = list[(R() * list.length) | 0];
  }
  debG.setTransform(1, 0, 0, 1, 0, 0); debG.clearRect(0, 0, debC.width, debC.height);
  holeG.setTransform(1, 0, 0, 1, 0, 0); holeG.clearRect(0, 0, holeC.width, holeC.height); holesAny = false;
  debBox = null; groundBands = 4; frostBands = 4;
  Snd.regrow();
}
function newCycle() {
  cycleN++; sunriseDone = false; regrowDone = false;
  for (const c of clumps) { if (c.h < 1) c.h = 1; }
  wetG.setTransform(1, 0, 0, 1, 0, 0); wetG.globalCompositeOperation = 'source-over'; wetG.clearRect(0, 0, wetC.width, wetC.height);
  debG.setTransform(1, 0, 0, 1, 0, 0); debG.clearRect(0, 0, debC.width, debC.height);
  debBox = null; groundBands = 4; frostBands = 4; lastMeltEnd = -1;
}
function phaseEvents() {
  if (!sunriseDone && CT >= 45 && CT < 116) { sunriseDone = true; startMelt(); Snd.sunrise(); }
  if (!regrowDone && CT >= 121.5) { regrowDone = true; startRegrow(); }
}

/* ---------- stamping into the wet-soil layer ---------- */
const FOOT = [[-0.04, -0.5], [0.24, -0.46], [0.44, -0.31], [0.48, -0.1], [0.41, 0.08], [0.36, 0.26], [0.3, 0.42], [0.12, 0.5], [-0.1, 0.5], [-0.28, 0.43], [-0.34, 0.28], [-0.3, 0.1], [-0.37, -0.06], [-0.45, -0.24], [-0.41, -0.4], [-0.24, -0.48]];
const LUGS = [];
[[-0.41, 0], [-0.315, 0.06], [-0.22, 0], [-0.125, 0.06], [-0.03, 0]].forEach(([yy, sh]) => [-0.29, -0.02, 0.25].forEach(xx => LUGS.push([xx + sh - 0.03, yy, 0.2, 0.055])));
[[0.22, 0], [0.31, 0.05], [0.4, 0]].forEach(([yy, sh]) => [-0.16, 0.13].forEach(xx => LUGS.push([xx + sh, yy, 0.22, 0.06])));
function footPath(g, Lf, Wd) { smoothClosed(g, FOOT.map(p => [p[0] * Wd, p[1] * Lf])); }
function stampFoot(x, y, ang, left, sc, muddy) {
  const Lf = 112 * sc, Wd = 56 * sc, g = wetG;
  const setT = () => { g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(x, y); g.scale(1, 0.82); g.rotate(ang); if (left) g.scale(-1, 1); };
  g.save();
  setT(); footPath(g, Lf * 1.18, Wd * 1.26);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.fillStyle = 'rgba(52,36,26,0.32)'; g.fill();
  g.globalCompositeOperation = 'source-over';
  setT(); footPath(g, Lf, Wd);
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = wetPat; g.fill();
  g.save(); g.clip();
  g.lineWidth = 10 * sc * DPR; g.strokeStyle = 'rgba(16,10,6,0.45)'; g.stroke();
  setT(); g.fillStyle = muddy ? 'rgba(14,8,5,0.6)' : 'rgba(18,11,7,0.5)';
  for (const l of LUGS) { rr(g, (l[0] - l[2] / 2) * Wd, (l[1] - l[3] / 2) * Lf, l[2] * Wd, l[3] * Lf, 2.4 * sc); g.fill(); }
  if (muddy) {
    g.fillStyle = 'rgba(255,248,230,0.22)';
    for (let i = 0; i < 9; i++) { const l = LUGS[(R() * LUGS.length) | 0]; g.beginPath(); g.ellipse((l[0] + (R() - 0.5) * 0.1) * Wd, (l[1] - 0.01) * Lf, 3 * sc, 1.2 * sc, 0, 0, TAU); g.fill(); }
  }
  g.restore();
  g.restore();
  gdirty(x - Lf, y - Lf, x + Lf, y + Lf);
  // water seeps outward a little later
  later.push({ t: T + 0.5, f: () => seep(x, y, ang, left, sc, 1.34, 0.12) });
  later.push({ t: T + 1.6, f: () => seep(x, y, ang, left, sc, 1.48, 0.07) });
}
function seep(x, y, ang, left, sc, k, a) {
  const Lf = 112 * sc, Wd = 56 * sc, g = wetG;
  g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(x, y); g.scale(1, 0.82); g.rotate(ang); if (left) g.scale(-1, 1);
  footPath(g, Lf * (0.7 + k * 0.3), Wd * k);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.fillStyle = `rgba(50,34,24,${a})`; g.fill();
  g.restore(); gdirty(x - Lf, y - Lf, x + Lf, y + Lf);
}
function stampGroove(x0, y0, x1, y1, w) {
  const g = wetG; g.save();
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 + 0.01, y1);
  g.setTransform(1, 0, 0, 1, 0, 0); g.lineCap = 'round'; g.lineJoin = 'round';
  g.globalCompositeOperation = 'source-over'; g.lineWidth = w * 0.42 * DPR; g.strokeStyle = deepPat; g.stroke();
  g.globalCompositeOperation = 'destination-over'; g.lineWidth = w * DPR; g.strokeStyle = midPat; g.stroke();
  g.lineWidth = w * 1.9 * DPR; g.strokeStyle = 'rgba(46,32,22,0.26)'; g.stroke();
  g.globalCompositeOperation = 'source-over';
  g.restore();
  const m = w * 1.2; gdirty(Math.min(x0, x1) - m, Math.min(y0, y1) - m, Math.max(x0, x1) + m, Math.max(y0, y1) + m);
}
function blot(x, y, rx, ry, a) {
  const g = wetG; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.globalCompositeOperation = 'source-over';
  g.globalAlpha = a; g.drawImage(BLOT, x - rx, y - ry, rx * 2, ry * 2); g.globalAlpha = 1;
  gdirty(x - rx, y - ry, x + rx, y + ry);
}
function meltBlot(c) {
  const sp = SP[c.v];
  blot(c.x, c.y, sp.pw * c.s * 0.7, sp.pd * c.s * 1.0, 0.22);
  if (!sp.bare) { const g = wetG; g.fillStyle = 'rgba(52,36,26,0.8)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(c.x + (R() - 0.5) * sp.pw * c.s * 0.8, c.y + (R() - 0.5) * sp.pd * c.s, (0.8 + R() * 1.4) * c.s, 0, TAU); g.fill(); } }
}
function birdPrint(x, y, face, sc) {
  const g = wetG; g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(x, y); g.scale(sc, sc * 0.8);
  g.strokeStyle = 'rgba(32,22,15,0.62)'; g.lineWidth = 1.5; g.lineCap = 'round';
  for (const f of [-1, 1]) {
    const ox = f * 1.5, oy = f * 3;
    g.beginPath();
    g.moveTo(ox, oy); g.lineTo(ox + face * 7, oy - 2.6); g.moveTo(ox, oy); g.lineTo(ox + face * 8, oy); g.moveTo(ox, oy); g.lineTo(ox + face * 7, oy + 2.6);
    g.moveTo(ox, oy); g.lineTo(ox - face * 5, oy); g.stroke();
  }
  g.restore(); gdirty(x - 14 * sc, y - 10 * sc, x + 14 * sc, y + 10 * sc);
}
function putDebris(x, y, s, rot) {
  const d = DEB[(R() * DEB.length) | 0], g = debG;
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(x, y); g.rotate(rot);
  g.drawImage(d.c, -d.cw / 2 * s, -d.ch / 2 * s, d.cw * s, d.ch * s);
  const x0 = x - d.cw * s, y0 = y - d.cw * s, x1 = x + d.cw * s, y1 = y + d.cw * s;
  gdirty(x0, y0, x1, y1); lastDebrisT = T;
  if (!debBox) debBox = { x0, y0, x1, y1 }; else { debBox.x0 = Math.min(debBox.x0, x0); debBox.y0 = Math.min(debBox.y0, y0); debBox.x1 = Math.max(debBox.x1, x1); debBox.y1 = Math.max(debBox.y1, y1); }
}

/* ---------- crushing ---------- */
function crushClump(c) { c.alive = false; frostDirtyClump(c); }
function squash(c, k) { if (k < c.k - 0.02) { c.k = k; frostDirtyClump(c); } }
function spawnShards(x, y, n, sc) {
  for (let i = 0; i < n && shards.length < 170; i++) {
    shards.push({ x: x + (R() - 0.5) * 30 * sc, y: y + (R() - 0.5) * 16 * sc, z: 3 + R() * 10 * sc, vx: (R() - 0.5) * 150 * sc, vy: (R() - 0.5) * 70 * sc, vz: (90 + R() * 170) * sc, a: R() * PI, va: (R() - 0.5) * 22, l: (2.5 + R() * 5.5) * sc, w: (0.9 + R() * 0.9) * sc, c: R() < 0.7 ? 0 : 1 });
  }
}
function spawnMud(x, y, n, sc) {
  for (let i = 0; i < n && muds.length < 80; i++) {
    const a = R() * TAU, v = (40 + R() * 90) * sc;
    muds.push({ x, y, z: 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: (60 + R() * 110) * sc, r: (1 + R() * 1.8) * sc });
  }
}
function crushFoot(x, y, ang, left, sc) {
  const Lf = 112 * sc, Wd = 56 * sc, ca = Math.cos(ang), sa = Math.sin(ang);
  let n = 0; const crushed = [];
  for (const c of clumps) {
    if (!c.alive) continue;
    const dx = c.x - x, dy = (c.y - y) / 0.82;
    if (Math.abs(dx) > Lf * 1.2 || Math.abs(dy) > Lf * 1.2) continue;
    let lx = dx * ca + dy * sa; const ly = -dx * sa + dy * ca; if (left) lx = -lx;
    const ex = lx / (Wd * 0.62), ey = ly / (Lf * (ly > 0 ? 0.64 : 0.56)), d = Math.sqrt(ex * ex + ey * ey);
    if (d < 1) { crushClump(c); crushed.push([lx, ly, d, c.s]); n++; }
    else if (d < 1.5) squash(c, lerp(0.3, 1, (d - 1) / 0.5));
  }
  for (const [lx0, ly, d, s] of crushed) {
    if (R() < 0.4) continue;
    const f = (0.84 + R() * 0.2) / Math.max(d, 0.25);
    let lx = lx0 * f * (left ? -1 : 1); const lyy = ly * f;
    const px = lx * ca - lyy * sa, py = (lx * sa + lyy * ca) * 0.82;
    putDebris(x + px, y + py, s * (0.55 + R() * 0.3), (R() - 0.5) * 0.8);
  }
  return n;
}
function crushCircle(x, y, r, nx, ny, debris) {
  let n = 0; const ro = r * 1.75;
  for (const c of clumps) {
    if (!c.alive) continue;
    const dx = c.x - x, dy = (c.y - y) / 0.8;
    if (Math.abs(dx) > ro || Math.abs(dy) > ro) continue;
    const d = Math.sqrt(dx * dx + dy * dy) / r;
    if (d < 1) {
      crushClump(c); n++;
      if (debris && R() < 0.65) { const side = (dx * nx + dy * ny) >= 0 ? 1 : -1, off = r * (0.5 + R() * 0.32); putDebris(c.x + nx * side * off - dx * 0.3, c.y + ny * side * off * 0.8, c.s * (0.4 + R() * 0.25), Math.atan2(-nx, ny) + (R() - 0.5) * 0.6); }
    } else if (d < 1.6) squash(c, lerp(0.42, 1, (d - 1) / 0.6));
  }
  return n;
}
function nudgeLeaves(x, y, rad, pow) {
  for (const l of leaves) {
    const dx = l.x - x, dy = l.y - y, d = Math.hypot(dx, dy);
    if (d < rad) { const f = (1 - d / rad) * pow; l.vx += dx / (d || 1) * f; l.vy += dy / (d || 1) * f * 0.6; l.vr += (R() - 0.5) * 6; }
  }
}
const panOf = x => (x / W) * 2 - 1;
const wetPhase = () => sunriseDone && CT > 62 && CT < 125;

function stomp(x, y) {
  y = clamp(y, fieldTop + 44 * U, H - 8 * U); x = clamp(x, 10, W - 10);
  const sc = ps(y);
  let ang = (R() - 0.5) * 0.34, left;
  const dl = Math.hypot(x - lastStomp.x, y - lastStomp.y);
  if (T - lastStomp.t < 1.6 && dl > 40 && dl < 300) { ang = clamp(Math.atan2(x - lastStomp.x, -(y - lastStomp.y)), -1.4, 1.4) * 0.8; left = !lastStomp.left; }
  else left = R() < 0.5;
  lastStomp = { x, y, t: T, left };
  const n = crushFoot(x, y, ang, left, sc);
  holeFoot(x, y, ang, left, sc);
  const muddy = n < 3 && wetPhase();
  stampFoot(x, y, ang, left, sc, muddy);
  nudgeLeaves(x, y, 110 * U, 160 * U);
  const pan = panOf(x);
  if (n > 0) {
    spawnShards(x, y, Math.min(18, 5 + n), sc);
    Snd.crunch(clamp(0.22 + n * 0.035, 0.22, 0.5), pan, 0.82); Snd.crunch(0.22, pan, 1.05, 0.045); Snd.thud(0.16);
  } else if (muddy) { Snd.squelch(0.3, pan); spawnMud(x, y + 10 * sc, 9, sc); }
  else { Snd.thud(0.22); Snd.crunch(0.1, pan, 0.7); }
  if (L.sun > 0.5) for (let i = 0; i < 2; i++) spawnSteam(x + (R() - 0.5) * 40 * sc, y, 0.7);
  if (bird) scareBird(x, y);
  footN++;
}
function traceTo(p, x, y) {
  const dx = x - p.tx, dy = y - p.ty, d = Math.hypot(dx, dy);
  if (d < 1.5) return;
  const sw = p.mode === 'swirl', sc = ps(y), r = (sw ? 14 : 20) * sc, steps = Math.max(1, Math.ceil(d / (5 * U)));
  const nx = -dy / d, ny = dx / d;
  let n = 0;
  for (let i = 1; i <= steps; i++) { const t = i / steps; n += crushCircle(p.tx + dx * t, p.ty + dy * t, r, nx, ny, true); }
  stampGroove(p.tx, p.ty, x, y, (sw ? 12 : 17) * sc);
  holeLine(p.tx, p.ty, x, y, r * (1.55 + R() * 0.4));
  const pan = panOf(x);
  if (n > 0) { p.snd += n; if (p.snd >= 1) { Snd.grain(clamp(0.13 + n * 0.03, 0.13, 0.26), pan); p.snd = 0; } if (R() < 0.5) spawnShards(x, y, Math.min(3, n), sc * 0.6); }
  else { p.dist += d; if (p.dist > 34 * U) { p.dist = 0; Snd.scrape(0.06, pan); } }
  p.vx = lerp(p.vx, dx, 0.2);
  p.tx = x; p.ty = y;
  nudgeLeaves(x, y, 40 * U, 60 * U);
}

/* ---------- particles ---------- */
function spawnSteam(x, y, k) {
  if (steams.length > 46) return;
  const s = ps(y);
  steams.push({ x, y, vx: -(3 + R() * 7) * U, vy: -(12 + R() * 14) * U, s0: (24 + R() * 18) * s, age: 0, life: 4.5 + R() * 3, a: (0.44 + R() * 0.22) * (k || 1), ph: R() * TAU, i: (R() * 4) | 0 });
}
function spawnDrip(c) {
  if (drips.length > 22) return;
  const sp = SP[c.v], sy = c.h * c.k * (1 - 0.78 * c.m);
  drips.push({ x: c.x + (R() - 0.5) * sp.pw * c.s * 0.7, y0: c.y - sp.colH * c.s * sy * 0.75, y1: c.y + R() * sp.pd * c.s * 0.3, t: 0, d: 0.5 + R() * 0.5, s: c.s });
}

/* ---------- sparrow ---------- */
function birdAllowed(ct) { return (ct > 4 && ct < 39) || (ct > 60 && ct < 110); }
function spawnBird() {
  const tx = W * (0.18 + R() * 0.64), ty = fieldTop + (H - fieldTop) * (0.28 + R() * 0.52);
  const side = R() < 0.5 ? -1 : 1, sx = tx + side * (W * 0.4 + R() * 140), sy = -110 * U;
  bird = { st: 'in', t: 0, d: 1.6, sx, sy, cx: lerp(sx, tx, 0.65), cy: ty - 170 * U, ex: tx, ey: ty, x: sx, y: sy, gy: ty, face: tx > sx ? 1 : -1, pose: 'fly1', act: null, at: 0, stay: T + 8 + R() * 5 };
  Snd.chirp(panOf(tx));
}
function birdLand(b, loud) {
  const sc = ps(b.gy);
  crushCircle(b.x, b.gy, 11 * sc, 0, 1, false);
  holeLine(b.x - 5 * sc, b.gy, b.x + 5 * sc, b.gy + 1, 12 * sc);
  birdPrint(b.x, b.gy + 1, b.face, sc);
  if (loud) Snd.grain(0.08, panOf(b.x));
}
function scareBird(x, y) {
  const b = bird; if (!b || b.st !== 'ground') return;
  if (Math.hypot(x - b.x, y - b.gy) < 190 * U) birdLeave(b);
}
function birdLeave(b) {
  b.st = 'out'; b.t = 0; b.d = 1.3; b.sx = b.x; b.sy = b.gy;
  b.face = b.x < W / 2 ? -1 : 1;
  b.ex = b.x + b.face * (W * 0.5); b.ey = -140 * U; b.cx = b.x + b.face * 60 * U; b.cy = b.gy - 120 * U;
  Snd.chirp(panOf(b.x));
}
function updateBird(dt) {
  if (!bird) {
    if (T >= nextBird) { if (birdAllowed(CT)) spawnBird(); else nextBird = T + 3; }
    return;
  }
  const b = bird; b.t += dt;
  if (b.st === 'in' || b.st === 'out') {
    const u = clamp(b.t / b.d, 0, 1), uu = b.st === 'in' ? 1 - Math.pow(1 - u, 2) : u * u;
    b.x = (1 - uu) * (1 - uu) * b.sx + 2 * (1 - uu) * uu * b.cx + uu * uu * b.ex;
    b.y = (1 - uu) * (1 - uu) * b.sy + 2 * (1 - uu) * uu * b.cy + uu * uu * b.ey;
    b.pose = (b.st === 'in' && u > 0.86) ? 'fly1' : (Math.floor(T * 15) % 2 ? 'fly1' : 'fly2');
    if (b.st === 'in') b.gy = b.ey;
    if (u >= 1) {
      if (b.st === 'in') { b.st = 'ground'; b.y = b.gy; b.pose = 'stand'; b.act = { type: 'look', d: 0.6 }; b.at = 0; birdLand(b, true); }
      else { bird = null; nextBird = T + 13 + R() * 10; }
    }
    return;
  }
  // on the ground
  b.at += dt;
  const forceOut = (CT > 40 && CT < 46) || (CT > 112 && CT < 118);
  if (forceOut) { birdLeave(b); return; }
  const a = b.act;
  if (a.type === 'hop') {
    const u = clamp(b.at / a.d, 0, 1);
    b.x = lerp(a.fx, a.tx, u); b.gy = lerp(a.fy, a.ty, u); b.y = b.gy - Math.sin(u * PI) * 15 * ps(b.gy); b.pose = 'hop';
    if (u >= 1) { b.y = b.gy; birdLand(b, false); }
  } else if (a.type === 'peck') {
    const ph = b.at % 0.3, pk = ph < 0.13;
    b.pose = pk ? 'peck' : 'stand';
    if (pk && !a.hit) { a.hit = true; const sc = ps(b.gy); const bx = b.x + b.face * 42 * sc, by = b.gy - 2 * sc; if (crushCircle(bx, by, 5 * sc, 0, 1, false)) { Snd.grain(0.05, panOf(bx)); spawnShards(bx, by, 2, sc * 0.5); } blot(bx, by, 4 * sc, 2.5 * sc, 0.4); holeLine(bx, by, bx + 0.5, by, 7 * sc); }
    if (!pk) a.hit = false;
  } else b.pose = 'stand';
  if (b.at >= a.d) {
    b.at = 0;
    if (T > b.stay) { birdLeave(b); return; }
    const r = R();
    if (r < 0.48) {
      if (R() < 0.3) b.face *= -1;
      if (b.x < W * 0.1) b.face = 1; if (b.x > W * 0.9) b.face = -1;
      const sc = ps(b.gy);
      const tx = clamp(b.x + b.face * (30 + R() * 55) * sc, 40, W - 40), ty = clamp(b.gy + (R() - 0.5) * 50 * sc, fieldTop + 50 * U, H - 30 * U);
      b.act = { type: 'hop', d: 0.26, fx: b.x, fy: b.gy, tx, ty };
    } else if (r < 0.82) b.act = { type: 'peck', d: 0.6 + R() * 0.3, hit: false };
    else { b.act = { type: 'look', d: 0.5 + R() * 1.0 }; if (R() < 0.5) b.face *= -1; if (R() < 0.3) Snd.chirp(panOf(b.x)); }
  }
}

/* =====================================================================
   INPUT
   ===================================================================== */
const clampY = y => clamp(y, fieldTop + 8 * U, H - 4);
function addPointer(e) {
  if (pointers.size >= 5) return;
  const x = e.clientX, y = e.clientY;
  pointers.set(e.pointerId, { id: e.pointerId, x, y, sx: x, sy: y, t0: T, mode: 'pending', tx: x, ty: clampY(y), cx: 0, cy: 0, ang: 0, snd: 0, dist: 0, vx: 0, ta: -0.85 });
  lastInput = T;
}
function moveP(p, x, y) {
  p.x = x; p.y = y; lastInput = T;
  if (p.mode === 'pending') {
    if (Math.hypot(x - p.sx, y - p.sy) > 22) { p.mode = 'drag'; p.tx = p.sx; p.ty = clampY(p.sy); if (bird) scareBird(x, y); } else return;
  }
  if (p.mode === 'drag') traceTo(p, x, clampY(y));
}
function endPointer(id, cancel) {
  const p = pointers.get(id); if (!p) return;
  pointers.delete(id);
  if (p.mode === 'pending' && !cancel) stomp(p.sx, p.sy);
  else if (p.mode !== 'pending') twigFx.push({ x: p.tx, y: p.ty, ang: p.ta, a: 1 });
}
cv.addEventListener('pointerdown', e => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (_) { } addPointer(e); });
cv.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
  if (list.length) for (const ev of list) moveP(p, ev.clientX, ev.clientY); else moveP(p, e.clientX, e.clientY);
});
cv.addEventListener('pointerup', e => endPointer(e.pointerId, false));
cv.addEventListener('pointercancel', e => endPointer(e.pointerId, true));
cv.addEventListener('lostpointercapture', e => { if (pointers.has(e.pointerId)) endPointer(e.pointerId, false); });
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());
window.addEventListener('contextmenu', e => e.preventDefault());

function updatePointers(dt) {
  for (const p of pointers.values()) {
    if (p.mode === 'pending' && T - p.t0 > 0.45) { p.mode = 'swirl'; p.cx = clamp(p.sx, 30, W - 30); p.cy = clamp(p.sy, fieldTop + 50 * U, H - 40 * U); p.tx = p.cx; p.ty = p.cy; p.ang = 0; }
    if (p.mode === 'swirl') {
      const sc = ps(p.cy);
      p.ang += dt * 6.2;
      const r = Math.min(74 * sc, (4 + p.ang * 3.8) * sc);
      traceTo(p, p.cx + Math.cos(p.ang) * r, p.cy + Math.sin(p.ang) * r * 0.78);
      lastInput = T;
    }
    if (p.mode !== 'pending') p.ta = lerp(p.ta, -0.85 + clamp(-p.vx * 0.012, -0.35, 0.35), 0.15);
  }
  for (let i = twigFx.length - 1; i >= 0; i--) { twigFx[i].a -= dt * 3; if (twigFx[i].a <= 0) twigFx.splice(i, 1); }
}

/* =====================================================================
   UPDATE
   ===================================================================== */
function updateClumps(dt) {
  let changed = false; meltingN = 0; meltList.length = 0; aliveN = 0;
  if (sunriseDone && !regrowDone) {
    for (const c of clumps) {
      if (!c.alive) continue; aliveN++;
      if (!c.ms) continue;
      const m = clamp((CT - c.ms) / c.md, 0, 1);
      if (m <= 0) continue;
      if (m < 1) { meltingN++; meltList.push(c); }
      if (m !== c.m) { c.m = m; changed = true; }
      if (!c.drip && m > 0.42) { c.drip = true; if (R() < 0.3) spawnDrip(c); }
      if (m >= 1) { c.alive = false; meltBlot(c); lastMeltEnd = CT; }
    }
  } else if (regrowDone) {
    for (const c of clumps) {
      if (c.alive) aliveN++;
      if (c.h < 1) { const h = clamp((CT - c.gs) / c.gd, 0, 1); if (h !== c.h) { c.h = h; changed = true; } }
    }
  } else { for (const c of clumps) if (c.alive) aliveN++; }
  if (changed) frostReq = true;
}
function updateParticles(dt) {
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i]; s.vz -= 720 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.a += s.va * dt;
    if (s.z < 0) shards.splice(i, 1);
  }
  for (let i = muds.length - 1; i >= 0; i--) {
    const s = muds[i]; s.vz -= 620 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    if (s.z < 0) { blot(s.x, s.y, s.r * 2.2, s.r * 1.6, 0.7); muds.splice(i, 1); }
  }
  const wind = gust ? gust.f : 0;
  for (let i = steams.length - 1; i >= 0; i--) {
    const s = steams[i]; s.age += dt; s.x += (s.vx - wind * 30 * U) * dt; s.y += s.vy * dt;
    if (s.age > s.life) steams.splice(i, 1);
  }
  for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.age += dt; if (s.age > s.life) sparks.splice(i, 1); }
  for (let i = drips.length - 1; i >= 0; i--) {
    const d = drips[i]; d.t += dt;
    if (d.t >= d.d) {
      drips.splice(i, 1);
      blot(d.x, d.y1, 4 * d.s, 2.6 * d.s, 0.6);
      const x = d.x, y = d.y1, s = d.s;
      later.push({ t: T + 0.35, f: () => blot(x, y, 8 * s, 5 * s, 0.25) });
      later.push({ t: T + 1.1, f: () => blot(x, y, 12 * s, 7.5 * s, 0.12) });
      if (R() < 0.5) Snd.plink(0.03, panOf(x));
    }
  }
  for (let i = later.length - 1; i >= 0; i--) if (T >= later[i].t) { const f = later[i].f; later.splice(i, 1); f(); }

  // steam & sparkle emission
  let rate = 0;
  if (sunriseDone && CT < 119) {
    rate = (meltingN / Math.max(1, clumps.length)) * 40;
    if (CT < 60) rate += 4 * sm((CT - 45.5) / 2) * (1 - sm((CT - 56) / 4)); // brick rime steaming right at sunrise
    if (lastMeltEnd > 0) rate += 3.5 * Math.exp(-(CT - lastMeltEnd) / 9);
  }
  steamAcc += dt * rate;
  while (steamAcc > 1) {
    steamAcc -= 1;
    if (meltList.length && R() < 0.75) { const c = meltList[(R() * meltList.length) | 0], sp = SP[c.v]; spawnSteam(c.x + (R() - 0.5) * 20 * c.s, c.y - sp.colH * c.s * 0.8, 1); }
    else if (CT < 60 && R() < 0.6) spawnSteam(R() * W, brickTopY + R() * brickTopH, 0.8);
    else spawnSteam(R() * W, fieldTop + 30 * U + R() * (H - fieldTop), 0.8);
  }
  let srate = 0;
  if (sunriseDone && CT < 112) {
    srate = 8 * (aliveN / Math.max(1, clumps.length)) * sm((CT - 45.4) / 1.5);
    if (CT > 70) srate += 1.2; // glints on wet soil
  }
  sparkAcc += dt * srate;
  while (sparkAcc > 1) {
    sparkAcc -= 1;
    let x, y, s;
    if (aliveN > 0 && R() < aliveN / Math.max(1, clumps.length) + 0.1) {
      let c = null; for (let k = 0; k < 6; k++) { const q = clumps[(R() * clumps.length) | 0]; if (q.alive && q.m < 0.9) { c = q; break; } }
      if (!c) continue;
      const sp = SP[c.v], sy = c.h * c.k * (1 - 0.78 * c.m);
      x = c.x + (R() - 0.5) * sp.pw * c.s * 0.9; y = c.y - sp.colH * c.s * sy * (0.2 + R() * 0.9); s = c.s;
    } else { x = R() * W; y = fieldTop + 20 * U + R() * (H - fieldTop); s = ps(y) * 0.7; }
    if (!isLit(x, y)) continue;
    sparks.push({ x, y, age: 0, life: 0.35 + R() * 0.35, sz: (9 + R() * 13) * s });
    if (R() < 0.25) Snd.sparkle();
  }
}
function updateLeaves(dt) {
  if (!gust) {
    if (T > nextGust) { if (!((CT > 42 && CT < 58) || (CT > 116 && CT < 133))) { gust = { t: 0, d: 2.4, s: 0.7 + R() * 0.5, f: 0 }; Snd.wind(0.075); } else nextGust = T + 4; }
  } else {
    gust.t += dt; gust.f = Math.sin(clamp(gust.t / gust.d, 0, 1) * PI) * gust.s;
    if (gust.t > gust.d) { gust = null; nextGust = T + 13 + R() * 9; Snd.wind(0.03); }
  }
  const f = gust ? gust.f : 0;
  for (const l of leaves) {
    if (f > 0) { l.vx -= f * (110 + l.k * 90) * U * dt; l.vy += (R() - 0.5) * f * 120 * U * dt; l.vr += (R() - 0.5) * f * 9 * dt; }
    const fr = Math.exp(-2.6 * dt);
    l.vx *= fr; l.vy *= fr; l.vr *= Math.exp(-3 * dt);
    l.x += l.vx * dt; l.y += l.vy * dt; l.rot += l.vr * dt;
    l.lift = lerp(l.lift, clamp(Math.hypot(l.vx, l.vy) / (120 * U), 0, 1), 0.1);
    if (l.y < fieldTop + 30 * U) { l.y = fieldTop + 30 * U; l.vy = Math.abs(l.vy); }
    if (l.y > H - 20 * U) { l.y = H - 20 * U; l.vy = -Math.abs(l.vy); }
    if (l.x < -70 * U) { l.x = W + 60 * U; l.y = fieldTop + 60 * U + R() * (H - fieldTop - 100 * U); l.vx = -40 * U; }
    if (l.x > W + 80 * U) l.x = W + 80 * U;
  }
}
function periodic(dt) {
  // crushed ice slowly melts into the wet soil
  debFadeT += dt;
  if (debFadeT > 0.5) {
    debFadeT = 0;
    if (T - lastDebrisT < 30 && debBox) {
      const k = (sunriseDone && !regrowDone) ? 0.2 : 0.11;
      const x0 = Math.max(0, Math.floor(debBox.x0 * DPR)), y0 = Math.max(0, Math.floor(debBox.y0 * DPR)), x1 = Math.min(debC.width, Math.ceil(debBox.x1 * DPR)), y1 = Math.min(debC.height, Math.ceil(debBox.y1 * DPR));
      debG.setTransform(1, 0, 0, 1, 0, 0); debG.globalCompositeOperation = 'destination-out'; debG.fillStyle = `rgba(0,0,0,${k})`; debG.fillRect(x0, y0, x1 - x0, y1 - y0); debG.globalCompositeOperation = 'source-over';
      recompose(x0, y0, x1, y1);
    } else debBox = null;
  }
  // overnight the soil dries out a little while new frost grows
  if (regrowDone) {
    wetFadeT += dt;
    if (wetFadeT > 0.3) {
      wetFadeT = 0;
      wetG.setTransform(1, 0, 0, 1, 0, 0); wetG.globalCompositeOperation = 'destination-out'; wetG.fillStyle = 'rgba(0,0,0,0.07)'; wetG.fillRect(0, 0, wetC.width, wetC.height); wetG.globalCompositeOperation = 'source-over';
      groundBands = 4;
    }
  }
}
function update(dt) {
  T += dt; CT += dt;
  if (CT >= CYCLE) { CT -= CYCLE; newCycle(); }
  L = lightAt(CT);
  rimeAmt = CT < 46 ? 1 : CT < 58 ? 1 - sm((CT - 46) / 12) : CT < 124 ? 0 : CT < 132 ? sm((CT - 124) / 8) : 1;
  damp = CT < 50 ? 0 : CT < 121.5 ? 0.46 * sm((CT - 52) / 40) : CT < 132 ? 0.46 * (1 - sm((CT - 121.5) / 10)) : 0;
  if (Math.abs(damp - dampDrawn) > 0.02 || (damp === 0 && dampDrawn > 0)) { dampDrawn = damp; groundBands = 4; }
  phaseEvents();
  updatePointers(dt);
  updateClumps(dt);
  updateBird(dt);
  updateLeaves(dt);
  updateParticles(dt);
  periodic(dt);
}

/* =====================================================================
   RENDER
   ===================================================================== */
function drawLight() {
  const g = lightG, s = 0.1;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = rgb(L.lit); g.fillRect(0, 0, lightC.width, lightC.height);
  if (L.e < W + 0.5 * H && (L.lit[0] !== L.sh[0] || L.lit[2] !== L.sh[2])) {
    g.fillStyle = rgb(L.sh); g.beginPath(); g.moveTo(-10, -10);
    for (let y = -10; y <= H + 10; y += H / 60) g.lineTo(edgeX(L.e, y) * s, y * s);
    g.lineTo(edgeX(L.e, H + 10) * s, (H + 10) * s); g.lineTo(-10, (H + 10) * s); g.closePath(); g.fill();
  }
}
const PROF = Q.has('prof') ? {} : null;
function pt(k, t0) { if (PROF) PROF[k] = (PROF[k] || 0) + performance.now() - t0; }
function render() {
  frameN++;
  let t0 = performance.now();
  // slowly changing frost (melting / growing) is refreshed one horizontal band per frame
  if (frostReq) { frostBands = 4; frostReq = false; }
  if (frostFull || fd) redrawFrost();
  if (frostBands > 0 && !frostFull) {
    const bh = Math.ceil(frC.height / 4); redrawRegion(0, bandF * bh, frC.width, (bandF + 1) * bh);
    bandF = (bandF + 1) % 4; frostBands--;
  }
  if (groundFull) { recompose(0, 0, grC.width, grC.height); groundFull = false; groundBands = 0; gd = null; }
  else {
    if (gd) {
      const area = (gd.x1 - gd.x0) * (gd.y1 - gd.y0);
      if (area < W * H * 0.22 || frameN % 3 === 0) { recompose(gd.x0 * DPR, gd.y0 * DPR, gd.x1 * DPR, gd.y1 * DPR); gd = null; }
    }
    if (groundBands > 0) {
      const bh = Math.ceil(grC.height / 4); recompose(0, bandG * bh, grC.width, (bandG + 1) * bh);
      bandG = (bandG + 1) % 4; groundBands--;
    }
  }
  pt('layers', t0); t0 = performance.now();
  const c = ctx;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  c.drawImage(grC, 0, 0);
  if (rimeAmt > 0.01) { c.globalAlpha = rimeAmt; c.drawImage(rimeC, 0, 0); c.globalAlpha = 1; }
  c.drawImage(frC, 0, 0);
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  // drips
  for (const d of drips) {
    const p = Math.pow(d.t / d.d, 2), y = lerp(d.y0, d.y1, p), r = 1.8 * d.s;
    c.fillStyle = 'rgba(190,212,230,0.75)'; c.beginPath(); c.ellipse(d.x, y, r, r * 1.25, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.95)'; c.beginPath(); c.arc(d.x - r * 0.3, y - r * 0.4, r * 0.4, 0, TAU); c.fill();
  }
  // leaves
  for (const l of leaves) {
    const sp = LEAF[l.i], s = ps(l.y);
    c.save(); c.translate(l.x + 3 * s, l.y + 4 * s + l.lift * 4 * s); c.rotate(l.rot); c.scale(s, s * 0.7);
    c.globalAlpha = 0.28; c.fillStyle = '#1e140c'; c.beginPath(); c.ellipse(0, 0, sp.w * 0.36, sp.h * 0.3, 0, 0, TAU); c.fill();
    c.restore();
    c.save(); c.translate(l.x, l.y - l.lift * 6 * s); c.rotate(l.rot); c.scale(s, s * (0.7 - 0.15 * l.lift * Math.sin(T * 14 + l.i)));
    c.globalAlpha = 1; c.drawImage(sp.c, -sp.cx, -sp.cy, sp.w, sp.h); c.restore();
  }
  // shards (flying ice)
  c.lineCap = 'round';
  for (const s of shards) {
    const dx = Math.cos(s.a) * s.l / 2, dy = Math.sin(s.a) * s.l / 2;
    c.strokeStyle = s.c ? 'rgba(196,212,230,0.95)' : 'rgba(252,253,255,0.98)'; c.lineWidth = s.w;
    c.beginPath(); c.moveTo(s.x - dx, s.y - s.z - dy); c.lineTo(s.x + dx, s.y - s.z + dy); c.stroke();
  }
  for (const m of muds) { c.fillStyle = 'rgb(58,40,28)'; c.beginPath(); c.arc(m.x, m.y - m.z, m.r, 0, TAU); c.fill(); }
  // sparrow
  if (bird) {
    const b = bird, s = ps(b.gy) * 1.15, sp = BIRD[b.pose];
    const hgt = Math.max(0, b.gy - b.y);
    if (b.st === 'ground' || hgt < 160 * U) {
      c.globalAlpha = 0.5 * clamp(1 - hgt / (160 * U), 0, 1);
      c.drawImage(BLOT, b.x - b.face * 3 * s - 26 * s, b.gy - 5 * s, 52 * s, 11 * s); c.globalAlpha = 1;
    }
    c.save(); c.translate(b.x, b.y); c.scale(b.face * s, s);
    c.drawImage(sp.c, -sp.ox, -sp.oy, sp.w, sp.h); c.restore();
  }
  // twig(s)
  const drawTwig = (x, y, ang, a) => {
    const s = U * 1.12;
    c.save(); c.globalAlpha = a * 0.26; c.translate(x, y); c.rotate(ang + 0.3); c.scale(s, s); c.drawImage(TW.sh, -TW.tx, -TW.ty, TW.w, TW.h); c.restore();
    c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(ang); c.scale(s, s); c.drawImage(TW.c, -TW.tx, -TW.ty, TW.w, TW.h); c.restore();
  };
  for (const p of pointers.values()) if (p.mode !== 'pending') drawTwig(p.tx, p.ty, p.ta, 1);
  for (const f of twigFx) drawTwig(f.x, f.y, f.ang, f.a);
  c.globalAlpha = 1;
  pt('base', t0); t0 = performance.now();
  // lighting
  drawLight();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'multiply';
  c.drawImage(lightC, 0, 0, lightC.width, lightC.height, 0, 0, lightC.width * 10 * DPR, lightC.height * 10 * DPR);
  if (L.sun > 0.01) { c.globalCompositeOperation = 'screen'; c.globalAlpha = Math.min(1, L.sun * 0.5); c.drawImage(sunC, 0, 0, cv.width, cv.height); c.globalAlpha = 1; }
  c.globalCompositeOperation = 'source-over';
  pt('light', t0); t0 = performance.now();
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  // steam
  for (const s of steams) {
    const p = s.age / s.life, a = s.a * Math.pow(Math.sin(p * PI), 0.9), sz = s.s0 * (1 + 1.8 * p);
    const x = s.x + Math.sin(s.age * 1.3 + s.ph) * 5 * U;
    c.globalAlpha = a; c.drawImage(STEAM[s.i], x - sz / 2, s.y - sz * 1.6, sz, sz * 1.75);
  }
  c.globalAlpha = 1;
  // sparkles
  if (sparks.length) {
    c.globalCompositeOperation = 'lighter';
    for (const s of sparks) { const p = s.age / s.life, a = Math.sin(p * PI), sz = s.sz * (0.5 + 0.5 * a); c.globalAlpha = a; c.drawImage(SPARK, s.x - sz / 2, s.y - sz / 2, sz, sz); }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  pt('fx', t0);
}

/* =====================================================================
   LOOP
   ===================================================================== */
let last = 0, perfAcc = 0, perfN = 0;
function frame(now) {
  const raw = last ? (now - last) / 1000 : 0.016; last = now;
  const dt = Math.min(0.05, raw) * SPEED;
  update(dt);
  render();
  // quality fallback: if frames are slow for a while, lower the resolution once
  if (T > 3 && qual === 1 && SPEED === 1 && !Q.has('fixq')) {
    perfAcc += raw; perfN++;
    if (perfN >= 150) { if (perfAcc / perfN > 0.026) { qual = 0.75; build(true); } perfAcc = 0; perfN = 0; }
  }
  requestAnimationFrame(frame);
}

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const keep = Math.abs(window.innerWidth - W) < 2 && Math.abs(window.innerHeight - H) < 2;
    pointers.clear(); build(keep);
  }, 250);
});

build(false);
L = lightAt(CT);
requestAnimationFrame(frame);

// small hook for automated screenshots / tests
window.__shimo = {
  skip(sec) { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { update(1 / 30); if (i % 3 === 0) { if (frostReq) { frostFull = true; frostReq = false; } } } },
  prof() { if (!PROF) return null; const r = JSON.parse(JSON.stringify(PROF)); for (const k in PROF) PROF[k] = 0; return r; },
  state() { return { T, CT, alive: clumps.filter(c => c.alive).length, total: clumps.length, bird: bird && bird.st, bx: bird && Math.round(bird.x), by: bird && Math.round(bird.gy), steam: steams.length, sparks: sparks.length, qual, DPR }; },
};
})();
