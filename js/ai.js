// Robot tenisçi yapay zekâsı — tamamen headless (engine tarafından yönetilir).
// Manyetik ayakkabılı robotlar kendi yarılarında koşar; topun geleceğini (engine.pred) okuyup
// uygun vuruş anını seçer, 5 vuruştan birini planlar (düz/topspin/slice/lob/smaç) ve hedefe çözer.
// Zorluk profili + AI eğitimi seviyesi (antrenman) isabeti, hızı ve hata oranını belirler.

import { clamp } from './core/constants.js';
import { gaussian } from './physics/rand.js';

export const AI_PROFILES = {
  easy: { key: 'ai.easy', aimErr: 1.75, react: 0.44, foot: 0.82, errRate: 0.15, serveErr: 0.12, smashProb: 0.35, lobProb: 0.2 },
  normal: { key: 'ai.normal', aimErr: 1.2, react: 0.27, foot: 0.93, errRate: 0.11, serveErr: 0.06, smashProb: 0.62, lobProb: 0.28 },
  hard: { key: 'ai.hard', aimErr: 0.78, react: 0.17, foot: 1.0, errRate: 0.07, serveErr: 0.035, smashProb: 0.82, lobProb: 0.3 },
};

/** Eğitim seviyesinin (0–10) AI yeteneklerine etkisi. */
export function trainedSkills(profile, level = 0) {
  const lvl = clamp(Number(level) || 0, 0, 10);
  return {
    aimErr: profile.aimErr * (1 - 0.035 * lvl),
    react: profile.react * (1 - 0.022 * lvl),
    foot: profile.foot * (1 + 0.008 * lvl),
    errRate: profile.errRate * (1 - 0.05 * lvl),
    serveErr: profile.serveErr * (1 - 0.05 * lvl),
    level: lvl,
  };
}

export class RobotAI {
  constructor(index, { side, rng, difficulty = 'normal', trainingLevel = 0 } = {}) {
    const prof = AI_PROFILES[difficulty] || AI_PROFILES.normal;
    const sk = trainedSkills(prof, trainingLevel);
    this.index = index;
    this.side = side; // -1 sol (x<0, P1), +1 sağ (x>0, P2)
    this.rng = rng;
    this.difficulty = difficulty;
    this.aimErr = sk.aimErr;
    this.reactTime = sk.react;
    this.foot = sk.foot;
    this.errRate = sk.errRate;
    this.serveErr = sk.serveErr;
    this.smashProb = prof.smashProb;
    this.lobProb = prof.lobProb;
    this.trainingLevel = sk.level;
    this.vmaxBase = 4.7 * this.foot; // m/s (manyetik ayakkabı; yavaş süzülme, köşe vuruşları winner olabilir)
    this.accel = 16;
    this.reach = 1.62;         // yatay erişim (kol + raket) [m]
    this.reachHigh = 3.2;      // smaç için dikey erişim [m]
    this.x = 0; this.z = 0; this.vx = 0; this.vz = 0;
    this.target = [0, 0];
    this.plan = null;
    this.react = 0;
    this.seenHit = -1;
    this.swing = 0;            // animasyon: vuruş sonrası geri sayım [s]
    this.lastShotType = 'flat';
    this.servePlan = null;
    this.shotCounts = { flat: 0, topspin: 0, slice: 0, lob: 0, smash: 0 };
    this.counters = { plans: 0, bailOut: 0, noCandidate: 0, emergency: 0 };
  }

  placeAt(x, z) { this.x = x; this.z = z; this.vx = 0; this.vz = 0; this.target = [x, z]; }

  /** Top erişim alanında mı? (top kendi yarısında olmalı) */
  inReach(p) {
    if (this.side * p[0] <= 0.1) return false;
    if (p[1] < 0.08 || p[1] > this.reachHigh) return false;
    return Math.hypot(p[0] - this.x, p[2] - this.z) <= this.reach + 0.18;
  }

