// かんらんしゃ の こうえん — a tap-to-play park sandbox for a 5-year-old.
// Scene geometry comes from scene.glb (built by gen_scene.py in Angelo/Blender);
// this file only lights it, animates the named nodes and adds sound.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------------ utils
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const easeOutSine = (t) => Math.sin((t * Math.PI) / 2);
const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const now = () => performance.now() / 1000;

// ------------------------------------------------------------------ sound
// Everything is synthesised with WebAudio (no files). The context is created
// and resumed inside the very first touch so the first tap is audible on iPad.
const Sound = (() => {
  let ctx = null, master = null, noiseBuf = null, lastTry = -10;
  let musicGain = null, musicNext = 0, musicStep = 0, musicLevel = 0;
  let nextBird = 0;

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 4;
    comp.attack.value = 0.005; comp.release.value = 0.25;
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(comp).connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function unlock() {
    if (!ctx) init();
    if (!ctx || ctx.state === 'running') return;
    lastTry = now();
    ctx.resume();
    // iOS: playing a (silent) buffer inside the gesture unlocks output.
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b; s.connect(ctx.destination); s.start(0);
    nextBird = ctx.currentTime + 6;
  }
  // resume() is async: right after the unlocking touch the context may still
  // read 'suspended', so sounds scheduled in that moment are kept and play as
  // soon as it starts (this is what makes the very first tap audible).
  const ready = () => ctx && (ctx.state === 'running' || now() - lastTry < 1.0);

  function tone({ f, type = 'sine', at = 0, dur = 0.6, vol = 0.15, attack = 0.006, glide = null, dest = null, vib = 0 }) {
    if (!ready()) return;
    const t = ctx.currentTime + 0.01 + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur * 0.8);
    if (vib) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 6; lg.gain.value = vib;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.1);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function bell(n, at = 0, vol = 0.12, dur = 1.3, dest = null) {
    const f = midi(n);
    tone({ f, at, dur, vol, dest });
    tone({ f: f * 2, at, dur: dur * 0.45, vol: vol * 0.28, dest });
    tone({ f: f * 3.01, at, dur: dur * 0.2, vol: vol * 0.1, dest });
  }
  function pluck(n, at = 0, vol = 0.1) {
    const f = midi(n);
    tone({ f, type: 'triangle', at, dur: 1.1, vol, attack: 0.004 });
    tone({ f: f * 2, at, dur: 0.35, vol: vol * 0.25, attack: 0.004 });
  }
  function noise({ at = 0, dur = 1, vol = 0.1, type = 'bandpass', f0 = 800, f1 = 800, q = 1, flutter = 0 }) {
    if (!ready()) return;
    const t = ctx.currentTime + 0.01 + at;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    const fl = ctx.createBiquadFilter();
    fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t);
    fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = g;
    if (flutter) {
      const am = ctx.createGain(); am.gain.value = 0.6;
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = flutter; lg.gain.value = 0.4;
      lfo.connect(lg).connect(am.gain);
      lfo.start(t); lfo.stop(t + dur + 0.1);
      g.connect(am); out = am;
    }
    s.connect(fl).connect(g);
    out.connect(master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  // An original little waltz for the merry-go-round (music-box timbre).
  const MELODY = [76, 79, 84, 83, 79, 76, 77, 81, 79, 76, 0, 0,
                  74, 77, 81, 79, 76, 72, 74, 76, 79, 72, 0, 0];
  const BASS = [48, 0, 0, 53, 0, 0, 55, 0, 0, 48, 0, 0,
                50, 0, 0, 53, 0, 0, 55, 0, 0, 48, 0, 0];
  const STEP = 0.27;

  function update(carouselSpeed01) {
    if (!ready()) return;
    const t = ctx.currentTime;
    // merry-go-round music follows the ride's speed
    const want = carouselSpeed01 > 0.05 ? 0.5 * carouselSpeed01 : 0;
    musicLevel += (want - musicLevel) * 0.08;
    musicGain.gain.setTargetAtTime(musicLevel, t, 0.1);
    if (musicLevel > 0.01) {
      if (musicNext < t) musicNext = t + 0.05;
      while (musicNext < t + 0.25) {
        const at = musicNext - t;
        const m = MELODY[musicStep % MELODY.length];
        const b = BASS[musicStep % BASS.length];
        if (m) bell(m, at, 0.11, 0.9, musicGain);
        if (b) tone({ f: midi(b), at, dur: 0.8, vol: 0.07, dest: musicGain });
        musicStep++;
        musicNext += STEP;
      }
    } else {
      musicStep = 0;
    }
    // far-away birds now and then, so the park sounds alive
    if (t > nextBird) {
      nextBird = t + rand(9, 18);
      const base = rand(2600, 3400);
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        tone({ f: base, glide: base * 1.35, at: i * 0.13, dur: 0.09, vol: 0.022 });
      }
    }
  }

  const fx = {
    wheel() { [60, 64, 67, 72, 76].forEach((n, i) => pluck(n, i * 0.1, 0.11)); },
    cabin(i) { bell([72, 74, 76, 79, 81, 84][i % 6], 0, 0.14); bell([72, 74, 76, 79, 81, 84][i % 6] + 12, 0.12, 0.05); },
    carousel() { [72, 76, 79].forEach((n, i) => bell(n, i * 0.09, 0.09)); },
    balloon() {
      tone({ f: 360, glide: 780, dur: 0.9, vol: 0.11, attack: 0.08, vib: 9 });
      noise({ dur: 0.9, vol: 0.03, f0: 600, f1: 1800, q: 0.8 });
    },
    balloonDown() { tone({ f: 620, glide: 420, dur: 1.2, vol: 0.05, attack: 0.15, vib: 6 }); },
    flag() {
      noise({ dur: 1.5, vol: 0.16, f0: 300, f1: 1400, q: 0.7 });
      noise({ at: 0.15, dur: 1.2, vol: 0.06, f0: 1200, f1: 700, q: 2, flutter: 13 });
    },
    flower() {
      tone({ f: 520, glide: 1050, dur: 0.16, vol: 0.13, attack: 0.004 });
      [84, 88, 91, 96].forEach((n, i) => bell(n, 0.12 + i * 0.08, 0.045, 0.9));
    },
    plant() {
      tone({ f: 420, glide: 760, dur: 0.18, vol: 0.12, attack: 0.004 });
      bell(79, 0.1, 0.06, 0.9);
    },
    tree() {
      noise({ dur: 1.0, vol: 0.12, type: 'highpass', f0: 2500, f1: 1800, q: 0.5, flutter: 17 });
      [0, 0.12, 0.22].forEach((a) => tone({ f: 2900, glide: 3900, at: 0.35 + a, dur: 0.08, vol: 0.035 }));
    },
    cloud() {
      [60, 64, 67, 71, 74].forEach((n) => tone({ f: midi(n), dur: 2.2, vol: 0.035, attack: 0.45 }));
    },
  };
  return { unlock, update, fx, get ctx() { return ctx; } };
})();

