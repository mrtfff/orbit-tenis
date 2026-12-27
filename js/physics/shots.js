// Vuruş tipleri ve vuruş çözücü: hedef noktaya (x,z) düşecek başlangıç hızı + spini bulur.
// Önce dirençsiz balistik tahmin, sonra OrbitCAD RK45 entegratörlü tam fizikle 2–5 düzeltme.
// Spin: topspin (s>0) → ω = s·(up × v̂); slice (s<0) → ters yön (Magnus topu yukarı iter).

import { DEG } from '../core/constants.js';

export const SHOT_TYPES = {
  flat: { id: 'flat', key: 'shot.flat', theta: 4.8, spin: 0 },
  topspin: { id: 'topspin', key: 'shot.topspin', theta: 13, spin: 230 },
  slice: { id: 'slice', key: 'shot.slice', theta: 10, spin: -170 },
  lob: { id: 'lob', key: 'shot.lob', theta: 44, spin: 60 },
  smash: { id: 'smash', key: 'shot.smash', theta: -8, spin: 40 },
};
export const SHOT_IDS = ['flat', 'topspin', 'slice', 'lob', 'smash'];

/** Topspin için dönme vektörü: ω = spinRate · (up × v̂). */
export function spinVectorFor(v0, spinRate) {
  if (!spinRate) return [0, 0, 0];
  const vh = Math.hypot(v0[0], v0[2]);
  if (vh < 1e-9) return [0, 0, 0];
  const vx = v0[0] / vh, vz = v0[2] / vh;
  return [spinRate * vz, 0, -spinRate * vx];
}

/** Dirençsiz balistik: verilen hız ve açıyla yere (ty) düşüş yatay mesafesi. */
function ballisticRange(v, theta, y0, ty, g) {
  const s = Math.sin(theta), c = Math.cos(theta);
  const yDrop = y0 - ty;
  const disc = v * v * s * s + 2 * g * yDrop;
  if (disc < 0) return -1;
  const t = (v * s + Math.sqrt(disc)) / g;
  return v * c * t;
}

/** Düşüş mesafesi D olacak şekilde açıyı [thMin, thMax] içinde arar (smash için aşağı açı). */
function findThetaForRange(v, D, y0, ty, g, thMinDeg, thMaxDeg) {
  const F = (th) => ballisticRange(v, th, y0, ty, g) - D;
  let a = thMinDeg * DEG, fa = F(a);
  for (let d = thMinDeg + 0.5; d <= thMaxDeg + 1e-9; d += 0.5) {
    const b = d * DEG, fb = F(b);
    if (fa === 0) return a;
    if (fa * fb <= 0) {
      let lo = a, hi = b, flo = fa;
      for (let k = 0; k < 44; k++) {
        const m = 0.5 * (lo + hi), fm = F(m);
        if (flo * fm <= 0) hi = m; else { lo = m; flo = fm; }
      }
      return 0.5 * (lo + hi);
    }
    a = b; fa = fb;
  }
  return null;
}

/**
 * Vuruş çözücü: fromPos [x,y,z] → hedef (x,z) yere (y=r) düşsün.
 * opts: { shotType, spinScale, thetaDeg, targetY }
 * Döner: { v0, spin, thetaDeg, speed, flightTime, landing:[x,z], clearance, netHit, shotType } veya null.
 */