  _moveTo(engine, tx, tz, dt, slow = false) {
    const court = engine.court;
    const [cx, cz] = court.clampToHalf(this.index, tx, tz);
    const dx = cx - this.x, dz = cz - this.z;
    const dist = Math.hypot(dx, dz);
    const vmax = this.vmaxBase * (slow ? 0.5 : 1);
    let desX = 0, desZ = 0;
    if (dist > 0.04) {
      const sp = Math.min(vmax, dist / Math.max(dt, 1e-4));
      desX = dx / dist * sp; desZ = dz / dist * sp;
    }
    const ax = desX - this.vx, az = desZ - this.vz;
    const am = Math.hypot(ax, az), amax = this.accel * dt;
    if (am > amax) { this.vx += ax / am * amax; this.vz += az / am * amax; } else { this.vx = desX; this.vz = desZ; }
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    const [fx, fz] = court.clampToHalf(this.index, nx, nz);
    if (Math.abs(fx - nx) > 1e-9) this.vx = 0;
    if (Math.abs(fz - nz) > 1e-9) this.vz = 0;
    this.x = fx; this.z = fz;
    void vmax;
  }

  /** Raket vuruşu bildirimi (kendi veya rakibin). */
  onHit(engine, own) {
    if (own) {
      this.seenHit = engine.hitSerial;
      this.react = 0;
      this.plan = null;
      this.swing = 0.34;
    }
  }

  // ------------------------------------------------------------------ servis
  updateServe(engine, dt, isServer) {
    if (isServer) {
      const sp = engine.court.servePos(this.index);
      this.target = sp;
      const d = Math.hypot(sp[0] - this.x, sp[1] - this.z);
      if (!engine.serve.tossed) {
        this._moveTo(engine, sp[0], sp[1], dt, d < 0.3);
        if (d < 0.25) { this._prepareServePlan(engine); return { type: 'toss' }; }
        return null;
      }
      this._moveTo(engine, sp[0], sp[1], dt, true);
      const st = engine.ball.state;
      if (!engine.serve.hit && st.vel[1] < 0 && this.inReach(st.pos)) {
        if (!this.servePlan) this._prepareServePlan(engine);
        return { type: 'hit', shot: this.servePlan, serve: true };
      }
      if (!engine.serve.hit && st.vel[1] < 0 && st.pos[1] < 1.25 && this.side * st.pos[0] > 0.1) {
        if (!this.servePlan) this._prepareServePlan(engine);
        return { type: 'hit', shot: this.servePlan, serve: true }; // geç kaldıysa yine dene
      }
      return null;
    }
    const rp = engine.court.receivePos(this.index);
    this.target = rp;
    const d = Math.hypot(rp[0] - this.x, rp[1] - this.z);
    this._moveTo(engine, rp[0], rp[1], dt, d < 0.35);
    return null;
  }

  _prepareServePlan(engine) {
    const c = engine.court, hs = c.halfSingles, sl = c.serviceLine;
    const rng = this.rng;
    const shotType = rng() < 0.55 ? 'topspin' : 'flat';
    let tx = -this.side * sl * (0.55 + 0.4 * rng());
    let tz = (rng() < 0.5 ? -1 : 1) * (hs * 0.28 + hs * 0.22 * rng());
    tx += gaussian(rng) * this.aimErr * 0.35;
    tz += gaussian(rng) * this.aimErr * 0.7;
    let errorMode = null;
    if (rng() < this.serveErr) {
      errorMode = rng() < 0.5 ? 'net' : 'out';
      if (errorMode === 'out') tx = -this.side * (sl + 1.6 + 3.2 * rng());
    }
    this.servePlan = { shotType, target: [tx, tz], errorMode, spinScale: 1 };
  }

