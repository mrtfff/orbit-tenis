// TÜM GEZEGEN KORT robot AI'ı: her oyuncu kendi yarımküresinin tamamında (kutba kadar) hareket eder.
// Topun geleceği küre fiziğiyle öngörülür (engine.pred); uygun vuruş anı, 5 vuruş tipi ve rakip yarımkürede
// açık bir hedef nokta (α,β) seçilir. "Çizgi dışı" yoktur: hata = file çiti, kısa/kendi yarısı ya da uzaya kaçış.
// (Düz kort AI'ı ai.js'te; zorluk profilleri ve eğitim etkisi aynı.)

import { clamp, dot, cross } from './core/constants.js';
import { gaussian } from './physics/rand.js';
import { sphereDir, sphereAngles, sphereAngleBetween } from './physics/sphere_court.js';
import { AI_PROFILES, trainedSkills } from './ai.js';

const DEG = Math.PI / 180, H = Math.PI / 2, PI = Math.PI;
const norm3 = (v) => Math.hypot(v[0], v[1], v[2]) || 1e-12;
const normalize3 = (v) => { const n = norm3(v); return [v[0] / n, v[1] / n, v[2] / n]; };
const wrapPi = (b) => Math.atan2(Math.sin(b), Math.cos(b));

// Vuruş tipine göre güvenilir en büyük merkez açı (derece): daha uzağa çözücü zorlanır / lob kaçış hızını aşar
const MAX_DELTA = { flat: 140, topspin: 132, slice: 122, lob: 84, smash: 150 };

