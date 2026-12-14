/* ふくらむ体育館 — games/d03
 * 休日の体育館。床のぺちゃんこの布を、送風機タップ／ホースのドラッグでふくらませる。
 * 文字なし・失敗なし・放置しても進む。Canvas2D のみ（背景は静的キャンバスに一度だけ描く）。
 */
'use strict';
(function () {
  const bgC = document.getElementById('bg'), fgC = document.getElementById('fg');
  const bg = bgC.getContext('2d'), g0 = fgC.getContext('2d');
  let g = g0;
  const QS = new URLSearchParams(location.search);
  const SPEED = Math.max(0.1, parseFloat(QS.get('speed') || '1') || 1);
  const DEBUG = QS.has('debug');

  // ---------------------------------------------------------------- utils
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function hash(i) { let h = (Math.imul(i | 0, 374761393) + 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  function noise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(i) * (1 - u) + hash(i + 1) * u) * 2 - 1; }
  function mulberry(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const R = mulberry(77123);
  const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rgba = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a == null ? 1 : +a.toFixed(3)) + ')';
  function pal(hex, shade) {
    const c = hexRgb(hex), s = shade ? hexRgb(shade) : [60, 26, 70];
    return { c, base: rgba(c), light: rgba(mixc(c, [255, 255, 255], 0.42)), lighter: rgba(mixc(c, [255, 255, 255], 0.75)),
      dark: rgba(mixc(c, s, 0.26)), deep: rgba(mixc(c, s, 0.48)) };
  }
  const PL = {
    pink: pal('#ff8cc1'), pinkL: pal('#ffaed4'), pinkD: pal('#f474b2'), magenta: pal('#e9529c'),
    white: pal('#fff6fa', '#a58cb4'), yellow: pal('#ffd54a', '#a0602a'), gold: pal('#ffcf33', '#9a5200'),
    coral: pal('#ff7d72', '#8a2a3a'), blue: pal('#4aa8f5', '#1d3a7a'), lemon: pal('#ffdc55', '#a8682a'),
    red: pal('#ff5d5d', '#7a1a2a'), orange: pal('#ffa040', '#9a4a1a'), green: pal('#4cd08a', '#1d5a4a'),
    sky: pal('#57b4ff', '#1d3a7a'), purple: pal('#a77bff', '#3a2070'), bunny: pal('#fdfbff', '#9a8cbc'),
    belly: pal('#fff1f7', '#b48cb0'), bpink: pal('#ffb0cf', '#a0406a'), teal: pal('#46bfd0', '#1d4a6a'),
    mint: pal('#7fe0c0', '#1d5a4a'),
  };

  // ---------------------------------------------------------------- view & projection
  const F = 1100, CH = 1.6, HY = 465, VH = 1000;
  let VW = 1430, RS = Math.min(window.devicePixelRatio || 1, 2), cssW = 0, cssH = 0, KX = 1;
  const view = { s: 1, ox: 0, oy: 0 };
  function P(x, y, z) { const s = F / z; return [VW / 2 + x * s, HY + (CH - y) * s]; }
  function setT(ctx) { const k = RS * view.s; ctx.setTransform(k, 0, 0, k, RS * view.ox, RS * view.oy); }

  // ---------------------------------------------------------------- audio (WebAudio, gentle)
  let AC = null, master = null, noiseBuf = null, bw = null;
  function audioInit() {
    if (AC) { if (AC.state !== 'running') AC.resume(); return; }
    const Ctor = window.AudioContext || window.webkitAudioContext; if (!Ctor) return;
    try { AC = new Ctor(); } catch (e) { AC = null; return; }
    const comp = AC.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4;
    master = AC.createGain(); master.gain.value = 0.5; master.connect(comp); comp.connect(AC.destination);
    const sb = AC.createBuffer(1, 1, 22050), ss = AC.createBufferSource(); ss.buffer = sb; ss.connect(AC.destination); ss.start(0);
    noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noiseBuf.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * 0.6 + w * 0.4; d[i] = b * 1.4; }
    // blower: soft filtered noise + low hum
    const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 0.6;
    const osc = AC.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 92;
    const olp = AC.createBiquadFilter(); olp.type = 'lowpass'; olp.frequency.value = 260;
    const og = AC.createGain(); og.gain.value = 0.35;
    const gain = AC.createGain(); gain.gain.value = 0;
    src.connect(lp); lp.connect(gain); osc.connect(olp); olp.connect(og); og.connect(gain); gain.connect(master);
    src.start(); osc.start();
    bw = { gain, lp, osc };
    if (AC.state !== 'running') AC.resume();
  }
  function env(gn, t, a, peak, d) { gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(peak, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(freq, dur, type, vol, f2, delay) {
    if (!AC || document.hidden) return;
    const t = AC.currentTime + (delay || 0), o = AC.createOscillator(), gn = AC.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    env(gn, t, 0.012, vol, dur); o.connect(gn); gn.connect(master); o.start(t); o.stop(t + dur + 0.08);
  }
  function hiss(dur, freq, q, vol, type, delay, f2) {
    if (!AC || document.hidden) return;
    const t = AC.currentTime + (delay || 0), s = AC.createBufferSource(); s.buffer = noiseBuf;
    const fl = AC.createBiquadFilter(); fl.type = type || 'bandpass'; fl.frequency.setValueAtTime(freq, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = q;
    const gn = AC.createGain(); env(gn, t, 0.03, vol, dur);
    s.connect(fl); fl.connect(gn); gn.connect(master); s.start(t, Math.random() * 1.4); s.stop(t + dur + 0.1);
  }
  const SFX = {
    puff() { hiss(0.45, 700, 0.7, 0.2, 'bandpass', 0, 260); },
    boing(p) { p = p || 1; tone(280 * p, 0.42, 'sine', 0.16, 150 * p); tone(560 * p, 0.16, 'triangle', 0.035, 300 * p); },
    pop() { tone(620, 0.13, 'sine', 0.13, 330); hiss(0.06, 2400, 1, 0.04); },
    chime() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { tone(f, 1.1, 'triangle', 0.075, null, i * 0.14); tone(f * 2, 0.6, 'sine', 0.018, null, i * 0.14 + 0.01); }); },
    bigchime() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, 1.4, 'triangle', 0.075, null, i * 0.16)); tone(261.6, 1.8, 'sine', 0.05, null, 0.7); },
    roll() { hiss(1.4, 160, 0.7, 0.22, 'lowpass'); [0, 0.35, 0.7, 1.05].forEach(d => tone(85, 0.16, 'sine', 0.1, 60, d)); },
    flap() { hiss(0.5, 1800, 0.8, 0.06, 'bandpass', 0, 900); },
    rustle() { hiss(0.2, 2200 + Math.random() * 1600, 1.3, 0.03, 'bandpass'); },
    ear() { tone(480, 0.22, 'sine', 0.1, 980); },
    pok() { tone(800 + Math.random() * 700, 0.07, 'sine', 0.04, 500); },
    tap() { tone(700, 0.08, 'sine', 0.03, 600); },
  };
  let pokBudget = 0;
  function pok() { if (pokBudget > 0) { pokBudget--; SFX.pok(); } }

  // ---------------------------------------------------------------- sprites
  function ballSprite(hex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), col = hexRgb(hex);
    const gr = x.createRadialGradient(24, 21, 2, 32, 32, 31);
    gr.addColorStop(0, rgba(mixc(col, [255, 255, 255], 0.7))); gr.addColorStop(0.38, rgba(col));
    gr.addColorStop(0.85, rgba(mixc(col, [40, 20, 50], 0.32))); gr.addColorStop(1, rgba(mixc(col, [40, 20, 50], 0.5)));
    x.fillStyle = gr; x.beginPath(); x.arc(32, 32, 31, 0, 6.2832); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.ellipse(23, 19, 7.5, 4.5, -0.6, 0, 6.2832); x.fill();
    return c;
  }
  const BEACH = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), cols = ['#ff5a5a', '#ffffff', '#3fa0ff', '#ffd23f', '#3fcf7a', '#ffffff'];
    x.save(); x.beginPath(); x.arc(64, 64, 62, 0, 6.2832); x.clip();
    for (let k = 0; k < 6; k++) { x.fillStyle = cols[k]; x.beginPath(); x.moveTo(64, 64); x.arc(64, 64, 64, k * 1.0472, (k + 1) * 1.0472); x.closePath(); x.fill(); }
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(64, 64, 10, 0, 6.2832); x.fill();
    x.restore(); return c;
  })();
  const BEACH_SH = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const gr = x.createRadialGradient(46, 40, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); gr.addColorStop(0.85, 'rgba(40,20,60,0.18)'); gr.addColorStop(1, 'rgba(40,20,60,0.4)');
    x.fillStyle = gr; x.beginPath(); x.arc(64, 64, 62, 0, 6.2832); x.fill(); return c;
  })();
  const BALLC = ['#ff5c7a', '#ffd23f', '#3fa7ff', '#4cd17b', '#ff9a3c', '#ff8cd0'];
  const BALLS = BALLC.map(ballSprite);
  const MOTE = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
    const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,250,230,0.95)'); gr.addColorStop(0.35, 'rgba(255,245,220,0.35)'); gr.addColorStop(1, 'rgba(255,245,220,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return c; })();

  // ---------------------------------------------------------------- background (static)
  const XW = 12, ZB = 27, ZN = 2.2;
  const hc = x => 7.6 + 2.0 * (1 - (x / XW) * (x / XW));
  function line(c, a, b) { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  function polyC(c, pts) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }
  function polyline(c, pts) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); }

  function sideWindowQuad(side, y0, y1, z0, z1) { const x = side * XW; return [P(x, y0, z0), P(x, y0, z1), P(x, y1, z1), P(x, y1, z0)]; }
  function glass(c, pts, bright) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const gr = c.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, bright ? '#d6efff' : '#a9d7fb'); gr.addColorStop(0.6, bright ? '#f2fbff' : '#cfeafd'); gr.addColorStop(1, '#ffffff');
    c.fillStyle = gr; polyC(c, pts); c.fill();
    c.save(); polyC(c, pts); c.clip();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    const w = x1 - x0, h = y1 - y0;
    c.beginPath(); c.ellipse(x0 + w * 0.3, y0 + h * 0.62, w * 0.35, h * 0.12, 0, 0, 6.2832); c.fill();
    c.beginPath(); c.ellipse(x0 + w * 0.75, y0 + h * 0.4, w * 0.3, h * 0.09, 0, 0, 6.2832); c.fill();
    c.restore();
  }

  function renderBG() {
    const c = bg, r = mulberry(4242);
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, bgC.width, bgC.height); setT(c);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // ---- ceiling
    let gr = c.createLinearGradient(0, -60, 0, HY);
    gr.addColorStop(0, '#d3d1cc'); gr.addColorStop(1, '#efebe4');
    c.fillStyle = gr; c.fillRect(-60, -100, VW + 120, VH + 200);
    c.strokeStyle = 'rgba(110,108,104,0.18)'; c.lineWidth = 1;
    for (let x = -11.5; x <= 11.51; x += 0.75) line(c, P(x, hc(x), ZN + 1.6), P(x, hc(x), ZB));
    for (const z of [ZB - 0.15, 24, 21, 18, 15.2, 12.8, 10.8, 9.1]) {
      const s = F / z, up = [], lo = [];
      for (let x = -12; x <= 12.001; x += 0.6) { up.push(P(x, hc(x), z)); lo.push(P(x, hc(x) - 0.9, z)); }
      c.strokeStyle = '#a4aab0'; c.lineWidth = Math.max(0.8, 0.05 * s); c.beginPath();
      for (let i = 0; i < up.length - 1; i++) { const a = i % 2 ? lo[i] : up[i], b = i % 2 ? up[i + 1] : lo[i + 1]; c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
      c.stroke();
      c.strokeStyle = '#8f969d'; c.lineWidth = Math.max(1.2, 0.13 * s); polyline(c, up); c.stroke();
      c.lineWidth = Math.max(1, 0.09 * s); polyline(c, lo); c.stroke();
    }
    // ---- side walls
    for (const side of [-1, 1]) {
      const x = side * XW;
      c.fillStyle = side < 0 ? '#ebe2d1' : '#f4ecdf';
      polyC(c, [P(x, 0, ZN), P(x, 0, ZB), P(x, hc(x), ZB), P(x, hc(x), ZN)]); c.fill();
      // wainscot wood
      c.fillStyle = side < 0 ? '#c9965f' : '#d3a36c';
      polyC(c, [P(x, 0, ZN), P(x, 0, ZB), P(x, 1.7, ZB), P(x, 1.7, ZN)]); c.fill();
      c.strokeStyle = 'rgba(90,55,25,0.25)'; c.lineWidth = 1;
      for (let z = ZN; z < ZB; z += 0.45) line(c, P(x, 0.02, z), P(x, 1.68, z));
      c.strokeStyle = 'rgba(255,240,215,0.5)'; c.lineWidth = 1.5; line(c, P(x, 1.7, ZN), P(x, 1.7, ZB));
      // lower windows
      for (let z0 = 3; z0 < ZB - 2; z0 += 4) {
        const q = sideWindowQuad(side, 2.0, 3.1, z0 + 0.6, z0 + 2.8); glass(c, q, true);
        c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(1, 0.06 * F / (z0 + 1.7)); polyC(c, q); c.stroke();
        line(c, P(x, 2.0, z0 + 1.7), P(x, 3.1, z0 + 1.7));
      }
      // gallery ledge + railing
      c.fillStyle = side < 0 ? '#d8cfbf' : '#e3dacb';
      polyC(c, [P(x, 3.75, ZN), P(x, 3.75, ZB), P(x, 4.05, ZB), P(x, 4.05, ZN)]); c.fill();
      const xi = x - side * 1.0;
      c.fillStyle = side < 0 ? '#c7beae' : '#d2c9b9';
      polyC(c, [P(xi, 3.75, ZN), P(xi, 3.75, ZB), P(x, 3.75, ZB), P(x, 3.75, ZN)]); c.fill();
      c.strokeStyle = 'rgba(95,100,108,0.7)';
      for (let z = ZN + 0.2; z < ZB; z += 0.28) { c.lineWidth = Math.max(0.6, 0.02 * F / z); line(c, P(xi, 4.05, z), P(xi, 4.95, z)); }
      c.lineWidth = 2; line(c, P(xi, 4.95, ZN), P(xi, 4.95, ZB)); line(c, P(xi, 4.05, ZN), P(xi, 4.05, ZB));
      // upper windows with curtains
      for (let z0 = 3; z0 < ZB - 1; z0 += 4) {
        const q = sideWindowQuad(side, 5.1, 7.2, z0, z0 + 3); glass(c, q, false);
        const s = F / (z0 + 1.5);
        c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(1.2, 0.08 * s); polyC(c, q); c.stroke();
        c.lineWidth = Math.max(1, 0.05 * s); line(c, P(x, 5.1, z0 + 1.5), P(x, 7.2, z0 + 1.5)); line(c, P(x, 6.15, z0), P(x, 6.15, z0 + 3));
        for (const [za, zb] of [[z0 - 0.45, z0 + 0.05], [z0 + 2.95, z0 + 3.45]]) {
          const cq = [P(x, 4.95, za), P(x, 4.95, zb), P(x, 7.4, zb), P(x, 7.4, za)];
          c.fillStyle = '#e2d2b0'; polyC(c, cq); c.fill();
          c.strokeStyle = 'rgba(150,120,80,0.35)'; c.lineWidth = 1;
          for (let k = 1; k < 4; k++) { const zz = lerp(za, zb, k / 4); line(c, P(x, 4.95, zz), P(x, 7.4, zz)); }
        }
      }
      // basketball goal (wall mounted)
      { const xb = x - side * 1.0, z0 = 18.9, z1 = 20.7;
        c.strokeStyle = '#6d747b'; c.lineWidth = 3; line(c, P(x, 3.4, 19.8), P(xb, 3.4, 19.8));
        const q = [P(xb, 2.9, z0), P(xb, 2.9, z1), P(xb, 4.0, z1), P(xb, 4.0, z0)];
        c.fillStyle = 'rgba(255,255,255,0.92)'; polyC(c, q); c.fill(); c.strokeStyle = '#33373c'; c.lineWidth = 2; polyC(c, q); c.stroke();
        const q2 = [P(xb, 3.05, 19.5), P(xb, 3.05, 20.1), P(xb, 3.5, 20.1), P(xb, 3.5, 19.5)]; c.lineWidth = 1.4; polyC(c, q2); c.stroke();
        const ring = [], ring2 = []; const rx = xb - side * 0.28;
        for (let k = 0; k <= 16; k++) { const a = k / 16 * 6.2832; ring.push(P(rx + Math.cos(a) * 0.23, 3.05, 19.8 + Math.sin(a) * 0.23)); ring2.push(P(rx + Math.cos(a) * 0.15, 2.62, 19.8 + Math.sin(a) * 0.15)); }
        c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1;
        for (let k = 0; k < 16; k += 2) { line(c, ring[k], ring2[k]); line(c, ring[k + 1], ring2[k]); }
        c.strokeStyle = '#ff6a1f'; c.lineWidth = 2.4; polyline(c, ring); c.stroke();
      }
    }
    // wall bars (肋木) on the right wall
    { const x = XW - 0.12; c.strokeStyle = '#d9b27a';
      for (let z = 21; z <= 25.6; z += 0.9) { c.lineWidth = Math.max(2, 0.1 * F / z); line(c, P(x, 0, z), P(x, 2.5, z)); }
      c.lineWidth = 1.6; c.strokeStyle = '#c49a60';
      for (let y = 0.15; y < 2.5; y += 0.15) line(c, P(x, y, 21), P(x, y, 25.6));
    }
    // ---- back wall
    const bwTop = []; for (let x = -XW; x <= XW + 0.001; x += 0.5) bwTop.push(P(x, hc(x), ZB));
    gr = c.createLinearGradient(0, P(0, hc(0), ZB)[1], 0, P(0, 0, ZB)[1]);
    gr.addColorStop(0, '#ece4d6'); gr.addColorStop(1, '#f6f0e6');
    c.fillStyle = gr; c.beginPath(); c.moveTo(...P(-XW, 0, ZB)); for (const p of bwTop) c.lineTo(p[0], p[1]); c.lineTo(...P(XW, 0, ZB)); c.closePath(); c.fill();
    // high windows on back wall
    for (const [xa, xb] of [[-11.2, -7.4], [7.4, 11.2]]) {
      for (let k = 0; k < 2; k++) {
        const x0 = lerp(xa, xb, k / 2) + 0.08, x1 = lerp(xa, xb, (k + 1) / 2) - 0.08;
        const q = [P(x0, 5.6, ZB), P(x1, 5.6, ZB), P(x1, 7.2, ZB), P(x0, 7.2, ZB)]; glass(c, q, true);
        c.strokeStyle = '#fff'; c.lineWidth = 2; polyC(c, q); c.stroke(); line(c, P((x0 + x1) / 2, 5.6, ZB), P((x0 + x1) / 2, 7.2, ZB));
      }
    }
    // wainscot back
    c.fillStyle = '#cf9e66'; polyC(c, [P(-XW, 0, ZB), P(XW, 0, ZB), P(XW, 1.3, ZB), P(-XW, 1.3, ZB)]); c.fill();
    c.strokeStyle = 'rgba(90,55,25,0.25)'; c.lineWidth = 1; for (let x = -XW; x < XW; x += 0.6) line(c, P(x, 0, ZB), P(x, 1.3, ZB));
    // doors
    for (const xd of [-9.6, 9.6]) {
      const q = [P(xd - 0.9, 0, ZB), P(xd + 0.9, 0, ZB), P(xd + 0.9, 2.2, ZB), P(xd - 0.9, 2.2, ZB)];
      c.fillStyle = '#9fb5ad'; polyC(c, q); c.fill(); c.strokeStyle = '#6f847c'; c.lineWidth = 1.5; polyC(c, q); c.stroke();
      line(c, P(xd, 0, ZB), P(xd, 2.2, ZB));
      glass(c, [P(xd - 0.6, 1.3, ZB), P(xd - 0.2, 1.3, ZB), P(xd - 0.2, 1.9, ZB), P(xd - 0.6, 1.9, ZB)], true);
      glass(c, [P(xd + 0.2, 1.3, ZB), P(xd + 0.6, 1.3, ZB), P(xd + 0.6, 1.9, ZB), P(xd + 0.2, 1.9, ZB)], true);
    }
    // stage
    { const sx = 6.6, ox = 5.6, oy0 = 1.1, oy1 = 5.8;
      c.fillStyle = '#a8763f'; polyC(c, [P(-sx - 0.3, oy0, ZB), P(sx + 0.3, oy0, ZB), P(sx + 0.3, oy1 + 0.5, ZB), P(-sx - 0.3, oy1 + 0.5, ZB)]); c.fill();
      // curtain
      const a = P(-ox, oy0, ZB), b = P(ox, oy1, ZB);
      gr = c.createLinearGradient(a[0], 0, b[0], 0);
      const nf = 26; for (let k = 0; k <= nf; k++) gr.addColorStop(k / nf, k % 2 ? '#8e2433' : '#c8424f');
      c.fillStyle = gr; c.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
      const sh = c.createLinearGradient(0, b[1], 0, a[1]); sh.addColorStop(0, 'rgba(40,0,10,0.35)'); sh.addColorStop(0.3, 'rgba(40,0,10,0)'); sh.addColorStop(1, 'rgba(40,0,10,0.15)');
      c.fillStyle = sh; c.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
      // valance
      const vt = P(0, oy1, ZB)[1], vb = P(0, oy1 - 0.6, ZB)[1], sc = F / ZB;
      c.fillStyle = '#b5313f'; c.beginPath(); c.moveTo(a[0], vt);
      c.lineTo(b[0], vt); c.lineTo(b[0], vb);
      for (let x = ox; x > -ox - 0.01; x -= 1.4) { const p0 = P(x, oy1 - 0.6, ZB), p1 = P(x - 1.4, oy1 - 0.6, ZB); c.quadraticCurveTo((p0[0] + p1[0]) / 2, p0[1] + 0.35 * sc, p1[0], p1[1]); }
      c.closePath(); c.fill();
      c.strokeStyle = '#e8b84a'; c.lineWidth = 2; line(c, [a[0], vt + 2], [b[0], vt + 2]);
      // stage front
      c.fillStyle = '#9b6a3b'; polyC(c, [P(-sx, 0, ZB), P(sx, 0, ZB), P(sx, oy0, ZB), P(-sx, oy0, ZB)]); c.fill();
      c.strokeStyle = 'rgba(60,35,15,0.35)'; c.lineWidth = 1; for (let y = 0.22; y < oy0; y += 0.22) line(c, P(-sx, y, ZB), P(sx, y, ZB));
      c.strokeStyle = '#c99a62'; c.lineWidth = 2.5; line(c, P(-sx, oy0, ZB), P(sx, oy0, ZB));
      // clock (no numbers)
      const cc = P(0, 6.75, ZB), cr = 0.42 * sc;
      c.fillStyle = '#fafafa'; c.beginPath(); c.arc(cc[0], cc[1], cr, 0, 6.2832); c.fill();
      c.strokeStyle = '#555'; c.lineWidth = 2; c.stroke();
      c.lineWidth = 1.2; for (let k = 0; k < 12; k++) { const an = k / 12 * 6.2832; line(c, [cc[0] + Math.cos(an) * cr * 0.78, cc[1] + Math.sin(an) * cr * 0.78], [cc[0] + Math.cos(an) * cr * 0.92, cc[1] + Math.sin(an) * cr * 0.92]); }
      c.lineWidth = 2; line(c, cc, [cc[0] - cr * 0.45, cc[1] - cr * 0.2]); c.lineWidth = 1.4; line(c, cc, [cc[0] + cr * 0.55, cc[1] - cr * 0.35]);
    }
    // lamps
    for (const z of [25, 21, 17, 13.8]) for (const x of [-6.5, 0, 6.5]) {
      const s = F / z, top = P(x, hc(x), z), lp = P(x, 7.25, z);
      c.strokeStyle = 'rgba(70,70,75,0.55)'; c.lineWidth = Math.max(0.8, 0.02 * s); line(c, top, lp);
      const gl = c.createRadialGradient(lp[0], lp[1] + 0.1 * s, 0, lp[0], lp[1] + 0.1 * s, 1.4 * s);
      gl.addColorStop(0, 'rgba(255,252,236,0.6)'); gl.addColorStop(1, 'rgba(255,252,236,0)');
      c.fillStyle = gl; c.fillRect(lp[0] - 1.4 * s, lp[1] - 1.3 * s, 2.8 * s, 2.8 * s);
      c.fillStyle = '#8b9096'; c.beginPath(); c.ellipse(lp[0], lp[1] - 0.04 * s, 0.4 * s, 0.13 * s, 0, 3.1416, 6.2832); c.fill();
      c.fillRect(lp[0] - 0.4 * s, lp[1] - 0.05 * s, 0.8 * s, 0.1 * s);
      c.fillStyle = '#fffbea'; c.beginPath(); c.ellipse(lp[0], lp[1] + 0.05 * s, 0.38 * s, 0.07 * s, 0, 0, 6.2832); c.fill();
    }
    // ---- floor
    const fl = [P(-XW, 0, ZN), P(-XW, 0, ZB), P(XW, 0, ZB), P(XW, 0, ZN)];
    gr = c.createLinearGradient(0, P(0, 0, ZB)[1], 0, VH); gr.addColorStop(0, '#e9c48c'); gr.addColorStop(1, '#d7a466');
    c.fillStyle = gr; polyC(c, fl); c.fill();
    c.save(); polyC(c, fl); c.clip();
    for (let x = -XW; x < XW - 0.001; x += 0.16) {
      let z = ZN + r() * 1.6 - 1.6; if (z < ZN) z = ZN;
      while (z < ZB) {
        const z1 = Math.min(ZB, z + 1.0 + r() * 1.5), l = 61 + r() * 9 + (z1 - ZN) * 0.12, h = 32 + r() * 6;
        c.fillStyle = 'hsl(' + h.toFixed(1) + ',58%,' + l.toFixed(1) + '%)';
        polyC(c, [P(x, 0, z), P(x + 0.16, 0, z), P(x + 0.16, 0, z1), P(x, 0, z1)]); c.fill();
        c.strokeStyle = 'rgba(95,60,25,0.18)'; c.lineWidth = 0.8; line(c, P(x, 0, z1), P(x + 0.16, 0, z1));
        z = z1;
      }
    }
    c.strokeStyle = 'rgba(95,60,25,0.13)'; c.lineWidth = 0.8;
    for (let x = -XW; x < XW; x += 0.16) line(c, P(x, 0, ZN), P(x, 0, ZB));
    // court lines
    const fline = (x0, z0, x1, z1, w, col) => {
      const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), nx = -dz / L * w / 2, nz = dx / L * w / 2;
      c.fillStyle = col; polyC(c, [P(x0 + nx, 0, Math.max(ZN, z0 + nz)), P(x1 + nx, 0, Math.max(ZN, z1 + nz)), P(x1 - nx, 0, Math.max(ZN, z1 - nz)), P(x0 - nx, 0, Math.max(ZN, z0 - nz))]); c.fill();
    };
    const farc = (cx, cz, rr, a0, a1, w, col) => {
      const out = [], inn = []; const n = 40;
      for (let k = 0; k <= n; k++) { const a = lerp(a0, a1, k / n); out.push(P(cx + Math.cos(a) * (rr + w / 2), 0, cz + Math.sin(a) * (rr + w / 2))); inn.push(P(cx + Math.cos(a) * (rr - w / 2), 0, cz + Math.sin(a) * (rr - w / 2))); }
      c.fillStyle = col; c.beginPath(); c.moveTo(out[0][0], out[0][1]); for (const p of out) c.lineTo(p[0], p[1]); for (let k = inn.length - 1; k >= 0; k--) c.lineTo(inn[k][0], inn[k][1]); c.closePath(); c.fill();
    };
    const W1 = 'rgba(255,255,255,0.88)', Y1 = 'rgba(242,190,40,0.9)', G1 = 'rgba(40,150,95,0.85)', R1 = 'rgba(215,70,70,0.85)', B1 = 'rgba(60,120,210,0.8)';
    fline(-7.6, 2.4, -7.6, 25.8, 0.06, W1); fline(7.6, 2.4, 7.6, 25.8, 0.06, W1); fline(-7.6, 25.8, 7.6, 25.8, 0.06, W1);
    fline(-7.6, 14.3, 7.6, 14.3, 0.06, W1); farc(0, 14.3, 1.8, 0, 6.2832, 0.06, W1);
    fline(-2.45, 20, -2.45, 25.8, 0.06, W1); fline(2.45, 20, 2.45, 25.8, 0.06, W1); fline(-2.45, 20, 2.45, 20, 0.06, W1); farc(0, 20, 1.8, 3.1416, 6.2832, 0.06, W1);
    farc(0, 24.3, 6.75, 3.1416 + 0.3, 6.2832 - 0.3, 0.06, W1);
    fline(-4.5, 5, -4.5, 23, 0.05, Y1); fline(4.5, 5, 4.5, 23, 0.05, Y1); fline(-4.5, 5, 4.5, 5, 0.05, Y1); fline(-4.5, 23, 4.5, 23, 0.05, Y1);
    fline(-4.5, 11, 4.5, 11, 0.05, Y1); fline(-4.5, 17, 4.5, 17, 0.05, Y1);
    for (const sx of [-1, 1]) { fline(sx * 10.8, 4, sx * 10.8, 17.4, 0.04, G1); fline(sx * 8.2, 4, sx * 8.2, 17.4, 0.04, G1); fline(sx * 8.2, 4, sx * 10.8, 4, 0.04, G1); fline(sx * 8.2, 17.4, sx * 10.8, 17.4, 0.04, G1); fline(sx * 8.2, 10.7, sx * 10.8, 10.7, 0.04, G1); }
    fline(-11, 19, 11, 19, 0.04, R1); fline(-6, 3.2, 6, 3.2, 0.05, B1);
    // gloss: reflections of windows, lamps, stage
    c.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) for (let z0 = 3; z0 < ZB - 1; z0 += 4) {
      const q = [P(side * XW, -5.1, z0), P(side * XW, -5.1, z0 + 3), P(side * XW, -7.2, z0 + 3), P(side * XW, -7.2, z0)];
      const top = Math.min(q[0][1], q[1][1]), bot = Math.max(q[2][1], q[3][1]);
      const rg = c.createLinearGradient(0, top - 40, 0, bot); rg.addColorStop(0, 'rgba(255,250,235,0.16)'); rg.addColorStop(1, 'rgba(255,250,235,0)');
      c.fillStyle = rg; polyC(c, q); c.fill();
    }
    for (const z of [25, 21, 17, 13.8]) for (const x of [-6.5, 0, 6.5]) {
      const p = P(x, -7.25, z), s = F / z;
      c.save(); c.translate(p[0], p[1]); c.scale(1, 3.2);
      const rg = c.createRadialGradient(0, 0, 0, 0, 0, 0.5 * s); rg.addColorStop(0, 'rgba(255,250,230,0.13)'); rg.addColorStop(1, 'rgba(255,250,230,0)');
      c.fillStyle = rg; c.fillRect(-0.5 * s, -0.5 * s, s, s); c.restore();
    }
    { const yb = P(0, 0, ZB)[1]; const rg = c.createLinearGradient(0, yb, 0, yb + 70); rg.addColorStop(0, 'rgba(255,250,240,0.2)'); rg.addColorStop(1, 'rgba(255,250,240,0)'); c.fillStyle = rg; c.fillRect(-20, yb, VW + 40, 70); }
    c.globalCompositeOperation = 'source-over';
    { const a = P(-5.6, -1.1, ZB), b = P(5.6, -5.8, ZB); const rg = c.createLinearGradient(0, a[1], 0, b[1]); rg.addColorStop(0, 'rgba(170,40,55,0.12)'); rg.addColorStop(1, 'rgba(170,40,55,0)'); c.fillStyle = rg; c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
    // ambient occlusion at wall bases
    { const yb = P(0, 0, ZB)[1]; const rg = c.createLinearGradient(0, yb, 0, yb + 14); rg.addColorStop(0, 'rgba(90,55,25,0.22)'); rg.addColorStop(1, 'rgba(90,55,25,0)'); c.fillStyle = rg; c.fillRect(-20, yb, VW + 40, 14); }
    c.restore();
    // edges where walls meet floor
    c.strokeStyle = 'rgba(80,50,25,0.35)'; c.lineWidth = 1.2; line(c, P(-XW, 0, ZN), P(-XW, 0, ZB)); line(c, P(XW, 0, ZN), P(XW, 0, ZB)); line(c, P(-XW, 0, ZB), P(XW, 0, ZB));
    // soft vignette (very light)
    gr = c.createRadialGradient(VW / 2, VH * 0.55, VH * 0.4, VW / 2, VH * 0.55, VH * 1.1);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(120,90,60,0.12)');
    c.fillStyle = gr; c.fillRect(-60, -100, VW + 120, VH + 200);
  }

  // ---------------------------------------------------------------- fg draw helpers
  function addPoly(pts) { g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
  function fillPts(pts, style) { g.beginPath(); addPoly(pts); g.fillStyle = style; g.fill(); }
  function smoothClosed(pts) {
    const n = pts.length; g.beginPath();
    let mx = (pts[n - 1][0] + pts[0][0]) / 2, my = (pts[n - 1][1] + pts[0][1]) / 2; g.moveTo(mx, my);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
    g.closePath();
  }
  function bbox(pts) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return [x0, y0, x1, y1]; }
  function mkPath(pts, closed, ox, oy) { const p = new Path2D(); p.moveTo(pts[0][0] + ox, pts[0][1] + oy); for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0] + ox, pts[i][1] + oy); if (closed) p.closePath(); return p; }
  // inflatable tube: layered strokes, light from upper-left
  function tube(pts, w, pl, closed, butt) {
    if (w < 0.5) return;
    g.lineCap = closed || butt ? 'butt' : 'round'; g.lineJoin = 'round';
    let p = mkPath(pts, closed, 0, 0);
    g.strokeStyle = pl.deep; g.lineWidth = w; g.stroke(p);
    g.strokeStyle = pl.dark; g.lineWidth = w * 0.84; g.stroke(p);
    p = mkPath(pts, closed, -w * 0.05, -w * 0.08); g.strokeStyle = pl.base; g.lineWidth = w * 0.62; g.stroke(p);
    p = mkPath(pts, closed, -w * 0.09, -w * 0.15); g.strokeStyle = pl.light; g.lineWidth = w * 0.32; g.stroke(p);
    p = mkPath(pts, closed, -w * 0.11, -w * 0.2); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = w * 0.09; g.stroke(p);
  }
  function cylGrad(x0, x1, pl) {
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, pl.deep); gr.addColorStop(0.14, pl.dark); gr.addColorStop(0.36, pl.light); gr.addColorStop(0.55, pl.base); gr.addColorStop(0.86, pl.dark); gr.addColorStop(1, pl.deep);
    return gr;
  }
  function vGrad(y0, y1, pl) { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, pl.light); gr.addColorStop(0.4, pl.base); gr.addColorStop(1, pl.dark); return gr; }
  function mkWr(r) { const a = []; for (let i = 0; i < 5; i++) a.push({ u: 0.15 + r() * 0.7, v: 0.08 + r() * 0.84, l: 0.22 + r() * 0.3, an: (r() - 0.5) * 1.8, cv: r() - 0.5 }); return a; }
  function wrinkles(p, L, Rt, c) {
    const a = 0.06 + 0.6 * c; const n = L.length - 1;
    g.lineCap = 'round';
    for (const w of p.wr) {
      const iv = Math.min(n - 1, Math.floor(w.v * n)), t = w.v * n - iv;
      const lx = lerp(L[iv][0], L[iv + 1][0], t), ly = lerp(L[iv][1], L[iv + 1][1], t), rx = lerp(Rt[iv][0], Rt[iv + 1][0], t), ry = lerp(Rt[iv][1], Rt[iv + 1][1], t);
      const cx = lerp(lx, rx, w.u), cy = lerp(ly, ry, w.u), W = Math.hypot(rx - lx, ry - ly), len = W * w.l * (0.55 + 0.6 * c);
      const dx = Math.cos(w.an) * len, dy = Math.sin(w.an) * len * 0.6, qx = cx + w.cv * len * 0.6, qy = cy - len * 0.3 * w.cv;
      g.beginPath(); g.moveTo(cx - dx, cy - dy); g.quadraticCurveTo(qx, qy, cx + dx, cy + dy);
      g.strokeStyle = 'rgba(90,25,70,' + (a * 0.32).toFixed(3) + ')'; g.lineWidth = Math.max(1.4, W * 0.06); g.stroke();
      g.beginPath(); g.moveTo(cx - dx - 1.5, cy - dy - 2); g.quadraticCurveTo(qx - 1.5, qy - 2, cx + dx - 1.5, cy + dy - 2);
      g.strokeStyle = 'rgba(255,255,255,' + (a * 0.55).toFixed(3) + ')'; g.lineWidth = Math.max(1, W * 0.035); g.stroke();
    }
  }
  // creases on a flat face (clipped to the face polygon)
  function faceWrinkles(p, poly, c) {
    if (c < 0.02) return;
    const [x0, y0, x1, y1] = bbox(poly), W = x1 - x0, H = y1 - y0;
    g.save(); g.beginPath(); addPoly(poly); g.clip(); g.lineCap = 'round';
    for (let k = 0; k < p.wr.length; k++) {
      const w = p.wr[k], cx = x0 + W * ((w.u + k * 0.19) % 1), cy = y0 + H * w.v, len = Math.min(W * 0.12, H * 1.4) * (0.6 + c);
      const dx = Math.cos(w.an) * len, dy = Math.sin(w.an) * len * 0.5;
      g.beginPath(); g.moveTo(cx - dx, cy - dy); g.quadraticCurveTo(cx + w.cv * len * 0.5, cy - len * 0.2, cx + dx, cy + dy);
      g.strokeStyle = 'rgba(90,25,70,' + (0.3 * c).toFixed(3) + ')'; g.lineWidth = Math.max(1.4, H * 0.08); g.stroke();
      g.beginPath(); g.moveTo(cx - dx - 1.5, cy - dy - 2); g.quadraticCurveTo(cx + w.cv * len * 0.5 - 1.5, cy - len * 0.2 - 2, cx + dx - 1.5, cy + dy - 2);
      g.strokeStyle = 'rgba(255,255,255,' + (0.45 * c).toFixed(3) + ')'; g.lineWidth = Math.max(1, H * 0.05); g.stroke();
    }
    g.restore();
  }
  function net(hole) {
    const [x0, y0, x1, y1] = bbox(hole);
    g.save(); g.beginPath(); addPoly(hole); g.clip();
    g.fillStyle = 'rgba(255,235,248,0.12)'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    const sp = Math.max(4.5, (x1 - x0) / 22);
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 0.9; g.beginPath();
    for (let x = x0; x <= x1; x += sp) { g.moveTo(x, y0); g.lineTo(x, y1); }
    for (let y = y0; y <= y1; y += sp) { g.moveTo(x0, y); g.lineTo(x1, y); }
    g.stroke(); g.restore();
  }

  // ---------------------------------------------------------------- items
  let DX = 0, DY = 0, TT = 0;
  class Item {
    constructor(o) {
      Object.assign(this, o);
      this.fill = 0; this.st = 'hidden'; this.parts = {}; this.plist = []; this.sq = 0; this.sqv = 0;
      this.ph = R() * 6.28; this.arrive = 0; this.sway = 0; this.gust = 0; this.breath = 1; this.tied = false; this.bb = null; this.puff = 0;
      this.rr = mulberry(o.seed || 7); this.sheet = makeSheet(this);
    }
    part(key, a, b, base, cx, lean) {
      let p = this.parts[key];
      if (!p) { p = { a, b, base, cx, lean, seed: this.rr() * 40, x: 0, v: 0, f: 0, wr: mkWr(this.rr) }; this.parts[key] = p; this.plist.push(p); }
      return p;
    }
    upd(dt) {
      for (const p of this.plist) { const tg = clamp((this.fill - p.a) / (p.b - p.a), 0, 1); p.v += ((tg - p.x) * 60 - p.v * 7.2) * dt; p.x += p.v * dt; p.f = Math.max(0, p.x); }
      this.sqv += (-this.sq * 95 - this.sqv * 6.2) * dt; this.sq += this.sqv * dt; this.sq = clamp(this.sq, -0.2, 0.3);
      this.gust *= Math.exp(-dt * 0.6);
      const done = this.st === 'done' ? 1 : this.fill;
      this.sway = (Math.sin(TT * 0.55 + this.ph) * 0.09 + Math.sin(TT * 1.37 + this.ph * 2) * 0.035) * done * (1 + this.gust * 3);
      this.puff *= Math.exp(-dt * 3);
      this.breath = 1 + 0.006 * Math.sin(TT * 2.1 + this.ph) + 0.02 * this.puff;
    }
    S(z) { return F / (this.z + z); }
    T(x, y, z) { const yy = y * (1 - this.sq) * this.breath, sw = this.st === 'done' ? this.sway * 0.03 * this.Hm * yy : this.sway * yy * yy * 0.03; return P(this.x + x * (1 + this.sq * 0.45) + sw, yy, this.z + z); }
    D(p, x, y) {
      const f = p.f, c = 1 - (f < 1 ? f : 1), rel = (y - p.base) * (0.06 + 0.94 * f);
      let nx = p.cx + (x - p.cx) * (1 + 0.36 * c), ny = p.base + rel;
      if (c > 0.002) {
        const r2 = rel * rel * c * c; nx += p.lean * r2 * 0.28; ny -= Math.abs(p.lean) * r2 * 0.05;
        const tt = TT * 0.35; nx += noise(x * 1.5 + y * 1.1 + p.seed + tt) * c * 0.15;
        if (rel > 0.02) ny += noise(x * 1.3 - y * 1.7 + p.seed * 1.37 - tt) * c * 0.07;
      }
      DX = nx; DY = ny < 0 ? 0 : ny;
    }
    M(p, x, y, z, q) { if (q) { this.D(q, x, y); x = DX; y = DY; } this.D(p, x, y); return this.T(DX, DY, z); }
    A(p) { return clamp(p.f * 10, 0, 1); }
    column(p, o, q) {
      const N = 8, L = [], Rt = [], hw = o.w / 2;
      for (let i = 0; i <= N; i++) { const v = i / N, y = o.y0 + o.h * v, bul = 1 + 0.05 * Math.sin(v * 3.1416); L.push(this.M(p, o.x - hw * bul, y, o.z, q)); Rt.push(this.M(p, o.x + hw * bul, y, o.z, q)); }
      const wpx = Math.abs(Rt[0][0] - L[0][0]);
      const rim = y => wpx * 0.12 * clamp((CH - y) / 2, -1, 1);
      const outline = (A, B, i0, i1, yb, yt, dome) => {
        g.beginPath(); g.moveTo(A[i0][0], A[i0][1]);
        for (let i = i0 + 1; i <= i1; i++) g.lineTo(A[i][0], A[i][1]);
        g.quadraticCurveTo((A[i1][0] + B[i1][0]) / 2, (A[i1][1] + B[i1][1]) / 2 + (dome ? -wpx * 0.34 : rim(yt)), B[i1][0], B[i1][1]);
        for (let i = i1 - 1; i >= i0; i--) g.lineTo(B[i][0], B[i][1]);
        g.quadraticCurveTo((A[i0][0] + B[i0][0]) / 2, (A[i0][1] + B[i0][1]) / 2 + rim(yb) * 1.3, A[i0][0], A[i0][1]);
        g.closePath();
      };
      const m = N >> 1;
      outline(L, Rt, 0, N, o.y0, o.y0 + o.h, true); g.fillStyle = cylGrad(L[m][0], Rt[m][0], o.pal); g.fill();
      g.save(); g.clip();
      if (o.bands) for (const bd of o.bands) {
        const BL = [], BR = [];
        for (let k = 0; k <= 2; k++) { const v = lerp(bd[0], bd[1], k / 2), y = o.y0 + o.h * v, bul = 1 + 0.05 * Math.sin(v * 3.1416); BL.push(this.M(p, o.x - hw * bul * 1.02, y, o.z, q)); BR.push(this.M(p, o.x + hw * bul * 1.02, y, o.z, q)); }
        outline(BL, BR, 0, 2, o.y0 + o.h * bd[0], o.y0 + o.h * bd[1], bd[1] >= 1); g.fillStyle = cylGrad(BL[1][0], BR[1][0], bd[2]); g.fill();
      }
      // specular stripe
      g.beginPath(); for (let i = 1; i < N; i++) { const x = lerp(L[i][0], Rt[i][0], 0.3), y = lerp(L[i][1], Rt[i][1], 0.3); i === 1 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = Math.abs(Rt[m][0] - L[m][0]) * 0.07; g.lineCap = 'round'; g.stroke();
      wrinkles(p, L, Rt, 1 - Math.min(1, p.f));
      g.restore();
      return { L, Rt };
    }
    cone(p, q, o) {
      const hw = o.w / 2;
      const Lb = this.M(p, o.x - hw, o.y0, o.z, q), Rb = this.M(p, o.x + hw, o.y0, o.z, q), A = this.M(p, o.x, o.y0 + o.h, o.z, q);
      const Lm = this.M(p, o.x - hw * 0.62, o.y0 + o.h * 0.45, o.z, q), Rm = this.M(p, o.x + hw * 0.62, o.y0 + o.h * 0.45, o.z, q);
      const ell = Math.abs(Rb[0] - Lb[0]) * 0.14;
      g.beginPath(); g.moveTo(Lb[0], Lb[1]); g.quadraticCurveTo(Lm[0] - 2, Lm[1], A[0], A[1]); g.quadraticCurveTo(Rm[0] + 2, Rm[1], Rb[0], Rb[1]);
      g.quadraticCurveTo((Lb[0] + Rb[0]) / 2, (Lb[1] + Rb[1]) / 2 + ell * 1.4, Lb[0], Lb[1]); g.closePath();
      g.fillStyle = cylGrad(Lb[0], Rb[0], o.pal); g.fill();
      const br = []; for (let k = 0; k <= 8; k++) { const t = k / 8; br.push([lerp(Lb[0], Rb[0], t), lerp(Lb[1], Rb[1], t) + Math.sin(t * 3.1416) * ell * 1.2]); }
      tube(br, Math.abs(Rb[0] - Lb[0]) * 0.17 * (0.25 + 0.75 * Math.min(1, q ? q.f : 1)), o.brim, false);
      return A;
    }
    blob(p, cx, cy, rx, ry, z, rot, pl, q, N) {
      N = N || 26; const pts = [], cr = Math.cos(rot || 0), sr = Math.sin(rot || 0);
      for (let i = 0; i < N; i++) { const a = i / N * 6.2832, ex = Math.cos(a) * rx, ey = Math.sin(a) * ry; pts.push(this.M(p, cx + ex * cr - ey * sr, cy + ex * sr + ey * cr, z, q)); }
      const [x0, y0, x1, y1] = bbox(pts), w = x1 - x0, h = y1 - y0;
      const gr = g.createRadialGradient(x0 + w * 0.36, y0 + h * 0.3, Math.min(w, h) * 0.04, x0 + w * 0.5, y0 + h * 0.52, Math.max(w, h) * 0.62);
      gr.addColorStop(0, pl.lighter); gr.addColorStop(0.38, pl.base); gr.addColorStop(0.82, pl.dark); gr.addColorStop(1, pl.deep);
      smoothClosed(pts); g.fillStyle = gr; g.fill();
      return pts;
    }
    dome(p, o) { // striped dome (roof / canopy), front plane
      const N = o.n || 8, RX = o.rx, H = o.h, base = o.base, z = o.z;
      const topY = x => base + H * Math.sqrt(Math.max(0, 1 - (x / RX) * (x / RX)));
      const scal = x => base - o.sc * Math.abs(Math.sin(3.1416 * (x + RX) / (2 * RX / N)));
      for (let k = 0; k < N; k++) {
        const xa = -RX + k * 2 * RX / N, xb = xa + 2 * RX / N, pts = [];
        for (let j = 0; j <= 4; j++) { const x = lerp(xa, xb, j / 4); pts.push(this.M(p, x, scal(x), z)); }
        for (let j = 4; j >= 0; j--) { const x = lerp(xa, xb, j / 4); pts.push(this.M(p, x * 0.97, topY(x * 0.97), z)); }
        fillPts(pts, k % 2 ? o.c2.base : o.c1.base);
      }
      const out = []; for (let j = 0; j <= 16; j++) { const x = lerp(-RX, RX, j / 16); out.push(this.M(p, x * 0.97, topY(x * 0.97), z)); }
      for (let j = 16; j >= 0; j--) { const x = lerp(-RX, RX, j / 16); out.push(this.M(p, x, scal(x), z)); }
      const [x0, y0, x1, y1] = bbox(out);
      const gr = g.createRadialGradient(x0 + (x1 - x0) * 0.38, y0 + (y1 - y0) * 0.25, 2, (x0 + x1) / 2, y1, (x1 - x0) * 0.62);
      gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.04)'); gr.addColorStop(1, 'rgba(70,10,50,0.28)');
      fillPts(out, gr);
      return this.M(p, 0, base + H, z);
    }
    groundFx(x0, x1, z0, z1, pl) {
      const f = Math.min(1, this.st === 'done' ? 1 : this.fill), a = clamp(f * 1.6, 0, 1); if (a <= 0.01) return;
      const zc = this.z + (z0 + z1) / 2, c0 = P(this.x + (x0 + x1) / 2, 0, zc), s = F / zc;
      const rx = (x1 - x0) / 2 * s * 1.08, ry = Math.max(5, (P(0, 0, this.z + z0)[1] - P(0, 0, this.z + z1)[1]) / 2 * 1.25);
      g.save(); g.translate(c0[0], c0[1]); g.scale(1, ry / rx);
      let gr = g.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx); gr.addColorStop(0, 'rgba(80,45,25,' + (0.3 * a).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(80,45,25,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 6.2832); g.fill(); g.restore();
      const fe = P(this.x + (x0 + x1) / 2, 0, this.z + z0), sf = F / (this.z + z0), rw = (x1 - x0) / 2 * sf, rh = 0.55 * sf * f;
      g.save(); g.translate(fe[0], fe[1] + 1); g.scale(1, Math.max(0.05, rh / rw));
      gr = g.createRadialGradient(0, 0, 0, 0, 0, rw); gr.addColorStop(0, rgba(pl.c, 0.26 * a)); gr.addColorStop(1, rgba(pl.c, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rw, 0, 3.1416); g.fill(); g.restore();
    }
    sleeveDraw(pl, basePart) {
      const sl = this.tied ? this.sleeveT : this.sleeve, pts = sl.map(p => this.M(basePart, p[0], p[1], p[2]));
      const w = 0.3 * this.S(sl[1][2]) * (0.6 + 0.4 * Math.min(1, basePart.f + (hose.att === this ? 0.6 : 0)));
      tube(pts, w, pl, false);
      if (this.tied) {
        const e = pts[pts.length - 1], q = pts[pts.length - 2], dx = e[0] - q[0], dy = e[1] - q[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        const cx = e[0] - ux * w * 0.35, cy = e[1] - uy * w * 0.35;
        g.strokeStyle = '#f4f4f4'; g.lineWidth = Math.max(2, w * 0.22); g.lineCap = 'butt';
        g.beginPath(); g.moveTo(cx - uy * w * 0.56, cy + ux * w * 0.56); g.lineTo(cx + uy * w * 0.56, cy - ux * w * 0.56); g.stroke();
        g.strokeStyle = 'rgba(120,110,130,0.45)'; g.lineWidth = 1; g.stroke();
      }
      this.inletS = pts[pts.length - 1];
      return pts;
    }
    inlet() {
      if (this.inletS) return this.inletS;
      const p = this.sleeve[this.sleeve.length - 1]; return this.T(p[0], p[1], p[2]);
    }
    hit(x, y) { const b = this.bb; return b && x > b[0] - 15 && x < b[2] + 15 && y > b[1] - 15 && y < b[3] + 10; }
    setBB(x0, x1, y1) { const a = this.T(x0, 0, 0), b = this.T(x1, y1, 0); this.bb = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; }
  }

  // ---- flat fabric sheet (deflated, folded, lumpy)
  function makeSheet(it) {
    const r = it.rr, fp = it.fp, cx = (fp[0] + fp[1]) / 2, cz = (fp[2] + fp[3]) / 2, hx = (fp[1] - fp[0]) / 2, hz = (fp[3] - fp[2]) / 2;
    const outline = [];
    for (let i = 0; i < 30; i++) {
      const a = i / 30 * 6.2832, ca = Math.cos(a), sa = Math.sin(a);
      outline.push([cx + hx * Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * (0.86 + r() * 0.2), cz + hz * Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * (0.84 + r() * 0.22)]);
    }
    const humps = [], nh = it.humpN || 10;
    for (let i = 0; i < nh; i++) humps.push({ x: cx + (r() * 2 - 1) * hx * 0.72, z: cz + (r() * 2 - 1) * hz * 0.66, rx: hx * (0.16 + r() * 0.22), rz: hz * (0.14 + r() * 0.2), h: 0.05 + r() * 0.13, pl: it.sheetCols[i % it.sheetCols.length], ph: r() * 6 });
    humps.sort((a, b) => b.z - a.z);
    const folds = [];
    for (let i = 0; i < 12; i++) folds.push([cx + (r() * 2 - 1) * hx * 0.8, cz + (r() * 2 - 1) * hz * 0.75, (0.3 + r() * 0.7) * Math.max(hx, 1) * 0.5, r() * 3.14, r() - 0.5]);
    return { outline, humps, folds, cx, cz, hx, hz };
  }
  function drawSheet(it, alpha, swell, clip) {
    if (alpha <= 0.01) return;
    const sh = it.sheet, X = it.x, Z = it.z;
    g.save(); g.globalAlpha = alpha;
    if (clip) {
      const q = [P(X + clip[0], -0.3, Z + it.fp[2] - 0.6), P(X + clip[1], -0.3, Z + it.fp[2] - 0.6), P(X + clip[1], 1.2, Z + it.fp[3] + 0.6), P(X + clip[0], 1.2, Z + it.fp[3] + 0.6)];
      g.beginPath(); addPoly(q); g.clip();
    }
    const main = it.sheetCols[0];
    const ol = sh.outline.map(p => P(X + p[0], 0.012, Z + p[1]));
    const [, y0, , y1] = bbox(ol);
    const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, main.light); gr.addColorStop(1, main.dark);
    smoothClosed(ol); g.fillStyle = gr; g.fill();
    for (const h of sh.humps) {
      const H = h.h * (1 + swell * 2.6) * (1 + 0.06 * Math.sin(TT * 1.3 + h.ph) * swell), pts = [];
      for (let k = 0; k <= 10; k++) { const th = k / 10 * 3.1416; pts.push(P(X + h.x + h.rx * Math.cos(th), 0.01, Z + h.z - h.rz * Math.sin(th))); }
      for (let k = 10; k >= 0; k--) { const th = k / 10 * 3.1416; pts.push(P(X + h.x + h.rx * Math.cos(th), 0.01 + H * Math.pow(Math.sin(th), 0.8), Z + h.z)); }
      const [, a0, , a1] = bbox(pts), hg = g.createLinearGradient(0, a0, 0, a1);
      hg.addColorStop(0, h.pl.lighter); hg.addColorStop(0.45, h.pl.base); hg.addColorStop(1, h.pl.dark);
      smoothClosed(pts); g.fillStyle = hg; g.fill();
    }
    g.lineCap = 'round';
    for (const fd of sh.folds) {
      const [x, z, l, an, cv] = fd, dx = Math.cos(an) * l, dz = Math.sin(an) * l * 0.6;
      const a = P(X + x - dx, 0.02, Z + z - dz), b = P(X + x + dx, 0.02, Z + z + dz), m = P(X + x + cv * l * 0.4, 0.05 + swell * 0.1, Z + z);
      g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(m[0], m[1], b[0], b[1]);
      g.strokeStyle = 'rgba(80,25,60,0.3)'; g.lineWidth = 1.6; g.stroke();
      g.beginPath(); g.moveTo(a[0] - 1, a[1] - 1.6); g.quadraticCurveTo(m[0] - 1, m[1] - 1.6, b[0] - 1, b[1] - 1.6);
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.2; g.stroke();
    }
    g.restore();
  }
  // rolled bundle that rolls in and unrolls
  function drawRoll(it, rx, rad, ang) {
    const X = it.x, Z = it.z, z0 = it.fp[2] + 0.1, z1 = it.fp[3] - 0.1, main = it.sheetCols[0];
    const f0 = P(X + rx, rad, Z + z0), b0 = P(X + rx, rad, Z + z1), s0 = F / (Z + z0), s1 = F / (Z + z1);
    const r0 = rad * s0, r1 = rad * s1;
    // shadow
    g.fillStyle = 'rgba(80,45,25,0.22)'; g.beginPath(); g.ellipse(f0[0], f0[1] + r0, r0 * 1.1, r0 * 0.22, 0, 0, 6.2832); g.fill();
    g.beginPath(); g.moveTo(f0[0], f0[1] - r0); g.lineTo(b0[0], b0[1] - r1); g.lineTo(b0[0], b0[1] + r1); g.lineTo(f0[0], f0[1] + r0); g.closePath();
    const gr = g.createLinearGradient(0, f0[1] - r0, 0, f0[1] + r0); gr.addColorStop(0, main.light); gr.addColorStop(0.5, main.base); gr.addColorStop(1, main.deep);
    g.fillStyle = gr; g.fill();
    const fg2 = g.createRadialGradient(f0[0] - r0 * 0.3, f0[1] - r0 * 0.3, 1, f0[0], f0[1], r0);
    fg2.addColorStop(0, main.lighter); fg2.addColorStop(1, main.base);
    g.fillStyle = fg2; g.beginPath(); g.arc(f0[0], f0[1], r0, 0, 6.2832); g.fill();
    g.strokeStyle = main.deep; g.lineWidth = Math.max(1, r0 * 0.07); g.beginPath();
    for (let k = 0; k <= 60; k++) { const th = k / 60 * 6.2832 * 3, rr = r0 * (0.12 + 0.86 * k / 60); const x = f0[0] + Math.cos(th + ang) * rr, y = f0[1] + Math.sin(th + ang) * rr; k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }

  // ------------------------------------------------------------- CASTLE
  function drawCastle(it, mode) {
    const PT = 0.65, f = it.fill;
    it.groundFx(-3.2, 3.2, -0.4, 5, PL.pink);
    if (f < 0.5) drawSheet(it, 1 - sstep(0.1, 0.42, f), sstep(0, 0.16, f));
    const pl = it.part('pl', 0.03, 0.32, 0, 0, 0);
    if (f > 0.002) {
      const sw = [it.part('swl', 0.2, 0.6, PT, -2.5, 0.5), it.part('swr', 0.22, 0.62, PT, 2.5, -0.5)];
      const bw = it.part('bw', 0.17, 0.58, PT, 0, 0.7);
      const bt = [it.part('btl', 0.13, 0.56, PT, -2.45, 1.7), it.part('btr', 0.15, 0.6, PT, 2.45, -1.5)];
      const bc = [it.part('bcl', 0.42, 0.74, PT + 3.4, -2.45, -2.2), it.part('bcr', 0.45, 0.78, PT + 3.4, 2.45, 2.0)];
      const rf = it.part('rf', 0.4, 0.86, PT + 3.0, 0, 1.0);
      const st = it.part('st', 0.04, 0.3, 0, 0, 0);
      const ft = [it.part('ftl', 0.22, 0.72, PT, -2.65, -1.4), it.part('ftr', 0.25, 0.76, PT, 2.65, -1.2)];
      const fc = [it.part('fcl', 0.5, 0.9, PT + 3.8, -2.65, 2.4), it.part('fcr', 0.53, 0.93, PT + 3.8, 2.65, -2.6)];
      const fa = it.part('fa', 0.55, 0.93, PT, 0, 0.6);
      const cr = it.part('cr', 0.9, 1.0, 0, 0, 0), flp = it.part('fl', 0.96, 1.0, 0, 0, 0);
      // platform top (bouncing floor)
      g.globalAlpha = it.A(pl);
      const tf = [it.M(pl, -3, PT, 0), it.M(pl, 3, PT, 0), it.M(pl, 2.9, PT, 4.8), it.M(pl, -2.9, PT, 4.8)];
      let gr = g.createLinearGradient(0, tf[2][1], 0, tf[0][1]); gr.addColorStop(0, PL.pinkD.dark); gr.addColorStop(1, PL.pinkL.light);
      fillPts(tf, gr);
      // side walls (inner faces) with net windows
      for (let k = 0; k < 2; k++) {
        const p = sw[k], x = k ? 2.5 : -2.5; if (p.f < 0.003) continue; g.globalAlpha = it.A(p);
        const pts = [[PT, 0.6], [PT, 4.5], [PT + 2.3, 4.5], [PT + 2.42, 2.55], [PT + 2.3, 0.6]].map(([y, z]) => it.M(p, x, y, z));
        const hole = [[PT + 0.5, 1.1], [PT + 0.5, 4.0], [PT + 1.8, 4.0], [PT + 1.8, 1.1]].map(([y, z]) => it.M(p, x, y, z));
        gr = g.createLinearGradient(0, pts[3][1], 0, pts[0][1]); gr.addColorStop(0, PL.pinkD.base); gr.addColorStop(1, PL.pinkD.deep);
        g.beginPath(); addPoly(pts); addPoly(hole); g.fillStyle = gr; g.fill('evenodd');
        net(hole); tube(hole, 0.13 * it.S(2.5), PL.white, true);
      }
      // back wall with merlons and arched net window
      if (bw.f > 0.003) {
        g.globalAlpha = it.A(bw);
        const o = [[-2.1, PT], [2.1, PT], [2.1, PT + 2.35]];
        for (let k = 0; k < 5; k++) {
          const xa = 2.1 - k * 0.915, xb = xa - 0.54;
          o.push([xa, PT + 2.62], [xa - 0.07, PT + 2.74], [(xa + xb) / 2, PT + 2.79], [xb + 0.07, PT + 2.74], [xb, PT + 2.62]);
          if (k < 4) o.push([xb, PT + 2.35], [xb - 0.375, PT + 2.35]);
        }
        o.push([-2.1, PT + 2.35]);
        const pts = o.map(([x, y]) => it.M(bw, x, y, 4.7));
        const hl = [[-1.25, PT + 0.45], [1.25, PT + 0.45], [1.25, PT + 1.55]];
        for (let k = 1; k < 10; k++) { const a = k / 10 * 3.1416; hl.push([1.25 * Math.cos(a), PT + 1.55 + 0.5 * Math.sin(a)]); }
        hl.push([-1.25, PT + 1.55]);
        const hole = hl.map(([x, y]) => it.M(bw, x, y, 4.7));
        gr = g.createLinearGradient(0, pts[5][1], 0, pts[0][1]); gr.addColorStop(0, PL.pink.light); gr.addColorStop(0.5, PL.pink.base); gr.addColorStop(1, PL.pinkD.dark);
        g.beginPath(); addPoly(pts); addPoly(hole); g.fillStyle = gr; g.fill('evenodd');
        net(hole); tube(hole, 0.15 * it.S(4.7), PL.white, true);
        g.strokeStyle = 'rgba(150,40,100,0.3)'; g.lineWidth = 1.2; const sa = it.M(bw, -2.1, PT + 2.35, 4.7), sb = it.M(bw, 2.1, PT + 2.35, 4.7); line(g, sa, sb);
      }
      // back towers + cones
      for (let k = 0; k < 2; k++) {
        const p = bt[k], x = k ? 2.45 : -2.45; if (p.f < 0.003) continue; g.globalAlpha = it.A(p);
        it.column(p, { x, z: 4.6, y0: PT, h: 3.4, w: 0.82, pal: PL.pinkL, bands: [[0, 0.1, PL.white], [0.9, 1, PL.yellow]] });
        if (bc[k].f > 0.003) { g.globalAlpha = it.A(bc[k]); it.cone(p, bc[k], { x, z: 4.6, y0: PT + 3.4, h: 1.3, w: 1.0, pal: PL.magenta, brim: PL.white }); }
      }
      // roof dome (striped)
      if (rf.f > 0.003) { g.globalAlpha = it.A(rf); const top = it.dome(rf, { rx: 2.5, h: 1.5, base: PT + 3.0, z: 0.9, n: 10, sc: 0.2, c1: PL.magenta, c2: PL.white });
        if (cr.f > 0.01) { g.fillStyle = PL.yellow.base; g.beginPath(); g.arc(top[0], top[1] - 0.12 * it.S(0.9) * cr.f, 0.14 * it.S(0.9) * cr.f, 0, 6.2832); g.fill(); } }
      // platform front face (pillowy baffles)
      g.globalAlpha = it.A(pl);
      const fpts = [];
      for (let i = 0; i <= 24; i++) { const x = -3 + i * 0.25; fpts.push(it.M(pl, x, PT + 0.05 * Math.abs(Math.sin(3.1416 * (x + 3))), 0)); }
      fpts.push(it.M(pl, 3.07, PT * 0.5, 0)); for (let i = 12; i >= 0; i--) fpts.push(it.M(pl, -3 + i * 0.5, 0, 0)); fpts.push(it.M(pl, -3.07, PT * 0.5, 0));
      fillPts(fpts, vGrad(fpts[12][1] - 3, fpts[30][1], PL.pink));
      faceWrinkles(pl, fpts, 1 - Math.min(1, pl.f));
      g.strokeStyle = 'rgba(150,40,100,0.35)'; g.lineWidth = 1.3;
      for (let x = -2; x <= 2; x++) { const a = it.M(pl, x, PT - 0.03, 0), b = it.M(pl, x, 0.05, 0); line(g, a, b); }
      { const tr = []; for (let i = 0; i <= 12; i++) tr.push(it.M(pl, -3 + i * 0.5, PT, 0)); tube(tr, 0.2 * it.S(0), PL.yellow, false); }
      // step
      if (st.f > 0.003) {
        g.globalAlpha = it.A(st);
        const top = [it.M(st, -1.2, 0.3, -0.75), it.M(st, 1.2, 0.3, -0.75), it.M(st, 1.2, 0.3, 0), it.M(st, -1.2, 0.3, 0)];
        fillPts(top, PL.white.light);
        const fr = [it.M(st, -1.2, 0.3, -0.75), it.M(st, 1.2, 0.3, -0.75), it.M(st, 1.24, 0.15, -0.75), it.M(st, 1.2, 0, -0.75), it.M(st, -1.2, 0, -0.75), it.M(st, -1.24, 0.15, -0.75)];
        fillPts(fr, vGrad(fr[0][1], fr[3][1], PL.white));
      }
      // front towers + cones + flags
      for (let k = 0; k < 2; k++) {
        const p = ft[k], x = k ? 2.65 : -2.65; if (p.f < 0.003) continue; g.globalAlpha = it.A(p);
        it.column(p, { x, z: 0.35, y0: PT, h: 3.8, w: 1.0, pal: PL.pinkL, bands: [[0, 0.1, PL.white], [0.9, 1, PL.yellow]] });
        // little arched window decoration
        const wl = []; for (let j = 0; j <= 8; j++) { const a = j / 8 * 3.1416; wl.push(it.M(p, x + 0.2 * Math.cos(a), PT + 2.2 + 0.2 * Math.sin(a), 0.2)); }
        wl.push(it.M(p, x - 0.2, PT + 1.6, 0.2)); wl.push(it.M(p, x + 0.2, PT + 1.6, 0.2)); fillPts(wl, PL.magenta.dark);
        if (fc[k].f > 0.003) {
          g.globalAlpha = it.A(fc[k]);
          const A = it.cone(p, fc[k], { x, z: 0.35, y0: PT + 3.8, h: 1.65, w: 1.22, pal: PL.magenta, brim: PL.white });
          const s = it.S(0.35);
          it.flagA[k] = [A[0], A[1], s];
          if (flp.f > 0.01 && mode !== 'cache') {
            const ph = flp.f, pole = 0.55 * s * ph;
            g.globalAlpha = 1; g.strokeStyle = '#b08a3a'; g.lineWidth = Math.max(1.2, 0.03 * s); line(g, A, [A[0], A[1] - pole]);
            const w = 0.55 * s * ph, wv = Math.sin(TT * 4 + k) * 0.08 * s;
            g.fillStyle = k ? PL.yellow.base : PL.white.base; g.beginPath(); g.moveTo(A[0], A[1] - pole);
            g.quadraticCurveTo(A[0] + w * 0.5, A[1] - pole + wv, A[0] + w, A[1] - pole + 0.12 * s + wv * 1.5);
            g.quadraticCurveTo(A[0] + w * 0.5, A[1] - pole + 0.22 * s + wv, A[0], A[1] - pole + 0.26 * s); g.closePath(); g.fill();
          }
          g.fillStyle = PL.yellow.base; g.beginPath(); g.arc(A[0], A[1], 0.09 * s, 0, 6.2832); g.fill();
        }
      }
      // front arch tube + crown
      if (fa.f > 0.003) {
        g.globalAlpha = it.A(fa);
        const ap = []; for (let i = 0; i <= 10; i++) { const x = -2.2 + i * 0.44; ap.push(it.M(fa, x, PT + 2.85 + 0.42 * (1 - (x / 2.2) * (x / 2.2)), 0.3)); }
        tube(ap, 0.42 * it.S(0.3), PL.yellow, false);
        if (cr.f > 0.01) { g.globalAlpha = 1; const c0 = it.M(fa, 0, PT + 3.32, 0.25); drawCrown(c0[0], c0[1], 0.95 * it.S(0.25) * cr.f); }
      }
      g.globalAlpha = 1;
      it.setBB(-3.3, 3.3, (PT + 5.6) * Math.min(1, f + 0.05));
    } else it.bb = null;
    g.globalAlpha = 1;
    it.sleeveDraw(PL.pink, pl);
  }
  function castleFlags(it) {
    for (let k = 0; k < 2; k++) {
      const fa = it.flagA[k]; if (!fa) continue; const [x, y, s] = fa, pole = 0.55 * s;
      g.strokeStyle = '#b08a3a'; g.lineWidth = Math.max(1.2, 0.03 * s); g.lineCap = 'round'; line(g, [x, y], [x, y - pole]);
      const w = 0.55 * s, wv = Math.sin(TT * 4 + k) * 0.08 * s * (1 + it.gust);
      g.fillStyle = k ? PL.yellow.base : PL.white.base; g.beginPath(); g.moveTo(x, y - pole);
      g.quadraticCurveTo(x + w * 0.5, y - pole + wv, x + w, y - pole + 0.12 * s + wv * 1.5);
      g.quadraticCurveTo(x + w * 0.5, y - pole + 0.22 * s + wv, x, y - pole + 0.26 * s); g.closePath(); g.fill();
      g.fillStyle = PL.yellow.base; g.beginPath(); g.arc(x, y, 0.09 * s, 0, 6.2832); g.fill();
    }
  }
  function drawCrown(x, y, w) {
    if (w < 1) return;
    const h = w * 0.62; g.save(); g.translate(x, y);
    const gr = g.createLinearGradient(0, -h, 0, 0); gr.addColorStop(0, '#fff3a8'); gr.addColorStop(0.5, '#ffc928'); gr.addColorStop(1, '#d68a00');
    g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(-w / 2, -h * 0.55); g.lineTo(-w * 0.27, -h * 0.25); g.lineTo(0, -h * 0.85); g.lineTo(w * 0.27, -h * 0.25); g.lineTo(w / 2, -h * 0.55); g.lineTo(w / 2, 0); g.closePath();
    g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(160,90,0,0.5)'; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = '#fff6c8'; for (const [bx, by] of [[-w / 2, -h * 0.55], [0, -h * 0.85], [w / 2, -h * 0.55]]) { g.beginPath(); g.arc(bx, by, w * 0.07, 0, 6.2832); g.fill(); }
    g.fillStyle = '#ff5fa8'; g.beginPath(); g.arc(0, -h * 0.25, w * 0.09, 0, 6.2832); g.fill();
    g.fillStyle = '#5fc8ff'; g.beginPath(); g.arc(-w * 0.28, -h * 0.12, w * 0.06, 0, 6.2832); g.arc(w * 0.28, -h * 0.12, w * 0.06, 0, 6.2832); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(-w * 0.02, -h * 0.3, w * 0.03, 0, 6.2832); g.fill();
    g.restore();
  }

  // ------------------------------------------------------------- SLIDE (front view, lane comes toward us)
  const Ly = lz => (lz <= 0 ? 0.45 : lz >= 4 ? 3.6 : 0.45 + 3.15 * sstep(0, 4, lz));
  const railY = lz => (lz < 0 ? 1.2 - 0.25 * (-lz / 1.2) : lz > 4 ? 4.35 : Ly(lz) + 0.75);
  function drawSlide(it) {
    const f = it.fill;
    it.groundFx(-1.8, 1.8, -1.3, 5.4, PL.coral);
    if (it.st === 'arrive') { const a = it.arrive; if (a < 0.4) { const u = sstep(0, 0.4, a); drawRoll(it, lerp(it.fp[1] + 7, it.fp[1], u), 0.42, -lerp(7, 0, u) / 0.42); } else { const u = sstep(0.4, 1, a), rxp = lerp(it.fp[1], it.fp[0], u); drawSheet(it, 1, 0, [rxp, it.fp[1] + 0.5]); drawRoll(it, rxp, 0.42 * Math.sqrt(1 - u * 0.92), -rxp / 0.3); } return; }
    if (it.st === 'hidden') return;
    if (f < 0.5) drawSheet(it, 1 - sstep(0.1, 0.42, f), sstep(0, 0.16, f));
    const sb = it.part('sb', 0, 0.28, 0, 0, 0);
    if (f > 0.002) {
      const tb = it.part('tb', 0.26, 0.76, 0, 0, 0.8), tc = [it.part('tcl', 0.3, 0.8, 0, -1.62, 1.3), it.part('tcr', 0.33, 0.84, 0, 1.62, -1.5)];
      const td = [it.part('tdl', 0.62, 0.95, 5.4, -1.62, 0), it.part('tdr', 0.64, 0.97, 5.4, 1.62, 0)];
      const cn = it.part('cn', 0.66, 1, 4.9, 0, 0.7), ln = it.part('ln', 0.16, 0.66, 0.45, 0, 0.6), sw = it.part('sw', 0.1, 0.58, 0, -1.65, 0.9);
      const rl = [it.part('rll', 0.24, 0.76, 0, -1.42, 0.9), it.part('rlr', 0.26, 0.8, 0, 1.42, -0.8)];
      // tower back wall
      if (tb.f > 0.003) { g.globalAlpha = it.A(tb); const o = [[-1.7, 0], [1.7, 0], [1.7, 4.95], [1.42, 5.25], [-1.42, 5.25], [-1.7, 4.95]].map(([x, y]) => it.M(tb, x, y, 5.3)); fillPts(o, vGrad(o[3][1], o[0][1], PL.sky)); }
      // canopy
      if (cn.f > 0.003) { g.globalAlpha = it.A(cn); it.dome(cn, { rx: 1.45, h: 0.95, base: 4.9, z: 4.2, n: 6, sc: 0.16, c1: PL.red, c2: PL.white }); }
      // tower columns + balls
      for (let k = 0; k < 2; k++) {
        const p = tc[k], x = k ? 1.62 : -1.62; if (p.f < 0.003) continue; g.globalAlpha = it.A(p);
        it.column(p, { x, z: 4.2, y0: 0, h: 5.4, w: 0.5, pal: PL.blue, bands: [[0.84, 0.9, PL.lemon]] });
        if (td[k].f > 0.003) { g.globalAlpha = it.A(td[k]); it.blob(p, x, 5.4 + 0.3 * td[k].f, 0.33 * td[k].f, 0.31 * td[k].f, 4.2, 0, PL.lemon, td[k]); }
      }
      // lane
      if (ln.f > 0.003) {
        g.globalAlpha = it.A(ln); const lp = [];
        const zs = [-1.2, -0.6, 0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2, 3.6, 4.0];
        for (const z of zs) lp.push(it.M(ln, -1.18, Ly(z) + 0.01, z));
        for (let i = zs.length - 1; i >= 0; i--) lp.push(it.M(ln, 1.18, Ly(zs[i]) + 0.01, zs[i]));
        const [, y0, , y1] = bbox(lp); const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, PL.lemon.lighter); gr.addColorStop(0.5, PL.lemon.base); gr.addColorStop(1, PL.lemon.light);
        fillPts(lp, gr);
        for (const x of [-0.4, 0.4]) { g.beginPath(); zs.forEach((z, i) => { const q = it.M(ln, x, Ly(z) + 0.02, z); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.strokeStyle = 'rgba(190,120,20,0.45)'; g.lineWidth = 1.6; g.stroke(); }
        // sheen band
        g.beginPath(); zs.forEach((z, i) => { const q = it.M(ln, -0.75, Ly(z) + 0.02, z); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.12 * it.S(1.5); g.stroke();
      }
      // rails & left side panel
      const rz = [-1.15, -0.6, 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4.0, 4.3];
      if (rl[1].f > 0.003) { g.globalAlpha = it.A(rl[1]); tube(rz.map(z => it.M(rl[1], 1.42, railY(z), z)), 0.55 * it.S(1.5) * (0.4 + 0.6 * Math.min(1, rl[1].f)), PL.blue, false); }
      if (sw.f > 0.003) {
        g.globalAlpha = it.A(sw); const o = [];
        for (let z = -1.2; z <= 5.31; z += 0.5) o.push(it.M(sw, -1.65, 0, z));
        for (let z = 5.3; z >= -1.21; z -= 0.5) o.push(it.M(sw, -1.65, Math.min(railY(z) - 0.1, 4.6), z));
        const [, y0, , y1] = bbox(o); fillPts(o, vGrad(y0, y1, PL.coral));
        g.fillStyle = 'rgba(255,255,255,0.88)';
        for (const [z, y] of [[-0.6, 0.45], [0.6, 0.75], [1.8, 1.25], [2.9, 2.1], [3.9, 1.3], [4.6, 2.8], [4.7, 0.6], [2.4, 0.5]]) {
          const c0 = it.M(sw, -1.66, y, z), a = it.M(sw, -1.66, y, z - 0.2), b = it.M(sw, -1.66, y, z + 0.2), rad = 0.2 * it.S(z);
          g.beginPath(); g.ellipse(c0[0], c0[1], Math.max(1, Math.abs(b[0] - a[0]) / 2), rad, 0, 0, 6.2832); g.fill();
        }
      }
      if (rl[0].f > 0.003) { g.globalAlpha = it.A(rl[0]); tube(rz.map(z => it.M(rl[0], -1.42, railY(z), z)), 0.55 * it.S(1.5) * (0.4 + 0.6 * Math.min(1, rl[0].f)), PL.blue, false); }
      // run-out front face
      g.globalAlpha = it.A(sb);
      const fr = [it.M(sb, -1.66, 0.47, -1.2), it.M(sb, 1.66, 0.47, -1.2), it.M(sb, 1.72, 0.22, -1.2), it.M(sb, 1.66, 0, -1.2), it.M(sb, -1.66, 0, -1.2), it.M(sb, -1.72, 0.22, -1.2)];
      fillPts(fr, vGrad(fr[0][1], fr[3][1], PL.blue));
      tube([it.M(sb, -1.6, 0.47, -1.2), it.M(sb, 0, 0.5, -1.2), it.M(sb, 1.6, 0.47, -1.2)], 0.14 * it.S(-1.2), PL.lemon, false);
      g.globalAlpha = 1;
      it.setBB(-1.9, 1.9, 6.2 * Math.min(1, f + 0.05));
    } else it.bb = null;
    it.sleeveDraw(PL.coral, sb);
  }

  // ------------------------------------------------------------- BUNNY (inflatable rabbit balloon)
  function drawBunny(it) {
    const f = it.fill;
    it.groundFx(-1.2, 1.2, -0.8, 0.9, PL.bpink);
    if (it.st === 'arrive') { const a = it.arrive; if (a < 0.4) { const u = sstep(0, 0.4, a); drawRoll(it, lerp(it.fp[0] - 7, it.fp[0], u), 0.32, lerp(7, 0, u) / 0.32); } else { const u = sstep(0.4, 1, a), rxp = lerp(it.fp[0], it.fp[1], u); drawSheet(it, 1, 0, [it.fp[0] - 0.5, rxp]); drawRoll(it, rxp, 0.32 * Math.sqrt(1 - u * 0.92), rxp / 0.25); } return; }
    if (it.st === 'hidden') return;
    if (f < 0.5) drawSheet(it, 1 - sstep(0.1, 0.42, f), sstep(0, 0.16, f));
    const bb = it.part('bb', 0, 0.25, 0, 0, 0);
    if (f > 0.002) {
      const bd = it.part('bd', 0.1, 0.5, 0.35, 0, 0.6), ftp = it.part('ft', 0.14, 0.45, 0.35, 0, 0), am = it.part('am', 0.35, 0.66, 1.0, 0, 0);
      const hd = it.part('hd', 0.3, 0.74, 2.0, 0, -1.2), ears = [it.part('el', 0.6, 0.86, 3.1, -0.3, 0), it.part('er', 0.7, 0.96, 3.1, 0.3, 0)];
      // base cushion
      g.globalAlpha = it.A(bb);
      const band = [], top = [];
      for (let k = 0; k <= 16; k++) { const a = 3.1416 + k / 16 * 3.1416; band.push(it.M(bb, 1.05 * Math.cos(a), 0.35, 1.05 * Math.sin(a) * 0.9)); }
      for (let k = 16; k >= 0; k--) { const a = 3.1416 + k / 16 * 3.1416; band.push(it.M(bb, 1.05 * Math.cos(a), 0, 1.05 * Math.sin(a) * 0.9)); }
      for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832; top.push(it.M(bb, 1.05 * Math.cos(a), 0.35, 1.05 * Math.sin(a) * 0.9)); }
      fillPts(band, cylGrad(band[0][0], band[16][0], PL.bpink)); smoothClosed(top); g.fillStyle = PL.bpink.light; g.fill();
      // ears (behind head)
      for (let k = 0; k < 2; k++) {
        const e = ears[k]; if (e.f < 0.003 && hd.f < 0.003) continue; g.globalAlpha = Math.max(it.A(hd), 0.001) * 1;
        const sgn = k ? 1 : -1, fe = e.f, ce = 1 - Math.min(1, fe);
        const th = sgn * lerp(2.05, 0.18, Math.min(1.15, fe)) + it.sway * 0.4 + (it.earK[k] || 0) * Math.sin(TT * 18) * 0.12;
        const Lr = 1.32 * (0.62 + 0.38 * Math.min(1, fe)), Wd = 0.44 * (1 + 0.3 * ce), bx = sgn * 0.3, by = 3.05;
        const dx = Math.sin(th), dy = Math.cos(th), cx = bx + dx * Lr * 0.5, cy = by + dy * Lr * 0.5;
        const pts = [], ins = [];
        for (let i = 0; i < 22; i++) {
          const a = i / 22 * 6.2832, ex = Math.cos(a) * Wd / 2 * (1 + 0.06 * noise(i * 0.7 + e.seed + TT * 0.3) * ce * 3), ey = Math.sin(a) * Lr / 2;
          pts.push(it.M(bd, cx + ex * dy + ey * dx, cy - ex * dx + ey * dy, 0.15, hd));
          const ix = Math.cos(a) * Wd * 0.26, iy = Math.sin(a) * Lr * 0.36;
          ins.push(it.M(bd, cx + dx * 0.05 + ix * dy + iy * dx, cy + dy * 0.05 - ix * dx + iy * dy, 0.1, hd));
        }
        const [x0, y0, x1, y1] = bbox(pts), w = x1 - x0, h = y1 - y0;
        const gr = g.createRadialGradient(x0 + w * 0.35, y0 + h * 0.3, 1, x0 + w / 2, y0 + h / 2, Math.max(w, h) * 0.6);
        gr.addColorStop(0, PL.bunny.lighter); gr.addColorStop(0.5, PL.bunny.base); gr.addColorStop(1, PL.bunny.dark);
        smoothClosed(pts); g.fillStyle = gr; g.fill();
        smoothClosed(ins); g.fillStyle = PL.bpink.base; g.fill();
      }
      // body + belly
      g.globalAlpha = it.A(bd);
      it.blob(bd, 0, 1.3, 0.95, 1.0, 0, 0, PL.bunny);
      it.blob(bd, 0, 1.12, 0.55, 0.6, -0.4, 0, PL.belly);
      if (am.f > 0.003) { g.globalAlpha = it.A(am); for (const s of [-1, 1]) it.blob(bd, s * 0.8, 1.52, 0.22, 0.42, -0.35, s * 0.5, PL.bunny, am); }
      // head + face
      if (hd.f > 0.003) {
        g.globalAlpha = it.A(hd);
        it.blob(bd, 0, 2.62, 0.84, 0.74, -0.1, 0, PL.bunny, hd, 30);
        const fa = sstep(0.55, 0.85, hd.f);
        if (fa > 0.01) {
          g.globalAlpha = fa; const s = it.S(-0.6);
          for (const sx of [-1, 1]) {
            const c0 = it.M(bd, sx * 0.5, 2.43, -0.65, hd); g.fillStyle = 'rgba(255,140,180,0.45)'; g.beginPath(); g.ellipse(c0[0], c0[1], 0.15 * s, 0.09 * s, 0, 0, 6.2832); g.fill();
            const e = it.M(bd, sx * 0.3, 2.66, -0.68, hd); g.fillStyle = '#2c2540'; g.beginPath(); g.ellipse(e[0], e[1], 0.085 * s, 0.115 * s, 0, 0, 6.2832); g.fill();
            g.fillStyle = '#ffffff'; g.beginPath(); g.arc(e[0] - 0.025 * s, e[1] - 0.04 * s, 0.03 * s, 0, 6.2832); g.fill();
          }
          const n = it.M(bd, 0, 2.47, -0.72, hd); g.fillStyle = '#ff8fb5'; g.beginPath(); g.ellipse(n[0], n[1], 0.06 * s, 0.045 * s, 0, 0, 6.2832); g.fill();
          g.strokeStyle = 'rgba(120,70,100,0.7)'; g.lineWidth = Math.max(1, 0.018 * s); g.lineCap = 'round';
          g.beginPath(); g.moveTo(n[0], n[1] + 0.04 * s); g.quadraticCurveTo(n[0] - 0.02 * s, n[1] + 0.12 * s, n[0] - 0.09 * s, n[1] + 0.1 * s);
          g.moveTo(n[0], n[1] + 0.04 * s); g.quadraticCurveTo(n[0] + 0.02 * s, n[1] + 0.12 * s, n[0] + 0.09 * s, n[1] + 0.1 * s); g.stroke();
        }
      }
      // feet in front
      if (ftp.f > 0.003) { g.globalAlpha = it.A(ftp); for (const s of [-1, 1]) { it.blob(ftp, s * 0.48, 0.5, 0.38, 0.2, -0.6, 0, PL.bunny); it.blob(ftp, s * 0.48, 0.5, 0.2, 0.11, -0.75, 0, PL.bpink); } }
      g.globalAlpha = 1;
      it.setBB(-1.2, 1.2, 4.5 * Math.min(1, f + 0.05));
    } else it.bb = null;
    it.sleeveDraw(PL.bpink, bb);
  }

  // ------------------------------------------------------------- BALL POOL
  const PRX = 1.1, PRZ = 0.72, CELL = 0.16, NI = 12, NJ = 7, BD = 0.16, WALL = 0.34, IX = 0.92, IZ = 0.56, OX = 1.32, OZ = 0.94;
  function poolInit(it) {
    it.balls = []; it.grid = []; it.cells = [];
    for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) {
      const x = -0.88 + i * CELL, z = -0.48 + j * CELL, ins = (x / IX) ** 2 + (z / IZ) ** 2 <= 1.05;
      it.grid.push(ins ? [] : null); if (ins) it.cells.push(j * NI + i);
    }
    it.cart = { st: 'none', x: 5, tilt: 0, n: NBALL, t: 0, emit: 0 };
    it.collT = 0;
    const r = mulberry(99); it.cartSlots = [];
    for (let k = 0; k < 40; k++) it.cartSlots.push([0.08 + r() * 0.74, 0.06 + Math.pow(k / 40, 0.8) * 0.72 + r() * 0.05, (r() * BALLC.length) | 0]);
  }
  const cellXZ = ci => [-0.88 + (ci % NI) * CELL, -0.48 + Math.floor(ci / NI) * CELL];
  const NBALL = 165, CARTZ = 0.55;
  function nearestCell(it, x, z) {
    let i = Math.round((x + 0.88) / CELL), j = Math.round((z + 0.48) / CELL); i = clamp(i, 0, NI - 1); j = clamp(j, 0, NJ - 1);
    if (it.grid[j * NI + i]) return j * NI + i;
    let best = -1, bd = 1e9; for (const ci of it.cells) { const [cx, cz] = cellXZ(ci), d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; best = ci; } } return best;
  }
  function restPos(it, b) { const [cx, cz] = cellXZ(b.ci); b.x = cx + b.jx; b.lz = cz + b.jz; b.h = BD / 2 + b.lvl * 0.115; }
  function landBall(it, b) { const ci = nearestCell(it, b.x, b.lz), st = it.grid[ci]; b.ci = ci; b.lvl = st.length; st.push(b); b.st = 'rest'; b.jx = (R() - 0.5) * 0.05; b.jz = (R() - 0.5) * 0.05; restPos(it, b); pok(); }
  function popBall(it, b, vx, vz, vh) {
    if (b.st === 'rest') { const st = it.grid[b.ci]; const k = st.indexOf(b); if (k >= 0) { st.splice(k, 1); for (let m = k; m < st.length; m++) { st[m].lvl = m; restPos(it, st[m]); } } }
    b.st = 'air'; b.vx = vx; b.vlz = vz; b.vh = vh; b.wasIn = (b.x / IX) ** 2 + (b.lz / IZ) ** 2 < 1;
  }
  function poolUpdate(it, dt) {
    const c = it.cart;
    if (c.st !== 'none' && c.st !== 'gone') {
      c.t += dt;
      if (c.st === 'in') { c.x = lerp(4.6, 1.38, sstep(0, 1.6, c.t)); if (c.t > 1.7) { c.st = 'tilt'; c.t = 0; SFX.tap(); } }
      else if (c.st === 'tilt') { c.tilt = 0.95 * sstep(0, 0.9, c.t); if (c.t > 0.9) { c.st = 'pour'; c.t = 0; } }
      else if (c.st === 'pour') {
        c.emit += dt * 70;
        while (c.emit > 1 && c.n > 0) {
          c.emit -= 1; c.n--;
          const piv = c.x - 0.45, ca = Math.cos(c.tilt), sa = Math.sin(c.tilt), mx = 0.1 + R() * 0.1, my = 0.8;
          const b = { col: (R() * BALLS.length) | 0, x: piv + mx * ca - my * sa, h: 0.35 + mx * sa + my * ca, lz: CARTZ + (R() - 0.5) * 0.3, st: 'air', vx: -(0.8 + R() * 1.3), vh: 0.3 + R() * 0.9, vlz: -(0.3 + R() * 1.1), wasIn: false, jx: 0, jz: 0 };
          it.balls.push(b);
        }
        if (c.n <= 0) { c.st = 'back'; c.t = 0; }
      } else if (c.st === 'back') { c.tilt = 0.95 * (1 - sstep(0, 0.7, c.t)); if (c.t > 0.8) { c.st = 'out'; c.t = 0; } }
      else if (c.st === 'out') { c.x = lerp(1.38, 5, sstep(0, 1.8, c.t)); if (c.t > 1.8) c.st = 'gone'; }
    }
    for (const b of it.balls) {
      if (b.st === 'air') {
        b.vh -= 9.8 * dt; b.x += b.vx * dt; b.lz += b.vlz * dt; b.h += b.vh * dt;
        const e = (b.x / IX) ** 2 + (b.lz / IZ) ** 2, inside = e < 1, inRing = (b.x / OX) ** 2 + (b.lz / OZ) ** 2 < 1;
        if (inside) b.wasIn = true;
        if (!inside && inRing && b.h < WALL + 0.04) {
          let nx = b.x / (IX * IX), nz = b.lz / (IZ * IZ); const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
          const vd = b.vx * nx + b.vlz * nz;
          if (b.wasIn && vd > 0) { b.vx -= 1.5 * vd * nx; b.vlz -= 1.5 * vd * nz; b.x -= nx * 0.03; b.lz -= nz * 0.03; }
          else if (!b.wasIn && vd < 0) { b.vx -= 1.5 * vd * nx; b.vlz -= 1.5 * vd * nz; b.x += nx * 0.03; b.lz += nz * 0.03; }
        }
        if (inside) {
          const ci = nearestCell(it, b.x, b.lz), surf = BD / 2 + it.grid[ci].length * 0.115;
          if (b.h <= surf && b.vh < 0) { if (b.vh < -2.2) { b.vh *= -0.32; b.vx *= 0.6; b.vlz *= 0.6; b.h = surf; } else landBall(it, b); }
        } else if (!inRing && b.h <= BD / 2 && b.vh < 0) {
          if (b.vh < -1.6) { b.vh *= -0.35; b.h = BD / 2; pok(); } else { b.st = 'floor'; b.h = BD / 2; b.vh = 0; }
        }
      } else if (b.st === 'floor') {
        b.x += b.vx * dt; b.lz += b.vlz * dt; const k = Math.exp(-dt * 2.2); b.vx *= k; b.vlz *= k;
        if ((b.x / OX) ** 2 + (b.lz / OZ) ** 2 < 1) { let nx = b.x, nz = b.lz; const nl = Math.hypot(nx, nz) || 1; b.x += nx / nl * 0.02; b.lz += nz / nl * 0.02; b.vx = nx / nl * 0.3; b.vlz = nz / nl * 0.3; }
      }
    }
    // collapse of piles (avalanche)
    it.collT += dt;
    while (it.collT > 0.025) {
      it.collT -= 0.025;
      for (let k = 0; k < 6; k++) {
        const ci = it.cells[(R() * it.cells.length) | 0], st = it.grid[ci], n = st.length; if (n < 2) continue;
        const i = ci % NI, j = Math.floor(ci / NI); let best = -1, bm = n - 2;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NI || jj >= NJ) continue;
          const nb = it.grid[jj * NI + ii]; if (!nb) continue; if (nb.length < bm || (nb.length === bm && R() < 0.5)) { bm = nb.length; best = jj * NI + ii; }
        }
        if (best >= 0) { const b = st[n - 1], [tx, tz] = cellXZ(best); popBall(it, b, (tx - b.x) / 0.27, (tz - b.lz) / 0.27, 0.85); }
      }
    }
  }
  function drawBall(it, b) { const s = it.S(b.lz), p = it.T(b.x, b.h, b.lz), r = BD / 2 * s; g.drawImage(BALLS[b.col], p[0] - r, p[1] - r, r * 2, r * 2); }
  function drawPool(it, mode) {
    const f = it.fill;
    if (mode !== 'B') it.groundFx(-1.4, 1.4, -0.95, 0.95, PL.blue);
    if (it.st === 'arrive') { const a = it.arrive; if (a < 0.4) { const u = sstep(0, 0.4, a); drawRoll(it, lerp(it.fp[1] + 7, it.fp[1], u), 0.3, -lerp(7, 0, u) / 0.3); } else { const u = sstep(0.4, 1, a), rxp = lerp(it.fp[1], it.fp[0], u); drawSheet(it, 1, 0, [rxp, it.fp[1] + 0.5]); drawRoll(it, rxp, 0.3 * Math.sqrt(1 - u * 0.92), -rxp / 0.22); } return; }
    if (it.st === 'hidden') return;
    if (f < 0.5) drawSheet(it, 1 - sstep(0.1, 0.42, f), sstep(0, 0.16, f));
    const r1 = it.part('r1', 0, 0.75, 0, 0, 0.3);
    const cols = [PL.pink, PL.lemon, PL.sky, PL.green];
    const order = mode ? null : it.balls.slice().sort((a, b) => (b.lz - a.lz) || (a.h - b.h));
    if (!mode) for (const b of order) if (b.st === 'floor' && b.lz > 0) drawBall(it, b);
    const ring = (p, y, w, half) => {
      if (p.f < 0.003) return; g.globalAlpha = it.A(p);
      for (let k = 0; k < 8; k++) {
        const a0 = k * 3.1416 / 4 - 0.025, a1 = a0 + 3.1416 / 4 + 0.05, mid = Math.sin((a0 + a1) / 2);
        if ((half > 0) !== (mid > 0)) continue;
        const pts = []; for (let j = 0; j <= 6; j++) { const a = lerp(a0, a1, j / 6); pts.push(it.M(p, PRX * Math.cos(a), y, PRZ * Math.sin(a))); }
        tube(pts, w * 2 * it.S(PRZ * mid) * (0.35 + 0.65 * Math.min(1, p.f)), cols[k % 4], false, true);
      }
      g.globalAlpha = 1;
    };
    if (f > 0.002) {
      if (mode !== 'B') {
        const mt = it.part('mt', 0, 0.2, 0, 0, 0);
        g.globalAlpha = it.A(mt);
        const mat = []; for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832; mat.push(it.M(mt, PRX * 0.92 * Math.cos(a), 0.03, PRZ * 0.92 * Math.sin(a))); }
        smoothClosed(mat); g.fillStyle = PL.teal.base; g.fill();
        ring(r1, 0.17, 0.17, 1);
      }
      if (!mode) for (const b of order) if (b.st === 'rest' || (b.st === 'air' && b.h < WALL)) drawBall(it, b);
      if (mode !== 'A') ring(r1, 0.17, 0.17, -1);
      if (!mode) for (const b of order) if (b.st === 'air' && b.h >= WALL) drawBall(it, b);
      it.setBB(-1.4, 1.4, 0.9);
    } else it.bb = null;
    if (!mode) for (const b of order) if (b.st === 'floor' && b.lz <= 0) drawBall(it, b);
    g.globalAlpha = 1;
    if (mode !== 'A') it.sleeveDraw(PL.sky, r1);
    if (!mode && it.cart.st !== 'none' && it.cart.st !== 'gone') drawCart(it);
  }
  function drawCart(it) {
    const c = it.cart, z = it.z + CARTZ, s = F / z, base = P(it.x + c.x, 0, z);
    g.fillStyle = 'rgba(80,45,25,0.22)'; g.beginPath(); g.ellipse(base[0], base[1], 0.55 * s, 0.07 * s, 0, 0, 6.2832); g.fill();
    g.strokeStyle = '#8a929a'; g.lineWidth = Math.max(1.5, 0.025 * s);
    for (const dx of [-0.38, 0.38]) { const a = P(it.x + c.x + dx, 0.08, z), b = P(it.x + c.x + dx * 0.9, 0.35, z); line(g, a, b); }
    g.fillStyle = '#33363a'; for (const dx of [-0.38, 0.38]) { const w = P(it.x + c.x + dx, 0.06, z); g.beginPath(); g.arc(w[0], w[1], 0.06 * s, 0, 6.2832); g.fill(); }
    const piv = P(it.x + c.x - 0.45, 0.35, z);
    g.save(); g.translate(piv[0], piv[1]); g.rotate(-c.tilt);
    const W = 0.9 * s, H = 0.8 * s;
    g.fillStyle = 'rgba(90,100,110,0.18)'; g.fillRect(0.1 * s, -H - 0.06 * s, W, H);
    const shown = Math.ceil(c.n / NBALL * it.cartSlots.length);
    for (let k = 0; k < shown; k++) { const [bx, by, col] = it.cartSlots[k], r = BD / 2 * s; g.drawImage(BALLS[col], bx * W - r, -by * H - r, r * 2, r * 2); }
    g.strokeStyle = 'rgba(115,125,135,0.9)'; g.lineWidth = Math.max(0.8, 0.008 * s); g.beginPath();
    for (let x = 0; x <= W + 0.1; x += 0.075 * s) { g.moveTo(x, 0); g.lineTo(x, -H); }
    for (let y = 0; y <= H + 0.1; y += 0.1 * s) { g.moveTo(0, -y); g.lineTo(W, -y); }
    g.stroke();
    g.strokeStyle = '#a7b0b8'; g.lineWidth = Math.max(1.5, 0.028 * s); g.strokeRect(0, -H, W, H);
    g.beginPath(); g.moveTo(W, -H); g.lineTo(W + 0.18 * s, -H - 0.12 * s); g.stroke();
    g.restore();
  }

  // ------------------------------------------------------------- RAINBOW ARCH
  const RAIN = [PL.red, PL.orange, PL.lemon, PL.green, PL.sky, PL.purple];
  function drawArch(it) {
    const f = it.fill;
    it.groundFx(-1.8, 1.8, -0.5, 0.5, PL.purple);
    if (it.st === 'arrive') { const a = it.arrive; if (a < 0.4) { const u = sstep(0, 0.4, a); drawRoll(it, lerp(it.fp[0] - 7, it.fp[0], u), 0.26, lerp(7, 0, u) / 0.26); } else { const u = sstep(0.4, 1, a), rxp = lerp(it.fp[0], it.fp[1], u); drawSheet(it, 1, 0, [it.fp[0] - 0.5, rxp]); drawRoll(it, rxp, 0.26 * Math.sqrt(1 - u * 0.92), rxp / 0.2); } return; }
    if (it.st === 'hidden') return;
    if (f < 0.5) drawSheet(it, 1 - sstep(0.1, 0.42, f), sstep(0, 0.16, f));
    const cl = it.part('cl', 0, 0.3, 0, 0, 0);
    if (f > 0.002) {
      for (let i = 0; i < 6; i++) {
        const p = it.part('b' + i, 0.12 + 0.07 * i, 0.55 + 0.07 * i, 0, 0, i % 2 ? 0.8 : -0.8); if (p.f < 0.003) continue;
        g.globalAlpha = it.A(p);
        const rr = 1.42 - i * 0.125, pts = [];
        for (let k = 0; k <= 18; k++) { const a = k / 18 * 3.1416; pts.push(it.M(p, rr * Math.cos(a), 0.42 + rr * Math.sin(a), 0)); }
        tube(pts, 0.15 * it.S(0) * (0.45 + 0.55 * Math.min(1, p.f)), RAIN[i], false);
      }
      // shimmer sweep after completion
      if (it.st === 'done' && it.shine < 1.4) {
        const a = clamp(it.shine, 0, 1) * 3.1416; g.globalAlpha = Math.sin(clamp(it.shine / 1.4, 0, 1) * 3.1416) * 0.8;
        const p = it.part('b2', 0, 1, 0, 0, 0), q = it.M(p, 1.1 * Math.cos(3.1416 - a), 0.42 + 1.1 * Math.sin(3.1416 - a), 0);
        const gr = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], 0.6 * it.S(0)); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(q[0], q[1], 0.6 * it.S(0), 0, 6.2832); g.fill();
      }
      g.globalAlpha = it.A(cl);
      for (const fx of [-1.15, 1.15]) {
        it.blob(cl, fx, 0.2, 0.52, 0.22, -0.05, 0, PL.white);
        it.blob(cl, fx - 0.3, 0.32, 0.3, 0.27, -0.1, 0, PL.white);
        it.blob(cl, fx + 0.3, 0.3, 0.3, 0.26, -0.1, 0, PL.white);
        it.blob(cl, fx, 0.46, 0.36, 0.33, -0.15, 0, PL.white);
      }
      g.globalAlpha = 1;
      it.setBB(-1.8, 1.8, 2.1 * Math.min(1, f + 0.05));
    } else it.bb = null;
    it.sleeveDraw(PL.white, cl);
  }

  // ---------------------------------------------------------------- world objects
  const items = {
    castle: new Item({ kind: 'castle', seed: 11, fp: [-3.5, 3.5, -0.6, 5.3], sheetCols: [PL.pink, PL.magenta, PL.pinkL, PL.white, PL.yellow], humpN: 14, rate: 1 / 24,
      sleeve: [[2.9, 0.3, 0.3], [3.25, 0.18, -0.3], [3.5, 0.12, -0.9]], sleeveT: [[2.9, 0.3, 0.3], [3.2, 0.2, -0.25], [3.32, 0.16, -0.45]], draw: drawCastle }),
    slide: new Item({ kind: 'slide', seed: 23, fp: [-1.9, 1.9, -1.4, 5.4], sheetCols: [PL.coral, PL.blue, PL.lemon, PL.sky], humpN: 10, rate: 1 / 13,
      sleeve: [[-1.65, 0.3, 0.6], [-2.0, 0.18, 0.1], [-2.25, 0.12, -0.5]], sleeveT: [[-1.65, 0.3, 0.6], [-1.9, 0.2, 0.3], [-2.0, 0.16, 0.1]], draw: drawSlide }),
    bunny: new Item({ kind: 'bunny', seed: 37, fp: [-1.4, 1.4, -0.9, 1.6], sheetCols: [PL.bunny, PL.bpink, PL.white], humpN: 8, rate: 1 / 13,
      sleeve: [[0.95, 0.2, -0.3], [1.35, 0.14, -0.7], [1.6, 0.1, -1.1]], sleeveT: [[0.95, 0.2, -0.3], [1.2, 0.16, -0.5], [1.3, 0.14, -0.65]], draw: drawBunny }),
    pool: new Item({ kind: 'pool', seed: 41, fp: [-1.35, 1.35, -0.9, 0.9], sheetCols: [PL.sky, PL.pink, PL.lemon, PL.green], humpN: 9, rate: 1 / 12,
      sleeve: [[-1.0, 0.18, -0.3], [-1.3, 0.13, -0.6], [-1.55, 0.1, -0.85]], sleeveT: [[-1.0, 0.18, -0.3], [-1.18, 0.15, -0.46], [-1.26, 0.13, -0.56]], draw: drawPool }),
    arch: new Item({ kind: 'arch', seed: 53, fp: [-1.95, 1.95, -0.55, 0.55], sheetCols: [PL.red, PL.lemon, PL.sky, PL.white, PL.green, PL.purple], humpN: 9, rate: 1 / 12,
      sleeve: [[1.45, 0.25, 0], [1.8, 0.15, -0.4], [2.0, 0.1, -0.85]], sleeveT: [[1.45, 0.25, 0], [1.65, 0.18, -0.2], [1.75, 0.15, -0.35]], draw: drawArch }),
  };
  items.bunny.earK = [0, 0]; items.arch.shine = 9; items.castle.flagA = [null, null];
  items.castle.Hm = 6; items.slide.Hm = 6; items.bunny.Hm = 4.3; items.pool.Hm = 0.6; items.arch.Hm = 2;
  poolInit(items.pool);
  const SEQ = [items.castle, items.slide, items.bunny, items.pool, items.arch];
  const FAR = [items.bunny, items.slide, items.castle], NEAR = [items.arch, items.pool];
  function layout() {
    KX = Math.min(1, VW / 1430);
    items.castle.x = 0; items.castle.z = 12.6;
    items.slide.x = 6.2 * KX; items.slide.z = 14.4;
    items.bunny.x = -6.0 * KX; items.bunny.z = 15.0;
    items.pool.x = 2.65 * KX; items.pool.z = 6.6;
    items.arch.x = -3.3 * KX; items.arch.z = 8.0;
    blower.x = 0.5 * KX; blower.z = 4.0;
  }

  // ---- render cache for finished items (one drawImage + affine sway/squash instead of many fills)
  function settled(it) {
    if (it.st !== 'done') return false;
    for (const p of it.plist) if (Math.abs(p.x - 1) > 0.003 || Math.abs(p.v) > 0.02) return false;
    if (it.kind === 'bunny' && (it.earK[0] > 0.01 || it.earK[1] > 0.01)) return false;
    if (it.kind === 'arch' && it.shine < 1.45) return false;
    return !!it.bb;
  }
  function renderCache(it, key, mode) {
    const bb = it.bb, pad = 40, padB = 0.62 * F / (it.z + (it.fp[2] || 0)) + 12;
    const x0 = Math.max(-40, bb[0] - pad), y0 = Math.max(-60, bb[1] - pad), x1 = Math.min(VW + 40, bb[2] + pad), y1 = Math.min(VH + 40, bb[3] + padB);
    const k = RS * view.s, c = it[key] || document.createElement('canvas');
    c.width = Math.max(1, Math.ceil((x1 - x0) * k)); c.height = Math.max(1, Math.ceil((y1 - y0) * k));
    const cx = c.getContext('2d'); cx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    const sv = [it.sway, it.sq, it.breath]; it.sway = 0; it.sq = 0; it.breath = 1;
    g = cx; it.draw(it, mode || 'cache'); g = g0;
    it.sway = sv[0]; it.sq = sv[1]; it.breath = sv[2];
    it[key] = c; it[key + 'Box'] = [x0, y0, x1 - x0, y1 - y0];
  }
  function blitCache(it, key, extra) {
    const B = P(it.x, 0, it.z), a = 1 + 0.45 * it.sq, d = (1 - it.sq) * it.breath, sk = it.sway * 0.03 * it.Hm;
    g.save(); g.transform(a, 0, -sk, d, B[0] - a * B[0] + sk * B[1], B[1] - d * B[1]);
    const bx = it[key + 'Box']; g.drawImage(it[key], bx[0], bx[1], bx[2], bx[3]);
    if (extra) extra(it);
    g.restore();
  }
  function drawItem(it) {
    if (!settled(it)) { it.cacheOK = false; it.draw(it); return; }
    if (!it.cacheOK) {
      if (it.kind === 'pool') { renderCache(it, 'cache', 'A'); renderCache(it, 'cacheB', 'B'); }
      else renderCache(it, 'cache');
      it.cacheOK = true;
    }
    if (it.kind === 'pool') {
      const order = it.balls.slice().sort((a, b) => (b.lz - a.lz) || (a.h - b.h));
      for (const b of order) if (b.st === 'floor' && b.lz > 0) drawBall(it, b);
      blitCache(it, 'cache');
      for (const b of order) if (b.st === 'rest' || (b.st === 'air' && b.h < WALL)) drawBall(it, b);
      blitCache(it, 'cacheB');
      for (const b of order) if (b.st === 'air' && b.h >= WALL) drawBall(it, b);
      for (const b of order) if (b.st === 'floor' && b.lz <= 0) drawBall(it, b);
      if (it.cart.st !== 'none' && it.cart.st !== 'gone') drawCart(it);
      return;
    }
    blitCache(it, 'cache', it.kind === 'castle' ? castleFlags : null);
  }

  // ---- blower (centrifugal, facing left)
  const blower = { x: 1.15, z: 4.0, on: false, lvl: 0, spin: 0, boost: 0 };
  function blowerGeom() { const s = F / blower.z, b = P(blower.x, 0, blower.z); const cx = b[0], cy = b[1] - 0.27 * s, r = 0.2 * s; return { s, bx: b[0], by: b[1], cx, cy, r, out: [cx - 0.37 * s, cy - r + 0.085 * s] }; }
  function drawBlower() {
    const G = blowerGeom(), s = G.s, j = blower.lvl > 0.05 ? (Math.random() - 0.5) * 1.2 * blower.lvl : 0;
    const cx = G.cx + j, cy = G.cy + j * 0.5, r = G.r;
    // power cord
    g.strokeStyle = '#2b2d31'; g.lineWidth = Math.max(2, 0.018 * s); g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx + r * 0.7, G.by - 0.04 * s); g.bezierCurveTo(cx + 0.6 * s, G.by + 0.1 * s, cx + 0.5 * s, G.by - 0.2 * s, VW + 30, G.by + 0.05 * s); g.stroke();
    // shadow
    g.fillStyle = 'rgba(70,40,20,0.28)'; g.beginPath(); g.ellipse(G.bx - 0.05 * s, G.by, 0.34 * s, 0.06 * s, 0, 0, 6.2832); g.fill();
    // feet
    g.fillStyle = '#26282c'; for (const dx of [-0.13, 0.13]) { g.beginPath(); g.ellipse(cx + dx * s, G.by - 0.02 * s, 0.07 * s, 0.03 * s, 0, 0, 6.2832); g.fill(); }
    // volute housing
    g.beginPath(); g.arc(cx, cy, r, -1.5708, 3.1416 + 0.45, false);
    g.lineTo(cx - 0.36 * s, cy - r + 0.165 * s); g.lineTo(cx - 0.36 * s, cy - r); g.closePath();
    let gr = g.createRadialGradient(cx - r * 0.4, cy - r * 0.5, r * 0.1, cx, cy, r * 1.5);
    gr.addColorStop(0, '#ff8a7a'); gr.addColorStop(0.45, '#e8443a'); gr.addColorStop(1, '#9c1f1c');
    g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(90,10,10,0.5)'; g.lineWidth = 1.2; g.stroke();
    // outlet flange + mouth
    g.fillStyle = '#b7271f'; g.fillRect(cx - 0.4 * s, cy - r - 0.01 * s, 0.06 * s, 0.185 * s);
    g.fillStyle = '#3a1a18'; g.beginPath(); g.ellipse(cx - 0.4 * s, cy - r + 0.083 * s, 0.018 * s, 0.075 * s, 0, 0, 6.2832); g.fill();
    // intake grille
    const gr2 = r * 0.66; g.fillStyle = '#2f3237'; g.beginPath(); g.arc(cx, cy, gr2, 0, 6.2832); g.fill();
    if (blower.lvl > 0.05) { g.fillStyle = 'rgba(120,125,130,' + (0.35 * blower.lvl).toFixed(3) + ')'; g.beginPath(); g.arc(cx, cy, gr2 * 0.95, 0, 6.2832); g.fill(); }
    g.strokeStyle = '#6a7077'; g.lineWidth = Math.max(1, 0.006 * s);
    for (let k = 0; k < 6; k++) { const a = blower.spin + k * 1.047; if (blower.lvl < 0.3) { g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * gr2 * 0.9, cy + Math.sin(a) * gr2 * 0.9); g.stroke(); } }
    g.strokeStyle = '#c5cad0'; g.lineWidth = Math.max(1, 0.008 * s);
    for (let k = 1; k <= 4; k++) { g.beginPath(); g.arc(cx, cy, gr2 * k / 4.3, 0, 6.2832); g.stroke(); }
    for (let k = 0; k < 8; k++) { const a = k * 0.785; g.beginPath(); g.moveTo(cx + Math.cos(a) * gr2 * 0.2, cy + Math.sin(a) * gr2 * 0.2); g.lineTo(cx + Math.cos(a) * gr2, cy + Math.sin(a) * gr2); g.stroke(); }
    g.fillStyle = '#d8dde2'; g.beginPath(); g.arc(cx, cy, gr2 * 0.17, 0, 6.2832); g.fill();
    // rim highlight
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = Math.max(1, 0.012 * s); g.beginPath(); g.arc(cx, cy, r * 0.92, 3.6, 4.9); g.stroke();
    // handle
    g.strokeStyle = '#3a3d42'; g.lineWidth = Math.max(3, 0.035 * s); g.beginPath(); g.moveTo(cx - 0.12 * s, cy - r * 0.92); g.quadraticCurveTo(cx, cy - r - 0.16 * s, cx + 0.12 * s, cy - r * 0.92); g.stroke();
    // switch
    g.fillStyle = '#2a2c30'; g.fillRect(cx + r * 0.62, cy + r * 0.25, 0.045 * s, 0.07 * s);
    g.fillStyle = blower.on ? '#ffd54a' : '#8a8f95'; g.fillRect(cx + r * 0.62 + 0.008 * s, cy + r * 0.25 + 0.008 * s, 0.029 * s, 0.03 * s);
    blower.hitC = [G.cx - 0.1 * s, G.cy - 0.02 * s, 0.42 * s];
  }

  // ---- hose (verlet chain lying on the floor)
  const HN = 30, HSEG = 30;
  const hose = { pts: [], att: null, drag: null, mid: -1, glide: null, pulses: [], inf: 0.85, pt: 0 };
  function hoseLay(ax, ay, bx, by, bend) {
    hose.pts = [];
    const mx = (ax + bx) / 2 + (by - ay) * (bend || 0.3), my = (ay + by) / 2 + Math.abs(ax - bx) * 0.12 + 50;
    for (let i = 0; i < HN; i++) { const t = i / (HN - 1), x = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * mx + t * t * bx, y = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * my + t * t * by; hose.pts.push({ x, y, px: x, py: y }); }
  }
  const hoseW = y => clamp(0.15 * (y - HY) / CH, 5, 44);
  function hoseUpdate(dt) {
    const p = hose.pts, n = p.length, G = blowerGeom();
    p[0].x = G.out[0]; p[0].y = G.out[1]; p[0].px = p[0].x; p[0].py = p[0].y;
    let tgt = null;
    if (hose.att) tgt = hose.att.inlet();
    else if (hose.glide) { const gl = hose.glide; gl.t += dt / gl.d; const u = sstep(0, 1, gl.t); const to = gl.to.inlet(); tgt = [lerp(gl.x0, to[0], u), lerp(gl.y0, to[1], u) - Math.sin(u * 3.1416) * 40]; }
    else if (hose.drag) { const d = hose.drag; d.sx += (d.x - d.sx) * Math.min(1, dt * 22); d.sy += (d.y - d.sy) * Math.min(1, dt * 22); tgt = [d.sx, d.sy]; }
    const reach = HSEG * (n - 1) * 0.97;
    if (tgt) {
      let dx = tgt[0] - p[0].x, dy = tgt[1] - p[0].y; const d = Math.hypot(dx, dy); if (d > reach) { tgt = [p[0].x + dx / d * reach, p[0].y + dy / d * reach]; }
      const e = p[n - 1]; e.x = tgt[0]; e.y = Math.max(HY + 30, tgt[1]); e.px = e.x; e.py = e.y;
    }
    if (hose.mid > 0 && hose.midP) { const m = p[hose.mid]; m.x += (hose.midP[0] - m.x) * Math.min(1, dt * 20); m.y += (hose.midP[1] - m.y) * Math.min(1, dt * 20); m.px = m.x; m.py = m.y; }
    const pinEnd = !!tgt;
    for (let i = 1; i < n; i++) {
      if (i === n - 1 && pinEnd) continue; if (i === hose.mid && hose.midP) continue;
      const a = p[i], vx = (a.x - a.px) * 0.8, vy = (a.y - a.py) * 0.8; a.px = a.x; a.py = a.y; a.x += vx; a.y += vy;
    }
    for (let it = 0; it < 14; it++) {
      for (let i = 0; i < n - 1; i++) {
        const a = p[i], b = p[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6; if (d <= HSEG) continue;
        const pa = i === 0 || (i === hose.mid && hose.midP), pb = (i + 1 === n - 1 && pinEnd) || (i + 1 === hose.mid && hose.midP);
        const diff = (d - HSEG) / d, wa = pa ? 0 : pb ? 1 : 0.5, wb = pb ? 0 : pa ? 1 : 0.5;
        a.x += dx * diff * wa; a.y += dy * diff * wa; b.x -= dx * diff * wb; b.y -= dy * diff * wb;
      }
    }
    for (let i = 1; i < n; i++) { const a = p[i]; if (a.y < HY + 30) a.y = HY + 30; if (a.y > VH + 40) a.y = VH + 40; if (a.x < -40) a.x = -40; if (a.x > VW + 40) a.x = VW + 40; }
    // air pulses
    const flowing = blower.on && hose.att;
    hose.inf += ((flowing ? 1.06 : blower.on ? 0.97 : 0.84) - hose.inf) * Math.min(1, dt * 3);
    if (blower.on) { hose.pt += dt; if (hose.pt > 0.5) { hose.pt = 0; hose.pulses.push({ pos: -0.05, amp: 0.3 }); } }
    for (const q of hose.pulses) q.pos += dt * 1.5;
    hose.pulses = hose.pulses.filter(q => q.pos < 1.15);
  }
  function drawHose() {
    const p = hose.pts, n = p.length, W = new Array(n);
    for (let i = 0; i < n; i++) { let b = 0; const t = i / (n - 1); for (const q of hose.pulses) { const d = (t - q.pos) / 0.07; b += q.amp * Math.exp(-d * d); } W[i] = hoseW(p[i].y) * hose.inf * (1 + 0.4 * b); }
    g.lineCap = 'round';
    for (let i = 0; i < n - 1; i++) { const w = (W[i] + W[i + 1]) / 2; g.strokeStyle = 'rgba(70,45,25,0.2)'; g.lineWidth = w * 1.05; g.beginPath(); g.moveTo(p[i].x, p[i].y + w * 0.28); g.lineTo(p[i + 1].x, p[i + 1].y + w * 0.28); g.stroke(); }
    const layers = [['#3c78a6', 1, 0, 0], ['#5d9fd0', 0.8, -0.03, -0.06], ['#8cc6ee', 0.45, -0.08, -0.16], ['rgba(255,255,255,0.55)', 0.12, -0.1, -0.24]];
    for (const [col, k, ox, oy] of layers) {
      g.strokeStyle = col;
      for (let i = 0; i < n - 1; i++) { const w = (W[i] + W[i + 1]) / 2; g.lineWidth = w * k; g.beginPath(); g.moveTo(p[i].x + ox * w, p[i].y + oy * w); g.lineTo(p[i + 1].x + ox * w, p[i + 1].y + oy * w); g.stroke(); }
    }
    g.strokeStyle = 'rgba(30,70,110,0.28)'; g.lineWidth = 1.1; g.beginPath();
    for (let i = 0; i < n - 1; i++) {
      const a = p[i], b = p[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, w = (W[i] + W[i + 1]) / 2 * 0.46;
      const k = Math.max(2, Math.round(d / Math.max(4, w * 0.5)));
      for (let j = 0; j < k; j++) { const t = j / k, x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t); g.moveTo(x - nx * w, y - ny * w); g.lineTo(x + nx * w, y + ny * w); }
    }
    g.stroke();
    // nozzle cuff
    const e = p[n - 1], e2 = p[n - 3], dx = e.x - e2.x, dy = e.y - e2.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, w = W[n - 1];
    g.save(); g.translate(e.x, e.y); g.rotate(Math.atan2(uy, ux));
    g.fillStyle = '#2f5f86'; g.fillRect(-w * 0.35, -w * 0.62, w * 0.75, w * 1.24);
    g.fillStyle = '#c9d2da'; g.fillRect(-w * 0.1, -w * 0.64, w * 0.18, w * 1.28);
    g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(-w * 0.35, -w * 0.55, w * 0.75, w * 0.18);
    g.restore();
    hose.nozDir = [ux, uy];
  }

  // ---------------------------------------------------------------- light: patches, beams, dust
  const WIN = []; for (let z0 = 7; z0 < ZB - 1; z0 += 4) WIN.push(z0);
  let sunI = 1, sunDz = -0.3;
  function sunGeo(z0, ya, yb, za, zb) {
    const dx = 0.85, dy = 0.6, pts = [];
    for (const [y, z] of [[ya, za], [ya, zb], [yb, zb], [yb, za]]) { const t = y / dy; pts.push([-XW + dx * t, z + sunDz * t]); }
    return pts;
  }
  function drawSunPatches() {
    g.globalCompositeOperation = 'lighter';
    for (const z0 of WIN) for (const [ya, yb] of [[5.15, 6.1], [6.2, 7.15]]) for (const [za, zb] of [[z0 + 0.05, z0 + 1.45], [z0 + 1.55, z0 + 2.95]]) {
      const q = sunGeo(z0, ya, yb, za, zb); if (q.some(p => p[1] < 2.6)) continue;
      const pts = q.map(p => P(p[0], 0, p[1]));
      g.fillStyle = 'rgba(255,236,196,' + (0.07 * sunI).toFixed(3) + ')';
      g.beginPath(); for (const pp of pts) g.lineTo(pp[0], pp[1]); g.closePath(); g.fill();
      g.lineWidth = 6; g.strokeStyle = 'rgba(255,236,196,' + (0.03 * sunI).toFixed(3) + ')'; g.stroke();
      g.fillStyle = 'rgba(255,240,205,' + (0.09 * sunI).toFixed(3) + ')';
      g.beginPath(); for (const pp of pts) g.lineTo(pp[0], pp[1]); g.closePath(); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    up.pop(); lo.pop(); return lo.concat(up);
  }
  function drawBeams() {
    g.globalCompositeOperation = 'lighter';
    for (const z0 of WIN) {
      const fq = sunGeo(z0, 5.15, 7.15, z0, z0 + 3); if (fq.some(p => p[1] < 2.6)) continue;
      const wq = [[-XW, 5.15, z0], [-XW, 5.15, z0 + 3], [-XW, 7.15, z0 + 3], [-XW, 7.15, z0]].map(p => P(p[0], p[1], p[2]));
      const fp = fq.map(p => P(p[0], 0, p[1]));
      const h = hull(wq.concat(fp));
      const wc = wq.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]), fc = fp.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]);
      const gr = g.createLinearGradient(wc[0], wc[1], fc[0], fc[1]);
      gr.addColorStop(0, 'rgba(255,246,220,' + (0.075 * sunI).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,246,220,' + (0.018 * sunI).toFixed(3) + ')');
      g.fillStyle = gr; g.beginPath(); for (const p of h) g.lineTo(p[0], p[1]); g.closePath(); g.fill();
    }
    // dust motes
    for (const m of motes) {
      const p = P(m.x, m.y, m.z), s = F / m.z, r = Math.max(1.2, 0.035 * s) * m.sz, a = m.a * (0.5 + 0.5 * Math.sin(TT * m.tw + m.ph)) * sunI;
      if (a < 0.02) continue; g.globalAlpha = a; g.drawImage(MOTE, p[0] - r, p[1] - r, r * 2, r * 2);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  const motes = [];
  function spawnMote(m) {
    const z0 = WIN[1 + ((R() * (WIN.length - 1)) | 0)], y = 5.2 + R() * 1.9, z = z0 + R() * 3, t = (0.15 + R() * 0.8) * (y / 0.6);
    m.x = -XW + 0.85 * t; m.y = y - 0.6 * t; m.z = z + sunDz * t; m.life = 6 + R() * 8; m.age = 0; m.tw = 1 + R() * 2; m.ph = R() * 6; m.sz = 0.6 + R() * 0.9; m.a = 0;
    m.vx = (R() - 0.5) * 0.05; m.vy = (R() - 0.5) * 0.04; m.vz = (R() - 0.5) * 0.05;
  }
  for (let i = 0; i < 55; i++) { const m = {}; spawnMote(m); m.age = R() * m.life; motes.push(m); }
  function motesUpdate(dt) {
    for (const m of motes) {
      m.age += dt; m.x += (m.vx + noise(m.ph + TT * 0.1) * 0.04) * dt; m.y += (m.vy + noise(m.ph * 2 + TT * 0.13) * 0.03) * dt; m.z += m.vz * dt;
      m.a = Math.min(1, m.age / 2, (m.life - m.age) / 2) * 0.55;
      if (m.age > m.life || m.y < 0.2 || m.z < 2.6) spawnMote(m);
    }
  }

  // ---------------------------------------------------------------- effects: ripples, air streaks, sparkles
  const ripples = [], streaks = [];
  function drawRipples(dt) {
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i]; r.t += dt; if (r.t > 0.8) { ripples.splice(i, 1); continue; }
      const k = r.t / 0.8, s = (r.y - HY) / CH * 0.5 * (0.3 + k);
      g.strokeStyle = 'rgba(255,255,255,' + (0.5 * (1 - k)).toFixed(3) + ')'; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(r.x, r.y, s, s * 0.32, 0, 0, 6.2832); g.stroke();
    }
  }
  function drawStreaks(dt) {
    g.lineCap = 'round';
    for (let i = streaks.length - 1; i >= 0; i--) {
      const s = streaks[i]; s.t += dt; if (s.t > s.life) { streaks.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; const a = Math.sin(s.t / s.life * 3.1416) * 0.45;
      g.strokeStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')'; g.lineWidth = s.w;
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x - s.vx * 0.06, s.y - s.vy * 0.06); g.stroke();
    }
  }
  // hint: pulse ring and a little hand
  function drawHand(x, y, sc, a) {
    g.save(); g.translate(x, y); g.scale(sc, sc); g.globalAlpha = a;
    g.fillStyle = 'rgba(60,40,60,0.18)'; g.beginPath(); g.ellipse(6, 62, 26, 10, 0, 0, 6.2832); g.fill();
    g.beginPath();
    g.moveTo(-8, 4); g.arc(0, 4, 8, 3.1416, 0); g.lineTo(8, 34);
    g.arc(15, 36, 6.5, 3.1416, 0); g.arc(27, 39, 6, 3.1416, 0); g.arc(37, 44, 5.5, 3.1416, 0.2);
    g.quadraticCurveTo(44, 70, 26, 80); g.lineTo(2, 80); g.quadraticCurveTo(-16, 68, -20, 48); g.quadraticCurveTo(-18, 40, -8, 46); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = 'rgba(90,70,100,0.55)'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.stroke();
    g.restore();
  }
  function ringPulse(x, y, r, a) {
    const k = (TT * 0.9) % 1;
    g.strokeStyle = 'rgba(255,255,255,' + (a * (1 - k) * 0.85).toFixed(3) + ')'; g.lineWidth = 4;
    g.beginPath(); g.ellipse(x, y, r * (0.7 + 0.5 * k), r * (0.7 + 0.5 * k) * 0.55, 0, 0, 6.2832); g.stroke();
  }

  // ---- beach balls that roll down the slide and stay on the floor
  const beach = []; const BR = 0.28; let beachCool = 0;
  function spawnBeach() {
    const sl = items.slide; if (sl.st !== 'done' || beachCool > 0) return; beachCool = 1.6;
    const live = beach.filter(b => b.st !== 'away');
    if (live.length >= 3) { const o = live.find(b => b.st === 'floor'); if (o) { o.st = 'away'; o.vx = 1.4; o.vz = -0.2; } }
    beach.push({ st: 'slide', lz: 4.0, x: (R() - 0.5) * 0.5, v: 0.2, ang: R() * 6, wx: 0, wz: 0, vx: 0, vz: 0, bump: 0 });
    SFX.tap();
  }
  function beachUpdate(dt) {
    beachCool -= dt;
    const sl = items.slide;
    for (let i = beach.length - 1; i >= 0; i--) {
      const b = beach[i];
      if (b.st === 'slide') {
        const slope = (Ly(b.lz + 0.05) - Ly(b.lz - 0.05)) / 0.1;
        b.v = Math.min(4.2, b.v + (2.2 + slope * 3.5) * dt); b.lz -= b.v * dt; b.ang -= b.v * dt / BR;
        if (b.lz < -1.25) { b.st = 'floor'; b.wx = sl.x + b.x; b.wz = sl.z + b.lz; b.vx = -0.25 - R() * 0.6; b.vz = -b.v * 0.75; b.bump = 1; SFX.boing(1.6); }
      } else {
        b.wx += b.vx * dt; b.wz += b.vz * dt; const k = Math.exp(-dt * (b.st === 'away' ? 0.1 : 0.85)); b.vx *= k; b.vz *= k;
        if (b.wz < 10.2 && b.vz < 0) b.vz *= Math.exp(-dt * 6);
        b.ang += (b.vx - b.vz * 0.4) * dt / BR; b.bump *= Math.exp(-dt * 4);
        for (const o of beach) if (o !== b && o.st !== 'slide') { const dx = b.wx - o.wx, dz = b.wz - o.wz, d = Math.hypot(dx, dz); if (d < BR * 2 && d > 0.001) { const push = (BR * 2 - d) * 0.5; b.wx += dx / d * push; b.wz += dz / d * push; o.wx -= dx / d * push; o.wz -= dz / d * push; } }
        if (b.st === 'away' && P(b.wx, 0, b.wz)[0] > VW + 80) beach.splice(i, 1);
      }
    }
  }
  function drawBeach() {
    const sl = items.slide;
    for (const b of beach) {
      let p, s;
      if (b.st === 'slide') { p = sl.T(b.x, Ly(b.lz) + BR, b.lz); s = sl.S(b.lz); }
      else { const hop = Math.abs(Math.sin(b.bump * 6)) * b.bump * 0.25; p = P(b.wx, BR + hop, b.wz); s = F / b.wz; const f = P(b.wx, 0, b.wz); g.fillStyle = 'rgba(80,45,25,0.22)'; g.beginPath(); g.ellipse(f[0], f[1], BR * s * 0.95, BR * s * 0.2, 0, 0, 6.2832); g.fill(); }
      const r = BR * s; g.save(); g.translate(p[0], p[1]); g.rotate(b.ang); g.drawImage(BEACH, -r, -r, r * 2, r * 2); g.restore();
      g.drawImage(BEACH_SH, p[0] - r, p[1] - r, r * 2, r * 2);
    }
  }

  // ---------------------------------------------------------------- game state
  let phase = 'intro', cur = 0, phaseT = 0, lastInput = -99, boost = 0, rustleT = 0, idleEvT = 0, freeSleep = 0;
  const now = () => TT;
  function startInflate() {
    phase = 'inflate'; phaseT = 0; blower.on = true; SFX.puff();
    const it = SEQ[cur]; it.st = 'inflating';
    hose.pulses.push({ pos: -0.05, amp: 0.9 });
  }
  function complete() {
    const it = SEQ[cur]; it.fill = 1; it.st = 'done'; it.sqv -= 1.4; it.tied = true;
    (cur === SEQ.length - 1 ? SFX.bigchime : SFX.chime)();
    if (it.kind === 'pool') { it.cart.st = 'in'; it.cart.t = 0; it.cart.n = NBALL; }
    if (it.kind === 'arch') it.shine = 0;
    // hose pops off
    const e = hose.pts[HN - 1], d = hose.nozDir || [0, 1];
    hose.att = null; { const G = blowerGeom(), bx = G.out[0] - e.x, by = G.out[1] - e.y, bl = Math.hypot(bx, by) || 1; e.px = e.x - bx / bl * 16; e.py = e.y - by / bl * 16; }
    blower.on = false; SFX.pop();
    phase = 'tie'; phaseT = 0;
  }
  function nextItem() {
    cur++;
    if (cur >= SEQ.length) { phase = 'free'; phaseT = 0; idleEvT = 0; freeSleep = 0; blower.on = true; return; }
    const it = SEQ[cur]; it.st = 'arrive'; it.arrive = 0; phase = 'arrive'; phaseT = 0; SFX.roll();
  }
  function attach(it) {
    hose.att = it; hose.drag = null; hose.glide = null; SFX.pop();
    startInflate();
  }
  function update(dt) {
    TT += dt; phaseT += dt;
    pokBudget = Math.min(6, pokBudget + dt * 14);
    sunI = 0.82 + 0.18 * noise(TT * 0.05 + 3) + 0.08 * Math.sin(TT * 0.7) * 0;
    sunDz = -0.3 + 0.22 * Math.sin(TT / 90);
    boost *= Math.exp(-dt * 1.3);
    const idle = TT - lastInput;
    const it = SEQ[Math.min(cur, SEQ.length - 1)];
    if (phase === 'intro') {
      if (TT > 4.5 && idle > 4) startInflate();
    } else if (phase === 'inflate') {
      it.fill = Math.min(1, it.fill + dt * it.rate * (1 + Math.min(1.6, boost)));
      rustleT -= dt; if (rustleT < 0) { rustleT = 0.25 + Math.random() * 0.5; SFX.rustle(); }
      it.puff = Math.max(it.puff, Math.min(1, boost * 0.5));
      if (it.fill >= 1) complete();
    } else if (phase === 'tie') {
      if (phaseT > 1.8) nextItem();
    } else if (phase === 'arrive') {
      it.arrive = Math.min(1, phaseT / 3.0);
      if (phaseT > 1.25 && !it.flapped) { it.flapped = true; SFX.flap(); }
      if (phaseT >= 3.0) {
        it.st = 'flat'; phase = 'wait'; phaseT = 0; sheetBox(it);
        const e = hose.pts[HN - 1], inl = it.inlet();
        if (hose.pre && !hose.drag && (Math.hypot(e.x - inl[0], e.y - inl[1]) < 95 || inSheet(it, e.x, e.y))) { hose.glide = { x0: e.x, y0: e.y, t: 0, d: 0.45, to: it }; phase = 'connect'; }
        hose.pre = false;
      }
    } else if (phase === 'wait') {
      if (!hose.drag && phaseT > 6 && idle > 6) { const e = hose.pts[HN - 1]; hose.glide = { x0: e.x, y0: e.y, t: 0, d: 2.2, to: it }; phase = 'connect'; phaseT = 0; }
    } else if (phase === 'connect') {
      if (hose.glide && hose.glide.t >= 1) attach(it);
    } else if (phase === 'free') {
      idleEvT += dt;
      if (idle > 25) freeSleep += dt; else freeSleep = 0;
      blower.on = freeSleep < 1 && idle < 25;
      if (idleEvT > 11 && idle > 4) { idleEvT = 0; idleEvent(); }
      // air from the free nozzle
      if (blower.on && hose.nozDir) {
        const e = hose.pts[HN - 1], d = hose.nozDir, w = hoseW(e.y);
        if (Math.random() < dt * 30) streaks.push({ x: e.x + d[0] * w, y: e.y + d[1] * w - w * 0.2, vx: d[0] * 380 + (Math.random() - 0.5) * 80, vy: d[1] * 380 + (Math.random() - 0.5) * 80 - 20, t: 0, life: 0.45 + Math.random() * 0.3, w: 1.5 + Math.random() * 1.5 });
        const ax = e.x + d[0] * 90, ay = e.y + d[1] * 90;
        blowAt(ax, ay, dt);
      }
    }
    // blower level/spin & audio
    const tl = blower.on ? (phase === 'free' ? 0.45 : 0.8 + Math.min(0.6, boost) * 0.3) : 0;
    blower.lvl += (tl - blower.lvl) * Math.min(1, dt * (blower.on ? 2.5 : 1.2));
    blower.spin += dt * 30 * blower.lvl;
    if (bw && AC) { const t = AC.currentTime; bw.gain.gain.setTargetAtTime(blower.lvl * 0.15, t, 0.08); bw.lp.frequency.setTargetAtTime(380 + 700 * blower.lvl + 400 * Math.min(1, boost), t, 0.1); bw.osc.frequency.setTargetAtTime(70 + 40 * blower.lvl + 12 * Math.min(1, boost), t, 0.1); }
    for (const k in items) items[k].upd(dt);
    items.arch.shine += dt * 0.7;
    const eb = items.bunny.earK; eb[0] *= Math.exp(-dt * 3); eb[1] *= Math.exp(-dt * 3);
    poolUpdate(items.pool, dt);
    beachUpdate(dt);
    hoseUpdate(dt);
    motesUpdate(dt);
  }
  function idleEvent() {
    const r = (R() * 5) | 0;
    if (r === 4) { spawnBeach(); return; }
    if (r === 0) { const pl = items.pool; let k = 0; for (const b of pl.balls) if (b.st === 'rest' && R() < 0.05 && k < 5) { k++; popBall(pl, b, (R() - 0.5) * 1.2, (R() - 0.5) * 1.2, 2 + R() * 1.5); } }
    else if (r === 1) { items.bunny.earK[(R() * 2) | 0] = 1; SFX.ear(); }
    else if (r === 2) { items.castle.sqv += 0.9; SFX.boing(0.8); }
    else { for (const k in items) items[k].gust = 1; hiss(2.5, 500, 0.5, 0.05, 'bandpass'); }
  }
  let blowAcc = 0;
  function blowAt(x, y, dt) {
    blowAcc += dt; if (blowAcc < 0.15) return; blowAcc = 0;
    for (const it of SEQ) if (it.st === 'done' && it.hit(x, y)) { it.sqv += 0.25; it.gust = Math.min(1.5, it.gust + 0.3); }
    const pl = items.pool; if (pl.st === 'done') {
      let k = 0;
      for (const b of pl.balls) { if (b.st === 'air' || k > 1) continue; const p = pl.T(b.x, b.h, b.lz); if (Math.hypot(p[0] - x, p[1] - y) < 60) { k++; popBall(pl, b, (R() - 0.5) * 1.5, (R() - 0.5) * 1.5, 2 + R() * 2); } }
    }
  }

  // ---------------------------------------------------------------- input
  const ptrs = new Map();
  function toV(e) { return [(e.clientX - view.ox) / view.s, (e.clientY - view.oy) / view.s]; }
  function onDown(e) {
    e.preventDefault(); audioInit(); lastInput = TT;
    const [x, y] = toV(e); const pi = { id: e.pointerId, x, y, sx: x, sy: y, mode: 'tap', lastWob: 0 };
    ptrs.set(e.pointerId, pi);
    // 1) hose
    const p = hose.pts, n = p.length, e1 = p[n - 1];
    let near = -1, nd = 1e9; for (let i = 2; i < n; i++) { const d = Math.hypot(p[i].x - x, p[i].y - y); if (d < nd) { nd = d; near = i; } }
    const nozD = Math.hypot(e1.x - x, e1.y - y);
    const canDrag = (phase === 'wait' || phase === 'free' || phase === 'arrive' || phase === 'tie' || phase === 'connect') && !hose.att;
    if (canDrag && (nozD < 85 || nd < 50)) {
      hose.glide = null; if (phase === 'connect') { phase = 'wait'; phaseT = 0; }
      hose.drag = { x, y, sx: e1.x, sy: e1.y, id: e.pointerId }; pi.mode = 'hose'; SFX.tap(); return;
    }
    if (hose.att && nd < 45 && near < n - 1) { hose.mid = near; hose.midP = [x, y]; pi.mode = 'mid'; return; }
    // 2) blower
    const hc2 = blower.hitC; if (hc2 && Math.hypot(x - hc2[0], (y - hc2[1]) * 1.1) < hc2[2]) { tapBlower(); pi.mode = 'blower'; return; }
    // 3) items / pool balls
    for (const it of [items.arch, items.pool, items.castle, items.slide, items.bunny]) {
      if ((it.st === 'done' || it.st === 'inflating' || it.st === 'flat') && it.hit(x, y)) { tapItem(it, x, y); pi.mode = 'item'; return; }
    }
    if (phase === 'intro' && items.castle.sheetHit && x > items.castle.sheetHit[0] && x < items.castle.sheetHit[2] && y > items.castle.sheetHit[1] - 30 && y < items.castle.sheetHit[3] + 20) { startInflate(); pi.mode = 'item'; return; }
    ripples.push({ x, y, t: 0 }); SFX.tap();
  }
  function onMove(e) {
    const pi = ptrs.get(e.pointerId); if (!pi) return; e.preventDefault();
    const [x, y] = toV(e); pi.x = x; pi.y = y; lastInput = TT;
    if (pi.mode === 'hose' && hose.drag && hose.drag.id === e.pointerId) {
      hose.drag.x = x; hose.drag.y = y; if (phase === 'arrive') hose.pre = true;
      if (phase === 'wait' || phase === 'arrive') {
        const it = SEQ[cur], inl = it.inlet(), e1 = hose.pts[HN - 1];
        if (phase === 'wait' && (Math.hypot(e1.x - inl[0], e1.y - inl[1]) < 95 || inSheet(it, e1.x, e1.y))) { pi.mode = 'done'; attach(it); }
      }
    } else if (pi.mode === 'mid') { hose.midP = [x, y]; }
    else if (pi.mode === 'item' || pi.mode === 'tap') {
      if (TT - pi.lastWob > 0.25) for (const it of SEQ) if (it.st === 'done' && it.hit(x, y)) { it.sqv += 0.35; it.gust = Math.min(1.5, it.gust + 0.2); pi.lastWob = TT; }
    }
  }
  function onUp(e) {
    const pi = ptrs.get(e.pointerId); if (!pi) return; ptrs.delete(e.pointerId);
    if (pi.mode === 'hose' && hose.drag && hose.drag.id === e.pointerId) {
      const e1 = hose.pts[HN - 1]; hose.drag = null;
      if (phase === 'wait') { const it = SEQ[cur], inl = it.inlet(); if (Math.hypot(e1.x - inl[0], e1.y - inl[1]) < 230 || inSheet(it, e1.x, e1.y)) { hose.glide = { x0: e1.x, y0: e1.y, t: 0, d: 0.45, to: it }; phase = 'connect'; phaseT = 0; } }
    }
    if (pi.mode === 'mid') { hose.mid = -1; hose.midP = null; }
  }
  function inSheet(it, x, y) { const b = it.sheetHit; return b && x > b[0] - 20 && x < b[2] + 20 && y > b[1] - 40 && y < b[3] + 25; }
  function tapBlower() {
    if (phase === 'intro') { startInflate(); return; }
    if (phase === 'inflate') { boost = Math.min(2.2, boost + 0.75); hose.pulses.push({ pos: -0.05, amp: 1 }); SFX.puff(); return; }
    if (phase === 'free') { blower.on = true; freeSleep = 0; }
    // a harmless puff out of the nozzle
    SFX.puff(); const e = hose.pts[HN - 1], d = hose.nozDir || [0, -1];
    for (let k = 0; k < 10; k++) streaks.push({ x: e.x, y: e.y, vx: d[0] * 300 + (Math.random() - 0.5) * 160, vy: d[1] * 300 + (Math.random() - 0.5) * 160 - 30, t: 0, life: 0.5 + Math.random() * 0.3, w: 2 });
    hose.pulses.push({ pos: -0.05, amp: 0.8 });
  }
  function tapItem(it, x, y) {
    if (it.st === 'inflating') { it.sqv += 0.5; boost = Math.min(2.2, boost + 0.3); SFX.rustle(); return; }
    if (it.st === 'flat') { ripples.push({ x, y, t: 0 }); SFX.flap(); return; }
    it.sqv += 1.5; it.gust = Math.min(1.5, it.gust + 0.4);
    const pitch = { castle: 0.8, slide: 1.0, bunny: 1.25, pool: 1.1, arch: 1.15 }[it.kind];
    SFX.boing(pitch);
    if (it.kind === 'bunny') { it.earK[0] = 1; it.earK[1] = 1; }
    if (it.kind === 'slide') spawnBeach();
    if (it.kind === 'pool') {
      let k = 0;
      for (const b of it.balls) { if (b.st === 'air' || k > 9) continue; const p = it.T(b.x, b.h, b.lz); if (Math.hypot(p[0] - x, p[1] - y) < 90) { k++; popBall(it, b, (R() - 0.5) * 1.6, (R() - 0.5) * 1.6, 2.2 + R() * 2.2); } }
    }
  }
  fgC.addEventListener('pointerdown', onDown, { passive: false });
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('touchend', () => audioInit(), { passive: true });
  document.addEventListener('click', () => audioInit());
  document.addEventListener('visibilitychange', () => { if (!AC) return; if (document.hidden) AC.suspend(); else AC.resume(); });

  // ---------------------------------------------------------------- draw
  function sheetBox(it) { const o = it.sheet.outline.map(p => P(it.x + p[0], 0, it.z + p[1])); it.sheetHit = bbox(o); }
  function drawHints() {
    if (hose.drag) return;
    if (phase === 'intro' && TT > 1.5) { const hc2 = blower.hitC; if (hc2) { ringPulse(hc2[0], hc2[1] + hc2[2] * 0.2, hc2[2] * 1.1, sstep(1.5, 2.5, TT)); } }
    if (phase === 'wait' && phaseT > 1.2) {
      const it = SEQ[cur], e = hose.pts[HN - 1], inl = it.inlet(), a = sstep(1.2, 2, phaseT);
      ringPulse(e.x, e.y, 46, a);
      const k = (phaseT - 1.2) % 2.6, u = sstep(0.35, 1.9, k), fa = a * Math.min(sstep(0, 0.3, k), 1 - sstep(2.2, 2.6, k));
      const hx = lerp(e.x, inl[0], u), hy = lerp(e.y, inl[1], u) - Math.sin(u * 3.1416) * 30;
      drawHand(hx + 4, hy + 6, 0.8, fa * 0.95);
    }
  }
  let fpsA = 60;
  function draw(dt) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, fgC.width, fgC.height); setT(g);
    drawSunPatches();
    drawRipples(dt);
    for (const it of SEQ) if (!it.sheetHit) sheetBox(it);
    for (const it of FAR) { drawItem(it); if (it === items.slide) drawBeach(); }
    drawHose();
    for (const it of NEAR) drawItem(it);
    drawBlower();
    drawStreaks(dt);
    drawBeams();
    drawHints();
    if (DEBUG) { g.fillStyle = '#000'; g.font = '20px sans-serif'; g.fillText(fpsA.toFixed(0) + ' ' + phase + ' ' + cur + ' ' + TT.toFixed(1), 20, 30); }
  }

  // ---------------------------------------------------------------- resize & loop
  function resize() {
    cssW = window.innerWidth; cssH = window.innerHeight;
    const asp = clamp(cssW / cssH, 1.25, 1.9); VW = VH * asp;
    view.s = Math.max(cssW / VW, cssH / VH); view.ox = (cssW - VW * view.s) / 2; view.oy = (cssH - VH * view.s) / 2;
    for (const c of [bgC, fgC]) { c.width = Math.round(cssW * RS); c.height = Math.round(cssH * RS); c.style.width = cssW + 'px'; c.style.height = cssH + 'px'; }
    layout(); for (const it of SEQ) { it.sheetHit = null; it.cacheOK = false; }
    renderBG();
    const G = blowerGeom(), inl = (hose.att || items.castle).inlet();
    if (!hose.pts.length) { hoseLay(G.out[0], G.out[1], inl[0], inl[1], 0.25); for (let k = 0; k < 60; k++) hoseUpdate(1 / 60); }
    else if (hose.lastVW !== VW) { const dx = (VW - hose.lastVW) / 2; for (const q of hose.pts) { q.x += dx; q.px += dx; } if (hose.drag) { hose.drag.sx += dx; } }
    hose.lastVW = VW;
  }
  hose.att = items.castle; items.castle.st = 'flat';
  window.addEventListener('resize', () => { clearTimeout(resize.t); resize.t = setTimeout(resize, 120); });
  resize();
  const WARP = parseFloat(QS.get('warp') || '0') || 0;
  for (let k = 0; k < WARP * 60; k++) update(1 / 60);
  let last = performance.now(), slowFrames = 0, frameN = 0;
  function frame(t) {
    let dt = (t - last) / 1000; last = t; if (dt > 0.25) dt = 0.25;
    fpsA = fpsA * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
    frameN++;
    if (frameN > 120 && RS > 1.25) { if (dt > 0.026) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1); if (slowFrames > 90) { RS = Math.max(1.25, RS - 0.35); slowFrames = 0; resize(); } }
    let sim = Math.min(dt, 1 / 20) * SPEED;
    while (sim > 0) { const h = Math.min(sim, 1 / 60); update(h); sim -= h; }
    draw(Math.min(dt, 1 / 20) * SPEED);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  // test hooks (used for screenshots only)
  const toCss = q => [q[0] * view.s + view.ox, q[1] * view.s + view.oy];
  window.__d03 = { items, hose, get phase() { return phase; }, get T() { return TT; }, get cur() { return cur; }, get audio() { return AC ? AC.state : 'none'; },
    nozzle: () => toCss([hose.pts[HN - 1].x, hose.pts[HN - 1].y]), inlet: k => toCss(items[k].inlet()), blowerC: () => toCss(blower.hitC), bb: k => { const b = items[k].bb; return b && [toCss([b[0], b[1]]), toCss([b[2], b[3]])]; } };
})();
