// Küre kort robot AI'ı: oyuncular küre yüzeyinde (birim yön `dir` ile) manyetik ayakkabılarla hareket eder.
// Topun geleceği küre fiziğiyle öngörülür (engine.pred); uygun vuruş anı, 5 vuruş tipi ve hedef (α,β) seçilir.
// (Düz kort AI'ı ai.js'te; zorluk profilleri ve eğitim etkisi aynı.)

import { clamp, dot, cross } from './core/constants.js';
import { gaussian } from './physics/rand.js';
import { sphereDir, sphereAngles, sphereAngleBetween } from './physics/sphere_court.js';
import { AI_PROFILES, trainedSkills } from './ai.js';

const norm3 = (v) => Math.hypot(v[0], v[1], v[2]) || 1e-12;
const normalize3 = (v) => { const n = norm3(v); return [v[0] / n, v[1] / n, v[2] / n]; };

export class RobotAISphere {
  constructor(index, { side, rng, difficulty = 'normal', trainingLevel = 0, court } = {}) {
    const prof = AI_PROFILES[difficulty] || AI_PROFILES.normal;
    const sk = trainedSkills(prof, trainingLevel);
    this.index = index;
    this.side = side; // −1: α<0 (ORBIT-1), +1: α>0 (ORBIT-2)
    this.court = court; this.Rc = court.Rc;
    this.rng = rng;
    this.difficulty = difficulty;
    this.aimErr = sk.aimErr; this.reactTime = sk.react; this.foot = sk.foot; this.errRate = sk.errRate; this.serveErr = sk.serveErr;
    this.smashProb = prof.smashProb; this.lobProb = prof.lobProb; this.trainingLevel = sk.level;
    this.vmaxBase = 4.7 * this.foot; // m/s (manyetik ayakkabı)
    this.accel = 16;
    this.reach = 1.62; this.reachHigh = 3.2;
    this.dir = [this.side, 0, 0]; // birim konum (küre üzerinde)
    this.pos3 = [this.side * this.Rc, 0, 0];
    this.targetDir = this.dir;
    this.vel3 = [0, 0, 0];
    this.plan = null; this.react = 0; this.seenHit = -1; this.swing = 0; this.lastShotType = 'flat'; this.servePlan = null;
    this.shotCounts = { flat: 0, topspin: 0, slice: 0, lob: 0, smash: 0 };
    this.counters = { plans: 0, bailOut: 0, noCandidate: 0, emergency: 0 };
  }

  placeAtPos(pos) { this.dir = normalize3(pos); this.pos3 = this.dir.map((v) => v * this.Rc); this.targetDir = this.dir; this.vel3 = [0, 0, 0]; }
  placeAtAngles(alpha, beta) { this.placeAtPos(sphereDir(alpha, beta)); }

  /** Top erişim alanında mı? (top kendi yarımküremde, yükseklik ve yay mesafesi uygun) */
  inReach(p) {
    if (this.side * p[0] <= 0.1) return false;
    const alt = norm3(p) - this.Rc;
    if (alt < 0.08 || alt > this.reachHigh) return false;
    const pd = normalize3(p);
    const ang = sphereAngleBetween(this.dir, pd);
    return ang * this.Rc <= this.reach + 0.18;
  }

