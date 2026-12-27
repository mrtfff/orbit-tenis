// Küre kort geometrisi: küçük bir "kort-gezegen" (yarıçap Rc). Oyuncular manyetik ayakkabılarla dış yüzeyde,
// biri α<0 (ORBIT-1), diğeri α>0 (ORBIT-2) yarımküresinde oynar. File, kürenin tam ortasından (α=0 ekvator
// düzlemi, x=0) geçen ve yüzeyden dışa doğru hNet kadar uzanan çepeçevre dairesel bir çittir (x=0 düzleminde
// Rc ≤ ρ ≤ Rc+hNet halkası).
//
// Koordinatlar: küre merkezi orijin. Bir yüzey noktası (α, β) ile verilir:
//   dir(α,β) = ( sin α , cos α · sin β , cos α · cos β )
//   α ∈ [−90°, +90°] : kort boyu yönü (kutuplar ±X; α=0 ekvator = file düzlemi)
//   β ∈ (−180°, 180°] : ekvator boyunca açı (+β yukarı +Y, β=0 ön +Z)
// Harita (rapor / ısı haritası / teknik çizim) koordinatları: mx = Rc·α, mz = Rc·β (yay uzunluğu, metre) —
// yani rapor "küre yüzeyinin açılımı"dır; düz kort alanlarıyla (halfLength, halfSingles, ...) aynı arayüz.

import { DEG, clamp } from '../core/constants.js';

export const SPHERE_DEFAULTS = {
  radius: 15,          // Rc [m]
  netHeight: 1.0,      // ekvator çiti yüksekliği [m]
  alphaL: 62 * DEG,    // baseline açısı (ekvatordan)
  betaS: 30 * DEG,     // tekler yan çizgisi (ekvatorda)
  betaD: 40 * DEG,     // çiftler yan çizgisi
  serviceFrac: 0.5385, // servis çizgisi / baseline oranı
  runoffAlpha: 12 * DEG,
  runoffBeta: 7 * DEG,
  escapeDist: 90,      // küre merkezinden bu kadar uzaklaşan top "saha dışı" sayılır [m]
};

/** (α,β) → birim yön vektörü. */
export function sphereDir(alpha, beta) {
  const ca = Math.cos(alpha), sa = Math.sin(alpha), cb = Math.cos(beta), sb = Math.sin(beta);
  return [sa, ca * sb, ca * cb];
}
/** Konum vektörü → {alpha, beta, r, d}. */
export function sphereAngles(pos) {
  const r = Math.hypot(pos[0], pos[1], pos[2]) || 1e-12;
  const d = [pos[0] / r, pos[1] / r, pos[2] / r];
  const alpha = Math.asin(clamp(d[0], -1, 1));
  const beta = Math.atan2(d[1], d[2]);
  return { alpha, beta, r, d };
}
/** İki yön arasındaki merkez açı [rad]. */
export function sphereAngleBetween(d1, d2) {
  const n1 = Math.hypot(d1[0], d1[1], d1[2]) || 1, n2 = Math.hypot(d2[0], d2[1], d2[2]) || 1;
  return Math.acos(clamp((d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2]) / (n1 * n2), -1, 1));
}

