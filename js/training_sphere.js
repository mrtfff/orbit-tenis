// AI Eğitimi — TÜM GEZEGEN KORT: robotlar rakip yarımküredeki 6 hedef bölgeye vuruş yapar; isabet → XP → seviye.
// TrainingSession (düz kort) ile aynı olay/arayüz: train_start, train_launch, train_shot, train_done.
// Hedefler (α, β) açısal bölgelerdir (her yarımkürede 2 derin köşe + 1 orta); rapor/plan koordinatları
// yüzey açılımıdır (x = Rc·α, z = Rc·β).

import { SpherePhysics, solveSphereShot } from './physics/sphere_ball.js';
import { sphereCourt, sphereDir, sphereAngles, sphereAngleBetween, SPHERE_DEFAULTS } from './physics/sphere_court.js';
import { SURFACES } from './physics/court.js';
import { buildPlanetDesc } from './world.js';
import { mulberry32, gaussian } from './physics/rand.js';
import { AI_PROFILES, trainedSkills } from './ai.js';
import { TRAIN_MAX_LEVEL, TRAIN_XP_PER_LEVEL, TRAIN_SHOT_XP, TRAIN_HIT_XP } from './training.js';
import { clamp } from './core/constants.js';

const DEG = Math.PI / 180;

/** Tüm gezegen kort: her yarımkürede 2 derin köşe (kutba ve boylama yakın) + 1 orta hedef bölgesi. */
export function makeSphereTargets(court) {
  const R = court.Rc;
  const r = Math.max(1.5, 0.07 * Math.PI * R / 2 + 0.6); // yay uzunluğu cinsinden yarıçap [m] (~2.25 m, R=15)
  const defs = [
    [1, 54 * DEG, 70 * DEG], [1, 54 * DEG, -70 * DEG], [1, 30 * DEG, 0],
    [0, -54 * DEG, 70 * DEG], [0, -54 * DEG, -70 * DEG], [0, -30 * DEG, 0],
  ];
  return defs.map(([side, alpha, beta], i) => ({
    side, alpha, beta, idx: i, r, dir: sphereDir(alpha, beta),
    x: R * alpha, z: R * beta, alphaDeg: alpha / DEG, betaDeg: beta / DEG,
  }));
}

export class SphereTrainingSession {
  constructor(settings, training, { hooks = {}, seed = 987654321, names = ['ORBIT-1', 'ORBIT-2'] } = {}) {
    this.settings = JSON.parse(JSON.stringify(settings));
    this.training = training; this.hooks = hooks; this.names = names;
    this.rng = mulberry32(seed >>> 0);
    this.planet = buildPlanetDesc(this.settings.planet);
    const c = this.settings.court || {};
    this.court = sphereCourt({ radius: c.sphereRadius ?? SPHERE_DEFAULTS.radius, netHeight: c.sphereNetHeight ?? SPHERE_DEFAULTS.netHeight });
    const baseS = SURFACES[c.surface] || SURFACES.hard;
    this.surface = { ...baseS, e: c.restitution ?? baseS.e, mu: c.friction ?? baseS.mu };
    this.phys = new SpherePhysics({ planet: this.planet, court: this.court, surface: this.surface, ball: this.settings.ball, magnus: this.settings.magnus !== false });
    this.g0 = this.phys.g0;
    this.targets = makeSphereTargets(this.court);
    this.phase = 'idle'; this.totalShots = 12; this.shotIndex = 0; this.results = []; this.plan = null;
    this.ball = { active: false, state: this.phys.makeState([0, this.court.Rc * 0.2, this.court.Rc], [0, 0, 0], [0, 0, 0]) };
    this.pauseT = 0; this.phaseT = 0;
  }

  _prof(shooter) {
    const key = shooter === 0 ? 'p1' : 'p2';
    const prof = AI_PROFILES[this.settings.ai?.difficulty || 'normal'] || AI_PROFILES.normal;
    return trainedSkills(prof, this.training[key]?.level || 0);
  }