  /** Küre yüzeyinde büyük-daire boyunca hedef yöne yürü (hedef oyuncunun oynanabilir bölgesine kırpılır). */
  _moveToDir(engine, targetDir, dt, slow = false) {
    const c = this.court;
    const td = c.clampDir(this.index, targetDir);
    this.targetDir = td;
    const cosA = clamp(dot(this.dir, td), -1, 1);
    const ang = Math.acos(cosA);
    const vmax = this.vmaxBase * (slow ? 0.5 : 1);
    if (ang < 0.0005) { this.vel3 = [0, 0, 0]; this.pos3 = this.dir.map((v) => v * this.Rc); return; }
    const arc = ang * this.Rc;
    // hedefe yaklaşırken yavaşla (salınım yapmasın)
    const vWanted = Math.min(vmax, arc / Math.max(dt, 1e-4));
    const stepAng = (vWanted * dt) / this.Rc;
    if (stepAng >= ang) {
      this.dir = td;
    } else {
      // teğet yön
      const t = [td[0] - this.dir[0] * cosA, td[1] - this.dir[1] * cosA, td[2] - this.dir[2] * cosA];
      const tl = norm3(t) || 1; const u = [t[0] / tl, t[1] / tl, t[2] / tl];
      const ca = Math.cos(stepAng), sa = Math.sin(stepAng);
      this.dir = normalize3([this.dir[0] * ca + u[0] * sa, this.dir[1] * ca + u[1] * sa, this.dir[2] * ca + u[2] * sa]);
    }
    const newPos = [this.dir[0] * this.Rc, this.dir[1] * this.Rc, this.dir[2] * this.Rc];
    if (dt > 1e-6) this.vel3 = [(newPos[0] - this.pos3[0]) / dt, (newPos[1] - this.pos3[1]) / dt, (newPos[2] - this.pos3[2]) / dt];
    this.pos3 = newPos;
  }
  /** Görsel (2B alan) uyumluluğu: x,z konumun izdüşümü. */
  get x() { return this.pos3[0]; }
  get z() { return this.pos3[2]; }

  onHit(engine, own) {
    if (own) { this.seenHit = engine.hitSerial; this.react = 0; this.plan = null; this.swing = 0.34; }
  }

  _ang(alpha, beta) { return sphereDir(alpha, beta); }

  // ------------------------------------------------------------------ servis
  updateServe(engine, dt, isServer) {
    const c = this.court;
    const sg = this.index === 0 ? -1 : 1;
    if (isServer) {
      const sp = sphereDir(sg * Math.min(c.alphaMax, c.alphaL + 3.5 * Math.PI / 180), 0);
      const ang = sphereAngleBetween(this.dir, sp) * this.Rc;
      if (!engine.serve.tossed) {
        this._moveToDir(engine, sp, dt, ang < 0.3);
        if (ang < 0.25) { this._prepareServePlan(engine); return { type: 'toss' }; }
        return null;
      }
      this._moveToDir(engine, sp, dt, true);
      const st = engine.ball.state;
      const up = normalize3(st.pos);
      const radialV = dot(st.vel, up);
      if (!engine.serve.hit && radialV < 0 && this.inReach(st.pos)) {
        if (!this.servePlan) this._prepareServePlan(engine);
        return { type: 'hit', shot: this.servePlan, serve: true };
      }
      if (!engine.serve.hit && radialV < 0 && norm3(st.pos) - this.Rc < 1.3 && this.side * st.pos[0] > 0.1) {
        if (!this.servePlan) this._prepareServePlan(engine);
        return { type: 'hit', shot: this.servePlan, serve: true };
      }
      return null;
    }
    const rp = sphereDir(-sg * (c.alphaL - 3 * Math.PI / 180), 0);
    const ang = sphereAngleBetween(this.dir, rp) * this.Rc;
    this._moveToDir(engine, rp, dt, ang < 0.35);
    return null;
  }

  _prepareServePlan(engine) {
    const c = this.court, rng = this.rng;
    const oppSg = this.index === 0 ? 1 : -1;
    const shotType = rng() < 0.55 ? 'topspin' : 'flat';
    let a = oppSg * c.alphaS * (0.35 + 0.55 * rng());
    let b = (rng() < 0.5 ? -1 : 1) * c.betaS * (0.18 + 0.35 * rng());
    a += gaussian(rng) * this.aimErr * 0.35 / c.Rc;
    b += gaussian(rng) * this.aimErr * 0.7 / c.Rc;
    let errorMode = null;
    if (rng() < this.serveErr) {
      errorMode = rng() < 0.45 ? 'net' : 'out';
      if (errorMode === 'out') { if (rng() < 0.5) a = oppSg * (c.alphaL + 0.05 + 0.09 * rng()); else b = Math.sign(b || 1) * (c.betaS + 0.03 + 0.07 * rng()); }
    }
    this.servePlan = { shotType, targetDir: sphereDir(a, b), errorMode, spinScale: 1, thetaDeg: shotType === 'flat' ? 12 : 13 };
  }

