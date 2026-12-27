// TÜM GEZEGEN KORT (küre-gezegen): küçük bir "kort-gezegen"in (yarıçap Rc) TÜM YÜZEYİ oyun alanıdır.
// Oyuncular manyetik ayakkabılarla dış yüzeyde, zıt yarımkürelerde oynar: ORBIT-1 α<0, ORBIT-2 α>0.
// File, kürenin tam ortasından (α=0 ekvator düzlemi, x=0) geçen ve yüzeyden dışa doğru hNet kadar uzanan
// çepeçevre dairesel bir çittir (x=0 düzleminde Rc ≤ ρ ≤ Rc+hNet halkası). Gezegenden uzaya kaçan top auttur.
// Sahanın "çizgi dışı" yoktur: her yarımkürenin her noktası geçerli oyun alanıdır.
//
// Koordinatlar: küre merkezi orijin. Bir yüzey noktası (α, β) ile verilir:
//   dir(α,β) = ( sin α , cos α · sin β , cos α · cos β )
//   α ∈ [−90°, +90°] : kutuptan kutba eksen (kutuplar ±X; α=0 ekvator = file düzlemi)
//   β ∈ (−180°, 180°] : ekvator boyunca açı / boylam (+β yukarı +Y, β=0 ön +Z)
// Harita (rapor / ısı haritası) koordinatları: mx = Rc·α, mz = Rc·β (yay uzunluğu, metre).

import { DEG, clamp } from '../core/constants.js';