  /** Sıradaki atışı planlar (topu fırlatmaz, sadece plan + başlangıç durumu). */
  _planNext() {
    const idx = this.shotIndex, shooter = idx % 2, side = shooter === 0 ? -1 : 1, c = this.court, R = c.Rc;
    const sk = this._prof(shooter);
    const oppSide = 1 - shooter;
    const cand = this.targets.filter((t) => t.side === oppSide);
    const target = cand[Math.floor(this.rng() * cand.length)];
    const r0 = this.rng();
    const shotType = r0 < 0.42 ? 'topspin' : r0 < 0.78 ? 'flat' : 'slice';
    // başlangıç: kendi yarımküresinde, hedefe ~100–125° uzaklıkta (çözücünün güvenilir menzili)
    const alphaF = side * (60 + 8 * (this.rng() * 2 - 1)) * DEG;
    const bF = target.beta + (this.rng() * 2 - 1) * 52 * DEG;
    const dirF = sphereDir(alphaF, Math.atan2(Math.sin(bF), Math.cos(bF)));
    const hF = 1.0 + 0.35 * this.rng();
    const from = [dirF[0] * (R + hF), dirF[1] * (R + hF), dirF[2] * (R + hF)];
    // nişan: hedef açı + yeteneğe bağlı Gauss hatası (yüzeyde metre → açı)
    // hata yüzeyde metre cinsinden: α yönünde Rc·dα, β yönünde Rc·cosα·dβ (kutuplara yakın boylam daha dar)
    const aimA = clamp(target.alpha + side * gaussian(this.rng) * sk.aimErr * 0.8 / R, -Math.PI / 2 + 0.03, Math.PI / 2 - 0.03);
    const aimB = target.beta + gaussian(this.rng) * sk.aimErr * 1.5 / (R * Math.max(0.45, Math.cos(target.alpha)));
    const aimDir = sphereDir(aimA, aimB);
    let shot = solveSphereShot(this.phys, from, aimDir, { shotType, spinScale: 0.95 + 0.1 * this.rng() });
    if (!shot) shot = solveSphereShot(this.phys, from, aimDir, { shotType, thetaDeg: 18 });
    if (!shot) shot = solveSphereShot(this.phys, from, aimDir, { shotType: 'topspin', thetaDeg: 24 });
    if (!shot) return null;
    const landingPos = shot.landing, landingDir = shot.landingDir;
    const ang = sphereAngles(landingDir);
    const dist = sphereAngleBetween(landingDir, target.dir) * R;
    const hit = !shot.netHit && dist <= target.r && landingDir[0] * side < 0 && c.inSinglesDir(landingDir);
    return {
      index: idx, shooter, side, shotType, target, targetIdx: target.idx, aim: [R * aimA, R * aimB], from, fromDir: dirF,
      v0: shot.v0, spin: shot.spin, speed: shot.speed, flightTime: shot.flightTime,
      landing: [R * ang.alpha, R * ang.beta], landingPos, landingDir, dist, hit, netHit: shot.netHit, r: target.r,
    };
  }

  /** Tek atışı kaydeder (isabet → XP). Canlı modda sekme anındaki gerçek konumla çağrılır. */
  _finish(plan, landedPos = null, netHit = false) {
    const key = plan.shooter === 0 ? 'p1' : 'p2';
    const tr = this.training[key], c = this.court, R = c.Rc;
    const lp = landedPos || plan.landingPos;
    const ld = lp ? [lp[0] / (Math.hypot(lp[0], lp[1], lp[2]) || 1), lp[1] / (Math.hypot(lp[0], lp[1], lp[2]) || 1), lp[2] / (Math.hypot(lp[0], lp[1], lp[2]) || 1)] : plan.landingDir;
    const ang = sphereAngles(ld);
    const landing = [R * ang.alpha, R * ang.beta];
    const dist = sphereAngleBetween(ld, plan.target.dir) * R;
    const inHalf = ld[0] * plan.side < 0 && c.inSinglesDir(ld);
    const hit = !netHit && inHalf && dist <= plan.target.r;
    const xpBefore = tr.xp;
    tr.level = Math.min(TRAIN_MAX_LEVEL, Math.floor(tr.xp / TRAIN_XP_PER_LEVEL));
    const lvlBefore = tr.level;
    tr.xp += TRAIN_SHOT_XP + (hit ? TRAIN_HIT_XP : 0);
    tr.shots += 1;
    if (hit) { tr.hits += 1; tr.streak += 1; tr.bestStreak = Math.max(tr.bestStreak || 0, tr.streak); } else { tr.streak = 0; }
    tr.level = Math.min(TRAIN_MAX_LEVEL, Math.floor(tr.xp / TRAIN_XP_PER_LEVEL));
    if (tr.level > lvlBefore) tr.levelUps = (tr.levelUps || 0) + 1;
    const res = {
      ...plan, landing, landingPos: lp ? [...lp] : null, landingDir: ld, dist, hit, netHit,
      xpGain: tr.xp - xpBefore, levelUp: tr.level > lvlBefore, level: tr.level, totalXp: tr.xp,
    };
    this.results.push(res); this.shotIndex += 1; this.plan = null;
    this._emit({ type: 'train_shot', result: res, training: this.training });
    return res;
  }

  _emit(evt) { try { this.hooks.onEvent?.(evt); } catch (e) { /* yut */ } }