  // ------------------------------------------------------------------ ralli
  updateRally(engine, dt) {
    const rules = engine.match, c = this.court, ball = engine.ball;
    if (this.seenHit !== engine.hitSerial) { this.seenHit = engine.hitSerial; this.react = this.reactTime; this.plan = null; }
    if (ball.active && this.seenHit >= 0 && this.react > 0) { this.react -= dt; this._moveToDir(engine, this.targetDir, dt, true); return null; }
    const st = ball.state;
    const onMySide = this.side * st.pos[0] > 0.15;
    // kendi vuruşum geçerli sekme yapmadıysa: vuruş hakkım yok, toparlanma pozisyonuna dön
    if (rules.lastHitter === this.index && !rules.validBounce) {
      this.plan = null;
      const rec = sphereDir(this.side * c.alphaL * 0.7, 0);
      this._moveToDir(engine, rec, dt);
      return null;
    }
    if (!this.plan && engine.pred) this._makePlan(engine, engine.pred);
    if (this.plan) {
      if (engine.time > this.plan.hitAbsT + 0.9 && !this.inReach(st.pos)) this.plan = null;
      else this._moveToDir(engine, this.plan.standDir, dt);
    } else if (engine.pred) {
      const b0 = engine.pred.bounces[0];
      let td = sphereDir(this.side * c.alphaL * 0.62, 0);
      if (b0 && c.sideOfPos(b0.pos) === this.index) td = b0.pos;
      this._moveToDir(engine, td, dt);
    }
    if (ball.active && onMySide && rules.canHit(this.index) && this.inReach(st.pos)) {
      if (!this.plan) {
        this.counters.emergency += 1;
        const oppSg = this.index === 0 ? 1 : -1;
        const alt = norm3(st.pos) - this.Rc;
        const type = alt >= 1.95 ? 'smash' : 'flat';
        this.plan = { shotType: type, targetDir: sphereDir(oppSg * c.alphaL * 0.55, (this.rng() - 0.5) * c.betaS * 0.6), errorMode: null, spinScale: 1, hitAbsT: engine.time };
      }
      if (engine.time >= this.plan.hitAbsT - 0.07) {
        const shot = { shotType: this.plan.shotType, targetDir: [...this.plan.targetDir], errorMode: this.plan.errorMode, spinScale: this.plan.spinScale };
        this.plan = null;
        return { type: 'hit', shot };
      }
    }
    return null;
  }