['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'].forEach((ev) =>
  window.addEventListener(ev, () => Sound.unlock(), { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => {
  const c = Sound.ctx;
  if (!c) return;
  if (document.hidden) c.suspend(); else c.resume();
});
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ------------------------------------------------------------------ renderer
const canvas = document.getElementById('c');
const fxLayer = document.getElementById('fx');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 700);

// ------------------------------------------------------------------ sky + light
const SUN_DIR = new THREE.Vector3(-0.42, 0.78, 0.46).normalize();
const skyUniforms = {
  top: { value: new THREE.Color('#3d8ad8') },
  mid: { value: new THREE.Color('#79b4ea') },
  horizon: { value: new THREE.Color('#d4e9f6') },
  groundC: { value: new THREE.Color('#9cc27e') },
  sunDir: { value: SUN_DIR },
  sunAmt: { value: 1.0 },
};
function makeSkyMaterial(sunAmt) {
  return new THREE.ShaderMaterial({
    uniforms: { ...skyUniforms, sunAmt: { value: sunAmt } },
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 top, mid, horizon, groundC, sunDir;
      uniform float sunAmt;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.13, h));
        c = mix(c, top, smoothstep(0.12, 0.7, h));
        c = mix(c, groundC, smoothstep(0.0, -0.08, h));
        float s = max(dot(d, sunDir), 0.0);
        c += vec3(1.0, 0.93, 0.78) * (pow(s, 900.0) * 3.0 + pow(s, 24.0) * 0.18) * sunAmt;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), makeSkyMaterial(1.0));
sky.renderOrder = -10;
sky.frustumCulled = false;
scene.add(sky);
scene.fog = new THREE.Fog(new THREE.Color('#d4e9f6'), 45, 170);

// image-based light from the same sky (+ grass bounce), so gold and paint read as real
let goldEnv = null;
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), makeSkyMaterial(0.35)));
  const gm = new THREE.MeshBasicMaterial({ color: '#7fa45c' });
  const g = new THREE.Mesh(new THREE.CircleGeometry(48, 32), gm);
  g.rotation.x = -Math.PI / 2; g.position.y = -2;
  envScene.add(g);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.75;
  // a warmer, neutral-floored copy for metal so gold reads gold (not olive)
  gm.color.set('#d8cbb0');
  goldEnv = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
}

const hemi = new THREE.HemisphereLight(0xd8ecff, 0x8aa66a, 0.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.7);
sun.position.copy(SUN_DIR).multiplyScalar(22);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
{
  const sc = sun.shadow.camera;
  sc.left = -11; sc.right = 11; sc.top = 11; sc.bottom = -11; sc.near = 2; sc.far = 50;
}
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3;
scene.add(sun);
scene.add(sun.target);

// ------------------------------------------------------------------ procedural surface detail
// World-space value noise mixed into flat-coloured grass / path so the ground
// reads as a real lawn and gravel path without textures.
const NOISE_GLSL = /* glsl */`
  varying vec3 vGW;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
`;
function addSurfaceNoise(mat, kind) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const body = kind === 'grass' ? /* glsl */`
      {
        float dist = length(vGW - cameraPosition);
        float fine = 1.0 - smoothstep(12.0, 34.0, dist);
        vec2 p = vGW.xz;
        float n = vn(p * 0.35) * 0.55 + vn(p * 1.3) * 0.3 + (vn(p * 7.0) - 0.5) * 0.35 * fine + 0.15 * fine * (h21(floor(p * 40.0)) - 0.5);
        vec3 dry = vec3(0.32, 0.52, 0.12);
        diffuseColor.rgb = mix(diffuseColor.rgb, dry * 0.75, smoothstep(0.55, 0.85, vn(p * 0.18 + 7.0)) * 0.35);
        diffuseColor.rgb *= mix(0.78, 1.18, n);
        float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, 0.82) * vec3(1.0, 0.98, 0.9);
      }` : /* glsl */`
      {
        float dist = length(vGW - cameraPosition);
        float fine = 1.0 - smoothstep(10.0, 28.0, dist);
        vec2 p = vGW.xz;
        float g = h21(floor(p * 28.0));
        float n = vn(p * 2.0) * 0.5 + vn(p * 9.0) * 0.5;
        diffuseColor.rgb *= mix(0.88, 1.08, n) * mix(1.0, mix(0.85, 1.12, g), fine);
      }`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + body);
  };
  mat.customProgramCacheKey = () => 'surf-' + kind;
  mat.needsUpdate = true;
}

// ------------------------------------------------------------------ interaction registry
const targets = [];           // every tappable thing
const proxies = [];           // invisible, generous hit volumes
const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
// Targets live in a WeakMap (not userData) so cloning a node never tries to
// JSON-serialise them.
const targetMap = new WeakMap();
const groundSet = new WeakSet();
const tag = (obj, target) => targetMap.set(obj, target);
function addProxy(parent, geom, target, pos) {
  const m = new THREE.Mesh(geom, proxyMat);
  if (pos) m.position.copy(pos);
  tag(m, target);
  m.castShadow = false; m.receiveShadow = false;
  parent.add(m);
  proxies.push(m);
  return m;
}
// Walk up from whatever child mesh was hit to the named node that owns it.
function targetOf(obj) {
  while (obj) {
    const t = targetMap.get(obj);
    if (t) return t;
    obj = obj.parent;
  }
  return null;
}
function isGround(obj) {
  while (obj) {
    if (groundSet.has(obj)) return true;
    obj = obj.parent;
  }
  return false;
}

// ------------------------------------------------------------------ world state
const W = {
  loaded: false,
  t: 0,
  park: null,
  hub: new THREE.Vector3(),
  wheel: { node: null, angle: 0, speed: 0.13, target: 0.13, boostUntil: 0, accel: 0, cabins: [] },
  carousel: { node: null, angle: 0, speed: 0, target: 0, until: 0, center: new THREE.Vector3(), horses: [] },
  balloons: [],
  tent: { node: null, flag: null, flagPivot: null, gust: 0, gustT: 0, base: null },
  flowers: [],
  trees: [],
  clouds: [],
};
const FLAG_W = 0.98;
const BASE_WHEEL = 0.13, BOOST_WHEEL = 0.85, CAROUSEL_MAX = 1.15;