export const SPHERE_DEFAULTS = {
  radius: 15,              // Rc [m]
  netHeight: 1.0,          // ekvator çiti yüksekliği [m]
  serviceAlpha: 33.4 * DEG, // servis yayı (ekvatordan açısal uzaklık; görsel işaret)
  alphaMax: Math.PI / 2 - 0.035, // oyuncular kutuplara en fazla bu kadar yaklaşabilir (~88°)
  escapeAltitude: 250,     // güvenlik sınırı: yüzeyden bu kadar uzaklaşan top kesin "uzaya kaçtı / aut" (Rc+250 m)
  escapeAboveNet: 3.0,     // ASIL kural: file çitinin bu kadar üstünde, dışa giden ve BAĞLI OLMAYAN (enerji ≥ 0) yörünge aut sayılır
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
  const alphaNet = Math.max(3.5 * DEG, (hNet + 0.45) / Rc);  // oyuncu file çitine bu açıdan yaklaşamaz
  const alphaMax = SPHERE_DEFAULTS.alphaMax;                  // kutuplara ~2° kalır
  const alphaS = clamp(SPHERE_DEFAULTS.serviceAlpha, 8 * DEG, 75 * DEG); // servis yayı (görsel)
  const escapeDist = SPHERE_DEFAULTS.escapeAltitude;          // yüzeyden [m]
  const H = Math.PI / 2, PI = Math.PI;
  const c = {
    shape: 'sphere', kind: 'sphere', wholePlanet: true,
    Rc, netCenter: hNet, netHeight: hNet, netCenterH: hNet, netPost: hNet + 0.05, netHalfWidth: Rc * PI,
    alphaNet, alphaMax, alphaS, serviceAlpha: alphaS, escapeDist,
    // tüm yüzey: boylam ±π, enlem ±π/2
    alphaL: H, betaS: PI, betaD: PI,
    halfLength: Rc * H, halfSingles: Rc * PI, halfDoubles: Rc * PI, serviceLine: Rc * alphaS,
    runOffBack: 0, runOffSide: 0, arenaHalfX: Rc * H, arenaHalfZ: Rc * PI,
    circumference: 2 * PI * Rc, poleToPole: PI * Rc, area: 4 * PI * Rc * Rc, poleToEquator: Rc * H,
    lineWidth: 0.06,
    alpha: { net: alphaNet, max: alphaMax, service: alphaS, H, PI },
    /** Harita (eşdikdörtgen / equirectangular) sınırları: x = Rc·α ∈ ±πRc/2, z = Rc·β ∈ ±πRc */
    map: { x0: -Rc * H, x1: Rc * H, z0: -Rc * PI, z1: Rc * PI },
    // ---- sorgular (yön veya konum)
    dir(a, b) { return sphereDir(a, b); },
    pos(a, b) { const d = sphereDir(a, b); return [d[0] * Rc, d[1] * Rc, d[2] * Rc]; },
    anglesOf(p) { return sphereAngles(p); },
    /** TÜM GEZEGEN KORT: yüzeydeki her nokta geçerli oyun alanıdır. */
    inSinglesDir() { return true; },
    inDoublesDir() { return true; },
    inCourtDir() { return true; },
    inServiceDir() { return true; },
    /** Yön hangi yarımkürede? 0 = α<0 (ORBIT-1), 1 = α>0 (ORBIT-2). */
    sideOfDir(d) { return d[0] >= 0 ? 1 : 0; },
    sideOfPos(p) { return p[0] >= 0 ? 1 : 0; },
    sideOf(x) { return x >= 0 ? 1 : 0; },
    /** Bir yönün oyuncunun (kendi yarımküresinin) oynanabilir bölgesine kırpılması → [alpha, beta]. */
    clampAngles(playerIdx, alpha, beta) {
      const sg = playerIdx === 0 ? -1 : 1;
      const a = sg < 0 ? clamp(alpha, -alphaMax, -alphaNet) : clamp(alpha, alphaNet, alphaMax);
      const b = Math.atan2(Math.sin(beta), Math.cos(beta)); // boylam serbest, yalnızca (−π, π]
      return [a, b];
    },
    clampDir(playerIdx, d) { const { alpha, beta } = sphereAngles(d); const [a, b] = c.clampAngles(playerIdx, alpha, beta); return sphereDir(a, b); },
    /** Yüzey noktası için yerel çerçeve: up (radyal), eAlpha (artan α), eBeta (artan β = yükseklik/boylam yönü). */
    frame(a, b) {
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      return { up: [sa, ca * sb, ca * cb], eAlpha: [ca, -sa * sb, -sa * cb], eBeta: [0, cb, -sb] };
    },
    frameOfDir(d) { const { alpha, beta } = sphereAngles(d); return c.frame(alpha, beta); },
    /** (α,β) → harita koordinatı {mx, mz} */
    mapOf(a, b) { return { x: Rc * a, z: Rc * b }; },
    // ---- pozisyonlar (yön ve 3B nokta): oyuncular kendi yarımkürelerinde
    serveDir(playerIdx) { const sg = playerIdx === 0 ? -1 : 1; return sphereDir(sg * 76 * DEG, 0); },   // kutba yakın (servis arkası)
    receiveDir(playerIdx) { const sg = playerIdx === 0 ? -1 : 1; return sphereDir(sg * 45 * DEG, 0); }, // yarımküre ortası
    homeDir(playerIdx) { const sg = playerIdx === 0 ? -1 : 1; return sphereDir(sg * 47 * DEG, 0); },
    recoveryDir(playerIdx) { const sg = playerIdx === 0 ? -1 : 1; return sphereDir(sg * 38 * DEG, 0); },
    dirToPos(d) { return [d[0] * Rc, d[1] * Rc, d[2] * Rc]; },
    servePos(playerIdx) { return c.dirToPos(c.serveDir(playerIdx)); },
    receivePos(playerIdx) { return c.dirToPos(c.receiveDir(playerIdx)); },
    homePos(playerIdx) { return c.dirToPos(c.homeDir(playerIdx)); },
    /** Harita koordinatları (rapor/ısı) */
    toMap(p) { const { alpha, beta, d } = sphereAngles(p); return { mx: Rc * alpha, mz: Rc * beta, alpha, beta, d }; },
    mapBounds() { return c.map; },
    label: null,
  };
  Object.defineProperty(c, 'scale', { get: () => 1 });
  return c;
}

/** Küre kütlesi: yüzey çekimi g0 için μ = g0·Rc². */
export function sphereMu(g0, Rc) { return g0 * Rc * Rc; }