  _makePlan(engine, pred) {
    this.plan = null;
    const c = this.court, rules = engine.match, rng = this.rng, Rc = c.Rc, rb = engine.phys.radius;
    const samples = pred.samples;
    if (!samples || samples.length < 2) return;
    const lastHitter = rules.lastHitter;
    const b0 = pred.bounces[0];
    // Rakibin gönderdiği top aut/file/yörünge olacaksa dokunma (geçerli sekme yoksa)
    if (!rules.validBounce && lastHitter !== null && lastHitter !== this.index) {
      if (b0) {
        const side0 = c.sideOfPos(b0.pos);
        if (side0 === this.index && !c.inSinglesDir(normalize3(b0.pos))) { this.counters.bailOut++; return; } // aut
        if (side0 !== this.index) { this.counters.bailOut++; return; } // başka yarıya düşecek (ör. file sonrası)
      } else if (pred.nets.length) { this.counters.bailOut++; return; }
      else if (pred.leftArena) { this.counters.bailOut++; return; } // kaçacak
    }
    const tEnd = pred.leftArena ? pred.leftArena.t : pred.duration;
    let best = null, bestScore = -Infinity;
    let bouncesSeen = 0;
    const rSurf = Rc + rb;
    for (const s of samples) {
      if (s.bounce) bouncesSeen = s.bounce;
      if (s.t < 0.04 || s.t > tEnd) continue;
      if (this.side * s.x <= 0.15) continue;
      const alt = Math.hypot(s.x, s.y, s.z) - rSurf;
      if (alt < 0.3 || alt > this.reachHigh - 0.2) continue;
      const sd = normalize3([s.x, s.y, s.z]);
      // topun yüzey teğetsel hızı (arkada duracak pozisyon için)
      const n = sd; const vn = s.vx * n[0] + s.vy * n[1] + s.vz * n[2];
      const vh = [s.vx - vn * n[0], s.vy - vn * n[1], s.vz - vn * n[2]];
      const vl = norm3(vh);
      let stanceDir = sd;
      if (vl > 0.1) {
        const back = [-vh[0] / vl, -vh[1] / vl, -vh[2] / vl];
        const delta = 0.35 / Rc;
        stanceDir = normalize3([sd[0] * Math.cos(delta) + back[0] * Math.sin(delta), sd[1] * Math.cos(delta) + back[1] * Math.sin(delta), sd[2] * Math.cos(delta) + back[2] * Math.sin(delta)]);
      }
      const pAng = sphereAngles(stanceDir); const [ca, cb] = c.clampAngles(this.index, pAng.alpha, pAng.beta);
      stanceDir = sphereDir(ca, cb);
      const arc = sphereAngleBetween(this.dir, stanceDir) * Rc;
      const arrival = arc / this.vmaxBase + 0.12;
      if (arrival > s.t + 0.1) continue;
      const smash = alt >= 1.95 && alt <= this.reachHigh - 0.1;
      const afterBounce = (rules.bouncesOnSide[this.index] + bouncesSeen) >= 1;
      let score = -Math.abs(alt - (smash ? 2.25 : 1.15)) - 0.045 * s.t + (afterBounce ? 0.7 : 0) + (smash ? 0.45 : 0);
      if (score > bestScore) { bestScore = score; best = { s, stanceDir, smash, arc, t: s.t }; }
    }
    if (!best) { this.counters.noCandidate++; return; }
    const s = best.s, alt = Math.hypot(s.x, s.y, s.z) - rSurf;
    const hitAbsT = engine.time + s.t;
    // --- vuruş tipi & hedef (α,β) — rakip yarımküre
    const opp = engine.ais[1 - this.index];
    const oppAng = sphereAngles(opp.dir);
    const oppSg = this.index === 0 ? 1 : -1;
    const oppNearNet = Math.abs(oppAng.alpha) < c.alphaS * 0.9;
    const openDir = oppAng.beta >= 0 ? -1 : 1;
    let shotType, ta, tb;
    const r = rng();
    if (best.smash && r < this.smashProb) {
      shotType = 'smash';
      ta = oppSg * c.alphaL * (0.35 + 0.32 * rng()); tb = openDir * c.betaS * (0.32 + 0.42 * rng());
    } else if (oppNearNet && r < this.lobProb) {
      shotType = 'lob';
      ta = oppSg * c.alphaL * (0.8 + 0.12 * rng()); tb = openDir * c.betaS * (0.18 + 0.32 * rng());
    } else {
      const w = rng();
      shotType = w < 0.36 ? 'flat' : w < 0.72 ? 'topspin' : 'slice';
      ta = oppSg * c.alphaL * (0.58 + 0.3 * rng()); tb = openDir * c.betaS * (0.24 + 0.46 * rng());
      if (shotType === 'slice' && oppNearNet && rng() < 0.35) ta = oppSg * c.alphaL * (0.26 + 0.16 * rng());
    }
    ta += gaussian(rng) * this.aimErr * 0.5 / Rc;
    tb += gaussian(rng) * this.aimErr / Rc;
    // hata olasılığı: temel × baskı (uzun ralli) × zorluk (topa zor yetişme)
    const stretched = best.arc / this.vmaxBase + 0.12 > 0.78 * s.t;
    const pressure = (1 + Math.max(0, rules.rallyHits - 3) * 0.22) * (stretched ? 2.4 : 1);
    const errProb = Math.min(0.65, this.errRate * pressure);
    let errorMode = null;
    if (rng() < errProb) {
      errorMode = rng() < 0.45 ? 'net' : 'out';
      if (errorMode === 'out') {
        if (rng() < 0.5) ta = oppSg * (c.alphaL + 0.05 + 0.09 * rng());
        else tb = Math.sign(tb || 1) * (c.betaS + 0.03 + 0.07 * rng());
      }
    }
    ta = clamp(ta, -Math.PI / 2 + 2 * Math.PI / 180, Math.PI / 2 - 2 * Math.PI / 180);
    this.plan = {
      hitAbsT, hitX: s.x, hitY: alt, hitZ: s.z, standDir: best.stanceDir,
      shotType, targetDir: sphereDir(ta, tb), targetAngles: [ta, tb], errorMode,
      spinScale: 0.92 + 0.16 * rng(), forSerial: engine.hitSerial,
    };
    this.targetDir = best.stanceDir;
    this.counters.plans += 1;
  }
}