// ------------------------------------------------------------------ particles (petals / leaves)
// Petals and leaves flutter down, settle on the grass and stay there for a
// while (they pile up around the flower), then slowly shrink away.
const PETAL_MAX = 140;
const petalGeom = new THREE.CircleGeometry(0.12, 8);
petalGeom.scale(1, 0.62, 1);
const petalMat = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide });
const petalMesh = new THREE.InstancedMesh(petalGeom, petalMat, PETAL_MAX);
petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
petalMesh.castShadow = false;
petalMesh.receiveShadow = true;
petalMesh.frustumCulled = false;
petalMesh.setColorAt(0, new THREE.Color(1, 1, 1));   // allocate colours up front (no shader hitch later)
petalMesh.count = 0;
scene.add(petalMesh);
const petals = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _c = new THREE.Color();
const _sc = new THREE.Vector3();
function groundY(x, z) {
  const onPath = (x > -8 && x < 8 && z > -0.2 && z < 1.2) || (x > -0.7 && x < 0.7 && z > -5.5 && z < 6.5);
  if (x * x + z * z > 81) return 0.006;
  return onPath ? 0.066 : 0.012;
}
function spawnPetal(pos, color, opts = {}) {
  let p;
  if (petals.length < PETAL_MAX) { p = {}; petals.push(p); }
  else {
    // recycle the oldest one
    p = petals.reduce((a, b) => (a.born < b.born ? a : b));
  }
  p.pos = pos.clone();
  p.vel = new THREE.Vector3(rand(-0.6, 0.6), rand(0.4, 1.2) * (opts.up ?? 1), rand(-0.6, 0.6));
  p.rot = new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6));
  p.spin = new THREE.Vector3(rand(-4, 4), rand(-4, 4), rand(-4, 4));
  p.phase = rand(0, 6);
  p.landed = false;
  p.born = W.t;
  p.landT = 0;
  p.stay = rand(26, 40);
  p.size = rand(0.8, 1.25) * (opts.size || 1);
  p.color = new THREE.Color(color).offsetHSL(rand(-0.02, 0.02), 0, rand(-0.06, 0.04));
}
function updatePetals(dt) {
  let n = 0;
  for (let i = 0; i < petals.length; i++) {
    const p = petals[i];
    let scale = p.size;
    if (!p.landed) {
      p.vel.y -= 2.2 * dt;
      p.vel.y = Math.max(p.vel.y, -0.55);                         // light: drifts down slowly
      p.vel.x += Math.sin(W.t * 3.1 + p.phase) * 1.4 * dt;          // flutter
      p.vel.z += Math.cos(W.t * 2.7 + p.phase) * 1.0 * dt;
      p.vel.x *= 1 - 0.8 * dt; p.vel.z *= 1 - 0.8 * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.spin.x * dt; p.rot.y += p.spin.y * dt; p.rot.z += p.spin.z * dt;
      const gy = groundY(p.pos.x, p.pos.z);
      if (p.pos.y <= gy) {
        p.pos.y = gy + Math.random() * 0.004;
        p.landed = true; p.landT = W.t;
        p.rot.set(-Math.PI / 2, 0, rand(0, 6.28));
      }
    } else {
      const age = W.t - p.landT;
      if (age > p.stay) scale *= Math.max(0, 1 - (age - p.stay) / 5);
      if (scale <= 0.001) continue;
    }
    _q.setFromEuler(p.rot);
    _s.setScalar(scale);
    _m4.compose(p.pos, _q, _s);
    petalMesh.setMatrixAt(n, _m4);
    petalMesh.setColorAt(n, p.color);
    n++;
  }
  // drop fully faded ones
  for (let i = petals.length - 1; i >= 0; i--) {
    const p = petals[i];
    if (p.landed && W.t - p.landT > p.stay + 5) petals.splice(i, 1);
  }
  petalMesh.count = n;
  petalMesh.instanceMatrix.needsUpdate = true;
  if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true;
}

// ------------------------------------------------------------------ balloon strings
const STRING_SEG = 8, STRING_LEN = 1.9, KNOT_Y = 0.39;
const stringGeom = new THREE.CylinderGeometry(0.011, 0.011, 1, 5, 1, true);
stringGeom.translate(0, 0.5, 0);
const stringMat = new THREE.MeshStandardMaterial({ color: '#f6f1e7', roughness: 0.9 });
let stringMesh = null;
const _up = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------------ hint (touch-here ripple)
const hint = { el: null, target: null, until: 0 };
{
  const el = document.createElement('div');
  el.className = 'hint';
  el.innerHTML = '<i></i><i></i><i></i>';
  el.style.opacity = '0';
  fxLayer.appendChild(el);
  hint.el = el;
}
function showHint(target, seconds) {
  hint.target = target;
  hint.until = W.t + seconds;
}
function updateHint() {
  if (!hint.target || W.t > hint.until) {
    hint.el.style.opacity = '0';
    if (W.t > hint.until + 1) hint.target = null;
    return;
  }
  const p = hint.target.center(_v).project(camera);
  const x = (p.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
  hint.el.style.transform = `translate(${x}px, ${y}px)`;
  hint.el.style.opacity = '1';
}
function tapRing(x, y) {
  const el = document.createElement('div');
  el.className = 'tap';
  el.style.left = x + 'px'; el.style.top = y + 'px';
  fxLayer.appendChild(el);
  setTimeout(() => el.remove(), 600);
}

// ------------------------------------------------------------------ camera rig
const cam = {
  target: new THREE.Vector3(0.2, 2.9, -0.2),
  yaw: 0.6, pitch: 0.7, dist: 32,            // intro pose (swoops in)
  yawT: 0.06, pitchT: 0.27, distT: 16.5,
  focus: new THREE.Vector3(), focusAmt: 0, focusUntil: 0,
};
function fitDistance() {
  const aspect = window.innerWidth / window.innerHeight;
  const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const needW = 8.9, needH = 5.4;
  return Math.max(needW / (tanH * aspect), needH / tanH, 13);
}
cam.distT = fitDistance();
const _look = new THREE.Vector3();
function updateCamera(dt, idleFor) {
  // gentle drift back to the home view when nobody touches the screen
  if (idleFor > 14) {
    cam.yawT += (0.06 + Math.sin(W.t * 0.07) * 0.16 - cam.yawT) * Math.min(1, dt * 0.15);
    cam.pitchT += (0.27 - cam.pitchT) * Math.min(1, dt * 0.15);
  }
  const k = Math.min(1, dt * (W.t < 5 ? 1.1 : 4));
  cam.yaw += (cam.yawT - cam.yaw) * k;
  cam.pitch += (cam.pitchT - cam.pitch) * k;
  cam.dist += (cam.distT - cam.dist) * Math.min(1, dt * (W.t < 5 ? 0.9 : 3));
  // a tiny lean toward whatever was just touched
  const fa = W.t < cam.focusUntil ? 1 : 0;
  cam.focusAmt += (fa - cam.focusAmt) * Math.min(1, dt * 1.5);
  _look.copy(cam.target).lerp(cam.focus, 0.14 * cam.focusAmt);
  const d = cam.dist * (1 - 0.06 * cam.focusAmt);
  const breathe = Math.sin(W.t * 0.23) * 0.015;
  camera.position.set(
    _look.x + Math.sin(cam.yaw + breathe) * Math.cos(cam.pitch) * d,
    _look.y + Math.sin(cam.pitch) * d,
    _look.z + Math.cos(cam.yaw + breathe) * Math.cos(cam.pitch) * d,
  );
  camera.lookAt(_look);
  sky.position.copy(camera.position);
}
function focusOn(v) {
  cam.focus.copy(v);
  cam.focusUntil = W.t + 3.5;
}

// ------------------------------------------------------------------ actions
function wheelBoost(auto) {
  const w = W.wheel;
  w.target = BOOST_WHEEL;
  w.boostUntil = W.t + 6;
  Sound.fx.wheel();
  if (!auto) focusOn(W.hub);
}
function cabinSwing(c, auto) {
  c.phiV += (c.phiV >= 0 ? 1 : -1) * 1.9;
  Sound.fx.cabin(c.index);
  if (!auto) focusOn(c.pivot.getWorldPosition(_v));
}
function carouselRide(auto) {
  const c = W.carousel;
  if (c.target < CAROUSEL_MAX) Sound.fx.carousel();
  c.target = CAROUSEL_MAX;
  c.until = Math.max(c.until, W.t) + (c.until > W.t ? 4 : 11);
  c.until = Math.min(c.until, W.t + 20);
  if (!auto) focusOn(c.center);
}
function balloonFloat(b, auto) {
  if (b.state === 'idle' || b.state === 'down') {
    b.state = 'up';
    b.t0 = W.t;
    b.fromH = b.h;
    b.rise = clamp(7.0 - b.base.y, 1.6, 3.0);   // stay inside the picture
    b.drift = rand(0.9, 1.6);                    // float out over the park
    Sound.fx.balloon();
  } else {
    Sound.fx.cabin(2);
  }
  b.sqV += 4.5;                // soft squash
  if (!auto) focusOn(b.node.position);
}
function flagGust(auto) {
  const tt = W.tent;
  tt.gust = 1;
  tt.gustT = W.t;
  Sound.fx.flag();
  if (!auto) focusOn(_v.copy(tt.node.position).setY(2.6));
}
function flowerBloom(f, auto) {
  f.bloomUntil = W.t + rand(12, 16);
  f.target = f.big;
  f.sv += 7;
  f.spinV = rand(1.5, 2.5) * (Math.random() < 0.5 ? -1 : 1);
  Sound.fx.flower();
  // a few petals fly off and settle on the lawn around it
  const head = _v.copy(f.node.position); head.y = 0.62 * (1 + (f.big - 1) * 0.5);
  for (let i = 0; i < 9; i++) {
    spawnPetal(head.clone().add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.1, 0.2), rand(-0.3, 0.3))), f.color, { up: 1.2 });
  }
  if (!auto) focusOn(head);
}
function treeShake(tr, auto) {
  tr.wV.x += rand(-1, 1) * 1.6;
  tr.wV.y += (Math.random() < 0.5 ? -1 : 1) * 2.6;
  Sound.fx.tree();
  const s = tr.node.scale.x;
  for (let i = 0; i < 8; i++) {
    const p = tr.node.position.clone().add(new THREE.Vector3(rand(-0.8, 0.8) * s, 1.6 * s + rand(-0.3, 0.6), rand(-0.8, 0.8) * s));
    spawnPetal(p, pick(['#3f8f33', '#58a83c', '#7cb342', '#c9b740']), { up: 0.4, size: 1.15 });
  }
  if (!auto) focusOn(_v.copy(tr.node.position).setY(1.6 * s));
}
function cloudPuff(c, auto) {
  c.sV += 3.5;
  c.speedBoost = 1.2;
  Sound.fx.cloud();
  if (!auto) focusOn(c.node.position);
}
let planted = [];
function plantFlower(point) {
  if (!W.flowers.length) return;
  // tapping a bare patch of lawn grows a new flower there
  const src = pick(W.flowers.filter((f) => !f.planted)).node;
  const node = src.clone();
  const stale = [];
  node.traverse((o) => { if (o.material === proxyMat) stale.push(o); });
  stale.forEach((o) => o.parent.remove(o));
  node.position.set(point.x, 0, point.z);
  node.rotation.y = rand(0, 6.28);
  node.scale.setScalar(0.001);
  W.park.add(node);
  const f = makeFlower(node, true);
  f.s = 0.001; f.target = 1; f.sv = 5;
  Sound.fx.plant();
  for (let i = 0; i < 3; i++) spawnPetal(new THREE.Vector3(point.x, 0.15, point.z), '#7a5a3a', { up: 1.0, size: 0.6 });
  planted.push(f);
  if (planted.length > 14) {
    const old = planted.shift();
    old.dying = true; old.target = 0;
  }
}

