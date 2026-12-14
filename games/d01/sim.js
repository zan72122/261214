/* 砂場の 地形・水・砂の シミュレーション
 * 高さ場 b(砂) + r(小石・枝) の上を 水 d が流れ(仮想パイプ法)、
 * 流れの速さに応じて 砂を削って運び(s)、遅いところに積もらせる。
 * 乾いた砂/ぬれた砂/水中の砂で 崩れる角度(安息角)を変えて 崩れさせる。
 * 外周に 1マスの壁を持たせて 境界判定を省いている。
 */
(function (root) {
  'use strict';

  function rng32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // なめらかな値ノイズ (格子の大きさ cell)
  function makeNoise(rand, w, h, cell) {
    const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2;
    const g = new Float32Array(gw * gh);
    for (let i = 0; i < g.length; i++) g[i] = rand() * 2 - 1;
    return function (x, y) {
      const fx = x / cell, fy = y / cell;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const i0 = iy * gw + ix;
      const a = g[i0], b = g[i0 + 1], c = g[i0 + gw], d = g[i0 + gw + 1];
      return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    };
  }

  const WALL = 1000;

  function createSim(NX, NY, seed, opts) {
    opts = opts || {};
    const SRC = opts.src || [0.5, 0.14];
    const W = NX + 2, H = NY + 2, N = W * H;
    const rand = rng32(seed || 12345);

    const b = new Float32Array(N);    // 砂の高さ
    const r = new Float32Array(N);    // 小石・枝 (けずれない)
    const d = new Float32Array(N);    // 水の深さ
    let s = new Float32Array(N);      // 運ばれている砂
    let s2 = new Float32Array(N);
    const fL = new Float32Array(N), fR = new Float32Array(N), fT = new Float32Array(N), fB = new Float32Array(N);
    const u = new Float32Array(N), v = new Float32Array(N);
    const wet = new Float32Array(N);  // ぬれ具合 0..1
    const hard = new Float32Array(N); // けずれにくさのムラ
    const infMul = new Float32Array(N); // しみこみやすさ (水たまりの底は しみにくい)
    const sat = new Float32Array(N);    // 砂の中まで しみた 度合い (しみきった砂は もう吸わない)
    const pondPr = new Float32Array(N).fill(9);
    const tmp = new Float32Array(N);
    const invD = new Float32Array(N); // 1/水深 (砂の運搬用)
    const FLOOR = 0.25;

    const P = {
      pipe: 0.06,      // 水位差 → 流量
      fric: 0.006,     // 浅いほど強い摩擦
      vmax: 0.85,      // 1ステップあたりの最大速度(マス)
      kc: 1.0,         // 運べる砂の量
      ks: 0.025,       // けずる速さ
      kd: 0.12,        // 積もる速さ
      infil: 0.0006,   // 砂にしみこむ
      evap: 0.00008,
      dryRate: 0.0003, // かわく速さ
      talusDry: 0.72,
      talusWet: 0.95,
      talusUnder: 0.3,
      kt: 0.16,
      kdiff: 0.025,
      cmin: 0.08,
      deepSeal: 0.8, satInf: 0.7, satRate: 0.004, satDecay: 0.0004, wmax: 3200, gov: 0.006, shore: 0, amax: 4500, agov: 8, agsel: 25,
      advect: 0,
      massFix: 1
    };

    // ---- 初期地形 ----
    const n1 = makeNoise(rand, W, H, 34), n2 = makeNoise(rand, W, H, 13), n3 = makeNoise(rand, W, H, 5);
    const nh = makeNoise(rand, W, H, 9), nh2 = makeNoise(rand, W, H, 22);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { b[i] = WALL; continue; }
        const fx = (x - 1) / (NX - 1), fy = (y - 1) / (NY - 1);
        let h = 3.2 + Math.pow(1 - fy, 1.15) * 9.0;
        const dx = fx - 0.5;
        h -= 6.0 * dx * dx * Math.max(0, 1 - fy * 1.2);       // 扇状地の ふくらみ
        // じょうろの下: なだらかな 円すい (水が 四方へ 分かれる)
        const cd = Math.hypot((fx - SRC[0]) * NX, (fy - SRC[1]) * NY);
        if (cd < 48) h += 2.6 * Math.pow(1 - cd / 48, 1.3);
        // 下流の 水たまり(くぼみ)
        const px = (fx - 0.55) / 0.46, py = (fy - 0.97) / 0.26;
        const pr = px * px + py * py;
        if (pr < 1) h -= 2.4 * (1 - pr) * (1 - pr);
        infMul[i] = pr < 1 ? 1 - (opts.pondSeal || 0.6) * Math.sqrt(1 - pr) : 1;
        pondPr[i] = pr;
        // 子どもが作った 砂山
        const m1 = Math.hypot((fx - 0.17) / 0.09, (fy - 0.5) / 0.12);
        if (m1 < 1) h += 2.2 * (Math.cos(m1 * Math.PI) * 0.5 + 0.5);
        const m2 = Math.hypot((fx - 0.83) / 0.075, (fy - 0.42) / 0.1);
        if (m2 < 1) h += 1.6 * (Math.cos(m2 * Math.PI) * 0.5 + 0.5);
        h += n1(x, y) * 0.6 + n2(x, y) * 0.24 + n3(x, y) * 0.08;
        b[i] = Math.max(FLOOR, h);
        hard[i] = 0.55 + 0.45 * (nh(x, y) * 0.5 + 0.5) + 0.5 * (nh2(x, y) * 0.5 + 0.5);
        wet[i] = 0;
      }
    }
    // 細い みぞ (雨のあと) : じょうろの下から 放射状に
    {
      tmp.fill(0);
      const K = 7;
      for (let k = 0; k < K; k++) {
        let ang = Math.PI * (0.12 + 0.76 * (k + 0.2 + rand() * 0.6) / K);
        let px = SRC[0] * NX + 1 + Math.cos(ang) * 6, py = SRC[1] * NY + 1 + Math.sin(ang) * 6;
        const len = 45 + rand() * 55;
        const depth = 0.35 + rand() * 0.25;
        for (let st = 0; st < len; st++) {
          ang += (rand() - 0.5) * 0.18;
          // 下向きに もどす
          ang += (Math.PI / 2 - ang) * 0.015;
          px += Math.cos(ang); py += Math.sin(ang);
          const t = st / len;
          const dep = depth * (1 - t * 0.7);
          for (let yy = Math.floor(py - 3); yy <= py + 3; yy++) for (let xx = Math.floor(px - 3); xx <= px + 3; xx++) {
            if (xx < 1 || yy < 1 || xx > NX || yy > NY) continue;
            const q = ((xx - px) * (xx - px) + (yy - py) * (yy - py)) / 3.2;
            const c = dep * Math.exp(-q);
            const i = yy * W + xx;
            if (c > tmp[i]) tmp[i] = c;
          }
        }
      }
      for (let i = 0; i < N; i++) if (b[i] < WALL) b[i] = Math.max(FLOOR, b[i] - tmp[i]);
    }
    // 少しなじませる
    for (let k = 0; k < 2; k++) relax();
    // 前の日の雨の 水たまり
    {
      let mn = 1e9;
      for (let i = 0; i < N; i++) if (pondPr[i] < 0.3 && b[i] < mn) mn = b[i];
      const level = mn + (opts.pondLevel || 1.6);
      if (mn < 1e8) for (let y = 1; y <= NY; y++) for (let x = 1; x <= NX; x++) {
        const i = y * W + x;
        if (pondPr[i] < 0.9 && b[i] < level) { d[i] = level - b[i]; wet[i] = 1; }
      }
      // まわりの しめった砂
      for (let k = 0; k < 6; k++) {
        for (let y = 2; y < NY; y++) for (let x = 2; x < NX; x++) {
          const i = y * W + x;
          const m = (wet[i - 1] + wet[i + 1] + wet[i - W] + wet[i + W]) * 0.25 - 0.04;
          if (m > wet[i]) wet[i] = m;
        }
      }
    }
    function relax() {
      for (let y = 1; y <= NY; y++) for (let x = 1; x <= NX; x++) {
        const i = y * W + x;
        let sum = b[i] * 4, c = 4;
        if (x > 1) { sum += b[i - 1]; c++; }
        if (x < NX) { sum += b[i + 1]; c++; }
        if (y > 1) { sum += b[i - W]; c++; }
        if (y < NY) { sum += b[i + W]; c++; }
        tmp[i] = sum / c;
      }
      for (let y = 1; y <= NY; y++) for (let x = 1; x <= NX; x++) { const i = y * W + x; b[i] = tmp[i]; }
    }

    let stepCount = 0, wsum = 0, wcnt = 0;

    function step() {
      stepCount++;
      const pipe = P.pipe, fric = P.fric, vmax = P.vmax;
      // ---- 1. 流量 ----
      for (let y = 1; y <= NY; y++) {
        let i = y * W + 1;
        for (let x = 1; x <= NX; x++, i++) {
          const di = d[i];
          if (di <= 0) { fL[i] = 0; fR[i] = 0; fT[i] = 0; fB[i] = 0; invD[i] = 0; continue; }
          invD[i] = 1 / di;
          const hi = b[i] + r[i] + di;
          let j, dj, dh, k, l, rr, t, bb;
          j = i - 1; dj = d[j]; dh = hi - b[j] - r[j] - dj;
          k = 1 - fric / (0.5 * (di + dj) + 0.025); if (k < 0.55) k = 0.55;
          l = fL[i] * k + pipe * dh; if (l < 0) l = 0;
          j = i + 1; dj = d[j]; dh = hi - b[j] - r[j] - dj;
          k = 1 - fric / (0.5 * (di + dj) + 0.025); if (k < 0.55) k = 0.55;
          rr = fR[i] * k + pipe * dh; if (rr < 0) rr = 0;
          j = i - W; dj = d[j]; dh = hi - b[j] - r[j] - dj;
          k = 1 - fric / (0.5 * (di + dj) + 0.025); if (k < 0.55) k = 0.55;
          t = fT[i] * k + pipe * dh; if (t < 0) t = 0;
          j = i + W; dj = d[j]; dh = hi - b[j] - r[j] - dj;
          k = 1 - fric / (0.5 * (di + dj) + 0.025); if (k < 0.55) k = 0.55;
          bb = fB[i] * k + pipe * dh; if (bb < 0) bb = 0;
          const sum = l + rr + t + bb;
          if (sum > di) { const q = di / sum; l *= q; rr *= q; t *= q; bb *= q; }
          fL[i] = l; fR[i] = rr; fT[i] = t; fB[i] = bb;
        }
      }
      // ---- 2. 水位と速度 ----
      for (let y = 1; y <= NY; y++) {
        let i = y * W + 1;
        for (let x = 1; x <= NX; x++, i++) {
          const inR = fR[i - 1], inL = fL[i + 1], inB = fB[i - W], inT = fT[i + W];
          const out = fL[i] + fR[i] + fT[i] + fB[i];
          const d0 = d[i];
          const dn = d0 + inR + inL + inB + inT - out;
          d[i] = dn > 0 ? dn : 0;
          const dbar = 0.5 * (d0 + d[i]);
          if (dbar > 0.004) {
            let uu = 0.5 * (inR - fL[i] + fR[i] - inL) / dbar;
            let vv = 0.5 * (inB - fT[i] + fB[i] - inT) / dbar;
            const sp = Math.sqrt(uu * uu + vv * vv);
            if (sp > vmax) { const q = vmax / sp; uu *= q; vv *= q; }
            u[i] = uu; v[i] = vv;
          } else { u[i] = 0; v[i] = 0; }
        }
      }
      // ---- 3. けずる・積もる ----
      const kc = P.kc, ks = P.ks, kd = P.kd, cmin = P.cmin;
      for (let y = 1; y <= NY; y++) {
        let i = y * W + 1;
        for (let x = 1; x <= NX; x++, i++) {
          const di = d[i];
          const si = s[i];
          if (di < 0.002) { continue; }
          const bl = x > 1 ? b[i - 1] + r[i - 1] : b[i] + r[i], br = x < NX ? b[i + 1] + r[i + 1] : b[i] + r[i];
          const bt = y > 1 ? b[i - W] + r[i - W] : b[i] + r[i], bd = y < NY ? b[i + W] + r[i + W] : b[i] + r[i];
          const gx = 0.5 * (br - bl), gy = 0.5 * (bd - bt);
          const g2 = gx * gx + gy * gy;
          const sinA = Math.sqrt(g2 / (1 + g2));
          const uu = u[i], vv = v[i];
          const sp = Math.sqrt(uu * uu + vv * vv);
          const dfac = di < 0.35 ? di / 0.35 : 1;
          const C = kc * (sinA + cmin) * sp * dfac;
          if (si < C) {
            if (r[i] > 0) continue;
            let e = ks * (C - si) * hard[i];
            if (b[i] - e < FLOOR) e = Math.max(0, b[i] - FLOOR);
            b[i] -= e; s[i] = si + e;
          } else {
            const dep = kd * (si - C);
            b[i] += dep; s[i] = si - dep;
          }
        }
      }
      // ---- 4. 砂を流す ----
      if (P.advect === 1) {
        // 水といっしょに となりへ (量が保存される)
        for (let y = 1; y <= NY; y++) {
          let i = y * W + 1;
          for (let x = 1; x <= NX; x++, i++) {
            const outF = (fL[i] + fR[i] + fT[i] + fB[i]) * invD[i];
            s2[i] = s[i] * (1 - outF)
              + s[i - 1] * fR[i - 1] * invD[i - 1] + s[i + 1] * fL[i + 1] * invD[i + 1]
              + s[i - W] * fB[i - W] * invD[i - W] + s[i + W] * fT[i + W] * invD[i + W];
          }
        }
      } else {
        // セミラグランジュ + 全体の量を合わせる
        let tot0 = 0, tot1 = 0;
        for (let y = 1; y <= NY; y++) {
          let i = y * W + 1;
          for (let x = 1; x <= NX; x++, i++) {
            const si = s[i];
            tot0 += si;
            const uu = u[i], vv = v[i];
            if (uu === 0 && vv === 0) { s2[i] = si; tot1 += si; continue; }
            let px = x - uu, py = y - vv;
            if (px < 1) px = 1; else if (px > NX) px = NX;
            if (py < 1) py = 1; else if (py > NY) py = NY;
            const ix = px | 0, iy = py | 0;
            const tx = px - ix, ty = py - iy;
            const j = iy * W + ix;
            const a0 = s[j], a1 = s[j + 1], a2 = s[j + W], a3 = s[j + W + 1];
            const ns = (a0 + (a1 - a0) * tx) * (1 - ty) + (a2 + (a3 - a2) * tx) * ty;
            s2[i] = ns; tot1 += ns;
          }
        }
        if (P.massFix && tot1 > 1e-6) {
          const q = tot0 / tot1;
          for (let y = 1; y <= NY; y++) { let i = y * W + 1; for (let x = 1; x <= NX; x++, i++) s2[i] *= q; }
        }
      }
      { const t0 = s; s = s2; s2 = t0; }
      // 外周の砂は 0
      // ---- 5. しみこむ・かわく ----
      const infil = P.infil, dry = P.dryRate, satInf = P.satInf, satRate = P.satRate, satDecay = P.satDecay;
      // 水が ふえすぎたら 深いところから 少しずつ 地下へ (箱から あふれない)
      const evap = P.evap + (wsum > P.wmax ? P.gov * (wsum / P.wmax - 1) : 0);
      // ぬれた面が 広がりすぎたら 浅いところから かわく (島や 砂州が 顔を出す)
      let ag = wcnt > P.amax ? P.agov * (wcnt / P.amax - 1) : 0; if (ag > 3) ag = 3;
      const ginf = infil * ag;
      let wacc = 0, wc = 0;
      for (let y = 1; y <= NY; y++) {
        let i = y * W + 1;
        for (let x = 1; x <= NX; x++, i++) {
          let di = d[i];
          if (di > 0) {
            di = di - (infil * infMul[i] * (1 - satInf * sat[i]) + ginf / (1 + P.agsel * di)) / (1 + P.deepSeal * di) - evap * di;
            wacc += di; if (di > 0.01) wc++;
            if (di < 0.0015) {
              di = 0;
              if (s[i] > 0) { b[i] += s[i]; s[i] = 0; }
            }
            d[i] = di;
          } else if (s[i] > 0) { b[i] += s[i]; s[i] = 0; }
          if (di > 0.008) { wet[i] = 1; sat[i] += (1 - sat[i]) * satRate; }
          else {
            const w = wet[i] - dry; wet[i] = w > 0 ? w : 0;
            const sv = sat[i] - satDecay; sat[i] = sv > 0 ? sv : 0;
          }
        }
      }
      wsum = wacc; wcnt = wc;
      // 水ぎわの しめり(毛細管)
      if ((stepCount & 3) === 0) {
        for (let y = 2; y < NY; y++) {
          let i = y * W + 2;
          for (let x = 2; x < NX; x++, i++) {
            const m = (wet[i - 1] + wet[i + 1] + wet[i - W] + wet[i + W]) * 0.25 - 0.13;
            if (m > wet[i]) wet[i] = m;
          }
        }
      }
      // ---- 6. 崩れる ----
      thermal();
    }

    function talusAt(i) {
      if (d[i] > 0.03) return P.talusUnder;
      return P.talusDry + (P.talusWet - P.talusDry) * wet[i];
    }

    function thermal() {
      const kt = P.kt, kdf = P.kdiff;
      tmp.fill(0);
      for (let y = 1; y <= NY; y++) {
        let i = y * W + 1;
        for (let x = 1; x <= NX; x++, i++) {
          if (r[i] > 0) continue;
          const bi = b[i];
          const ti = talusAt(i);
          // 右
          if (x < NX) pair(i, i + 1, bi, ti, 1);
          if (y < NY) {
            pair(i, i + W, bi, ti, 1);
            if (x < NX) pair(i, i + W + 1, bi, ti, 1.4142);
            if (x > 1) pair(i, i + W - 1, bi, ti, 1.4142);
          }
        }
      }
      function pair(i, j, bi, ti, dist) {
        if (r[j] > 0) return;
        const diff = bi - b[j];
        const wi = d[i] > 0.02, wj = d[j] > 0.02;
        if (wi || wj) { const m = diff * kdf * (wi && wj ? 1 : P.shore) / dist; tmp[i] -= m; tmp[j] += m; }
        const tal = 0.5 * (ti + talusAt(j)) * dist;
        if (diff > tal) {
          const m = (diff - tal) * kt * 0.5;
          tmp[i] -= m; tmp[j] += m;
        } else if (-diff > tal) {
          const m = (-diff - tal) * kt * 0.5;
          tmp[i] += m; tmp[j] -= m;
        }
      }
      for (let y = 1; y <= NY; y++) {
        let i = y * W + 1;
        for (let x = 1; x <= NX; x++, i++) {
          const t = tmp[i];
          if (t !== 0) { b[i] += t; }
        }
      }
    }

    // ---- 外からの操作 ----
    // (gx,gy) はマス単位 (0..NX, 0..NY)
    function addSand(gx, gy, rad, amount) {
      const x0 = Math.max(1, Math.floor(gx - rad * 2)), x1 = Math.min(NX, Math.ceil(gx + rad * 2));
      const y0 = Math.max(1, Math.floor(gy - rad * 2)), y1 = Math.min(NY, Math.ceil(gy + rad * 2));
      const inv = 1 / (rad * rad);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x - 0.5 - gx, dy = y - 0.5 - gy;
        const q = (dx * dx + dy * dy) * inv;
        if (q > 4) continue;
        const i = y * W + x;
        if (r[i] > 0) continue;
        const a = amount * Math.exp(-q * 1.2);
        b[i] = Math.min(30, b[i] + a);
        wet[i] = Math.max(0, wet[i] - 0.4 * a); // 乾いた砂がのる
      }
    }
    function addWater(gx, gy, rad, amount) {
      const x0 = Math.max(1, Math.floor(gx - rad * 2)), x1 = Math.min(NX, Math.ceil(gx + rad * 2));
      const y0 = Math.max(1, Math.floor(gy - rad * 2)), y1 = Math.min(NY, Math.ceil(gy + rad * 2));
      const inv = 1 / (rad * rad);
      let tot = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x - 0.5 - gx, dy = y - 0.5 - gy;
        const q = (dx * dx + dy * dy) * inv;
        if (q > 4) continue;
        tot += Math.exp(-q);
      }
      if (tot <= 0) return;
      const k = amount / tot;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x - 0.5 - gx, dy = y - 0.5 - gy;
        const q = (dx * dx + dy * dy) * inv;
        if (q > 4) continue;
        const i = y * W + x;
        d[i] += k * Math.exp(-q);
      }
    }
    // 雨だれ・水しぶきで 砂がはねる
    function splashErode(gx, gy, rad, amount) {
      const x0 = Math.max(1, Math.floor(gx - rad * 2)), x1 = Math.min(NX, Math.ceil(gx + rad * 2));
      const y0 = Math.max(1, Math.floor(gy - rad * 2)), y1 = Math.min(NY, Math.ceil(gy + rad * 2));
      const inv = 1 / (rad * rad);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x - 0.5 - gx, dy = y - 0.5 - gy;
        const q = (dx * dx + dy * dy) * inv;
        if (q > 4) continue;
        const i = y * W + x;
        if (r[i] > 0 || d[i] < 0.01) continue;
        let e = amount * Math.exp(-q) * hard[i];
        if (b[i] - e < FLOOR + 1.0) e = Math.max(0, b[i] - FLOOR - 1.0);
        b[i] -= e; s[i] += e;
      }
    }

    // obstacles: [{type:'stone', x, y, rx, ry, rot, h}, {type:'stick', pts:[[x,y],...], rad, h}]
    function setObstacles(list) {
      r.fill(0);
      for (const o of list) {
        if (o.type === 'stone') {
          const c = Math.cos(o.rot), sn = Math.sin(o.rot);
          const R = Math.max(o.rx, o.ry) + 1;
          const x0 = Math.max(1, Math.floor(o.x - R)), x1 = Math.min(NX, Math.ceil(o.x + R));
          const y0 = Math.max(1, Math.floor(o.y - R)), y1 = Math.min(NY, Math.ceil(o.y + R));
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const dx = x - 0.5 - o.x, dy = y - 0.5 - o.y;
            const lx = (dx * c + dy * sn) / o.rx, ly = (-dx * sn + dy * c) / o.ry;
            const q = lx * lx + ly * ly;
            if (q >= 1) continue;
            const i = y * W + x;
            const hh = o.h * Math.sqrt(1 - q) + 0.4;
            if (hh > r[i]) r[i] = hh;
          }
        } else if (o.type === 'stick') {
          const pts = o.pts;
          for (let k = 0; k < pts.length - 1; k++) {
            const ax = pts[k][0], ay = pts[k][1], bx = pts[k + 1][0], by = pts[k + 1][1];
            const rad = o.rad * (1 - 0.35 * (k / Math.max(1, pts.length - 1)));
            const x0 = Math.max(1, Math.floor(Math.min(ax, bx) - rad - 1)), x1 = Math.min(NX, Math.ceil(Math.max(ax, bx) + rad + 1));
            const y0 = Math.max(1, Math.floor(Math.min(ay, by) - rad - 1)), y1 = Math.min(NY, Math.ceil(Math.max(ay, by) + rad + 1));
            const ex = bx - ax, ey = by - ay, el = ex * ex + ey * ey || 1;
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
              const px = x - 0.5 - ax, py = y - 0.5 - ay;
              let t = (px * ex + py * ey) / el; t = t < 0 ? 0 : t > 1 ? 1 : t;
              const qx = px - ex * t, qy = py - ey * t;
              const dd = Math.sqrt(qx * qx + qy * qy);
              if (dd > rad) continue;
              const i = y * W + x;
              const hh = o.h * Math.sqrt(1 - (dd / rad) * (dd / rad)) + 0.3;
              if (hh > r[i]) r[i] = hh;
            }
          }
        }
      }
    }

    // ---- 見た目用のパック ----
    // T: 砂の傾き gx, gy, くぼみ(陰), ぬれ  /  Wt: 水深, 水面の傾き x, y, にごり  /  V: 速度 u, v
    function pack(T, Wt, V) {
      let o = 0;
      for (let y = 1; y <= NY; y++) {
        const ym = y > 1 ? -W : 0, yp = y < NY ? W : 0;
        const ym3 = y > 3 ? -3 * W : (1 - y) * W, yp3 = y < NY - 2 ? 3 * W : (NY - y) * W;
        let i = y * W + 1;
        for (let x = 1; x <= NX; x++, i++, o += 4) {
          const xm = x > 1 ? -1 : 0, xp = x < NX ? 1 : 0;
          const bi = b[i];
          let gx, gy;
          if (xm && xp && ym && yp) {
            const a = b[i - W - 1], c = b[i - W + 1], g = b[i + W - 1], k = b[i + W + 1];
            gx = (c + 2 * b[i + 1] + k - a - 2 * b[i - 1] - g) * 0.125;
            gy = (g + 2 * b[i + W] + k - a - 2 * b[i - W] - c) * 0.125;
          } else {
            gx = (b[i + xp] - b[i + xm]) / (xp - xm || 1);
            gy = (b[i + yp] - b[i + ym]) / ((yp - ym) / W || 1);
          }
          const xm3 = x > 3 ? -3 : 1 - x, xp3 = x < NX - 2 ? 3 : NX - x;
          const avg = 0.25 * (b[i + xm3] + b[i + xp3] + b[i + ym3] + b[i + yp3]);
          T[o] = gx; T[o + 1] = gy; T[o + 2] = bi - avg; T[o + 3] = wet[i];
          const di = d[i];
          Wt[o] = (4 * di + d[i + xm] + d[i + xp] + d[i + ym] + d[i + yp]) * 0.125;
          if (di > 0.001) {
            const si = bi + r[i] + di;
            const l = d[i + xm] > 0.001 ? b[i + xm] + r[i + xm] + d[i + xm] : si;
            const rr = d[i + xp] > 0.001 ? b[i + xp] + r[i + xp] + d[i + xp] : si;
            const t = d[i + ym] > 0.001 ? b[i + ym] + r[i + ym] + d[i + ym] : si;
            const bb = d[i + yp] > 0.001 ? b[i + yp] + r[i + yp] + d[i + yp] : si;
            Wt[o + 1] = 0.5 * (rr - l); Wt[o + 2] = 0.5 * (bb - t);
            const c = s[i] / (di + 0.05);
            Wt[o + 3] = c > 1 ? 1 : c;
          } else { Wt[o + 1] = 0; Wt[o + 2] = 0; Wt[o + 3] = 0; }
          V[o] = u[i]; V[o + 1] = v[i]; V[o + 2] = r[i] > 0 ? 1 : 0; V[o + 3] = 0;
        }
      }
    }

    function idx(gx, gy) {
      let x = Math.floor(gx) + 1, y = Math.floor(gy) + 1;
      if (x < 1) x = 1; else if (x > NX) x = NX;
      if (y < 1) y = 1; else if (y > NY) y = NY;
      return y * W + x;
    }
    // なめらかに サンプル
    function sample(arr, gx, gy) {
      let px = gx + 0.5, py = gy + 0.5;
      if (px < 1) px = 1; else if (px > NX - 0.001) px = NX - 0.001;
      if (py < 1) py = 1; else if (py > NY - 0.001) py = NY - 0.001;
      const ix = px | 0, iy = py | 0, tx = px - ix, ty = py - iy;
      const j = iy * W + ix;
      return (arr[j] + (arr[j + 1] - arr[j]) * tx) * (1 - ty) + (arr[j + W] + (arr[j + W + 1] - arr[j + W]) * tx) * ty;
    }

    function stats() {
      let water = 0, wetCells = 0, sed = 0, sand = 0, flow = 0;
      for (let y = 1; y <= NY; y++) for (let x = 1; x <= NX; x++) {
        const i = y * W + x;
        water += d[i]; sed += s[i]; sand += b[i];
        if (d[i] > 0.01) { wetCells++; flow += d[i] * Math.sqrt(u[i] * u[i] + v[i] * v[i]); }
      }
      return { water, wetCells, sed, sand, flow };
    }

    return {
      NX, NY, W, H, P, b, r, d, u, v, wet, hard,
      get s() { return s; },
      step, addSand, addWater, splashErode, setObstacles, pack, idx, sample, stats,
      get steps() { return stepCount; }
    };
  }

  const api = { createSim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SandSim = api;
})(typeof self !== 'undefined' ? self : this);