export function solveShot(phys, fromPos, target, opts = {}) {
  const type = SHOT_TYPES[opts.shotType] || SHOT_TYPES.flat;
  const g = phys.g0;
  const r = phys.radius;
  const court = phys.court;
  const ty = opts.targetY ?? r;
  const dx = target[0] - fromPos[0], dz = target[1] - fromPos[2];
  const D = Math.hypot(dx, dz);
  if (!(D > 0.05)) return null;
  const ux = dx / D, uz = dz / D;
  const spinRate = (type.spin || 0) * (opts.spinScale ?? 1);
  const spinFor = (v0) => spinVectorFor(v0, spinRate);
  const makeV = (v, th) => [v * Math.cos(th) * ux, v * Math.sin(th), v * Math.cos(th) * uz];
  const yDrop = fromPos[1] - ty;

  const makeResult = (v, th, extra = {}) => {
    const v0 = makeV(v, th);
    const spin = spinFor(v0);
    const st = { pos: [...fromPos], vel: v0, spin };
    const pr = phys.predict(st, { maxTime: 12, sampleDt: 0.02, stopAfterBounces: 1 });
    const b = pr.bounces[0];
    // net üstü açıklığı (x=0 geçişi)
    let clearance = Infinity;
    const sm = pr.samples;
    for (let i = 0; i + 1 < sm.length; i++) {
      if ((sm[i].x < 0 && sm[i + 1].x >= 0) || (sm[i].x > 0 && sm[i + 1].x <= 0)) {
        const f = sm[i].x === sm[i + 1].x ? 0 : (0 - sm[i].x) / (sm[i + 1].x - sm[i].x);
        const yC = sm[i].y + f * (sm[i + 1].y - sm[i].y);
        const zC = sm[i].z + f * (sm[i + 1].z - sm[i].z);
        clearance = yC - r - court.netHeightAt(zC);
        break;
      }
    }
    return {
      v0, spin, thetaDeg: th / DEG, speed: v, flightTime: b ? b.t : (pr.duration || 0),
      landing: b ? [b.x, b.z] : null, clearance, netHit: pr.nets.length > 0, leftArena: !!pr.leftArena,
      shotType: type.id, spinRate, ...extra,
    };
  };

  // --- smash: hızlı ve aşağı doğru; hızı düz vuruşun ~1.5 katı alıp aşağı açıyı çöz
  if (type.id === 'smash' && opts.thetaDeg === undefined && fromPos[1] > ty + 1.1) {
    let ok = false, best = null;
    const denom = D * Math.tan(8 * DEG) - (ty - fromPos[1]);
    if (denom > 0) {
      const vFlat = Math.sqrt(g * D * D / (2 * Math.cos(8 * DEG) ** 2 * denom));
      let vS = vFlat * 1.8;
      for (let tries = 0; tries < 3 && !ok; tries++) {
        const th = findThetaForRange(vS, D, fromPos[1], ty, g, -38, 2);
        if (th === null) { vS *= 0.9; continue; }
        let v = vS;
        for (let it = 0; it < 12; it++) {
          const res = makeResult(v, th);
          if (!res.landing || res.netHit) break;
          const dLand = Math.hypot(res.landing[0] - fromPos[0], res.landing[1] - fromPos[2]);
          if (Math.abs(dLand - D) < 0.06) { ok = true; best = res; break; }
          v *= Math.max(0.75, Math.min(1.3, D / Math.max(dLand, 1e-6)));
        }
        if (!ok) vS *= 0.92;
      }
      if (ok && best && best.thetaDeg <= 0.5) return best;
    }
    // olmadı → aşağıda normal çözücüye düş
  }

  // --- genel çözücü: açıyı sabit tut (tipin açısı), hızı balistik + fizikle çöz
  let theta = (opts.thetaDeg ?? type.theta) * DEG;
  for (let attempt = 0; attempt < 8; attempt++) {
    const denom = D * Math.tan(theta) - (ty - fromPos[1]);
    if (denom <= 1e-6) { theta += 3 * DEG; continue; }
    let v = Math.sqrt(g * D * D / (2 * Math.cos(theta) ** 2 * denom));
    let ok = false, res = null;
    for (let it = 0; it < 14; it++) {
      res = makeResult(v, theta);
      if (!res.landing || res.netHit) { ok = false; break; }
      const dLand = Math.hypot(res.landing[0] - fromPos[0], res.landing[1] - fromPos[2]);
      if (Math.abs(dLand - D) < 0.05) { ok = true; break; }
      v *= Math.max(0.75, Math.min(1.3, D / Math.max(dLand, 1e-6)));
    }
    if (ok && res) {
      // güvenlik: net üstünden geçemiyorsa açıyı yükselt
      if (isFinite(res.clearance) && res.clearance < 0.03 && theta < 70 * DEG) { theta += 2.5 * DEG; continue; }
      return res;
    }
    theta += 2.5 * DEG;
  }
  return null;
}