// ------------------------------------------------------------------ build scene from GLB
function makeFlower(node, isPlanted) {
  let color = '#ff88bb', stem = null, petal = null, middle = null;
  node.children.forEach((o) => {
    if (!o.isMesh || !o.material || o.material === proxyMat) return;
    const n = o.material.name;
    if (n.startsWith('Petal')) { petal = o; color = '#' + o.material.color.getHexString(THREE.SRGBColorSpace); }
    else if (n === 'Stem') stem = o;
    else if (n === 'FlowerCenter') middle = o;
  });
  const f = {
    kind: 'flower', node, planted: !!isPlanted, color, stem, petal, middle, headY: 0.62,
    s: 1, sv: 0, target: 1, big: rand(2.4, 2.8), bloomUntil: 0, spin: 0, spinV: 0,
    phase: rand(0, 6), dying: false,
    center: (v) => v.copy(node.position).setY(f.headY * 0.95),
    activate: (auto) => flowerBloom(f, auto),
  };
  tag(node, f);
  addProxy(node, new THREE.SphereGeometry(0.42, 8, 6), f, new THREE.Vector3(0, 0.5, 0));
  W.flowers.push(f);
  targets.push(f);
  return f;
}

function setupPark(gltf) {
  const park = gltf.scene;
  W.park = park;
  scene.add(park);
  const N = (n) => park.getObjectByName(n);

  // materials + soft normals (crease angle keeps boxes crisp, rounds spheres/cones)
  const seen = new Set();
  const ROUND = /^(Cloud|Petal|FlowerCenter|Leaf|Mikan)/;
  park.traverse((o) => {
    if (!o.isMesh) return;
    const parentName = o.parent ? o.parent.name : '';
    const round = ROUND.test(o.material.name) ||
      (parentName.startsWith('Balloon') && o.material.name !== 'ChestWood') ||
      (parentName === 'Wheel' && o.material.name === 'LighthouseRed');
    o.geometry = toCreasedNormals(o.geometry, round ? Math.PI : THREE.MathUtils.degToRad(66));
    o.castShadow = true;
    o.receiveShadow = true;
    const m = o.material;
    if (seen.has(m)) return;
    seen.add(m);
    if (m.name === 'Grass') addSurfaceNoise(m, 'grass');
    if (m.name === 'Path') addSurfaceNoise(m, 'path');
    if (m.name === 'Cloud') { m.emissive = new THREE.Color('#eef4fb'); m.emissiveIntensity = 0.62; m.roughness = 1; m.envMap = goldEnv; m.envMapIntensity = 0.6; }
    if (m.name === 'Gold') { m.roughness = 0.32; m.metalness = 0.75; m.envMap = goldEnv; m.envMapIntensity = 1.5; }
    if (m.name.startsWith('Petal') || m.name === 'Leaf') m.roughness = 0.75;
  });

  // ground: the GLB lawn disc + a wide lawn to the horizon (same material, seamless)
  const ground = N('Ground');
  groundSet.add(ground);
  // the disc's soil rim would peek out above the wide lawn as a thin line
  ground.traverse((o) => { if (o.isMesh && o.material.name === 'Dirt') o.visible = false; });
  groundSet.add(N('Path'));
  let grassMat = null;
  ground.traverse((o) => { if (o.isMesh && o.material.name === 'Grass') grassMat = o.material; });
  const wide = new THREE.Mesh(new THREE.CircleGeometry(160, 64), grassMat);
  wide.rotation.x = -Math.PI / 2;
  wide.position.y = -0.008;
  wide.receiveShadow = true;
  groundSet.add(wide);
  scene.add(wide);
  W.wide = wide;

  // ---------- ferris wheel
  const wheel = N('Wheel');
  W.wheel.node = wheel;
  W.hub.copy(wheel.position);
  const R = 2.3;
  const rimMat = new THREE.MeshStandardMaterial({ color: '#f4f2ec', roughness: 0.55, metalness: 0.2 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.055, 6, 56), rimMat);
  rim.castShadow = true;
  wheel.add(rim);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.52, 0.04, 6, 40), rimMat);
  rim2.castShadow = true;
  wheel.add(rim2);
  const wheelTarget = {
    kind: 'wheel', center: (v) => v.copy(W.hub),
    activate: (auto) => wheelBoost(auto),
  };
  tag(wheel, wheelTarget);
  tag(N('WheelSupport'), wheelTarget);
  targets.push(wheelTarget);
  const disc = new THREE.CylinderGeometry(2.75, 2.75, 0.5, 24);
  disc.rotateX(Math.PI / 2);
  addProxy(wheel, disc, wheelTarget);
  addProxy(N('WheelSupport'), new THREE.BoxGeometry(3.0, 3.0, 1.0), wheelTarget, new THREE.Vector3(0, 1.5, 0));

  const axleGeom = new THREE.CylinderGeometry(0.035, 0.035, 0.42, 6);
  axleGeom.rotateX(Math.PI / 2);
  axleGeom.translate(0, 0, -0.2);
  const axleMat = new THREE.MeshStandardMaterial({ color: '#c9c4ba', roughness: 0.4, metalness: 0.6 });
  for (let i = 1; i <= 6; i++) {
    const node = N('Cabin_' + i);
    const rel = node.position.clone().sub(W.hub);
    const pivot = new THREE.Object3D();
    park.add(pivot);
    pivot.add(node);
    node.position.set(0, -0.2, 0);
    const axle = new THREE.Mesh(axleGeom, axleMat);
    axle.castShadow = true;
    pivot.add(axle);
    const c = {
      kind: 'cabin', index: i - 1, node, pivot,
      a0: Math.atan2(rel.y, rel.x), r: rel.length() || R,
      phi: rand(-0.05, 0.05), phiV: 0, phase: rand(0, 6),
      center: (v) => pivot.getWorldPosition(v).add(_s.set(0, -0.5, 0)),
      activate: (auto) => cabinSwing(c, auto),
    };
    tag(node, c);
    addProxy(node, new THREE.BoxGeometry(0.95, 1.05, 0.9), c, new THREE.Vector3(0, -0.22, 0));
    W.wheel.cabins.push(c);
    targets.push(c);
  }

  // ---------- merry-go-round
  const base = N('CarouselBase');
  const car = W.carousel;
  car.node = base;
  car.center.copy(base.position).setY(1.4);
  const carTarget = {
    kind: 'carousel', center: (v) => v.copy(car.center),
    activate: (auto) => carouselRide(auto),
  };
  tag(base, carTarget);
  targets.push(carTarget);
  addProxy(base, new THREE.CylinderGeometry(2.25, 2.25, 3.4, 16), carTarget, new THREE.Vector3(0, 1.7, 0));
  for (let i = 1; i <= 4; i++) {
    const h = N('Horse_' + i);
    const dx = h.position.x - base.position.x, dz = h.position.z - base.position.z;
    car.horses.push({ node: h, b0: Math.atan2(-dz, dx), r: Math.hypot(dx, dz), y0: h.position.y, phase: i * 1.7 });
    tag(h, carTarget);
  }

  // ---------- tent + flag (the flag gets a finer cloth mesh so it can ripple)
  const tent = N('Tent');
  W.tent.node = tent;
  let flagMesh = null, best = -Infinity;
  const bb = new THREE.Box3();
  tent.children.forEach((ch) => {
    if (!ch.isMesh || ch.material.name !== 'LighthouseRed') return;
    bb.setFromObject(ch);
    const cy = (bb.min.y + bb.max.y) / 2;
    if (cy > best) { best = cy; flagMesh = ch; }
  });
  const flagMat = flagMesh ? flagMesh.material.clone() : new THREE.MeshStandardMaterial({ color: '#c8402f' });
  flagMat.roughness = 0.9;
  if (flagMesh) flagMesh.visible = false;
  const FW = FLAG_W, FH = 0.56;
  const fg = new THREE.BoxGeometry(FW, FH, 0.02, 16, 6, 1);
  fg.translate(FW / 2 + 0.025, -FH / 2, 0);
  const flag = new THREE.Mesh(fg, flagMat);
  flag.castShadow = true;
  const flagPivot = new THREE.Object3D();
  flagPivot.position.set(0, 2.95, 0);
  flagPivot.add(flag);
  tent.add(flagPivot);
  W.tent.flag = flag;
  W.tent.flagPivot = flagPivot;
  W.tent.base = Float32Array.from(fg.attributes.position.array);
  const tentTarget = {
    kind: 'tent', center: (v) => v.copy(tent.position).setY(2.2),
    activate: (auto) => flagGust(auto),
  };
  tag(tent, tentTarget);
  targets.push(tentTarget);
  addProxy(tent, new THREE.CylinderGeometry(1.8, 1.8, 3.4, 12), tentTarget, new THREE.Vector3(0, 1.7, 0));

  // ---------- balloons
  for (let i = 1; i <= 3; i++) {
    const node = N('Balloon_' + i);
    if (i === 1) node.position.x -= 2.1;    // keep it from hiding behind Balloon_2 in the home view
    const b = {
      kind: 'balloon', node, base: node.position.clone(), phase: i * 2.1,
      state: 'idle', t0: 0, h: 0, fromH: 0, drift: 0, sq: 0, sqV: 0,
      rope: [], ropePrev: [],
      center: (v) => v.copy(node.position).add(_s.set(0, 0.3, 0)),
      activate: (auto) => balloonFloat(b, auto),
    };
    tag(node, b);
    // the little wooden block under each balloon becomes the tied knot
    let body = null, knot = null;
    node.children.forEach((ch) => { if (!ch.isMesh) return; if (ch.material.name === 'ChestWood') knot = ch; else body = ch; });
    if (knot && body) {
      knot.material = body.material;
      knot.scale.set(0.34, 0.42, 0.34);
      knot.position.y = -0.33 + 0.55 * 0.42;
      knot.rotation.y = Math.PI / 4;
    }
    addProxy(node, new THREE.SphereGeometry(0.95, 10, 8), b, new THREE.Vector3(0, 0.25, 0));
    const top = node.position.clone().add(_s.set(0, -KNOT_Y, 0));
    for (let k = 0; k <= STRING_SEG; k++) {
      const p = top.clone().add(_s.set(0, -k * STRING_LEN / STRING_SEG, 0));
      b.rope.push(p); b.ropePrev.push(p.clone());
    }
    W.balloons.push(b);
    targets.push(b);
  }
  stringMesh = new THREE.InstancedMesh(stringGeom, stringMat, W.balloons.length * STRING_SEG);
  stringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  stringMesh.castShadow = true;
  stringMesh.frustumCulled = false;
  scene.add(stringMesh);

  // ---------- trees
  for (let i = 1; i <= 3; i++) {
    const node = N('Tree_' + i);
    const tr = {
      kind: 'tree', node, w: new THREE.Vector2(), wV: new THREE.Vector2(), phase: i * 1.3,
      center: (v) => v.copy(node.position).setY(1.5 * node.scale.y),
      activate: (auto) => treeShake(tr, auto),
    };
    tag(node, tr);
    addProxy(node, new THREE.SphereGeometry(1.15, 10, 8), tr, new THREE.Vector3(0, 1.55, 0));
    W.trees.push(tr);
    targets.push(tr);
  }

  // ---------- flowers
  for (let i = 1; i <= 8; i++) makeFlower(N('Flower_' + i), false);

  // ---------- clouds (they drift across the sky forever)
  for (let i = 1; i <= 3; i++) {
    const node = N('Cloud_' + i);
    node.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    // lift the clouds from tree-top height up into the sky behind the park
    node.position.set(node.position.x * 1.7, 8.3 + i * 0.3, -15 - i * 1.3);
    node.scale.multiplyScalar(2.2);
    const c = {
      kind: 'cloud', node, s0: node.scale.x, sq: 0, sV: 0, speed: rand(0.12, 0.2), speedBoost: 0, phase: i * 2.5,
      y0: node.position.y,
      center: (v) => v.copy(node.position),
      activate: (auto) => cloudPuff(c, auto),
    };
    tag(node, c);
    const pg = new THREE.SphereGeometry(1.0, 10, 8);
    pg.scale(1.6, 0.8, 1.0);
    addProxy(node, pg, c);
    W.clouds.push(c);
    targets.push(c);
  }

  // ---------- a ring of park trees in the distance (instanced copies of Tree_1)
  buildTreeLine(N('Tree_1'));
}

