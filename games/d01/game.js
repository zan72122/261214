/* すなばの かわ — 公園の砂場で 砂の川が 島をつくる
 * 操作: タップ/ドラッグ だけ。文字なし。失敗なし。
 */
(function () {
  'use strict';

  const Q = new URLSearchParams(location.search);
  const SKIP = parseFloat(Q.get('t') || '0');      // テスト用: 開始時に 時間を すすめる
  const SEED = parseInt(Q.get('seed') || '0', 10) || (Date.now() & 0xffff) + 7;

  const glCanvas = document.getElementById('gl');
  const fxCanvas = document.getElementById('fx');
  const fx = fxCanvas.getContext('2d');

  // ---------- レイアウト ----------
  let VW = 0, VH = 0, DPR = 1;
  const box = { x: 0, y: 0, w: 0, h: 0 }; // 砂の部分 (CSS px)
  const frame = { x: 0, y: 0, w: 0, h: 0, t: 0 }; // 木わく
  let cs = 1; // 1マスの CSS px

  function initialAspect() {
    const w = window.innerWidth, h = window.innerHeight;
    const f = Math.round(Math.min(w, h) * 0.05);
    return (w - 2 * f) / (h - 2 * f);
  }
  const aspect0 = Math.max(0.6, Math.min(2.2, initialAspect()));
  let NX, NY;
  if (aspect0 >= 1) { NX = 200; NY = Math.round(200 / aspect0); }
  else { NY = 200; NX = Math.round(200 * aspect0); }
  const GA = NX / NY;

  function layout() {
    VW = window.innerWidth; VH = window.innerHeight;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    const ft = Math.round(Math.min(VW, VH) * 0.05);
    let aw = VW - 2 * ft, ah = VH - 2 * ft;
    let w = aw, h = aw / GA;
    if (h > ah) { h = ah; w = ah * GA; }
    box.w = w; box.h = h; box.x = (VW - w) / 2; box.y = (VH - h) / 2;
    frame.t = ft; frame.x = box.x - ft; frame.y = box.y - ft; frame.w = w + 2 * ft; frame.h = h + 2 * ft;
    cs = w / NX;
    fxCanvas.width = Math.round(VW * DPR); fxCanvas.height = Math.round(VH * DPR);
    resizeGL();
    buildSprites();
  }

  // 画面 ⇔ マス
  const toGX = (px) => (px - box.x) / cs;
  const toGY = (py) => (py - box.y) / cs;
  const toPX = (gx) => box.x + gx * cs;
  const toPY = (gy) => box.y + gy * cs;

  // ---------- シミュレーション ----------
  const SRC_Y = 0.14;
  const sim = SandSim.createSim(NX, NY, SEED, { src: [0.5, SRC_Y] });
  const N2 = NX * NY;
  const texT = new Float32Array(N2 * 4), texW = new Float32Array(N2 * 4), texV = new Float32Array(N2 * 4);

  // ---------- 乱数 ----------
  let rs = SEED * 9301 + 49297;
  function rnd() { rs = (rs * 16807) % 2147483647; return (rs - 1) / 2147483646; }
  const rr = (a, b) => a + (b - a) * rnd();

  // =====================================================================
  //  WebGL
  // =====================================================================
  let gl = null, isGL2 = false, halfExt = null, prog = null, uni = {}, tex = {};
  let glScale = 1.5; // 描画解像度 (CSS px あたり)

  const VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = vec2(aPos.x*0.5+0.5, 0.5-aPos.y*0.5); gl_Position = vec4(aPos,0.0,1.0); }`;

  const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tT, tW, tV, tN;
uniform vec2 uRes;      // 描画 px
uniform vec4 uBox;      // 砂 (px) x0,y0,x1,y1
uniform vec4 uFrm;      // わく外側 (px)
uniform vec2 uGrid;
uniform float uTime;
uniform float uPx;      // 描画px / CSS px

const vec3 L = vec3(-0.49, -0.58, 0.66);

float shadeTree(vec2 p){
  // 木の葉の かげ (左上のすみ だけ, ゆっくり ゆれる)
  vec2 c = p / uRes;
  float m = 1.0 - smoothstep(0.08, 0.42, length((c - vec2(-0.03, -0.06)) * vec2(1.0, 1.4)));
  if (m <= 0.0) return 1.0;
  vec2 q = p / (uPx * 900.0) + vec2(sin(uTime*0.21), cos(uTime*0.17)) * 0.004;
  float n = texture2D(tN, q).r * 0.7 + texture2D(tN, q*2.1 + 0.31).g * 0.3;
  float lf = smoothstep(0.42, 0.62, n);
  return 1.0 - 0.13 * m * (0.35 + 0.65 * lf);
}

vec3 woodColor(vec2 px){
  float top = px.y - uFrm.y, bot = uFrm.w - px.y, lef = px.x - uFrm.x, rig = uFrm.z - px.x;
  float ft = uBox.x - uFrm.x;
  float along, across, side;
  float m = min(min(top, bot), min(lef, rig));
  if (m == top) { along = px.x; across = top; side = 0.0; }
  else if (m == bot) { along = px.x; across = bot; side = 1.0; }
  else if (m == lef) { along = px.y; across = lef; side = 2.0; }
  else { along = px.y; across = rig; side = 3.0; }
  float t = clamp(across / ft, 0.0, 1.0);
  float a = along / uPx;
  float g1 = texture2D(tN, vec2(a * 0.0021 + side * 0.31, t * 0.22 + side * 0.17)).r;
  float g2 = texture2D(tN, vec2(a * 0.0007 + side * 0.13, t * 0.9 + side * 0.41)).g;
  float fine = texture2D(tN, vec2(a * 0.004 + side*0.7, t * 3.1)).a;
  vec3 w = mix(vec3(0.60, 0.45, 0.31), vec3(0.78, 0.63, 0.45), g1);
  w *= 0.86 + 0.24 * smoothstep(0.35, 0.7, g2);
  float lines = sin((t * 9.0 + g1 * 7.0 + g2 * 4.0) * 3.14159);
  w *= 0.94 + 0.06 * lines;
  w *= 0.95 + 0.08 * fine;
  // 丸い角
  float edgeO = smoothstep(0.0, 0.16, t);
  float edgeI = smoothstep(0.0, 0.14, 1.0 - t);
  float lit = 1.0;
  if (side == 0.0) lit = mix(1.08, 0.82, 1.0 - edgeI);
  if (side == 2.0) lit = mix(1.06, 0.84, 1.0 - edgeI);
  if (side == 1.0) lit = mix(1.0, 1.12, 1.0 - edgeI) * mix(0.8, 1.0, edgeO);
  if (side == 3.0) lit = mix(1.0, 1.1, 1.0 - edgeI) * mix(0.82, 1.0, edgeO);
  w *= lit * mix(0.86, 1.0, edgeO);
  // つなぎ目
  float seam = abs(fract(a / 430.0 + side * 0.37) - 0.5);
  w *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.004, seam));
  // かど (45度)
  return w;
}

void main(){
  vec2 px = vUv * uRes;
  vec3 col;
  if (px.x >= uBox.x && px.x <= uBox.z && px.y >= uBox.y && px.y <= uBox.w) {
    vec2 sp = (px - uBox.xy) / (uBox.zw - uBox.xy);
    vec2 wp = sp * uGrid;
    vec4 T = texture2D(tT, sp);
    vec4 Wt = texture2D(tW, sp);
    // ---- 砂 ----
    float grain = texture2D(tN, px / 256.0).a;
    float grainB = texture2D(tN, px / 256.0 * 0.5 + 0.37).a;
    vec3 nl = texture2D(tN, wp / 70.0).rgb;
    float wet = clamp(T.w, 0.0, 1.0);
    vec3 dryA = mix(vec3(0.80, 0.72, 0.57), vec3(0.89, 0.82, 0.68), nl.r);
    vec3 wetA = mix(vec3(0.58, 0.48, 0.36), vec3(0.65, 0.55, 0.42), nl.g);
    float wv = smoothstep(0.08, 0.7, wet);
    vec3 alb = mix(dryA, wetA, wv);
    alb *= 0.88 + 0.24 * grain;
    float sk = step(0.982, grainB);
    alb = mix(alb, vec3(0.38, 0.33, 0.29), sk * 0.55);
    float sk2 = step(0.986, texture2D(tN, px / 256.0 * 0.71 + 0.13).a);
    alb = mix(alb, vec3(0.97, 0.95, 0.92), sk2 * 0.5);
    float gxN = texture2D(tN, (px + vec2(1.0, 0.0)) / 256.0).a - grain;
    float gyN = texture2D(tN, (px + vec2(0.0, 1.0)) / 256.0).a - grain;
    vec2 g = T.xy * 1.15;
    float bump = 0.22 * (1.0 - wv * 0.6);
    vec3 n = normalize(vec3(-g.x - gxN * bump, -g.y - gyN * bump, 1.0));
    float lam = dot(n, L);
    float light = 0.42 + 0.58 * clamp(lam / L.z, 0.0, 1.3);
    light *= clamp(1.0 + T.z * 0.07, 0.82, 1.06);
    // わくの かげ / すみの くらさ
    float ft = uBox.x - uFrm.x;
    float dT = px.y - uBox.y, dL = px.x - uBox.x, dB = uBox.w - px.y, dR = uBox.z - px.x;
    float sh = 1.0 - 0.30 * (1.0 - smoothstep(0.0, ft * 0.5, dT));
    sh *= 1.0 - 0.24 * (1.0 - smoothstep(0.0, ft * 0.42, dL));
    float ao = smoothstep(0.0, 4.0 * uPx, min(min(dT, dL), min(dB, dR)));
    sh *= 0.8 + 0.2 * ao;
    // ぬれた砂の つや
    float sheen = wv * pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 40.0) * 0.18;
    col = alb * light * sh + sheen;
    vec3 colSoft = mix(dryA, wetA, wv) * light * sh;
    // ---- 水 ----
    float dep = Wt.x;
    if (dep > 0.0015) {
      vec4 V = texture2D(tV, sp);
      float cover = smoothstep(0.003, 0.035, dep);
      vec2 vel = V.xy * 60.0;
      float spd = length(vel);
      vec2 fl = vel / (1.0 + spd * 0.04);
      float tt = uTime * 1.25;
      float p0 = fract(tt), p1 = fract(tt + 0.5);
      float w0 = 1.0 - abs(1.0 - 2.0 * p0);
      vec2 base = wp * 0.05;
      vec2 r0 = texture2D(tN, base - fl * p0 * 0.04).gb - 0.5;
      vec2 r1 = texture2D(tN, base - fl * p1 * 0.04 + vec2(0.37, 0.61)).gb - 0.5;
      vec2 rip = r0 * w0 + r1 * (1.0 - w0);
      vec2 rip2 = (texture2D(tN, wp * 0.035 + vec2(uTime * 0.012, uTime * 0.008)).gb - 0.5) * (1.0 + 1.2 * smoothstep(0.3, 1.2, dep));
      float rs = 0.3 + clamp(spd * 0.045, 0.0, 1.1);
      vec3 nw = normalize(vec3(-Wt.y * 2.5 - rip.x * rs - rip2.x * 0.2, -Wt.z * 2.5 - rip.y * rs - rip2.y * 0.2, 1.0));
      float k = 1.0 - exp(-dep * 1.4);
      float murk = clamp(Wt.w * 3.0, 0.0, 0.85) * smoothstep(0.0, 0.1, dep);
      // 水底 (ぬれた砂) と ゆらめく光の あみめ
      vec3 under = mix(col, colSoft, k);
      vec2 cq = wp * 0.032 + rip * 0.12;
      float c1 = texture2D(tN, cq + vec2(uTime * 0.03, uTime * 0.02)).g;
      float c2 = texture2D(tN, cq * 1.3 - vec2(uTime * 0.025, -uTime * 0.03) + 0.5).b;
      float caus = smoothstep(0.72, 0.96, 1.0 - abs(c1 - c2) * 1.6);
      under += vec3(1.0, 0.97, 0.88) * caus * 0.08 * smoothstep(0.02, 0.12, dep) * (1.0 - smoothstep(0.25, 0.8, dep)) * (1.0 - murk);
      under *= mix(vec3(0.97), vec3(0.70, 0.74, 0.70), k);
      under = mix(under, vec3(0.40, 0.47, 0.46), k * 0.45);
      vec3 wc = mix(under, vec3(0.66, 0.55, 0.40) * (0.85 + 0.25 * light), murk * 0.8);
      // 空の うつりこみ と 太陽の きらめき
      float cloud = texture2D(tN, wp * 0.006 + vec2(uTime * 0.003, uTime * 0.001)).r;
      float fres = (0.06 + 0.8 * pow(1.0 - nw.z, 2.0) + 0.15 * k) * (0.65 + 0.7 * cloud);
      wc += vec3(0.76, 0.87, 1.0) * clamp(fres, 0.0, 0.42);
      vec3 Hh = normalize(L + vec3(0.0, 0.0, 1.0));
      float nh = max(dot(nw, Hh), 0.0);
      wc += vec3(1.0, 0.98, 0.92) * (pow(nh, 260.0) * 1.8 + pow(nh, 50.0) * 0.12);
      // 流れの すじ
      float streak = smoothstep(0.62, 0.8, texture2D(tN, base * 1.7 - fl * p0 * 0.07).r) * w0
                   + smoothstep(0.62, 0.8, texture2D(tN, base * 1.7 - fl * p1 * 0.07 + 0.5).r) * (1.0 - w0);
      wc += vec3(0.12) * streak * clamp(spd * 0.06, 0.0, 1.0);
      float edge = smoothstep(0.003, 0.012, dep) * (1.0 - smoothstep(0.02, 0.06, dep));
      wc += vec3(0.07) * edge;
      col = mix(col, wc, cover);
    }
  } else if (px.x >= uFrm.x && px.x <= uFrm.z && px.y >= uFrm.y && px.y <= uFrm.w) {
    col = woodColor(px);
  } else {
    vec2 q = px / uPx;
    float n1 = texture2D(tN, q / 300.0).r;
    float n2 = texture2D(tN, px / 256.0).a;
    vec3 soil = mix(vec3(0.55, 0.47, 0.37), vec3(0.64, 0.56, 0.45), n1);
    vec3 grass = mix(vec3(0.42, 0.56, 0.28), vec3(0.52, 0.66, 0.34), n2);
    col = mix(soil, grass, smoothstep(0.55, 0.7, n1)) * (0.9 + 0.2 * n2);
    // わくの かげ
    float dx = max(max(uFrm.x - px.x, px.x - uFrm.z), 0.0);
    float dy = max(max(uFrm.y - px.y, px.y - uFrm.w), 0.0);
    float dd = max(dx, dy);
    col *= 0.78 + 0.22 * smoothstep(0.0, 14.0 * uPx, dd);
  }
  col *= shadeTree(px);
  gl_FragColor = vec4(col, 1.0);
}`;

  function initGL() {
    const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    gl = Q.get('gl1') ? null : glCanvas.getContext('webgl2', opts);
    if (gl) isGL2 = true;
    else {
      gl = glCanvas.getContext('webgl', opts) || glCanvas.getContext('experimental-webgl', opts);
      if (!gl) return false;
      halfExt = gl.getExtension('OES_texture_half_float');
      gl.getExtension('OES_texture_half_float_linear');
      if (!halfExt) return false;
    }
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); }
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return false; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['tT', 'tW', 'tV', 'tN', 'uRes', 'uBox', 'uFrm', 'uGrid', 'uTime', 'uPx']) uni[n] = gl.getUniformLocation(prog, n);
    tex.T = makeDataTex(); tex.W = makeDataTex(); tex.V = makeDataTex();
    tex.N = makeNoiseTex();
    gl.uniform1i(uni.tT, 0); gl.uniform1i(uni.tW, 1); gl.uniform1i(uni.tV, 2); gl.uniform1i(uni.tN, 3);
    return true;
  }

  function makeDataTex() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (isGL2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, NX, NY, 0, gl.RGBA, gl.FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NX, NY, 0, gl.RGBA, halfExt.HALF_FLOAT_OES, null);
    return t;
  }

  // float → half (WebGL1 用)
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  function toHalf(v) {
    f32[0] = v; const x = u32[0];
    const sgn = (x >>> 16) & 0x8000; let e = ((x >>> 23) & 0xff) - 112; const m = x & 0x7fffff;
    if (e <= 0) return sgn; if (e > 30) return sgn | 0x7bff;
    return sgn | (e << 10) | (m >>> 13);
  }
  let halfBuf = null;
  function uploadTex(t, data) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (isGL2) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NY, gl.RGBA, gl.FLOAT, data);
    else {
      if (!halfBuf) halfBuf = new Uint16Array(data.length);
      for (let i = 0; i < data.length; i++) halfBuf[i] = toHalf(data[i]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NY, gl.RGBA, halfExt.HALF_FLOAT_OES, halfBuf);
    }
  }

  // くり返せる ノイズ (R: なめらか, G/B: さざなみ用, A: 砂つぶ)
  function makeNoiseTex() {
    const S = 256, data = new Uint8Array(S * S * 4);
    const lat = (n, seed) => { const a = new Float32Array(n * n); let st = seed; for (let i = 0; i < a.length; i++) { st = (st * 16807) % 2147483647; a[i] = st / 2147483647; } return a; };
    const grids = {};
    function grid(n, seed) { const k = n + ':' + seed; if (!grids[k]) grids[k] = lat(n, seed); return grids[k]; }
    function vn(x, y, n, seed) { // x,y in [0,1)
      const g = grid(n, seed);
      const fx = x * n, fy = y * n; const ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x0 = ((ix % n) + n) % n, y0 = ((iy % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      const a = g[y0 * n + x0], b = g[y0 * n + x1], c = g[y1 * n + x0], d = g[y1 * n + x1];
      return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
    function fb(x, y, n0, oct, seed) {
      let s = 0, a = 0.5, t = 0;
      for (let o = 0; o < oct; o++) { s += vn(x, y, n0 << o, seed + o * 31) * a; t += a; a *= 0.5; }
      return s / t;
    }
    let st = 12345;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, i = (y * S + x) * 4;
      data[i] = Math.max(0, Math.min(255, (fb(u, v, 4, 5, 11) - 0.5) * 1.8 * 255 + 128));
      data[i + 1] = Math.max(0, Math.min(255, (fb(u, v, 16, 3, 101) - 0.5) * 1.9 * 255 + 128));
      data[i + 2] = Math.max(0, Math.min(255, (fb(u, v, 16, 3, 211) - 0.5) * 1.9 * 255 + 128));
      st = (st * 16807) % 2147483647;
      data[i + 3] = (st / 2147483647) * 255;
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return t;
  }

  function resizeGL() {
    if (!gl) return;
    const sc = Math.min(glScale, DPR);
    glCanvas.width = Math.round(VW * sc); glCanvas.height = Math.round(VH * sc);
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
  }

  function renderGL(time) {
    if (!gl) return;
    const sc = glCanvas.width / VW;
    gl.useProgram(prog);
    gl.uniform2f(uni.uRes, glCanvas.width, glCanvas.height);
    gl.uniform4f(uni.uBox, box.x * sc, box.y * sc, (box.x + box.w) * sc, (box.y + box.h) * sc);
    gl.uniform4f(uni.uFrm, frame.x * sc, frame.y * sc, (frame.x + frame.w) * sc, (frame.y + frame.h) * sc);
    gl.uniform2f(uni.uGrid, NX, NY);
    gl.uniform1f(uni.uTime, time);
    gl.uniform1f(uni.uPx, sc);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.T);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex.W);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tex.V);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tex.N);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function uploadSim() {
    if (!gl) return;
    sim.pack(texT, texW, texV);
    uploadTex(tex.T, texT); uploadTex(tex.W, texW); uploadTex(tex.V, texV);
  }

  // =====================================================================
  //  スプライト (小石・枝・葉っぱ・じょうろ) を 前もって 描いておく
  // =====================================================================
  const sprites = { softShadow: null, leaves: [], can: null, canShadow: null };

  function mkCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(w)); c.height = Math.max(2, Math.ceil(h));
    return c;
  }

  function makeSoftShadow() {
    const S = 64, c = mkCanvas(S, S), g = c.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(40,30,20,0.55)'); gr.addColorStop(0.55, 'rgba(40,30,20,0.32)'); gr.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return c;
  }

  const STONE_PAL = [
    ['#8e8a83', '#a7a39b', '#6d6964'], ['#9b8670', '#b39f88', '#76624f'], ['#7f8890', '#99a1a8', '#606870'],
    ['#c4bdb0', '#d9d3c8', '#9b9386'], ['#a08f7d', '#bba996', '#7b6a5a'], ['#77736e', '#918d86', '#55524e']
  ];

  function stoneShape(seed) {
    let s = seed;
    const rn = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const p = [rn() * 6.28, rn() * 6.28, rn() * 6.28, rn() * 6.28];
    const a = [0.05 + rn() * 0.05, 0.03 + rn() * 0.04, 0.015 + rn() * 0.02, 0.01];
    const pts = [];
    for (let k = 0; k < 48; k++) {
      const th = k / 48 * Math.PI * 2;
      const r = 1 + a[0] * Math.sin(2 * th + p[0]) + a[1] * Math.sin(3 * th + p[1]) + a[2] * Math.sin(5 * th + p[2]) + a[3] * Math.sin(7 * th + p[3]);
      pts.push([Math.cos(th) * r, Math.sin(th) * r]);
    }
    return pts;
  }

  function makeStoneSprite(o, wetVer) {
    const rx = o.rx * cs, ry = o.ry * cs, pad = 3;
    const sc = DPR;
    const c = mkCanvas((rx * 2 + pad * 2) * sc, (ry * 2 + pad * 2) * sc), g = c.getContext('2d');
    g.scale(sc, sc); g.translate(rx + pad, ry + pad);
    const pal = STONE_PAL[o.pal];
    const path = () => { g.beginPath(); o.shape.forEach((p, k) => { const x = p[0] * rx, y = p[1] * ry; k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); };
    path();
    g.fillStyle = pal[0]; g.fill();
    g.save(); path(); g.clip();
    let s = o.seed + 7;
    const rn = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    // まだら
    for (let k = 0; k < 14; k++) {
      const x = (rn() * 2 - 1) * rx, y = (rn() * 2 - 1) * ry, r = (0.25 + rn() * 0.5) * Math.min(rx, ry);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const col = rn() < 0.5 ? pal[1] : pal[2];
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.35; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    // つぶつぶ
    const nd = Math.round(rx * ry * 0.5);
    for (let k = 0; k < nd; k++) {
      const x = (rn() * 2 - 1) * rx, y = (rn() * 2 - 1) * ry;
      const v = rn();
      g.fillStyle = v < 0.5 ? 'rgba(30,25,20,0.28)' : v < 0.85 ? 'rgba(255,255,250,0.30)' : 'rgba(120,90,60,0.3)';
      const sz = 0.4 + rn() * 1.1;
      g.fillRect(x, y, sz, sz);
    }
    // 立体のかげ
    const gr = g.createRadialGradient(-rx * 0.35, -ry * 0.45, 0, -rx * 0.1, -ry * 0.1, Math.max(rx, ry) * 1.35);
    gr.addColorStop(0, 'rgba(255,255,255,0.38)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.06)');
    gr.addColorStop(0.7, 'rgba(0,0,0,0.10)');
    gr.addColorStop(1, 'rgba(0,0,0,0.42)');
    g.fillStyle = gr; g.fillRect(-rx - 2, -ry - 2, rx * 2 + 4, ry * 2 + 4);
    if (wetVer) {
      g.fillStyle = 'rgba(40,35,30,0.32)'; g.fillRect(-rx - 2, -ry - 2, rx * 2 + 4, ry * 2 + 4);
      const sp = g.createRadialGradient(-rx * 0.35, -ry * 0.42, 0, -rx * 0.35, -ry * 0.42, Math.min(rx, ry) * 0.45);
      sp.addColorStop(0, 'rgba(255,255,255,0.75)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sp; g.fillRect(-rx, -ry, rx * 2, ry * 2);
    } else {
      const sp = g.createRadialGradient(-rx * 0.38, -ry * 0.45, 0, -rx * 0.38, -ry * 0.45, Math.min(rx, ry) * 0.35);
      sp.addColorStop(0, 'rgba(255,255,255,0.22)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sp; g.fillRect(-rx, -ry, rx * 2, ry * 2);
    }
    g.restore();
    path(); g.lineWidth = 0.8; g.strokeStyle = 'rgba(40,32,25,0.35)'; g.stroke();
    return c;
  }

  // 枝: ローカル座標 (マス) の 折れ線
  function makeStickShape(seed, len) {
    let s = seed;
    const rn = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const main = [];
    const K = 7, bend = (rn() - 0.5) * 0.22 * len, wig = 0.04 * len;
    for (let k = 0; k <= K; k++) {
      const t = k / K, x = (t - 0.5) * len;
      const y = bend * Math.sin(t * Math.PI) + (k > 0 && k < K ? (rn() - 0.5) * wig : 0);
      main.push([x, y]);
    }
    const bi = 2 + Math.floor(rn() * 2);
    const bp = main[bi], side = rn() < 0.5 ? -1 : 1, ang = side * (0.5 + rn() * 0.3), bl = len * (0.22 + rn() * 0.12);
    const br = [[bp[0], bp[1]], [bp[0] + Math.cos(ang) * bl * 0.55, bp[1] + Math.sin(ang) * bl * 0.55], [bp[0] + Math.cos(ang * 0.85) * bl, bp[1] + Math.sin(ang * 0.85) * bl]];
    return { main, br, thick: 2.3 + rn() * 0.6 };
  }

  function strokePoly(g, pts, sc) { g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0] * sc, p[1] * sc) : g.moveTo(p[0] * sc, p[1] * sc)); g.stroke(); }

  function makeStickSprite(o) {
    const sh = o.shape, L = o.len * cs;
    const ext = L * 0.5 + 6 * cs;
    const sc = DPR;
    const c = mkCanvas(ext * 2 * sc, ext * 2 * sc), g = c.getContext('2d');
    g.scale(sc, sc); g.translate(ext, ext);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const T = sh.thick * cs;
    // 本体 (太い方から細く)
    const segs = sh.main.length - 1;
    for (let pass = 0; pass < 3; pass++) {
      for (let k = 0; k < segs; k++) {
        const a = sh.main[k], b = sh.main[k + 1];
        const w = T * (1 - 0.45 * k / segs);
        g.beginPath(); g.moveTo(a[0] * cs, a[1] * cs); g.lineTo(b[0] * cs, b[1] * cs);
        if (pass === 0) { g.strokeStyle = '#4f3722'; g.lineWidth = w; }
        else if (pass === 1) { g.strokeStyle = '#7a5a3a'; g.lineWidth = w * 0.62; g.translate(-w * 0.1, -w * 0.14); }
        else { g.strokeStyle = 'rgba(190,160,120,0.55)'; g.lineWidth = w * 0.22; g.translate(-w * 0.12, -w * 0.2); }
        g.stroke();
        g.setTransform(sc, 0, 0, sc, ext * sc, ext * sc);
      }
    }
    // わき枝
    const bw = T * 0.45;
    g.strokeStyle = '#4f3722'; g.lineWidth = bw; strokePoly(g, sh.br, cs);
    g.strokeStyle = '#7d5d3d'; g.lineWidth = bw * 0.55; g.translate(-bw * 0.1, -bw * 0.15); strokePoly(g, sh.br, cs);
    g.setTransform(sc, 0, 0, sc, ext * sc, ext * sc);
    // 皮の すじ
    let s = o.seed + 3;
    const rn = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    g.lineWidth = 0.7;
    for (let k = 0; k < segs; k++) {
      const a = sh.main[k], b = sh.main[k + 1];
      const w = T * (1 - 0.45 * k / segs);
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      const cnt = Math.round(l * 1.6);
      for (let j = 0; j < cnt; j++) {
        const t = rn(), off = (rn() - 0.5) * w * 0.7;
        const x = (a[0] + dx * t) * cs + nx * off, y = (a[1] + dy * t) * cs + ny * off;
        const ll = (0.3 + rn() * 0.7) * cs;
        g.strokeStyle = rn() < 0.6 ? 'rgba(40,25,12,0.45)' : 'rgba(170,140,105,0.4)';
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx / l * ll, y + dy / l * ll); g.stroke();
      }
    }
    // 切り口
    const a0 = sh.main[0];
    g.fillStyle = '#c9a676'; g.beginPath(); g.ellipse(a0[0] * cs, a0[1] * cs, T * 0.3, T * 0.42, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(90,60,30,0.6)'; g.lineWidth = 0.8; g.stroke();
    // ふし
    const kp = sh.main[Math.floor(segs * 0.6)];
    g.fillStyle = 'rgba(50,32,18,0.6)'; g.beginPath(); g.ellipse(kp[0] * cs, kp[1] * cs, T * 0.22, T * 0.16, 0.3, 0, Math.PI * 2); g.fill();
    return { c, ext };
  }

  function makeStickShadow(o) {
    const sh = o.shape, L = o.len * cs;
    const ext = L * 0.5 + 6 * cs, sc = DPR;
    const c = mkCanvas(ext * 2 * sc, ext * 2 * sc), g = c.getContext('2d');
    const T = sh.thick * cs;
    g.scale(sc, sc);
    // 形は 画面の外に描き、かげだけを 落とす
    g.translate(ext - 4000, ext);
    g.shadowColor = 'rgba(40,30,20,0.5)';
    g.shadowBlur = T * 0.9 * sc;
    g.shadowOffsetX = 4000 * sc;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = '#000';
    g.lineWidth = T * 0.85; strokePoly(g, sh.main, cs);
    g.lineWidth = T * 0.4; strokePoly(g, sh.br, cs);
    return c;
  }

  // 落ち葉 (いちょう / けやき)
  function makeLeafSprite(kind, seed) {
    const Lp = 5.6 * cs, sc = DPR;
    const S = Lp * 2.4;
    const c = mkCanvas(S * sc, S * sc), g = c.getContext('2d');
    g.scale(sc, sc); g.translate(S / 2, S / 2);
    let s = seed;
    const rn = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    if (kind === 0) {
      // いちょう: おうぎ形
      const R = Lp * 0.75;
      g.translate(0, R * 0.45);
      g.beginPath();
      g.moveTo(0, 0);
      const a0 = -Math.PI / 2 - 1.0, a1 = -Math.PI / 2 + 1.0;
      g.lineTo(Math.cos(a0) * R * 0.95, Math.sin(a0) * R * 0.95);
      const K = 16;
      for (let k = 0; k <= K; k++) {
        const t = k / K, a = a0 + (a1 - a0) * t;
        let r = R * (1 + 0.04 * Math.sin(t * 40 + rn()));
        if (Math.abs(t - 0.5) < 0.05) r *= 0.82; // まん中の切れこみ
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      const gr = g.createRadialGradient(0, 0, 0, 0, -R * 0.4, R);
      const hue = rn();
      gr.addColorStop(0, hue < 0.5 ? '#d8a91e' : '#cf9a22');
      gr.addColorStop(1, hue < 0.5 ? '#f4cf3c' : '#eec148');
      g.fillStyle = gr; g.fill();
      g.strokeStyle = 'rgba(150,110,20,0.35)'; g.lineWidth = 0.5;
      for (let k = 0; k < 14; k++) {
        const a = a0 + (a1 - a0) * (k + 0.5) / 14;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95); g.stroke();
      }
      g.strokeStyle = '#a88624'; g.lineWidth = 1.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(R * 0.1, R * 0.3, R * 0.02, R * 0.62); g.stroke();
    } else {
      // けやき: だ円で ぎざぎざ
      const Lh = Lp * 0.55, Wd = Lp * 0.22;
      const cols = [['#b8642a', '#d9873c'], ['#9c5a2c', '#c27a3e'], ['#c98a2e', '#e2aa4a']][Math.floor(rn() * 3)];
      g.beginPath();
      const K = 22;
      for (let k = 0; k <= K; k++) {
        const t = k / K; const x = -Lh + 2 * Lh * t; const w = Wd * Math.sin(Math.PI * Math.pow(t, 0.85)) * (1 + (k % 2 ? 0.08 : -0.04));
        k ? g.lineTo(x, -w) : g.moveTo(x, -w);
      }
      for (let k = K; k >= 0; k--) {
        const t = k / K; const x = -Lh + 2 * Lh * t; const w = Wd * Math.sin(Math.PI * Math.pow(t, 0.85)) * (1 + (k % 2 ? 0.08 : -0.04));
        g.lineTo(x, w);
      }
      g.closePath();
      const gr = g.createLinearGradient(0, -Wd, 0, Wd);
      gr.addColorStop(0, cols[1]); gr.addColorStop(1, cols[0]);
      g.fillStyle = gr; g.fill();
      g.strokeStyle = 'rgba(80,40,15,0.45)'; g.lineWidth = 0.7;
      g.beginPath(); g.moveTo(-Lh - Lp * 0.12, 0); g.lineTo(Lh * 0.95, 0); g.stroke();
      g.lineWidth = 0.45;
      for (let k = 1; k < 8; k++) {
        const x = -Lh + 2 * Lh * k / 8;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + Lh * 0.18, -Wd * 0.8); g.moveTo(x, 0); g.lineTo(x + Lh * 0.18, Wd * 0.8); g.stroke();
      }
    }
    return { c, S };
  }

  // じょうろ: ななめ上から 見た すがた。原点 = はす口、本体は 右。単位 = K/100
  const CAN_BODY = [150, 40];
  function drawCan(g, K, shadowOnly) {
    const s = K / 100;
    g.save();
    g.scale(s, s);
    g.lineJoin = 'round'; g.lineCap = 'round';
    const cL = '#74c88a', c0 = '#3f9f5d', cD = '#276b3f', cDD = '#1b5230', top = '#5cb874';
    const bx = 150, by = 40, brx = 60, bry = 21, bh = 92; // 本体: 上面の中心 (bx, by-bh/2)
    const yt = by - bh / 2, yb = by + bh / 2;
    const spoutPath = () => {
      g.beginPath();
      g.moveTo(100, yb - 34); g.lineTo(13, -9); g.lineTo(9, 8); g.lineTo(100, yb - 8);
      g.closePath();
    };
    const handlePath = () => {
      g.beginPath(); g.moveTo(104, yt - 4); g.quadraticCurveTo(140, yt - 112, 205, yt + 6);
    };
    if (shadowOnly) {
      g.fillStyle = '#000'; g.strokeStyle = '#000';
      spoutPath(); g.fill();
      g.beginPath(); g.ellipse(bx, yb, brx, bry, 0, 0, Math.PI * 2); g.fill();
      g.fillRect(bx - brx, yt, brx * 2, bh);
      g.beginPath(); g.ellipse(bx, yt, brx, bry, 0, 0, Math.PI * 2); g.fill();
      g.lineWidth = 15; handlePath(); g.stroke();
      g.beginPath(); g.ellipse(0, 0, 13, 25, 0.35, 0, Math.PI * 2); g.fill();
      g.restore();
      return;
    }
    // --- 注ぎ口 ---
    spoutPath();
    let gr = g.createLinearGradient(50, -20, 60, 30);
    gr.addColorStop(0, cL); gr.addColorStop(0.45, c0); gr.addColorStop(1, cD);
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(20,60,30,0.55)'; g.lineWidth = 1.2; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(96, yb - 31); g.lineTo(18, -6); g.stroke();
    // --- 本体 (つつ) ---
    gr = g.createLinearGradient(bx - brx, 0, bx + brx, 0);
    gr.addColorStop(0, '#5fb878'); gr.addColorStop(0.18, cL); gr.addColorStop(0.5, c0); gr.addColorStop(0.85, cD); gr.addColorStop(1, cDD);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(bx - brx, yt); g.lineTo(bx - brx, yb);
    g.ellipse(bx, yb, brx, bry, 0, Math.PI, 0, true);
    g.lineTo(bx + brx, yt); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(15,55,25,0.55)'; g.lineWidth = 1.4; g.stroke();
    // 本体の つやの すじ
    gr = g.createLinearGradient(bx - brx * 0.75, 0, bx - brx * 0.35, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(bx - brx * 0.75, yt + 6, brx * 0.4, bh + bry * 0.6);
    // 本体の 帯 (ふくらみ)
    g.strokeStyle = 'rgba(15,55,25,0.30)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(bx, yb - 18, brx, bry, 0, Math.PI * 0.05, Math.PI * 0.95); g.stroke();
    // --- 上面 ---
    g.beginPath(); g.ellipse(bx, yt, brx, bry, 0, 0, Math.PI * 2);
    gr = g.createRadialGradient(bx - 25, yt - 8, 3, bx, yt, brx);
    gr.addColorStop(0, '#8ed6a1'); gr.addColorStop(0.6, top); gr.addColorStop(1, c0);
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(15,55,25,0.6)'; g.lineWidth = 1.4; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2.5;
    g.beginPath(); g.ellipse(bx, yt, brx - 3, bry - 2, 0, Math.PI * 0.9, Math.PI * 1.6); g.stroke();
    // 水を入れる 口 (水が 見える)
    g.beginPath(); g.ellipse(bx + 20, yt + 1, 27, 10, 0, 0, Math.PI * 2); g.fillStyle = cDD; g.fill();
    g.beginPath(); g.ellipse(bx + 20, yt + 2, 22, 7.5, 0, 0, Math.PI * 2);
    gr = g.createLinearGradient(bx, yt - 6, bx + 40, yt + 8);
    gr.addColorStop(0, '#9cc6d4'); gr.addColorStop(1, '#3d6e7c');
    g.fillStyle = gr; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(bx + 12, yt, 7, 2.2, 0, 0, Math.PI * 2); g.fill();
    // --- 取っ手 ---
    g.strokeStyle = 'rgba(10,40,20,0.30)'; g.lineWidth = 17;
    g.save(); g.translate(5, 8); handlePath(); g.stroke(); g.restore();
    g.strokeStyle = cD; g.lineWidth = 15; handlePath(); g.stroke();
    g.strokeStyle = c0; g.lineWidth = 10; handlePath(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.42)'; g.lineWidth = 3;
    g.save(); g.translate(-2, -3); handlePath(); g.stroke(); g.restore();
    // --- はす口 (シャワーの 頭) ---
    g.beginPath(); g.moveTo(22, -12); g.lineTo(2, -24); g.lineTo(-4, 22); g.lineTo(18, 12); g.closePath();
    gr = g.createLinearGradient(0, -20, 10, 20);
    gr.addColorStop(0, cL); gr.addColorStop(1, cD);
    g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(15,55,25,0.5)'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.ellipse(0, 0, 12, 24, 0.3, 0, Math.PI * 2);
    gr = g.createRadialGradient(-4, -6, 1, 0, 0, 24);
    gr.addColorStop(0, '#9ad9aa'); gr.addColorStop(0.7, '#56b06f'); gr.addColorStop(1, cD);
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(15,55,25,0.7)'; g.lineWidth = 1.3; g.stroke();
    g.fillStyle = 'rgba(15,50,25,0.75)';
    for (let r = 0; r < 3; r++) {
      const n = r === 0 ? 1 : r * 6;
      for (let j = 0; j < n; j++) {
        const a = j / n * Math.PI * 2 + r * 0.4;
        const lx = Math.cos(a) * r * 3.6, ly = Math.sin(a) * r * 7.2;
        const x = lx * Math.cos(0.3) - ly * Math.sin(0.3), y = lx * Math.sin(0.3) + ly * Math.cos(0.3);
        g.beginPath(); g.arc(x, y, 1.1, 0, Math.PI * 2); g.fill();
      }
    }
    g.restore();
  }

  function buildSprites() {
    sprites.softShadow = makeSoftShadow();
    for (const o of stones) { o.spr = makeStoneSprite(o, false); o.sprWet = makeStoneSprite(o, true); }
    for (const o of sticks) { o.spr = makeStickSprite(o); o.sh = makeStickShadow(o); }
    sprites.leaves = [];
    for (let k = 0; k < 6; k++) sprites.leaves.push(makeLeafSprite(k % 2, 1000 + k * 77));
    // じょうろ
    const K = canSize(), s = K / 100;
    const W0 = 330 * s, H0 = 330 * s, ox = 70 * s, oy = 190 * s;
    const c = mkCanvas(W0 * DPR, H0 * DPR), g = c.getContext('2d');
    g.scale(DPR, DPR); g.translate(ox, oy);
    drawCan(g, K, false);
    sprites.can = { c, ox, oy, w: W0, h: H0 };
    const c2 = mkCanvas(W0 * DPR, H0 * DPR), g2 = c2.getContext('2d');
    g2.scale(DPR, DPR);
    g2.translate(ox - 4000, oy);
    g2.shadowColor = 'rgba(30,25,15,0.30)'; g2.shadowBlur = 16 * DPR; g2.shadowOffsetX = 4000 * DPR;
    drawCan(g2, K, true);
    sprites.canShadow = { c: c2, ox, oy, w: W0, h: H0 };
  }
  function canSize() { return Math.min(VW, VH) * 0.15; }

  // =====================================================================
  //  もの (小石・枝・葉っぱ)
  // =====================================================================
  const stones = [], sticks = [], leaves = [];
  let obstaclesDirty = true;

  function addStone(gx, gy, size, pal, seed) {
    const o = {
      kind: 'stone', x: gx, y: gy, rx: size * rr(0.95, 1.25), ry: size * rr(0.72, 0.95), rot: rr(0, Math.PI), pal, seed,
      lift: 0, wet: 0, wob: 0, spr: null, sprWet: null
    };
    o.shape = stoneShape(seed);
    stones.push(o);
    return o;
  }
  function addStick(gx, gy, len, ang, seed) {
    const o = { kind: 'stick', x: gx, y: gy, len, ang, angT: ang, seed, lift: 0, wet: 0, wob: 0 };
    o.shape = makeStickShape(seed, len);
    sticks.push(o);
    return o;
  }
  function stickWorld(o, pts) {
    const c = Math.cos(o.ang), s = Math.sin(o.ang);
    return pts.map(p => [o.x + p[0] * c - p[1] * s, o.y + p[0] * s + p[1] * c]);
  }

  function setupObjects() {
    // 小石 (まわりに ちらばる)
    const spots = [[0.12, 0.22, 2.2], [0.3, 0.34, 1.6], [0.7, 0.2, 1.8], [0.9, 0.64, 2.3], [0.36, 0.6, 1.5], [0.76, 0.5, 1.4], [0.09, 0.82, 2.0], [0.55, 0.47, 1.25]];
    spots.forEach((p, k) => addStone(p[0] * NX + rr(-3, 3), p[1] * NY + rr(-3, 3), p[2] * (NX / 200) * 2.1, k % STONE_PAL.length, 5000 + k * 131 + SEED % 97));
    // 木の枝
    addStick(NX * 0.22, NY * 0.7, 34, -0.35, 333);
    addStick(NX * 0.8, NY * 0.3, 30, 1.25, 777);
    addStick(NX * 0.6, NY * 0.62, 26, 0.5, 999);
  }

  function rebuildObstacles() {
    const list = [];
    for (const o of stones) if (o.lift < 0.5) list.push({ type: 'stone', x: o.x, y: o.y, rx: o.rx, ry: o.ry, rot: o.rot, h: Math.min(o.rx, o.ry) * 1.1 + 1 });
    for (const o of sticks) if (o.lift < 0.5) {
      list.push({ type: 'stick', pts: stickWorld(o, o.shape.main), rad: o.shape.thick * 0.55 + 0.35, h: 1.6 });
      list.push({ type: 'stick', pts: stickWorld(o, o.shape.br), rad: o.shape.thick * 0.3 + 0.3, h: 0.9 });
    }
    sim.setObstacles(list);
    obstaclesDirty = false;
  }

  // =====================================================================
  //  じょうろ
  // =====================================================================
  const can = {
    state: 'away', t: 0, gx: 0, gy: 0, slide: 1, tilt: 0, pour: 0, boost: 0, drag: null,
    cycle: 0, home: 0.5, nextLeave: 0, wob: 0
  };
  const T_ARRIVE = 30, T_TILT = 34, T_POUR = 38, T_FULL = 40;
  const Q_BASE = 2.0;

  function canImpact() { return [can.gx, can.gy]; }
  // じょうろの 画面上の 位置と 向き (はす口は 水の落ちる所の 少し上に見える)
  function canGeom(time) {
    const K = canSize(), s = K / 100;
    const ix = toPX(can.gx), iy = toPY(can.gy);
    let rx = ix + (ix - VW / 2) * 0.06 - 4, ry = iy - K * 0.24;
    rx += can.slide * K * 2.2; ry -= can.slide * (VH * 0.45 + K * 2.2);
    const ang = -0.5 * can.tilt + can.wob * 0.05 * Math.sin((time || 0) * 18);
    const c = Math.cos(ang), sn = Math.sin(ang);
    const lx = CAN_BODY[0] * s, ly = CAN_BODY[1] * s;
    const sx = 100 * s, sy = 70 * s;
    return { K, s, rx, ry, ang, bx: rx + lx * c - ly * sn, by: ry + lx * sn + ly * c, spx: rx + sx * c - sy * sn, spy: ry + sx * sn + sy * c };
  }

  function updateCan(dt, gt) {
    can.wob *= Math.pow(0.02, dt);
    can.boost = Math.max(0, can.boost - dt * 0.35);
    if (can.state === 'away') {
      can.slide = 1;
      if (gt >= T_ARRIVE && can.cycle === 0) { can.state = 'arrive'; can.t = 0; can.gx = NX * can.home; can.gy = NY * SRC_Y; Snd.canArrive(); }
      else if (can.cycle > 0 && can.t > 6) { can.state = 'arrive'; can.t = 0; can.home = rr(0.32, 0.68); can.gx = NX * can.home; Snd.canArrive(); }
      can.t += dt;
    } else if (can.state === 'arrive') {
      can.t += dt;
      const dur = can.cycle === 0 ? 4 : 3;
      const e = Math.min(1, can.t / dur);
      can.slide = 1 - (1 - Math.pow(1 - e, 3));
      if (e >= 1) { can.state = 'tilt'; can.t = 0; }
    } else if (can.state === 'tilt') {
      can.t += dt;
      const dur = can.cycle === 0 ? (T_POUR - T_TILT) : 2.5;
      const e = Math.min(1, can.t / dur);
      can.tilt = e * e * (3 - 2 * e);
      can.pour = e > 0.75 ? (e - 0.75) * 0.8 : 0;
      if (e >= 1) { can.state = 'pour'; can.t = 0; }
    } else if (can.state === 'pour') {
      can.t += dt;
      const full = can.cycle === 0 ? (T_FULL - T_POUR) : 1.2;
      let target;
      const bigLen = can.cycle === 0 ? 26 : 12, big = can.cycle === 0 ? 2.2 : 1.8;
      if (can.t < full) target = 0.2 + (big - 0.2) * (can.t / full);
      else if (can.t < full + bigLen) target = big;         // たっぷり
      else {
        target = 1.0 + 0.12 * Math.sin(can.t * 0.35) + 0.08 * Math.sin(can.t * 0.13);
        // ときどき ざぶっと 多めに (わき道の 川にも 水が 行く)
        const ph = (can.t - full - bigLen) % 26;
        if (ph > 18) target += 0.7 * Math.sin(Math.PI * (ph - 18) / 8);
      }
      can.pour += (target - can.pour) * Math.min(1, dt * 1.5);
      can.tilt = 1;
      // ゆっくり 横に ゆれる (川すじが 少しずつ 変わる)
      if (!can.drag) {
        const want = NX * (can.home + 0.07 * Math.sin(can.t * 0.06));
        can.gx += (want - can.gx) * Math.min(1, dt * 0.3);
      }
      // 長く そそいだら 水を くみに 行く
      if (can.t > 110 && !can.drag) { can.state = 'leave'; can.t = 0; }
    } else if (can.state === 'leave') {
      can.t += dt;
      const e = Math.min(1, can.t / 3);
      can.tilt = 1 - e;
      can.pour = Math.max(0, can.pour - dt * 1.2);
      can.slide = e > 0.4 ? Math.pow((e - 0.4) / 0.6, 2) : 0;
      if (e >= 1) { can.state = 'away'; can.t = 0; can.cycle++; can.pour = 0; }
    }
  }

  function canPourAmount() { return can.pour + can.boost * 0.9; }

  // =====================================================================
  //  つぶ・しぶき・波紋
  // =====================================================================
  const grains = [];   // 指から落ちる 砂つぶ
  const drops = [];    // じょうろの 水
  const rings = [];    // 波紋
  const puffs = [];    // 砂けむり

  function spawnGrains(px, py, n) {
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * cs * 3.2;
      grains.push({ x: px + Math.cos(a) * r, y: py + Math.sin(a) * r, z: rr(0.6, 1), vz: 0, life: 0, c: Math.floor(rnd() * 3) });
    }
  }

  function depthAtPx(px, py) { return sim.sample(sim.d, toGX(px) - 0.5, toGY(py) - 0.5); }

  function addRing(px, py, size, alpha) { rings.push({ x: px, y: py, r: size * 0.2, R: size, life: 0, a: alpha || 0.5 }); }

  // =====================================================================
  //  落ち葉
  // =====================================================================
  let nextLeaf = 6;
  function spawnLeaf() {
    const gx = rr(0.04, 0.48) * NX, gy = rr(0.06, 0.55) * NY;
    leaves.push({ x: gx, y: gy, z: 1, rot: rr(0, 6.28), vr: rr(-1.2, 1.2), spr: Math.floor(rnd() * 6), state: 'fall', t: 0, sway: rr(0, 6.28), a: 1, bh: 0, fade: 0, wet: 0, scale: rr(0.85, 1.15) });
  }
  function updateLeaves(dt) {
    nextLeaf -= dt;
    // じょうろが来る あいだは 葉っぱを 落とさない (目立つものは 一度に ひとつ)
    const busy = can.state === 'arrive' || can.state === 'tilt' || (can.state === 'pour' && can.t < 20);
    if (nextLeaf <= 0 && !busy) { spawnLeaf(); nextLeaf = rr(9, 15); }
    let resting = 0;
    for (const L of leaves) if (L.state !== 'fall') resting++;
    for (let k = leaves.length - 1; k >= 0; k--) {
      const L = leaves[k];
      L.t += dt;
      if (L.state === 'fall') {
        L.z -= dt / 5.5;
        L.x += Math.sin(L.t * 1.6 + L.sway) * dt * 2.2 + dt * 0.8;
        L.y += Math.cos(L.t * 1.1 + L.sway) * dt * 0.8 + dt * 0.5;
        L.rot += L.vr * dt * (1 + Math.sin(L.t * 2));
        if (L.z <= 0) {
          L.z = 0;
          const i = sim.idx(L.x, L.y);
          L.bh = sim.b[i];
          if (sim.d[i] > 0.03) { L.state = 'float'; addRing(toPX(L.x), toPY(L.y), cs * 5, 0.35); Snd.drip(0.25); }
          else L.state = 'rest';
        }
      } else {
        const i = sim.idx(L.x, L.y);
        const dep = sim.sample(sim.d, L.x - 0.5, L.y - 0.5);
        if (L.state === 'rest') {
          if (dep > 0.05) L.state = 'float';
          // 砂に うもれる
          if (sim.b[i] - L.bh > 0.7) L.fade = Math.max(L.fade, 0.01);
          if (sim.b[i] < L.bh) L.bh = sim.b[i];
        }
        if (L.state === 'float') {
          L.wet = 1;
          const u = sim.sample(sim.u, L.x - 0.5, L.y - 0.5), v = sim.sample(sim.v, L.x - 0.5, L.y - 0.5);
          const sp = 60 * 0.55;
          let nx = L.x + u * sp * dt + Math.sin(L.t * 0.9 + L.sway) * dt * 0.25;
          let ny = L.y + v * sp * dt + Math.cos(L.t * 0.7 + L.sway) * dt * 0.25;
          nx = Math.max(1, Math.min(NX - 1, nx)); ny = Math.max(1, Math.min(NY - 1, ny));
          const j = sim.idx(nx, ny);
          if (sim.r[j] > 0) { nx = L.x; ny = L.y; }
          L.x = nx; L.y = ny;
          L.rot += (u * 3 - v * 2) * dt + Math.sin(L.t * 0.5 + L.sway) * dt * 0.2;
          if (dep < 0.012) { L.state = 'rest'; L.bh = sim.b[i]; }
        } else {
          L.wet = Math.max(0, L.wet - dt / 90);
        }
        if (L.fade > 0) { L.fade += dt / 4; if (L.fade >= 1) { leaves.splice(k, 1); continue; } }
        if (resting > 22 && L.fade === 0 && L.state === 'rest' && k < 3) L.fade = 0.01;
      }
    }
  }

  // =====================================================================
  //  入力 (タップ と ドラッグ だけ)
  // =====================================================================
  const pointers = new Map();
  let lastInput = 0;

  function hitObject(px, py) {
    const gx = toGX(px), gy = toGY(py);
    const pad = Math.max(2.5, 26 / cs); // 指は 大きめに
    let best = null, bd = 1e9;
    for (const o of stones) {
      const d = Math.hypot(gx - o.x, gy - o.y) - Math.max(o.rx, o.ry);
      if (d < pad && d < bd) { bd = d; best = o; }
    }
    for (const o of sticks) {
      const pts = stickWorld(o, o.shape.main);
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey || 1;
        let t = ((gx - a[0]) * ex + (gy - a[1]) * ey) / l2; t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(gx - a[0] - ex * t, gy - a[1] - ey * t) - o.shape.thick * 0.5;
        if (d < pad * 0.8 && d < bd) { bd = d; best = o; }
      }
    }
    return best;
  }

  function hitCan(px, py) {
    if (can.state === 'away' || can.slide > 0.5) return false;
    const G = canGeom(gameTime);
    if (Math.hypot(px - G.rx, py - G.ry) < G.K * 0.5) return true;
    if (Math.hypot(px - G.bx, py - G.by) < G.K * 0.85) return true;
    for (let t = 0; t <= 1; t += 0.1) {
      if (Math.hypot(px - (G.rx + (G.spx - G.rx) * t), py - (G.ry + (G.spy - G.ry) * t)) < G.K * 0.3) return true;
    }
    return false;
  }

  function onDown(e) {
    e.preventDefault();
    Snd.unlock();
    lastInput = gameTime;
    const px = e.clientX, py = e.clientY;
    const p = { id: e.pointerId, x: px, y: py, sx: px, sy: py, lx: px, ly: py, t0: performance.now(), mode: null, obj: null, moved: 0, acc: 0 };
    if (hitCan(px, py)) {
      p.mode = 'can'; can.drag = p; p.gx0 = can.gx;
    } else {
      const o = hitObject(px, py);
      if (o && !o.held) {
        p.mode = 'obj'; p.obj = o; o.held = true; o.lift = 0.01;
        p.ox = o.x - toGX(px); p.oy = o.y - toGY(py);
        obstaclesDirty = true;
        if (o.kind === 'stone') Snd.stone(0.7); else Snd.stick(0.7);
      } else if (px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h) {
        p.mode = 'sand';
        sim.addSand(toGX(px), toGY(py), 3.0, 2.0);
        spawnGrains(px, py, 16);
        if (depthAtPx(px, py) > 0.03) { addRing(px, py, cs * 7, 0.4); Snd.drip(0.4); }
        Snd.sandTap(1);
      } else {
        p.mode = 'none';
      }
    }
    pointers.set(e.pointerId, p);
    try { fxCanvas.setPointerCapture(e.pointerId); } catch (_) { }
  }
  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    lastInput = gameTime;
    const px = e.clientX, py = e.clientY;
    p.moved += Math.hypot(px - p.x, py - p.y);
    p.x = px; p.y = py;
    if (p.mode === 'obj') {
      const o = p.obj;
      const nx = Math.max(2, Math.min(NX - 2, toGX(px) + p.ox)), ny = Math.max(2, Math.min(NY - 2, toGY(py) + p.oy));
      if (o.kind === 'stick') {
        // 動かした向きに 少しずつ 向く
        const dx = nx - o.x, dy = ny - o.y, dl = Math.hypot(dx, dy);
        if (dl > 0.2 && p.moved > 30) {
          let a = Math.atan2(dy, dx);
          let cur = o.ang;
          // 枝は 両はしが 同じなので 近いほうへ
          let diff = a - cur; while (diff > Math.PI / 2) diff -= Math.PI; while (diff < -Math.PI / 2) diff += Math.PI;
          o.ang += diff * Math.min(1, dl * 0.04);
        }
      }
      o.x = nx; o.y = ny;
    } else if (p.mode === 'can') {
      can.gx = Math.max(NX * 0.12, Math.min(NX * 0.88, p.gx0 + (px - p.sx) / cs));
      can.home = can.gx / NX;
    }
  }
  function onUp(e) {
    const p = pointers.get(e.pointerId);
    Snd.unlock();
    if (!p) return;
    e.preventDefault();
    pointers.delete(e.pointerId);
    const quick = performance.now() - p.t0 < 350 && p.moved < 18;
    if (p.mode === 'obj') {
      const o = p.obj;
      o.held = false;
      if (quick) {
        if (o.kind === 'stick') { o.angT = o.ang + Math.PI / 4; Snd.stick(0.6); }
        else { o.wob = 1; Snd.stone(0.5); }
      }
      // 置いた: 水なら 波紋、砂なら すなけむり
      const px = toPX(o.x), py = toPY(o.y);
      if (depthAtPx(px, py) > 0.03) { addRing(px, py, cs * (o.kind === 'stone' ? 9 : 12), 0.5); Snd.plop(o.kind === 'stone' ? 1 : 0.6); o.wet = 1; }
      else if (!quick) { puffs.push({ x: px, y: py, life: 0, r: cs * 5 }); Snd.stoneDrop(o.kind === 'stone' ? 1 : 0.6); }
      obstaclesDirty = true;
    } else if (p.mode === 'can') {
      if (quick) { can.boost = 1; can.wob = 1; Snd.gush(); }
      can.drag = null;
    }
  }

  fxCanvas.addEventListener('pointerdown', onDown, { passive: false });
  fxCanvas.addEventListener('pointermove', onMove, { passive: false });
  fxCanvas.addEventListener('pointerup', onUp, { passive: false });
  fxCanvas.addEventListener('pointercancel', onUp, { passive: false });
  // iOS: 音を確実に 開けるため touchend でも
  window.addEventListener('touchend', () => Snd.unlock(), { passive: true });
  window.addEventListener('touchstart', (e) => { Snd.unlock(); if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // 押している間: 砂を 盛り続ける / 動かした線に 土手
  function updatePointers(dt) {
    let sandRate = 0;
    for (const p of pointers.values()) {
      if (p.mode !== 'sand') continue;
      const gx = toGX(p.x), gy = toGY(p.y);
      if (gx < 0.5 || gy < 0.5 || gx > NX - 0.5 || gy > NY - 0.5) { p.lx = p.x; p.ly = p.y; continue; }
      const dist = Math.hypot(p.x - p.lx, p.y - p.ly) / cs;
      if (dist > 0.6) {
        const n = Math.ceil(dist / 0.7);
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          const qx = p.lx + (p.x - p.lx) * t, qy = p.ly + (p.y - p.ly) * t;
          sim.addSand(toGX(qx), toGY(qy), 2.6, 0.42 * (dist / n) / 0.7);
        }
        spawnGrains(p.x, p.y, Math.min(10, 2 + Math.round(dist)));
        sandRate += Math.min(1, dist * 0.25);
        p.lx = p.x; p.ly = p.y;
      } else {
        // じっと 押すと 山が 育って 崩れる
        const held = (performance.now() - p.t0) / 1000;
        if (held > 0.25) {
          sim.addSand(gx, gy, 3.2, 5.0 * dt);
          p.acc += dt * 30;
          if (p.acc > 1) { spawnGrains(p.x, p.y, Math.floor(p.acc)); p.acc -= Math.floor(p.acc); }
          sandRate += 0.6;
        }
      }
    }
    Snd.setSand(Math.min(1, sandRate));
  }

  // =====================================================================
  //  音 (WebAudio: さいしょの タップで 鳴りはじめる)
  // =====================================================================
  const Snd = (function () {
    let ctx = null, master = null, noise = null;
    let pourG = null, streamG = null, sandG = null, streamF = null, splashG = null;
    let lastBlip = 0;
    function unlock() {
      try {
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) { }
          ctx = new AC();
          master = ctx.createGain(); master.gain.value = 0.55;
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -18; comp.ratio.value = 3;
          master.connect(comp); comp.connect(ctx.destination);
          const len = ctx.sampleRate * 2;
          noise = ctx.createBuffer(1, len, ctx.sampleRate);
          const ch = noise.getChannelData(0);
          let b0 = 0, b1 = 0, b2 = 0;
          for (let i = 0; i < len; i++) {
            const w = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056;
            ch[i] = (b0 + b1 + b2 + w * 0.05) * 2.2; // ややピンク
          }
          // 無音で 開ける
          const sb = ctx.createBuffer(1, 1, 22050); const s0 = ctx.createBufferSource(); s0.buffer = sb; s0.connect(ctx.destination); s0.start(0);
          // 流れる水の音 (つづく)
          pourG = loopNoise([['bandpass', 1600, 0.5], ['lowpass', 6500, 0.7]], 0);
          splashG = loopNoise([['highpass', 2600, 0.7]], 0);
          const st = loopNoise([['lowpass', 700, 0.8], ['peaking', 380, 2.5, 6]], 0, true);
          streamG = st.g; streamF = st.f;
          sandG = loopNoise([['bandpass', 4200, 0.9], ['highshelf', 6000, 0.7, -6]], 0);
        }
        if (ctx.state !== 'running') ctx.resume();
      } catch (_) { }
    }
    function loopNoise(filters, gain, retF) {
      const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
      src.playbackRate.value = 0.9 + Math.random() * 0.2;
      let node = src, first = null;
      for (const f of filters) {
        const bq = ctx.createBiquadFilter(); bq.type = f[0]; bq.frequency.value = f[1]; bq.Q.value = f[2]; if (f[3] !== undefined) bq.gain.value = f[3];
        node.connect(bq); node = bq; if (!first) first = bq;
      }
      const g = ctx.createGain(); g.gain.value = gain; node.connect(g); g.connect(master);
      src.start(0, Math.random() * 1.5);
      return retF ? { g, f: first } : g;
    }
    function burst(type, freq, q, dur, peak, delay) {
      if (!ctx) return;
      const t = ctx.currentTime + (delay || 0);
      const src = ctx.createBufferSource(); src.buffer = noise;
      const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = freq; bq.Q.value = q;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      src.connect(bq); bq.connect(g); g.connect(master);
      src.start(t, Math.random() * 1.5, dur + 0.05);
    }
    function tone(f0, f1, dur, peak, delay, type) {
      if (!ctx) return;
      const t = ctx.currentTime + (delay || 0);
      const o = ctx.createOscillator(); o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.9);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    }
    const set = (g, v, tc) => { if (ctx && g) g.gain.setTargetAtTime(v, ctx.currentTime, tc || 0.12); };
    return {
      unlock,
      sandTap(k) { for (let i = 0; i < 4; i++) burst('bandpass', 3000 + Math.random() * 2500, 1.2, 0.06 + Math.random() * 0.08, 0.10 * k, i * 0.025 + Math.random() * 0.02); burst('lowpass', 900, 0.7, 0.12, 0.06 * k); },
      setSand(v) { if (!ctx) return; set(sandG, v * 0.11 * (0.7 + Math.random() * 0.6), 0.04); },
      stone(k) { burst('bandpass', 2200, 6, 0.05, 0.16 * k); tone(1300, 1150, 0.06, 0.05 * k); },
      stoneDrop(k) { burst('lowpass', 700, 0.8, 0.16, 0.16 * k); burst('bandpass', 3800, 1, 0.12, 0.05 * k, 0.02); },
      stick(k) { for (let i = 0; i < 3; i++) burst('bandpass', 1800 + Math.random() * 1600, 3, 0.03, 0.12 * k, i * 0.035); },
      plop(k) { tone(260, 760, 0.12, 0.13 * k); burst('lowpass', 1400, 0.7, 0.22, 0.10 * k, 0.01); },
      drip(k) { tone(700 + Math.random() * 500, 1500 + Math.random() * 500, 0.07, 0.05 * k); },
      canArrive() { burst('lowpass', 500, 0.8, 0.5, 0.10); tone(300, 620, 0.1, 0.05, 0.18); tone(380, 760, 0.1, 0.04, 0.33); },
      gush() { burst('bandpass', 1200, 0.5, 0.9, 0.16); },
      update(pour, flow, dt) {
        if (!ctx) return;
        set(pourG, Math.min(0.20, pour * 0.11), 0.25);
        set(splashG, Math.min(0.06, pour * 0.03), 0.25);
        set(streamG, Math.min(0.13, flow * 0.0008), 0.6);
        if (streamF) streamF.frequency.setTargetAtTime(550 + 300 * Math.sin(ctx.currentTime * 0.7), ctx.currentTime, 0.3);
        // ぽこぽこ (流れが あるときだけ)
        lastBlip -= dt;
        if (flow > 20 && lastBlip <= 0) { tone(500 + Math.random() * 600, 900 + Math.random() * 900, 0.05, 0.015 + Math.random() * 0.01); lastBlip = 0.15 + Math.random() * 0.5; }
      }
    };
  })();

  // =====================================================================
  //  2D 描画
  // =====================================================================
  function drawFx(time) {
    const g = fx;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, VW, VH);
    // ---- 落ち葉 (地面にあるもの) ----
    for (const L of leaves) if (L.state !== 'fall') drawLeaf(g, L, time);
    // ---- かげ ----
    for (const o of stones) drawStoneShadow(g, o);
    for (const o of sticks) drawStickShadow(g, o);
    // ---- 小石・枝 (持っているものは 最後) ----
    for (const o of sticks) if (!o.held) drawStick(g, o);
    for (const o of stones) if (!o.held) drawStone(g, o, time);
    // ---- 砂けむり ----
    for (const p of puffs) {
      const e = p.life / 0.6;
      g.globalAlpha = 0.35 * (1 - e);
      g.fillStyle = '#d9c9a8';
      g.beginPath(); g.ellipse(p.x, p.y, p.r * (0.6 + e), p.r * (0.45 + e * 0.8), 0, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // ---- 波紋 ----
    g.lineWidth = 1.4;
    for (const r of rings) {
      const e = r.life / 1.4;
      const rad = r.r + (r.R - r.r) * Math.sqrt(e);
      g.strokeStyle = `rgba(255,255,255,${(r.a * (1 - e)).toFixed(3)})`;
      g.beginPath(); g.ellipse(r.x, r.y, rad, rad * 0.92, 0, 0, Math.PI * 2); g.stroke();
      if (rad > 8) { g.strokeStyle = `rgba(60,70,70,${(r.a * 0.4 * (1 - e)).toFixed(3)})`; g.beginPath(); g.ellipse(r.x + 1, r.y + 1.5, rad * 0.86, rad * 0.8, 0, 0, Math.PI * 2); g.stroke(); }
    }
    // ---- 砂つぶ ----
    const gc = ['#d8c7a2', '#bfa984', '#e8dcc2'];
    for (const q of grains) {
      const sh = q.z * cs * 2.2;
      g.fillStyle = 'rgba(60,45,30,0.25)';
      g.fillRect(q.x + sh * 0.5, q.y + sh * 0.7, 1.6, 1.6);
      g.fillStyle = gc[q.c];
      const s = 1.4 + q.z * 1.6;
      g.fillRect(q.x - s / 2 - sh * 0.15, q.y - s / 2 - sh * 0.2, s, s);
    }
    // ---- 持っているもの ----
    for (const o of sticks) if (o.held) drawStick(g, o);
    for (const o of stones) if (o.held) drawStone(g, o, time);
    // ---- 落ちてくる葉 ----
    for (const L of leaves) if (L.state === 'fall') drawLeaf(g, L, time);
    // ---- じょうろ ----
    drawCanAll(g, time);
  }

  function drawLeaf(g, L, time) {
    const spr = sprites.leaves[L.spr]; if (!spr) return;
    const px = toPX(L.x), py = toPY(L.y);
    const z = L.z;
    const sc = L.scale * (1 + z * 0.9);
    const lift = z * cs * 22;
    const alpha = (1 - L.fade);
    // かげ
    g.globalAlpha = alpha * (L.state === 'fall' ? 0.25 * (1 - z * 0.6) : (L.state === 'float' ? 0.22 : 0.18));
    const shOff = L.state === 'float' ? cs * 0.7 : lift * 0.5 + cs * 0.25;
    g.save(); g.translate(px + shOff * 0.6, py + shOff * 0.8); g.rotate(L.rot); g.scale(sc, sc * 0.95);
    g.drawImage(sprites.softShadow, -spr.S * 0.28, -spr.S * 0.2, spr.S * 0.56, spr.S * 0.4);
    g.restore();
    // 葉
    g.globalAlpha = alpha;
    const bob = L.state === 'float' ? Math.sin(time * 2.2 + L.sway) * 0.04 : 0;
    g.save(); g.translate(px - lift * 0.15, py - lift * 0.35); g.rotate(L.rot); g.scale(sc * (1 + bob), sc * (1 - bob) * (L.state === 'fall' ? (0.6 + 0.4 * Math.abs(Math.sin(L.t * 2.3 + L.sway))) : 1));
    g.drawImage(spr.c, -spr.S / 2, -spr.S / 2, spr.S, spr.S);
    if (L.wet > 0.05) { g.globalAlpha = alpha * 0.28 * L.wet; g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#3a2a18'; g.fillRect(-spr.S / 2, -spr.S / 2, spr.S, spr.S); g.globalCompositeOperation = 'source-over'; }
    g.restore();
    g.globalAlpha = 1;
  }

  function drawStoneShadow(g, o) {
    const px = toPX(o.x), py = toPY(o.y);
    const lift = o.lift;
    const off = cs * (0.7 + lift * 3.5);
    const rx = o.rx * cs * (1.25 + lift * 0.25), ry = o.ry * cs * (1.25 + lift * 0.25);
    g.save();
    g.globalAlpha = 0.85 - lift * 0.35;
    g.translate(px + off * 0.75, py + off);
    g.rotate(o.rot);
    g.drawImage(sprites.softShadow, -rx, -ry, rx * 2, ry * 2);
    g.restore();
  }
  function drawStone(g, o, time) {
    const px = toPX(o.x), py = toPY(o.y);
    const lift = o.lift;
    const sc = 1 + lift * 0.1;
    const wobA = o.wob * 0.15 * Math.sin(time * 30);
    const w = o.spr.width / DPR, h = o.spr.height / DPR;
    g.save();
    g.translate(px - lift * cs * 0.6, py - lift * cs * 1.0);
    g.rotate(o.rot + wobA);
    g.scale(sc, sc);
    g.drawImage(o.spr, -w / 2, -h / 2, w, h);
    if (o.wet > 0.02) { g.globalAlpha = Math.min(1, o.wet); g.drawImage(o.sprWet, -w / 2, -h / 2, w, h); g.globalAlpha = 1; }
    g.restore();
  }
  function drawStickShadow(g, o) {
    const px = toPX(o.x), py = toPY(o.y);
    const lift = o.lift;
    const off = cs * (0.5 + lift * 3.5);
    const ext = o.spr.ext;
    g.save();
    g.globalAlpha = 0.9 - lift * 0.35;
    g.translate(px + off * 0.75, py + off);
    g.rotate(o.ang);
    g.drawImage(o.sh, -ext, -ext, ext * 2, ext * 2);
    g.restore();
  }
  function drawStick(g, o) {
    const px = toPX(o.x), py = toPY(o.y);
    const lift = o.lift;
    const ext = o.spr.ext;
    const sc = 1 + lift * 0.06;
    g.save();
    g.translate(px - lift * cs * 0.6, py - lift * cs * 1.0);
    g.rotate(o.ang + o.wob * 0.1 * Math.sin(performance.now() * 0.03));
    g.scale(sc, sc);
    g.drawImage(o.spr.c, -ext, -ext, ext * 2, ext * 2);
    if (o.wet > 0.02) {
      g.globalAlpha = 0.35 * Math.min(1, o.wet);
      g.globalCompositeOperation = 'multiply';
      g.drawImage(o.spr.c, -ext, -ext, ext * 2, ext * 2);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
    g.restore();
  }

  function drawCanAll(g, time) {
    if (can.state === 'away') return;
    const G = canGeom(time);
    const K = G.K, rx = G.rx, ry = G.ry, ang = G.ang;
    const pour = canPourAmount();
    // かげ (砂の上: 高い所にあるので 右下に 大きく ずれる)
    const sh = sprites.canShadow;
    g.save();
    g.globalAlpha = 0.85 * (1 - can.slide);
    g.translate(rx + K * 0.45, ry + K * 0.7);
    g.rotate(ang); g.scale(0.94, 0.94);
    g.drawImage(sh.c, -sh.ox, -sh.oy, sh.w, sh.h);
    g.restore();
    // 落ちる水
    if (pour > 0.02) {
      const ix = toPX(can.gx), iy = toPY(can.gy);
      const spread = cs * (3 + 2.5 * Math.min(1.6, pour));
      const grd = g.createLinearGradient(rx, ry, ix, iy + spread * 0.5);
      grd.addColorStop(0, `rgba(240,248,255,${(0.16 + 0.12 * Math.min(1, pour)).toFixed(3)})`);
      grd.addColorStop(1, 'rgba(240,248,255,0.02)');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(rx - K * 0.06, ry - K * 0.2); g.lineTo(rx + K * 0.1, ry + K * 0.18);
      g.lineTo(ix + spread, iy + spread * 0.3); g.lineTo(ix - spread, iy + spread * 0.3); g.closePath(); g.fill();
      g.lineCap = 'round';
      for (const d of drops) {
        const e = d.t;
        const x0 = rx + d.ox, y0 = ry + d.oy, x1 = ix + d.tx, y1 = iy + d.ty;
        const e2 = Math.max(0, e - 0.14);
        g.strokeStyle = `rgba(252,254,255,${(0.6 * d.a).toFixed(3)})`;
        g.lineWidth = 1.0 + (1 - e) * 1.3;
        g.beginPath(); g.moveTo(x0 + (x1 - x0) * e2, y0 + (y1 - y0) * e2); g.lineTo(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e); g.stroke();
      }
    }
    // じょうろ本体
    const sp = sprites.can;
    g.save();
    g.translate(rx, ry);
    g.rotate(ang);
    g.drawImage(sp.c, -sp.ox, -sp.oy, sp.w, sp.h);
    g.restore();
  }

  function updateFx(dt) {
    for (let k = grains.length - 1; k >= 0; k--) {
      const q = grains[k];
      q.vz += dt * 6; q.z -= q.vz * dt; q.life += dt;
      if (q.z <= 0) { grains.splice(k, 1); }
    }
    for (let k = rings.length - 1; k >= 0; k--) { rings[k].life += dt; if (rings[k].life > 1.4) rings.splice(k, 1); }
    for (let k = puffs.length - 1; k >= 0; k--) { puffs[k].life += dt; if (puffs[k].life > 0.6) puffs.splice(k, 1); }
    // じょうろの しずく
    const pour = canPourAmount();
    const K = canSize();
    if (can.state !== 'away' && pour > 0.02) {
      let n = pour * 90 * dt;
      while (n > 0) {
        if (rnd() < n) {
          const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
          const a2 = rnd() * Math.PI * 2, r2 = Math.sqrt(rnd()) * cs * (3 + 2 * Math.min(1.6, pour));
          drops.push({ t: 0, ox: Math.cos(a) * r * K * 0.09, oy: Math.sin(a) * r * K * 0.2, tx: Math.cos(a2) * r2, ty: Math.sin(a2) * r2 * 0.8, a: rr(0.5, 1), v: rr(2.4, 3.2) });
        }
        n -= 1;
      }
    }
    for (let k = drops.length - 1; k >= 0; k--) {
      const d = drops[k];
      d.t += dt * d.v;
      if (d.t >= 1) {
        drops.splice(k, 1);
        if (rnd() < 0.06) addRing(toPX(can.gx) + d.tx, toPY(can.gy) + d.ty, cs * rr(1.5, 3.5), 0.22);
      }
    }
    if (drops.length > 300) drops.splice(0, drops.length - 300);
    // もちあげ / ぬれ / ゆれ
    for (const o of stones.concat(sticks)) {
      const target = o.held ? 1 : 0;
      o.lift += (target - o.lift) * Math.min(1, dt * 14);
      if (!o.held && o.lift < 0.02) o.lift = 0;
      o.wob *= Math.pow(0.01, dt);
      if (o.kind === 'stick' && Math.abs(o.angT - o.ang) > 0.001 && !o.held) {
        o.ang += (o.angT - o.ang) * Math.min(1, dt * 8);
        if (Math.abs(o.angT - o.ang) < 0.01) { o.ang = o.angT; obstaclesDirty = true; }
      } else if (o.kind === 'stick' && o.held) o.angT = o.ang;
      if (!o.held) {
        const dep = sim.sample(sim.d, o.x - 0.5, o.y - 0.5);
        // まわりの 水
        let wetHere = dep > 0.03;
        if (!wetHere && o.kind === 'stone') {
          const R = Math.max(o.rx, o.ry) + 1;
          wetHere = sim.sample(sim.d, o.x - R - 0.5, o.y - 0.5) > 0.03 || sim.sample(sim.d, o.x + R - 0.5, o.y - 0.5) > 0.03 || sim.sample(sim.d, o.x - 0.5, o.y - R - 0.5) > 0.03 || sim.sample(sim.d, o.x - 0.5, o.y + R - 0.5) > 0.03;
        }
        if (wetHere) o.wet = Math.min(1, o.wet + dt * 2);
        else o.wet = Math.max(0, o.wet - dt / 60);
      }
    }
  }

  // =====================================================================
  //  水を そそぐ (シミュレーションの 1ステップごと)
  // =====================================================================
  function applySources() {
    const pour = canPourAmount();
    if (pour > 0.01 && can.state !== 'away') {
      sim.addWater(can.gx, can.gy, 4.5, Q_BASE * pour);
      sim.splashErode(can.gx, can.gy, 3.6, 0.012 * pour);
    }
  }

  // =====================================================================
  //  メインループ
  // =====================================================================
  let gameTime = 0, simAcc = 0, lastNow = 0, flowLevel = 0, statT = 0;
  let frameAvg = 16, slowCount = 0;
  const SPS = 60;

  function update(dt) {
    gameTime += dt;
    updateCan(dt, gameTime);
    updatePointers(dt);
    updateLeaves(dt);
    updateFx(dt);
    if (obstaclesDirty) rebuildObstacles();
    simAcc += dt * SPS;
    let n = 0;
    while (simAcc >= 1 && n < 3) { applySources(); sim.step(); simAcc -= 1; n++; }
    if (simAcc > 2) simAcc = 0;
    statT -= dt;
    if (statT <= 0) { flowLevel = sim.stats().flow; statT = 0.5; }
    return n;
  }

  function frameLoop(now) {
    requestAnimationFrame(frameLoop);
    if (!lastNow) lastNow = now;
    let dt = (now - lastNow) / 1000; lastNow = now;
    if (dt > 0.1) dt = 0.1;
    const steps = update(dt);
    if (steps > 0 || !uploaded) { uploadSim(); uploaded = true; }
    renderGL(gameTime);
    drawFx(gameTime);
    Snd.update(canPourAmount(), flowLevel, dt);
    // 重いときは 描画解像度を 下げる
    frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05;
    if (frameAvg > 24 && glScale > 1.0) { slowCount++; if (slowCount > 90) { glScale = Math.max(1.0, glScale - 0.25); resizeGL(); slowCount = 0; frameAvg = 16; } }
    else slowCount = 0;
  }
  let uploaded = false;

  // =====================================================================
  //  はじめる
  // =====================================================================
  setupObjects();
  if (!initGL()) {
    gl = null;
    document.body.style.background = '#d9c9a8';
  }
  layout();
  window.addEventListener('resize', () => { layout(); uploadSim(); });
  rebuildObstacles();
  // テスト用の 早送り
  if (SKIP > 0) {
    const dt = 1 / 60;
    for (let t = 0; t < SKIP; t += dt) update(dt);
    nextLeaf = Math.min(nextLeaf, 2);
  }
  uploadSim();
  requestAnimationFrame(frameLoop);

  // テスト用
  window.__game = { sim, can, stones, sticks, leaves, get time() { return gameTime; }, box, toPX, toPY, update, uploadSim, drawFx, renderGL };
})();