  // ------------------------------------------------------------------ ralli
  updateRally(engine, dt) {
    const rules = engine.match, c = engine.court, ball = engine.ball;
    if (this.seenHit !== engine.hitSerial) {
      this.seenHit = engine.hitSerial;
      this.react = this.reactTime;
      this.plan = null;
    }
    if (ball.active && this.seenHit >= 0 && this.react > 0) {
      this.react -= dt;
      this._moveTo(engine, this.target[0], this.target[1], dt, true);
      return null;
    }
    const st = ball.state;
    const onMySide = this.side * st.pos[0] > 0.2;
    // Kendi vuruşum henüz rakip yarıda geçerli sekme yapmadıysa: vuruş hakkım yok, toparlanma pozisyonuna dön
    if (rules.lastHitter === this.index && !rules.validBounce) {
      this.plan = null;
      const home = c.homePos(this.index);
      this.target = home;
      this._moveTo(engine, home[0], home[1], dt);
      return null;
    }
    // Plan yoksa / bayatsa yeniden planla
    if (!this.plan && engine.pred) this._makePlan(engine, engine.pred);
    if (this.plan) {
      // vuruş zamanı geçtiyse ve top hâlâ erişimde değilse planı iptal et
      if (engine.time > this.plan.hitAbsT + 0.75 && !this.inReach(st.pos)) this.plan = null;
      else this._moveTo(engine, this.plan.stand[0], this.plan.stand[1], dt);
    } else if (engine.pred) {
      const b0 = engine.pred.bounces[0];
      const home = c.homePos(this.index);
      let tx = home[0], tz = 0;
      if (b0 && c.sideOf(b0.x) === this.index) { tx = clamp(b0.x + this.side * 0.9, -c.arenaHalfX + 1.5, c.arenaHalfX - 1.5); tz = clamp(b0.z, -c.halfDoubles, c.halfDoubles); }
      this.target = [tx, tz];
      this._moveTo(engine, tx, tz, dt);
    }
    // Vuruş: top erişimde, kural izin veriyor ve plan var (ya da acil durum)
    if (ball.active && onMySide && rules.canHit(this.index) && this.inReach(st.pos)) {
      if (!this.plan) {
        // plansız yakaladı: güvenli düz vuruş (hedef: rakip sahanın ortası)
        this.counters.emergency += 1;
        const hl = c.halfLength, hs = c.halfSingles;
        this.plan = { shotType: st.pos[1] >= 1.95 ? 'smash' : 'flat', target: [-this.side * hl * 0.62, (rng2(this.rng) - 0.5) * hs], errorMode: null, spinScale: 1, hitAbsT: engine.time };
      }
      if (engine.time >= this.plan.hitAbsT - 0.07) {
        const shot = {
          shotType: this.plan.shotType, target: [...this.plan.target],
          errorMode: this.plan.errorMode, spinScale: this.plan.spinScale,
        };
        this.plan = null;
        return { type: 'hit', shot };
      }
    }
    return null;
  }