function buildTreeLine(treeNode) {
  const parts = treeNode.children.filter((c) => c.isMesh && c.material.name !== 'Mikan');
  const spots = [];
  let tries = 0;
  while (spots.length < 46 && tries++ < 3000) {
    const a = rand(0, Math.PI * 2);
    const r = rand(19, 34);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > 0 && Math.abs(x) < 20) continue;             // keep the view open toward the camera
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 2.8)) continue;
    spots.push({ x, z, s: rand(1.2, 1.9), ry: rand(0, 6.28) });
  }
  const leafTints = ['#ffffff', '#dfeccf', '#c5dbb6', '#eef3cc', '#b9d3a8'];
  for (const part of parts) {
    const im = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
    spots.forEach((s, i) => {
      _q.setFromEuler(_e.set(0, s.ry, 0));
      _m4.compose(_v.set(s.x, 0, s.z), _q, _s.set(s.s, s.s * rand(0.9, 1.15), s.s));
      im.setMatrixAt(i, _m4);
      if (part.material.name === 'Leaf') im.setColorAt(i, _c.set(pick(leafTints)));
    });
    im.castShadow = false;
    im.receiveShadow = true;
    scene.add(im);
  }
}

// ------------------------------------------------------------------ per-frame animation
function updateWheel(dt) {
  const w = W.wheel;
  if (W.t > w.boostUntil) w.target = BASE_WHEEL;
  const prev = w.speed;
  w.speed += (w.target - w.speed) * Math.min(1, dt * (w.target > w.speed ? 0.9 : 0.35));
  w.accel = (w.speed - prev) / Math.max(dt, 1e-4);
  w.angle += w.speed * dt;
  w.node.rotation.z = w.angle;
  const G_L = 18, SW = 3.2, DAMP = 0.55;
  for (const c of w.cabins) {
    const th = c.a0 + w.angle;
    c.pivot.position.set(W.hub.x + Math.cos(th) * c.r, W.hub.y + Math.sin(th) * c.r, W.hub.z + 0.34);
    // pendulum hanging from the rim: driven by the wheel's acceleration + a little wind
    const ax = -c.r * w.accel * Math.sin(th) * SW - c.r * w.speed * w.speed * Math.cos(th);
    const wind = 0.16 * Math.sin(W.t * 4.1 + c.phase) + 0.08 * Math.sin(W.t * 1.3 + c.phase * 2);
    const acc = -G_L * Math.sin(c.phi) - (ax / 0.55) * Math.cos(c.phi) - DAMP * c.phiV + wind;
    c.phiV += acc * dt;
    c.phi += c.phiV * dt;
    if (Math.abs(c.phi) > 0.6) { c.phi = clamp(c.phi, -0.6, 0.6); c.phiV *= 0.5; }
    c.pivot.rotation.z = c.phi;
  }
}
function updateCarousel(dt) {
  const c = W.carousel;
  if (W.t > c.until) c.target = 0;
  const k = c.target > c.speed ? 0.7 : 0.45;
  c.speed += (c.target - c.speed) * Math.min(1, dt * k);
  if (c.speed < 0.004 && c.target === 0) c.speed = 0;
  c.angle += c.speed * dt;
  c.node.rotation.y = c.angle;
  const amt = clamp(c.speed / CAROUSEL_MAX, 0, 1);
  for (const h of c.horses) {
    const b = h.b0 + c.angle;
    const ph = c.angle * 3.2 + h.phase;
    const bob = Math.sin(ph) * 0.24 * amt;
    h.node.position.set(c.node.position.x + Math.cos(b) * h.r, h.y0 + bob, c.node.position.z - Math.sin(b) * h.r);
    h.node.rotation.set(0, b + Math.PI / 2, Math.cos(ph) * 0.16 * amt);
  }
}
function updateBalloons(dt) {
  let si = 0;
  for (const b of W.balloons) {
    // ride up into the sky, hover, then drift gently back down
    const RISE = b.rise || 2.5, UP_T = 3.0, HOLD_T = 2.2, DOWN_T = 5.0;
    if (b.state === 'up') {
      const u = clamp((W.t - b.t0) / UP_T, 0, 1);
      b.h = lerp(b.fromH, RISE, easeOutSine(u));
      if (u >= 1) { b.state = 'hold'; b.t0 = W.t; }
    } else if (b.state === 'hold') {
      b.h = RISE + Math.sin((W.t - b.t0) * 2) * 0.08;
      if (W.t - b.t0 > HOLD_T) { b.state = 'down'; b.t0 = W.t; b.fromH = b.h; Sound.fx.balloonDown(); }
    } else if (b.state === 'down') {
      const u = clamp((W.t - b.t0) / DOWN_T, 0, 1);
      b.h = lerp(b.fromH, 0, easeInOutSine(u));
      if (u >= 1) { b.state = 'idle'; b.h = 0; }
    }
    const lift = b.h / RISE;
    const bobY = Math.sin(W.t * 0.9 + b.phase) * 0.13;
    const swayX = Math.sin(W.t * 0.55 + b.phase * 2) * (0.1 + 0.3 * lift) + b.drift * Math.sin(lift * Math.PI * 0.5);
    const swayZ = Math.cos(W.t * 0.47 + b.phase) * (0.08 + 0.2 * lift);
    b.node.position.set(b.base.x + swayX, b.base.y + b.h + bobY, b.base.z + swayZ);
    // soft squash & stretch spring
    b.sqV += (-60 * b.sq - 5 * b.sqV) * dt;
    b.sq += b.sqV * dt;
    const s = b.sq * 0.05;
    b.node.scale.set(1 + s, 1 - s * 1.2, 1 + s);
    b.node.rotation.z = Math.sin(W.t * 0.8 + b.phase) * 0.06 - swayX * 0.05;
    b.node.rotation.x = Math.cos(W.t * 0.7 + b.phase) * 0.05;

    // string: little verlet rope hanging from the knot, trails behind when it moves
    const top = _v.set(0, -KNOT_Y, 0).applyQuaternion(b.node.quaternion).add(b.node.position);
    b.rope[0].copy(top); b.ropePrev[0].copy(top);
    // light string in air: real gravity plus strong drag, so it trails and never whips up
    const drag = Math.exp(-5.5 * dt);
    for (let k = 1; k <= STRING_SEG; k++) {
      const p = b.rope[k], pp = b.ropePrev[k];
      const vx = (p.x - pp.x) * drag, vy = (p.y - pp.y) * drag, vz = (p.z - pp.z) * drag;
      pp.copy(p);
      p.x += vx + Math.sin(W.t * 1.7 + k * 0.6 + b.phase) * 0.15 * dt * dt * k;
      p.y += vy - 9.8 * dt * dt;
      p.z += vz;
    }
    const seg = STRING_LEN / STRING_SEG;
    for (let it = 0; it < 6; it++) {
      for (let k = 1; k <= STRING_SEG; k++) {
        const a = b.rope[k - 1], p = b.rope[k];
        _s.subVectors(p, a);
        const l = _s.length() || 1e-5;
        const diff = (l - seg) / l;
        if (k === 1) p.addScaledVector(_s, -diff);
        else { a.addScaledVector(_s, diff * 0.5); p.addScaledVector(_s, -diff * 0.5); }
      }
      b.rope[0].copy(top);
    }
    for (let k = 0; k < STRING_SEG; k++) {
      const a = b.rope[k], p = b.rope[k + 1];
      _s.subVectors(p, a);
      const l = _s.length();
      _q.setFromUnitVectors(_up, _s.normalize());
      _m4.compose(a, _q, _sc.set(1, l, 1));
      stringMesh.setMatrixAt(si++, _m4);
    }
  }
  if (stringMesh) stringMesh.instanceMatrix.needsUpdate = true;
}
function updateTent(dt) {
  const tt = W.tent;
  const g = Math.max(0, 1 - (W.t - tt.gustT) / 5.5);
  tt.gust = g;
  const wind = 0.35 + 0.15 * Math.sin(W.t * 0.31) + 0.1 * Math.sin(W.t * 0.73) + 0.9 * g * (1 - Math.exp(-(W.t - tt.gustT) * 6));
  const amp = 0.035 + 0.11 * wind;
  const speed = 5.5 + 9 * wind;
  const droop = 0.1 * clamp(1 - wind, 0, 1);
  const pos = tt.flag.geometry.attributes.position;
  const arr = pos.array, base = tt.base;
  const FW = FLAG_W;
  for (let i = 0; i < arr.length; i += 3) {
    const x = base[i], y = base[i + 1];
    const u = clamp((x - 0.025) / FW, 0, 1);
    const w = Math.sin(u * 6.0 - W.t * speed) * amp * Math.pow(u, 1.1) + Math.sin(u * 11.0 - W.t * speed * 1.4 + y * 4) * amp * 0.25 * u;
    arr[i] = x - Math.abs(w) * 0.35 * u;
    arr[i + 1] = y - droop * u * u + Math.sin(u * 5 - W.t * speed * 0.8) * (0.012 + 0.03 * wind) * u;
    arr[i + 2] = base[i + 2] + w;
  }
  pos.needsUpdate = true;
  tt.flag.geometry.computeVertexNormals();
  // the flag points partly away from the camera so its ripples show in silhouette
  tt.flagPivot.rotation.y = 0.75 + Math.sin(W.t * 0.4) * 0.22 + Math.sin(W.t * 2.3) * 0.15 * g;
  // the canvas tent breathes a little in the gust
  tt.node.scale.set(1 + 0.025 * g * Math.sin(W.t * 7), 1, 1 + 0.025 * g * Math.cos(W.t * 6));
}
function updateFlowers(dt) {
  for (let i = W.flowers.length - 1; i >= 0; i--) {
    const f = W.flowers[i];
    if (f.bloomUntil && W.t > f.bloomUntil && !f.dying) {
      f.target += (1 - f.target) * Math.min(1, dt * 0.6);      // slowly close back up
      if (Math.abs(f.target - 1) < 0.01) { f.target = 1; f.bloomUntil = 0; }
    }
    const K = f.dying ? 30 : 70, C = f.dying ? 9 : 7.5;
    f.sv += (K * (f.target - f.s) - C * f.sv) * dt;
    f.s += f.sv * dt;
    if (f.s < 0.001) f.s = 0.001;
    f.spinV *= 1 - 0.6 * dt;
    f.node.rotation.y += f.spinV * dt;
    const sway = Math.sin(W.t * 1.3 + f.phase) * 0.05 + Math.sin(W.t * 2.9 + f.phase) * 0.02;
    f.node.rotation.z = sway;
    applyFlowerShape(f);
    if (f.dying && f.s < 0.02) {
      W.park.remove(f.node);
      W.flowers.splice(i, 1);
      const ti = targets.indexOf(f);
      if (ti >= 0) targets.splice(ti, 1);
      f.node.traverse((o) => { const pi = proxies.indexOf(o); if (pi >= 0) proxies.splice(pi, 1); });
    }
  }
}
// Blooming grows the head a lot (and opens it wider and flatter) while the
// stem only gets a little taller and thicker, like a real flower opening.
function applyFlowerShape(f) {
  const s = f.s;
  if (s <= 1 || !f.stem || !f.petal || !f.middle) {
    f.node.scale.setScalar(s);
    if (f.stem) { f.stem.scale.setScalar(1); f.petal.scale.setScalar(1); f.middle.scale.setScalar(1); f.petal.position.y = 0; f.middle.position.y = 0; }
    f.headY = 0.62 * s;
    return;
  }
  f.node.scale.setScalar(1);
  const e = s - 1;
  const breathe = 1 + 0.035 * Math.sin(W.t * 3 + f.phase) * Math.min(1, e);
  const sy = 1 + e * 0.5;
  f.stem.scale.set(1 + e * 0.22, sy, 1 + e * 0.22);
  const hy = 0.62 * sy;
  const a = s * 1.12 * breathe, b = s * 0.78;
  f.petal.scale.set(a, b, a);
  f.petal.position.y = hy - 0.62 * b;
  const k = s * 0.92;
  f.middle.scale.setScalar(k);
  f.middle.position.y = hy + 0.07 * s - 0.70 * k;
  f.headY = hy;
}
function updateTrees(dt) {
  for (const tr of W.trees) {
    tr.wV.x += (-40 * tr.w.x - 3 * tr.wV.x) * dt;
    tr.wV.y += (-40 * tr.w.y - 3 * tr.wV.y) * dt;
    tr.w.x += tr.wV.x * dt; tr.w.y += tr.wV.y * dt;
    const breeze = Math.sin(W.t * 0.9 + tr.phase) * 0.012;
    tr.node.rotation.set(tr.w.x * 0.06, 0, tr.w.y * 0.06 + breeze);
  }
}
function updateClouds(dt) {
  for (const c of W.clouds) {
    c.speedBoost *= 1 - 0.4 * dt;
    c.node.position.x += (c.speed + c.speedBoost) * dt;
    if (c.node.position.x > 24) c.node.position.x = -24;
    c.node.position.y = c.y0 + Math.sin(W.t * 0.2 + c.phase) * 0.15;
    c.sV += (-45 * c.sq - 4 * c.sV) * dt;
    c.sq += c.sV * dt;
    const s = c.s0 * (1 + 0.12 * c.sq);
    c.node.scale.set(s * (1 + 0.04 * Math.sin(W.t * 0.3 + c.phase)), s, s);
  }
}