export class RobotAISphere {
  constructor(index, { side, rng, difficulty = 'normal', trainingLevel = 0, court } = {}) {
    const prof = AI_PROFILES[difficulty] || AI_PROFILES.normal;
    const sk = trainedSkills(prof, trainingLevel);
    this.index = index;
    this.side = side;      // −1: α<0 (ORBIT-1), +1: α>0 (ORBIT-2)
    this.sg = side < 0 ? -1 : 1;
    this.court = court; this.Rc = court.Rc;
    this.rng = rng;
    this.difficulty = difficulty;
    this.aimErr = sk.aimErr; this.reactTime = sk.react; this.foot = sk.foot; this.errRate = sk.errRate; this.serveErr = sk.serveErr;
    this.smashProb = prof.smashProb; this.lobProb = prof.lobProb; this.trainingLevel = sk.level;
    this.vmaxBase = 4.7 * this.foot; // m/s (manyetik ayakkabı); Ay'da 31 m'lik yarımkürede rahat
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

  /** Küre yüzeyinde büyük-daire boyunca hedef yöne yürü (hedef kendi yarımküresine kırpılır). */
  _moveToDir(engine, targetDir, dt, slow = false) {
    const c = this.court;
    const td = c.clampDir(this.index, targetDir);
    this.targetDir = td;
    const cosA = clamp(dot(this.dir, td), -1, 1);
    const ang = Math.acos(cosA);
    const vmax = this.vmaxBase * (slow ? 0.5 : 1);
    if (ang < 0.0005) { this.vel3 = [0, 0, 0]; this.pos3 = this.dir.map((v) => v * this.Rc); return; }
    const arc = ang * this.Rc;
    const vWanted = Math.min(vmax, arc / Math.max(dt, 1e-4));
    const stepAng = (vWanted * dt) / this.Rc;
    if (stepAng >= ang) {
      this.dir = td;
    } else {
      const t = [td[0] - this.dir[0] * cosA, td[1] - this.dir[1] * cosA, td[2] - this.dir[2] * cosA];
      const tl = norm3(t) || 1; const u = [t[0] / tl, t[1] / tl, t[2] / tl];
      const ca = Math.cos(stepAng), sa = Math.sin(stepAng);
      this.dir = normalize3([this.dir[0] * ca + u[0] * sa, this.dir[1] * ca + u[1] * sa, this.dir[2] * ca + u[2] * sa]);
    }
    const newPos = [this.dir[0] * this.Rc, this.dir[1] * this.Rc, this.dir[2] * this.Rc];
    if (dt > 1e-6) this.vel3 = [(newPos[0] - this.pos3[0]) / dt, (newPos[1] - this.pos3[1]) / dt, (newPos[2] - this.pos3[2]) / dt];
    this.pos3 = newPos;
  }
  /** Düz kort uyumluluğu: x,z izdüşümü. */
  get x() { return this.pos3[0]; }
  get z() { return this.pos3[2]; }

  onHit(engine, own) {
    if (own) { this.seenHit = engine.hitSerial; this.react = 0; this.plan = null; this.swing = 0.34; }
  }

  // ------------------------------------------------------------------ servis
  updateServe(engine, dt, isServer) {
    const c = this.court;
    if (isServer) {
      const sp = c.serveDir(this.index);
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
    const rp = c.receiveDir(this.index);
    const ang = sphereAngleBetween(this.dir, rp) * this.Rc;
    this._moveToDir(engine, rp, dt, ang < 0.35);
    return null;
  }

  _prepareServePlan(engine) {
    const c = this.court, rng = this.rng;
    const oppSg = -this.sg;
    const shotType = rng() < 0.55 ? 'topspin' : 'flat';
    // rakip yarımkürede, kutba yakın olmayan bir hedef (çözücünün güvenilir menzilinde)
    let a = oppSg * H * (0.28 + 0.34 * rng());                 // 25°–56°
    let b = (rng() * 2 - 1) * 0.35 * PI;                       // ±63° boylam
    a += gaussian(rng) * this.aimErr * 0.6 / c.Rc;
    b += gaussian(rng) * this.aimErr * 1.0 / c.Rc;
    let errorMode = null;
    if (rng() < this.serveErr) { const e = rng(); errorMode = e < 0.5 ? 'net' : (e < 0.78 ? 'short' : 'escape'); }
    this.servePlan = { shotType, targetDir: sphereDir(a, wrapPi(b)), errorMode, spinScale: 1, thetaDeg: shotType === 'flat' ? 12 : 13 };
  }

  // ------------------------------------------------------------------ ralli
  updateRally(engine, dt) {
    const rules = engine.match, c = this.court, ball = engine.ball;
    if (this.seenHit !== engine.hitSerial) { this.seenHit = engine.hitSerial; this.react = this.reactTime; this.plan = null; }
    if (ball.active && this.seenHit >= 0 && this.react > 0) { this.react -= dt; this._moveToDir(engine, this.targetDir, dt, true); return null; }
    const st = ball.state;
    const onMySide = this.side * st.pos[0] > 0.15;
    // kendi vuruşum geçerli sekme yapmadıysa: vuruş hakkım yok, eve dön
    if (rules.lastHitter === this.index && !rules.validBounce) {
      this.plan = null;
      this._moveToDir(engine, c.homeDir(this.index), dt);
      return null;
    }
    if (!this.plan && engine.pred) this._makePlan(engine, engine.pred);
    if (this.plan) {
      if (engine.time > this.plan.hitAbsT + 0.9 && !this.inReach(st.pos)) this.plan = null;
      else this._moveToDir(engine, this.plan.standDir, dt);
    } else if (engine.pred) {
      const b0 = engine.pred.bounces[0];
      let td = c.homeDir(this.index);
      if (b0 && c.sideOfPos(b0.pos) === this.index) td = b0.pos;
      this._moveToDir(engine, td, dt);
    }
    if (ball.active && onMySide && rules.canHit(this.index) && this.inReach(st.pos)) {
      if (!this.plan) {
        this.counters.emergency += 1;
        const oppSg = -this.sg, alt = norm3(st.pos) - this.Rc;
        const type = alt >= 1.95 ? 'smash' : 'flat';
        this.plan = { shotType: type, targetDir: sphereDir(oppSg * H * 0.5, (this.rng() - 0.5) * PI), errorMode: null, spinScale: 1, hitAbsT: engine.time };
      }
      if (engine.time >= this.plan.hitAbsT - 0.07) {
        const shot = { shotType: this.plan.shotType, targetDir: [...this.plan.targetDir], errorMode: this.plan.errorMode, spinScale: this.plan.spinScale };
        this.plan = null;
        return { type: 'hit', shot };
      }
    }
    return null;
  }

  /** Rakip yarımkürede açık bir hedef (α,β) seç: vuruş noktasından çözülebilir uzaklıkta, rakipten uzak. */
  _pickTarget(hitDir, shotType, oppDir) {
    const c = this.court, rng = this.rng, oppSg = -this.sg;
    const maxDelta = (MAX_DELTA[shotType] ?? 130) * DEG;
    let best = null, bestScore = -Infinity;
    for (let k = 0; k < 22; k++) {
      const ta = oppSg * (c.alphaNet + (H - c.alphaNet) * (0.12 + 0.82 * rng()));
      const tb = (rng() * 2 - 1) * 0.92 * PI;
      const td = sphereDir(ta, tb);
      const delta = sphereAngleBetween(hitDir, td);
      const oppArc = sphereAngleBetween(oppDir, td) * c.Rc;
      const over = Math.max(0, delta - maxDelta) / DEG; // hedef çok uzaksa ceza (çözücü zorlanır)
      const score = Math.min(oppArc, 26) - over * 0.75 + rng() * 1.4;
      if (score > bestScore) { bestScore = score; best = { ta, tb, td, delta, oppArc, over }; }
    }
    return best;
  }

  _makePlan(engine, pred) {
    this.plan = null;
    const c = this.court, rules = engine.match, rng = this.rng, Rc = c.Rc, rb = engine.phys.radius;
    const samples = pred.samples;
    if (!samples || samples.length < 2) return;
    const lastHitter = rules.lastHitter;
    const b0 = pred.bounces[0];
    // Rakip vurduysa ve top bana gelmiyorsa (kendi yarısına kısa düşecek / fileye takılacak / kaçacak) dokunma
    if (!rules.validBounce && lastHitter !== null && lastHitter !== this.index) {
      if (b0) { if (c.sideOfPos(b0.pos) !== this.index) { this.counters.bailOut++; return; } }
      else if (pred.nets.length || pred.leftArena) { this.counters.bailOut++; return; }
    }
    const tEnd = pred.leftArena ? pred.leftArena.t : pred.duration;
    let best = null, bestScore = -Infinity, bouncesSeen = 0;
    const rSurf = Rc + rb;
    for (const s of samples) {
      if (s.bounce) bouncesSeen = s.bounce;
      if (s.t < 0.04 || s.t > tEnd) continue;
      if (this.side * s.x <= 0.15) continue;
      const alt = Math.hypot(s.x, s.y, s.z) - rSurf;
      if (alt < 0.3 || alt > this.reachHigh - 0.2) continue;
      const sd = normalize3([s.x, s.y, s.z]);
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
      const score = -Math.abs(alt - (smash ? 2.25 : 1.15)) - 0.045 * s.t + (afterBounce ? 0.7 : 0) + (smash ? 0.45 : 0);
      if (score > bestScore) { bestScore = score; best = { s, stanceDir, smash, arc, t: s.t }; }
    }
    if (!best) { this.counters.noCandidate++; return; }
    const s = best.s, alt = Math.hypot(s.x, s.y, s.z) - rSurf;
    const hitAbsT = engine.time + s.t;
    const hitDir = normalize3([s.x, s.y, s.z]);
    // --- vuruş tipi (rakip fileye yakınsa lob, yüksek topta smaç)
    const opp = engine.ais[1 - this.index];
    const oppAng = sphereAngles(opp.dir);
    const oppNearNet = Math.abs(oppAng.alpha) < c.alphaS * 1.15;
    const r = rng();
    let shotType;
    if (best.smash && r < this.smashProb) shotType = 'smash';
    else if (oppNearNet && rng() < this.lobProb) shotType = 'lob';
    else { const w = rng(); shotType = w < 0.36 ? 'flat' : w < 0.72 ? 'topspin' : 'slice'; }
    // --- hedef: rakip yarımkürede açık nokta + yetenek hatası (açısal)
    const pick = this._pickTarget(hitDir, shotType, opp.dir);
    let ta = pick.ta, tb = pick.tb;
    const errA = gaussian(rng) * this.aimErr * 0.55 / Rc, errB = gaussian(rng) * this.aimErr * 1.0 / Rc;
    ta += errA * this.sg; tb = wrapPi(tb + errB);
    // hata olasılığı: temel × baskı (uzun ralli) × zorlanma
    const stretched = best.arc / this.vmaxBase + 0.12 > 0.78 * s.t;
    const pressure = (1 + Math.max(0, rules.rallyHits - 3) * 0.22) * (stretched ? 2.4 : 1);
    const errProb = Math.min(0.65, this.errRate * pressure);
    let errorMode = null;
    if (rng() < errProb) { const e = rng(); errorMode = e < 0.5 ? 'net' : (e < 0.8 ? 'short' : 'escape'); }
    const mag = clamp(Math.abs(ta), 4 * DEG, H - 0.04);
    ta = this.sg > 0 ? -mag : mag; // hedef daima RAKİP yarımkürede (kendi yarısına düşen top yalnızca 'short' hatasıyla olur)
    this.plan = {
      hitAbsT, hitX: s.x, hitY: alt, hitZ: s.z, standDir: best.stanceDir,
      shotType, targetDir: sphereDir(ta, tb), targetAngles: [ta, tb], errorMode,
      spinScale: 0.92 + 0.16 * rng(), forSerial: engine.hitSerial,
    };
    this.targetDir = best.stanceDir;
    this.counters.plans += 1;
  }
}
