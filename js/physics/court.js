// Kort geometrisi — ITF ölçüleri (metre) × ölçek. File yüksekliği standarttır (ölçeklenmez).
// Yerel çerçeve: x = kort boyu (P1 sol x<0, P2 sağ x>0), y = yukarı, z = kort eni.

export const ITF = {
  length: 23.77,            // baseline-baseline
  doublesWidth: 10.97,      // çiftler saha eni
  singlesWidth: 8.23,       // tekler saha eni
  serviceLine: 6.40,        // fileden servis çizgisine
  netCenter: 0.914,         // file orta yüksekliği
  netPost: 1.07,            // direk yüksekliği
  netPostOutside: 0.914,    // direklerin çiftler çizgisinden dışarıda olduğu mesafe
  lineWidth: 0.05,
};

export const SURFACES = {
  hard: { id: 'hard', e: 0.75, mu: 0.35, key: 'surface.hard' },
  regolith: { id: 'regolith', e: 0.45, mu: 0.5, key: 'surface.regolith' },
  clay: { id: 'clay', e: 0.70, mu: 0.5, key: 'surface.clay' },
  grass: { id: 'grass', e: 0.66, mu: 0.3, key: 'surface.grass' },
  energy: { id: 'energy', e: 0.9, mu: 0.2, key: 'surface.energy' },
};

/** Kort ölçeğine göre tüm ölçüleri ve sorgu fonksiyonlarını üretir. */
export function courtGeometry(scale = 2, opts = {}) {
  const s = Math.max(0.5, Math.min(5, Number(scale) || 1));
  const halfLength = (ITF.length / 2) * s;
  const halfSingles = (ITF.singlesWidth / 2) * s;
  const halfDoubles = (ITF.doublesWidth / 2) * s;
  const serviceLine = ITF.serviceLine * s;
  const netCenter = opts.netHeight && opts.netHeight > 0 ? Number(opts.netHeight) : ITF.netCenter;
  const netPost = ITF.netPost + (netCenter - ITF.netCenter); // file yükseltilirse direkler de yükselir
  const netPostOutside = ITF.netPostOutside;
  const netHalfWidth = halfDoubles + netPostOutside;
  const runOffBack = Math.max(4.5, 0.3 * halfLength);   // baseline arkası koşu payı
  const runOffSide = Math.max(2.6, 0.34 * halfDoubles);  // yan koşu payı
  const arenaHalfX = halfLength + runOffBack;
  const arenaHalfZ = halfDoubles + runOffSide;
  const maxHeight = Math.max(50, 2.2 * halfLength);
  const c = {
    shape: 'flat', kind: 'flat',
    scale: s,
    halfLength, halfSingles, halfDoubles, serviceLine,
    netCenter, netPost, netPostOutside, netHalfWidth,
    runOffBack, runOffSide, arenaHalfX, arenaHalfZ, maxHeight,
    lineWidth: Math.max(0.04, 0.035 * Math.sqrt(s)),
    /** File yüksekliği z'ye göre (merkezde netCenter, direklerde netPost). */
    netHeightAt(z) {
      const t = Math.min(1, Math.abs(z) / netHalfWidth);
      return netCenter + (netPost - netCenter) * t * t;
    },
    /** Tekler sahası içinde mi? */
    inSingles(x, z) { return Math.abs(x) <= halfLength + 1e-9 && Math.abs(z) <= halfSingles + 1e-9; },
    /** Çiftler sahası içinde mi? */
    inDoubles(x, z) { return Math.abs(x) <= halfLength + 1e-9 && Math.abs(z) <= halfDoubles + 1e-9; },
    /** Servis karesi içinde mi? (|x| serviceLine, |z| yarı saha) */
    inServiceBox(x, z) { return Math.abs(x) <= serviceLine + 1e-9 && Math.abs(z) <= halfSingles / 2 + 1e-9; },
    /** x'in tarafı: 0 = sol (P1), 1 = sağ (P2). */
    sideOf(x) { return x >= 0 ? 1 : 0; },
    sideSign(playerIdx) { return playerIdx === 0 ? -1 : 1; },
    /** Bir oyuncunun kendi yarısındaki geçerli tekler alanı (x işareti dahil). */
    inValidHalf(playerIdx, x, z) {
      const sg = playerIdx === 0 ? -1 : 1;
      return Math.sign(x) === sg || Math.abs(x) < 1e-9 ? c.inSingles(x, z) : false;
    },
    clampToHalf(playerIdx, x, z) {
      const sg = playerIdx === 0 ? -1 : 1;
      let xx = sg > 0 ? Math.max(0.75, Math.min(arenaHalfX - 1.2, x)) : Math.max(-(arenaHalfX - 1.2), Math.min(-0.75, x));
      const zz = Math.max(-(halfDoubles + runOffSide - 0.8), Math.min(halfDoubles + runOffSide - 0.8, z));
      return [xx, zz];
    },
    /** Servis atış pozisyonu (servis atan oyuncu için): baseline biraz gerisi, çapraz. */
    servePos(playerIdx) {
      const sg = playerIdx === 0 ? -1 : 1;
      return [sg * (halfLength + 0.9), sg * (0.55 + 0.09 * s)];
    },
    /** Karşılama pozisyonu (servis karşılayan): baseline gerisi, ortaya yakın. */
    receivePos(playerIdx) {
      const sg = playerIdx === 0 ? -1 : 1;
      return [sg * (halfLength + 0.8), -sg * (0.35 + 0.05 * s)];
    },
    /** Oyun içi varsayılan "ev" pozisyonu (baseline ortası). */
    homePos(playerIdx) {
      const sg = playerIdx === 0 ? -1 : 1;
      return [sg * (halfLength + 0.55), 0];
    },
  };
  return c;
}

/** Kort ölçeği için anlamlı hazır seçenekler. */
export const COURT_SCALES = [
  { id: 'moon', scale: 2.0, key: 'court.scale.moon' },
  { id: 'standard', scale: 1.0, key: 'court.scale.standard' },
  { id: 'large', scale: 2.5, key: 'court.scale.large' },
  { id: 'compact', scale: 0.72, key: 'court.scale.compact' },
];