// ------------------------------------------------------------------ idle director
// Nobody touching? The park keeps playing by itself: every few seconds one
// attraction shows a touch-here ripple and then comes alive on its own.
const director = { next: 6.0, pending: null, pendingAt: 0, order: [], first: true };
let lastInput = -100;
function directorPick() {
  if (!director.order.length) {
    const pool = ['balloon', 'wheel', 'flower', 'tent', 'carousel', 'tree', 'cabin', 'flower', 'cloud', 'balloon'];
    director.order = pool.sort(() => Math.random() - 0.5);
  }
  const kind = director.order.pop();
  const list = targets.filter((t) => t.kind === kind && !t.dying);
  return list.length ? pick(list) : pick(targets);
}
function updateDirector() {
  const idle = W.t - lastInput;
  if (director.pending && W.t >= director.pendingAt) {
    if (idle > 1.5) director.pending.activate(true);
    director.pending = null;
  }
  if (!director.pending && W.t > director.next && idle > 9) {
    const t = director.first ? targets.find((x) => x.kind === 'carousel') : directorPick();
    director.first = false;
    if (t) {
      showHint(t, 2.6);
      director.pending = t;
      director.pendingAt = W.t + 1.8;
    }
    director.next = W.t + rand(10, 14);
  }
  // before the very first touch, keep inviting with a ripple on something
  if (!director.pending && lastInput < 0 && W.t > 3.5 && (!hint.target || W.t > hint.until + 2.5) && W.t < director.next - 2.5) {
    showHint(pick(targets.filter((t) => t.kind !== 'cloud')), 2.2);
  }
}