/** Küre kort parametreleri (ayarlardan: radius, netHeight). */
export function sphereCourt(opts = {}) {
  const Rc = clamp(Number(opts.radius) || SPHERE_DEFAULTS.radius, 5, 80);
  const hNet = clamp(Number(opts.netHeight) || SPHERE_DEFAULTS.netHeight, 0.3, 4);
  const alphaL = SPHERE_DEFAULTS.alphaL, betaS = SPHERE_DEFAULTS.betaS, betaD = SPHERE_DEFAULTS.betaD;
  const alphaS = alphaL * SPHERE_DEFAULTS.serviceFrac;
  const alphaNet = Math.max(3.5 * DEG, (hNet + 0.45) / Rc);          // oyuncu file çitine bu açıdan yaklaşamaz
  const alphaMax = Math.min(Math.PI / 2 - 2 * DEG, alphaL + SPHERE_DEFAULTS.runoffAlpha);
  const betaMax = betaD + SPHERE_DEFAULTS.runoffBeta;
  const escapeDist = SPHERE_DEFAULTS.escapeDist;
  const runOffBack = Rc * SPHERE_DEFAULTS.runoffAlpha, runOffSide = Rc * SPHERE_DEFAULTS.runoffBeta;
  const c = {
    shape: 'sphere', kind: 'sphere',
    Rc, netCenter: hNet, netHeight: hNet, netCenterH: hNet, netPost: hNet + 0.05, netHalfWidth: Rc * betaMax,
    alphaL, alphaS, betaS, betaD, alphaNet, alphaMax, betaMax, escapeDist,
    // harita (açılım) ölçüleri — rapor/ısı haritası/teknik çizim düz kort alanlarını kullanır:
    halfLength: Rc * alphaL, halfSingles: Rc * betaS, halfDoubles: Rc * betaD, serviceLine: Rc * alphaS,
    runOffBack, runOffSide, arenaHalfX: Rc * alphaMax, arenaHalfZ: Rc * betaMax,
    lineWidth: 0.06, netCenter_: hNet,
    alpha: { L: alphaL, S: alphaS, S_single: betaS, D: betaD, net: alphaNet, max: alphaMax, betaMax, runoffA: SPHERE_DEFAULTS.runoffAlpha, runoffB: SPHERE_DEFAULTS.runoffBeta },
    // ---- sorgular (yön veya konum)
    dir(a, b) { return sphereDir(a, b); },
    pos(a, b) { const d = sphereDir(a, b); return [d[0] * Rc, d[1] * Rc, d[2] * Rc]; },
    anglesOf(p) { return sphereAngles(p); },
    /** Yön tekler sahası içinde mi? */
    inSinglesDir(d) { const a = Math.asin(clamp(d[0], -1, 1)), b = Math.atan2(d[1], d[2]); return Math.abs(a) <= alphaL + 1e-9 && Math.abs(b) <= betaS + 1e-9; },
    inDoublesDir(d) { const a = Math.asin(clamp(d[0], -1, 1)), b = Math.atan2(d[1], d[2]); return Math.abs(a) <= alphaL + 1e-9 && Math.abs(b) <= betaD + 1e-9; },
    inServiceDir(d) { const a = Math.asin(clamp(d[0], -1, 1)), b = Math.atan2(d[1], d[2]); return Math.abs(a) <= alphaS + 1e-9 && Math.abs(b) <= betaS / 2 + 1e-9; },
    /** Yön hangi yarımkürede? 0 = α<0 (ORBIT-1), 1 = α>0 (ORBIT-2). */
    sideOfDir(d) { return d[0] >= 0 ? 1 : 0; },
    sideOfPos(p) { return p[0] >= 0 ? 1 : 0; },
    /** Düz kort uyumluluğu: harita koordinatına göre yarı. */
    sideOf(x) { return x >= 0 ? 1 : 0; },
    sideOfAngles(a, b) { return sphereDir(a, b)[0] >= 0 ? 1 : 0; },
    /** Bir yönün oyuncu için oynanabilir bölgeye kırpılması → [alpha, beta]. */
    clampAngles(playerIdx, alpha, beta) {
      const sg = playerIdx === 0 ? -1 : 1;
      let a = alpha, b = Math.atan2(Math.sin(beta), Math.cos(beta));
      if (sg < 0) a = clamp(a, -alphaMax, -alphaNet); else a = clamp(a, alphaNet, alphaMax);
      b = clamp(b, -betaMax, betaMax);
      return [a, b];
    },
    clampDir(playerIdx, d) { const { alpha, beta } = sphereAngles(d); const [a, b] = c.clampAngles(playerIdx, alpha, beta); return sphereDir(a, b); },
    /** Yüzey noktası için yerel çerçeve: up (radyal), eAlpha (artan α), eBeta (artan β). */
    frame(a, b) {
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      return { up: [sa, ca * sb, ca * cb], eAlpha: [ca, -sa * sb, -sa * cb], eBeta: [0, cb, -sb] };
    },
    frameOfDir(d) { const { alpha, beta } = sphereAngles(d); return c.frame(alpha, beta); },
    // ---- pozisyonlar (yön ve 3B nokta)
    serveDir(playerIdx) { const sg = playerIdx === 0 ? -1 : 1; return sphereDir(sg * Math.min(alphaMax, alphaL + 3.5 * DEG), 0); },
    receiveDir(playerIdx) { const sg = playerIdx === 0 ? -1 : 1; return sphereDir(sg * (alphaL - 3 * DEG), 0); },
    homeDir(playerIdx) { const sg = playerIdx === 0 ? -1 : 1; return sphereDir(sg * alphaL * 0.55, 0); },
    recoveryDir(playerIdx) { const sg = playerIdx === 0 ? -1 : 1; return sphereDir(sg * alphaL * 0.72, 0); },
    dirToPos(d) { return [d[0] * Rc, d[1] * Rc, d[2] * Rc]; },
    servePos(playerIdx) { return c.dirToPos(c.serveDir(playerIdx)); },
    receivePos(playerIdx) { return c.dirToPos(c.receiveDir(playerIdx)); },
    homePos(playerIdx) { return c.dirToPos(c.homeDir(playerIdx)); },
    /** Harita koordinatları (rapor/ısı) */
    toMap(p) { const { alpha, beta, d } = sphereAngles(p); return { mx: Rc * alpha, mz: Rc * beta, alpha, beta, d }; },
    mapBounds() { return { x0: -Rc * alphaL - 2, x1: Rc * alphaL + 2, z0: -Rc * betaS - 2, z1: Rc * betaS + 2 }; },
    label: null,
  };
  Object.defineProperty(c, 'scale', { get: () => 1 });
  return c;
}

/** Küre kütlesi: yüzey çekimi g0 için μ = g0·Rc². */
export function sphereMu(g0, Rc) { return g0 * Rc * Rc; }