  _makePlan(engine, pred) {
    this.plan = null;
    const c = engine.court, rules = engine.match, rng = this.rng;
    const hl = c.halfLength, hs = c.halfSingles;
    const samples = pred.samples;
    if (!samples || samples.length < 2) return;
    const lastHitter = rules.lastHitter;
    const b0 = pred.bounces[0];
    // Rakibin gönderdiği top aut/file olacaksa dokunma (geçerli sekme yoksa)
    if (!rules.validBounce && lastHitter !== null && lastHitter !== this.index) {
      if (b0 && c.sideOf(b0.x) === this.index && !c.inSingles(b0.x, b0.z)) { this.counters.bailOut++; return; } // aut
      if (!b0 && pred.nets.length) { this.counters.bailOut++; return; } // file
      if (!b0 && pred.leftArena && !pred.nets.length) { this.counters.bailOut++; return; } // saha dışına uçuyor
      // Rakibin vuruşu benim sahamda geçerli alana düşmüyorsa (başka tarafa gidiyorsa) dokunma
      if (b0 && c.sideOf(b0.x) !== this.index) { this.counters.bailOut++; return; }
    }
    // Aday vuruş anları: top benim yarımda, erişilebilir yükseklikte, saha içinde
    const tEnd = pred.leftArena ? pred.leftArena.t : pred.duration;
    let best = null, bestScore = -Infinity;
    for (const s of samples) {
      if (s.t < 0.04 || s.t > tEnd) continue;
      if (this.side * s.x <= 0.35) continue;
      if (s.y < 0.32 || s.y > this.reachHigh - 0.2) continue;
      // sekme sonrası mı? (topun o ana kadar kaç kez sektini örneklerden çıkar)
      const bouncesSoFar = samples.filter((q) => q.bounce && q.t <= s.t).length;
      const afterBounce = (rules.bouncesOnSide[this.index] + bouncesSoFar) >= 1;
      // erişim süresi
      const [stx, stz] = c.clampToHalf(this.index, s.x + this.side * 0.35, s.z);
      const dist = Math.hypot(stx - this.x, stz - this.z);
      const arrival = dist / this.vmaxBase + 0.12;
      if (arrival > s.t + 0.1) continue;
      const h = s.y;
      const smash = h >= 1.95 && h <= this.reachHigh - 0.1;
      let score = -Math.abs(h - (smash ? 2.25 : 1.15)) - 0.06 * s.t;
      if (afterBounce) score += 0.7;
      if (smash) score += 0.45;
      // topun ikinci sekmesine (veya çıkışına) çok yakın olmasın
      if (bouncesSoFar + rules.bouncesOnSide[this.index] >= 1) score += 0.15;
      if (score > bestScore) { bestScore = score; best = { s, stx, stz, smash, afterBounce }; }
    }
    if (!best) { this.counters.noCandidate++; return; }
    const s = best.s;
    const hitAbsT = engine.time + s.t;
    // --- vuruş tipi ve hedef seçimi
    const opp = engine.ais[1 - this.index];
    const oppNearNet = Math.abs(opp.x) < c.serviceLine * 0.9;
    const openDir = opp.z >= 0 ? -1 : 1; // rakibin uzak köşesi
    let shotType, tx, tz;
    const r = rng();
    if (best.smash && r < this.smashProb) {
      shotType = 'smash';
      tx = -this.side * hl * (0.5 + 0.32 * rng());
      tz = openDir * hs * (0.35 + 0.45 * rng());
    } else if (oppNearNet && r < this.lobProb) {
      shotType = 'lob';
      tx = -this.side * hl * (0.8 + 0.12 * rng());
      tz = openDir * hs * (0.15 + 0.35 * rng());
    } else {
      const w = rng();
      shotType = w < 0.36 ? 'flat' : w < 0.72 ? 'topspin' : 'slice';
      tx = -this.side * hl * (0.6 + 0.3 * rng());
      tz = openDir * hs * (0.22 + 0.5 * rng());
      if (shotType === 'slice' && oppNearNet && rng() < 0.35) tx = -this.side * hl * (0.28 + 0.16 * rng()); // kısa slice
    }
    // nişan hatası
    tx += gaussian(rng) * this.aimErr * 0.5;
    tz += gaussian(rng) * this.aimErr;
    // Hata olasılığı: temel hata oranı × baskı (uzun ralli) × zorluk (topa zor yetişme)
    const distToCand = Math.hypot(best.stx - this.x, best.stz - this.z);
    const arrivalNeeded = distToCand / this.vmaxBase + 0.12;
    const stretched = arrivalNeeded > 0.78 * s.t;
    const pressure = (1 + Math.max(0, rules.rallyHits - 8) * 0.16) * (stretched ? 2.4 : 1);
    const errProb = Math.min(0.65, this.errRate * pressure);
    let errorMode = null;
    if (rng() < errProb) {
      errorMode = rng() < 0.45 ? 'net' : 'out';
      if (errorMode === 'out') {
        if (rng() < 0.5) tx = -this.side * (hl + 0.7 + 1.8 * rng());
        else tz = Math.sign(tz || 1) * (hs + 0.5 + 1.3 * rng());
      }
    }
    this.plan = {
      hitAbsT, hitX: s.x, hitY: s.y, hitZ: s.z,
      stand: [best.stx, best.stz],
      shotType, target: [tx, tz], errorMode,
      spinScale: 0.92 + 0.16 * rng(),
      forSerial: engine.hitSerial,
    };
    this.target = this.plan.stand;
    this.counters.plans += 1;
  }
}

function rng2(rng) { return rng(); }