// ------------------------------------------------------------------ input
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pointers = new Map();
let dragId = null;
function markInput() {
  lastInput = W.t;
  director.next = Math.max(director.next, W.t + 9);
  director.pending = null;
  hint.until = Math.min(hint.until, W.t);
}
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  Sound.unlock();
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  pointers.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false });
  if (dragId === null) dragId = e.pointerId;
  markInput();
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (!p.moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 18) p.moved = true;
  if (p.moved && e.pointerId === dragId) {
    const sc = 2.2 / Math.max(window.innerWidth, 600);
    cam.yawT = clamp(cam.yawT - dx * sc, -0.75, 0.75);
    cam.pitchT = clamp(cam.pitchT + dy * sc * 0.6, 0.12, 0.62);
    markInput();
  }
});
function endPointer(e, cancelled) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (e.pointerId === dragId) dragId = pointers.size ? pointers.keys().next().value : null;
  if (!cancelled && !p.moved) handleTap(e.clientX, e.clientY);
  markInput();
}
canvas.addEventListener('pointerup', (e) => endPointer(e, false));
canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function screenDist(t, x, y) {
  const p = t.center(_v).project(camera);
  if (p.z > 1) return Infinity;
  const sx = (p.x * 0.5 + 0.5) * window.innerWidth, sy = (-p.y * 0.5 + 0.5) * window.innerHeight;
  return Math.hypot(sx - x, sy - y);
}
function nearestTarget(x, y, kinds) {
  let best = null, bd = Infinity;
  for (const t of targets) {
    if (t.dying || (kinds && !kinds.includes(t.kind))) continue;
    const d = screenDist(t, x, y);
    if (d < bd) { bd = d; best = t; }
  }
  return { t: best, d: bd };
}
function handleTap(x, y) {
  tapRing(x, y);
  if (!W.loaded) return;
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  // 1) the real meshes: recursive raycast, then walk up to the named GLB node
  const hits = raycaster.intersectObjects([W.park, W.wide], true);
  let groundHit = null;
  for (const h of hits) {
    if (h.object.material === proxyMat) continue;
    const t = targetOf(h.object);
    if (t) { t.activate(false); return; }
    if (isGround(h.object)) { groundHit = h; break; }
  }
  // 2) generous invisible hit volumes (a near miss still counts)
  const ph = raycaster.intersectObjects(proxies, false);
  for (const h of ph) {
    if (groundHit && h.distance > groundHit.distance + 0.5) break;
    const t = targetOf(h.object);
    if (t && !t.dying) { t.activate(false); return; }
  }
  // 3) lawn: plant a flower (or bloom the one right there); sky: nearest thing
  if (groundHit) {
    const p = groundHit.point;
    const near = nearestTarget(x, y);
    if (near.t && near.d < 70) { near.t.activate(false); return; }
    if (p.x * p.x + p.z * p.z < 8.3 * 8.3) {
      const close = W.flowers.find((f) => !f.dying && Math.hypot(f.node.position.x - p.x, f.node.position.z - p.z) < 0.55);
      if (close) close.activate(false); else plantFlower(p);
      return;
    }
    if (near.t) near.t.activate(false);
    return;
  }
  const near = nearestTarget(x, y);
  if (near.t) near.t.activate(false);
}

