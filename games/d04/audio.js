// やさしい音（WebAudio）。最初のタップで必ず初期化して鳴らす。
(function () {
  const S = {};
  let ac = null, master = null, noiseBuf = null;
  let stirSrc = null, stirGain = null, stirFilt = null;
  let windGain = null, windFilt = null, windLfo = null;
  let roomGain = null;

  function makeNoise() {
    const len = ac.sampleRate * 2;
    const b = ac.createBuffer(1, len, ac.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // 少し丸めたノイズ（ピンク寄り）
      const w = Math.random() * 2 - 1;
      last = last * 0.55 + w * 0.45;
      d[i] = last;
    }
    return b;
  }

  function loopNoise() {
    const s = ac.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    s.loopStart = Math.random(); s.loopEnd = 2;
    return s;
  }

  S.unlock = function () {
    try {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ac = new AC();
        master = ac.createGain();
        master.gain.value = 0.55;
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -20; comp.ratio.value = 4;
        master.connect(comp); comp.connect(ac.destination);
        noiseBuf = makeNoise();
        // 無音を一つ鳴らして iOS の再生を確実に開く
        const sil = ac.createBufferSource();
        sil.buffer = ac.createBuffer(1, 1, 22050);
        sil.connect(ac.destination); sil.start(0);
        setupLoops();
      }
      if (ac.state !== 'running') ac.resume();
    } catch (e) { /* 音が出なくても遊べる */ }
  };
  S.ready = function () { return !!ac; };

  function setupLoops() {
    // かき混ぜの風音
    stirSrc = loopNoise();
    stirFilt = ac.createBiquadFilter(); stirFilt.type = 'bandpass'; stirFilt.Q.value = 0.8; stirFilt.frequency.value = 500;
    stirGain = ac.createGain(); stirGain.gain.value = 0;
    stirSrc.connect(stirFilt); stirFilt.connect(stirGain); stirGain.connect(master);
    stirSrc.start();
    // 夕方の風
    const ws = loopNoise();
    windFilt = ac.createBiquadFilter(); windFilt.type = 'lowpass'; windFilt.frequency.value = 380; windFilt.Q.value = 1.2;
    windGain = ac.createGain(); windGain.gain.value = 0;
    windLfo = ac.createOscillator(); windLfo.frequency.value = 0.23;
    const lfoAmt = ac.createGain(); lfoAmt.gain.value = 160;
    windLfo.connect(lfoAmt); lfoAmt.connect(windFilt.frequency); windLfo.start();
    ws.connect(windFilt); windFilt.connect(windGain); windGain.connect(master);
    ws.start();
    // 教室のしずかな空気
    const rs = loopNoise();
    const rf = ac.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 220;
    roomGain = ac.createGain(); roomGain.gain.value = 0.035;
    rs.connect(rf); rf.connect(roomGain); roomGain.connect(master);
    rs.start();
  }

  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  // ふわっ（粉が立つ音）
  S.puff = function (size) {
    if (!ac) return;
    size = size || 1;
    const t = ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.3;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.6;
    f.frequency.setValueAtTime(1500 / Math.sqrt(size), t);
    f.frequency.exponentialRampToValueAtTime(380, t + 0.6);
    const g = ac.createGain();
    env(g, t, 0.05, 0.22 * Math.min(1.4, size), 0.65 + 0.25 * size);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 1.2); s.stop(t + 1.4);
  };

  // チョークのコツン（色ごとに少し音が違う）
  const notes = [784, 880, 988, 1175, 659];
  S.knock = function (i) {
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(notes[i % notes.length] * 1.0, t);
    o.frequency.exponentialRampToValueAtTime(notes[i % notes.length] * 0.97, t + 0.2);
    const g = ac.createGain(); env(g, t, 0.004, 0.16, 0.28);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.4);
    // 木と石の小さな当たり
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 2;
    const g2 = ac.createGain(); env(g2, t, 0.002, 0.18, 0.05);
    s.connect(f); f.connect(g2); g2.connect(master); s.start(t, Math.random()); s.stop(t + 0.1);
  };

  // 黒板消しのポフッ
  S.thump = function (soft) {
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.18);
    const g = ac.createGain(); env(g, t, 0.006, soft ? 0.14 : 0.26, 0.22);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.35);
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g2 = ac.createGain(); env(g2, t, 0.004, soft ? 0.1 : 0.2, 0.18);
    s.connect(f); f.connect(g2); g2.connect(master); s.start(t, Math.random()); s.stop(t + 0.3);
  };

  // 黒板をトン
  S.tap = function () {
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.1);
    const g = ac.createGain(); env(g, t, 0.003, 0.09, 0.14);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.25);
  };

  // かき混ぜる速さに合わせて「すーっ」
  S.stir = function (v) {
    if (!ac) return;
    const t = ac.currentTime;
    const amt = Math.min(1, v);
    stirGain.gain.setTargetAtTime(amt * 0.13, t, 0.08);
    stirFilt.frequency.setTargetAtTime(350 + amt * 900, t, 0.1);
  };

  // チョークでかく音（かすかなカリカリ）
  S.scratch = function (v) {
    if (!ac || Math.random() > v) return;
    const t = ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500;
    const g = ac.createGain(); env(g, t, 0.003, 0.035, 0.05);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + 0.08);
  };

  // 夕方の風（0〜1）
  S.wind = function (v) {
    if (!ac) return;
    const t = ac.currentTime;
    windGain.gain.setTargetAtTime(v * 0.34, t, 0.25);
    windFilt.Q.value = 1.0 + v;
  };

  // 遠くの小鳥
  S.chirp = function () {
    if (!ac) return;
    const t0 = ac.currentTime + 0.05;
    const n = 2 + (Math.random() * 2 | 0);
    for (let k = 0; k < n; k++) {
      const t = t0 + k * 0.16;
      const o = ac.createOscillator(); o.type = 'sine';
      const f0 = 3200 + Math.random() * 600;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.35, t + 0.07);
      const g = ac.createGain(); env(g, t, 0.01, 0.018, 0.08);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.12);
    }
  };

  window.Snd = S;
})();