  /** Hızlı eğitim: kalan (veya istenen) atışları anında simüle eder. */
  fastTrain(count = 24) {
    const n = Math.max(1, Math.min(400, Math.floor(count)));
    const key0 = this.training.p1, key1 = this.training.p2;
    const lvl0 = key0.level, lvl1 = key1.level;
    if (!this.live) { this.shotIndex = 0; this.results = []; }
    const hitsBefore = key0.hits + key1.hits;
    let made = 0, guard = 0;
    while (made < n && guard++ < n * 6) {
      const plan = this._planNext();
      if (!plan) continue;
      this._finish(plan, plan.landingPos, plan.netHit);
      made++;
    }
    key0.sessions = (key0.sessions || 0) + 1; key1.sessions = (key1.sessions || 0) + 1;
    const summary = {
      shots: made, hits: (key0.hits + key1.hits) - hitsBefore, xp: key0.xp + key1.xp,
      levelUps: { p1: key0.level - lvl0, p2: key1.level - lvl1 }, levels: { p1: key0.level, p2: key1.level },
    };
    this._emit({ type: 'train_done', summary, training: this.training });
    return summary;
  }

  /** Canlı antrenman oturumu başlat: totalShots atış izlenir. */
  reset(totalShots = 12) {
    this.live = true; this.phase = 'idle';
    this.totalShots = Math.max(2, Math.min(200, Math.floor(totalShots)));
    this.shotIndex = 0; this.results = []; this.plan = null; this.ball.active = false; this.pauseT = 0; this.phaseT = 0;
    this.training.p1.sessions = (this.training.p1.sessions || 0) + 1;
    this.training.p2.sessions = (this.training.p2.sessions || 0) + 1;
    this._emit({ type: 'train_start', training: this.training, totalShots: this.totalShots });
    return this;
  }

  _launch() {
    const plan = this._planNext();
    if (!plan) { this.phase = 'done'; this._emit({ type: 'train_done', summary: this._summary(), training: this.training }); return; }
    this.plan = plan;
    this.ball.state = this.phys.makeState(plan.from, plan.v0, plan.spin);
    this.ball.active = true;
    this.phase = 'flight'; this.phaseT = 0;
    this._emit({ type: 'train_launch', plan, training: this.training });
  }

  _summary() {
    const n = this.results.length, hits = this.results.filter((r) => r.hit).length;
    return { shots: n, hits, xp: (this.training.p1.xp || 0) + (this.training.p2.xp || 0), levels: { p1: this.training.p1.level, p2: this.training.p2.level } };
  }

  _stopAtBounce(evPos) {
    const R = this.court.Rc, rb = this.phys.radius;
    const n = Math.hypot(evPos[0], evPos[1], evPos[2]) || 1;
    this.ball.state.pos = [evPos[0] / n * (R + rb), evPos[1] / n * (R + rb), evPos[2] / n * (R + rb)];
    this.ball.state.vel = [0, 0, 0]; this.ball.state.spin = [0, 0, 0];
  }

  /** Canlı mod: dt kadar ilerlet. */
  update(dt) {
    if (!this.live) return;
    if (this.phase === 'idle') {
      this.phaseT = (this.phaseT || 0) + dt;
      if (this.phaseT > 0.35) { this.phaseT = 0; this._launch(); }
      return;
    }
    if (this.phase === 'flight') {
      this.phaseT += dt;
      const res = this.phys.step(this.ball.state, dt);
      for (const ev of res.events) {
        if (ev.type === 'bounce') {
          this.ball.active = false; this._stopAtBounce(ev.pos);
          this._finish(this.plan, ev.pos, false);
          this.phase = 'pause'; this.pauseT = 0.95;
          if (this.shotIndex >= this.totalShots) this._ending = true;
          return;
        }
        if (ev.type === 'left_arena') {
          this.ball.active = false;
          this._finish(this.plan, ev.pos, true);
          this.phase = 'pause'; this.pauseT = 0.6;
          if (this.shotIndex >= this.totalShots) this._ending = true;
          return;
        }
      }
      if (this.phaseT > 16) { // güvenlik: top kaybolduysa atışı bitir
        this.ball.active = false;
        this._finish(this.plan, null, true);
        this.phase = 'pause'; this.pauseT = 0.5;
        if (this.shotIndex >= this.totalShots) this._ending = true;
      }
      return;
    }
    if (this.phase === 'pause') {
      this.pauseT -= dt;
      if (this.pauseT <= 0) {
        if (this.shotIndex >= this.totalShots) {
          this.phase = 'done'; this._ending = false;
          this._emit({ type: 'train_done', summary: this._summary(), training: this.training });
        } else { this.phase = 'idle'; this.phaseT = 0; }
      }
    }
  }
}