// ------------------------------------------------------------------ resize / quality
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  cam.distT = fitDistance();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 200));

const perf = { acc: 0, frames: 0, checks: 0 };
function adaptQuality(dt) {
  if (W.t < 3 || perf.checks > 6) return;
  perf.acc += dt; perf.frames++;
  if (perf.acc >= 2.5) {
    const fps = perf.frames / perf.acc;
    perf.acc = 0; perf.frames = 0; perf.checks++;
    if (fps < 50 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.25);
      renderer.setPixelRatio(pixelRatio);
      onResize();
    }
  }
}

// ------------------------------------------------------------------ main loop
let last = now();
let start = last;
function frame() {
  const tNow = now();
  const dt = Math.min(0.05, tNow - last);
  last = tNow;
  W.t = tNow - start;
  if (W.loaded) {
    updateWheel(dt);
    updateCarousel(dt);
    updateBalloons(dt);
    updateTent(dt);
    updateFlowers(dt);
    updateTrees(dt);
    updateClouds(dt);
    updatePetals(dt);
    updateDirector();
    Sound.update(clamp(W.carousel.speed / CAROUSEL_MAX, 0, 1));
  }
  updateCamera(dt, W.t - lastInput);
  updateHint();
  adaptQuality(dt);
  renderer.render(scene, camera);
}

// expose a tiny hook for automated screenshots / tests (no effect on play)
window.__park = {
  W, targets, camera, cam, sound: Sound,
  tap: (x, y) => handleTap(x, y),
  act: (kind, i = 0) => { const l = targets.filter((t) => t.kind === kind); if (l[i]) l[i].activate(false); },
};

new GLTFLoader().load('scene.glb', (gltf) => {
  setupPark(gltf);
  W.loaded = true;
  start = now();                 // intro + director timing count from here
  W.t = 0;
  onResize();
  renderer.compile(scene, camera);
  canvas.classList.add('ready');
  document.getElementById('load').classList.add('gone');
  renderer.setAnimationLoop(frame);
}, undefined, (err) => {
  console.error(err);
});
renderer.setAnimationLoop(frame);
