// AI Eğitimi (antrenman): robotlar hedef bölgelere vuruş yapar; isabet → XP → seviye.
// Seviye arttıkça nişan hatası, tepki süresi ve hata oranı azalır (ai.js: trainedSkills).
// Hem canlı (3B sahada izlenen) hem anlık (hızlı) antrenman aynı planlama mantığını kullanır.

import { BallPhysics } from './physics/ball.js';
import { courtGeometry, SURFACES } from './physics/court.js';
import { solveShot } from './physics/shots.js';
import { buildPlanetDesc } from './world.js';
import { mulberry32, gaussian } from './physics/rand.js';
import { AI_PROFILES, trainedSkills } from './ai.js';
import { SphereTrainingSession } from './training_sphere.js';

export const TRAIN_MAX_LEVEL = 10;
export const TRAIN_XP_PER_LEVEL = 100;
export const TRAIN_SHOT_XP = 3;
export const TRAIN_HIT_XP = 12;

export function emptyTraining() {
  const mk = () => ({ xp: 0, level: 0, shots: 0, hits: 0, streak: 0, bestStreak: 0, sessions: 0, levelUps: 0 });
  return { p1: mk(), p2: mk() };
}

export function normalizeTraining(t) {
  const base = emptyTraining();
  const out = { p1: { ...base.p1, ...(t?.p1 || {}) }, p2: { ...base.p2, ...(t?.p2 || {}) } };
  for (const k of ['p1', 'p2']) { out[k].level = Math.min(TRAIN_MAX_LEVEL, Math.floor(out[k].xp / TRAIN_XP_PER_LEVEL)); }
  return out;
}

export function trainingSummary(t) {
  const out = {};
  for (const k of ['p1', 'p2']) {
    const p = t[k] || {};
    const xp = p.xp || 0;
    const acc = p.shots > 0 ? (p.hits / p.shots) * 100 : 0;
    out[k] = { xp, level: Math.min(TRAIN_MAX_LEVEL, Math.floor(xp / TRAIN_XP_PER_LEVEL)), acc, shots: p.shots || 0, hits: p.hits || 0, bestStreak: p.bestStreak || 0, sessions: p.sessions || 0, toNext: TRAIN_XP_PER_LEVEL - (xp % TRAIN_XP_PER_LEVEL) };
  }
  return out;
}

/** Antrenman hedefleri: her yarıda 3 bölge (derin köşeler + kısa/orta). */
export function makeTargets(court) {
  const hl = court.halfLength, hs = court.halfSingles, sl = court.serviceLine;
  const r = Math.max(1.25, 0.1 * hs + 0.95);
  return [
    { side: 1, x: hl * 0.82, z: hs * 0.6, r },
    { side: 1, x: hl * 0.82, z: -hs * 0.6, r },
    { side: 1, x: hl * 0.55, z: 0, r },
    { side: 0, x: -hl * 0.82, z: hs * 0.6, r },
    { side: 0, x: -hl * 0.82, z: -hs * 0.6, r },
    { side: 0, x: -hl * 0.55, z: 0, r },
  ].map((t, i) => ({ ...t, idx: i, service: Math.min(sl, Math.abs(t.x) * 0.9) }));
}

export class TrainingSession {
  /**
   * settings: maç ayarlarıyla aynı yapı (planet, court, ball, magnus, ai.difficulty, training)
   * training: { p1, p2 } — yerinde güncellenir (XP, seviye, istatistik).
   */
  constructor(settings, training, { hooks = {}, seed = 987654321, names = ['ORBIT-1', 'ORBIT-2'] } = {}) {
    this.settings = JSON.parse(JSON.stringify(settings));
    this.training = training;
    this.hooks = hooks;
    this.names = names;
    this.rng = mulberry32(seed >>> 0);
    this.planet = buildPlanetDesc(this.settings.planet);
    const c = this.settings.court || {};
    this.court = courtGeometry(c.scale ?? 2, { netHeight: c.netHeight ?? 0.914 });
    const baseS = SURFACES[c.surface] || SURFACES.hard;
    this.surface = { ...baseS, e: c.restitution ?? baseS.e, mu: c.friction ?? baseS.mu };
    this.phys = new BallPhysics({ planet: this.planet, court: this.court, surface: this.surface, ball: this.settings.ball, magnus: this.settings.magnus !== false });
    this.g0 = this.phys.g0;
    this.targets = makeTargets(this.court);
    this.phase = 'idle'; // 'idle' | 'flight' | 'pause' | 'done'
    this.totalShots = 12;
    this.shotIndex = 0;
    this.results = [];
    this.plan = null;
    this.ball = { active: false, state: this.phys.makeState([0, 1, 0], [0, 0, 0]) };
    this.pauseT = 0;
    this.phaseT = 0;
  }

  _prof(shooter) {
    const key = shooter === 0 ? 'p1' : 'p2';
    const prof = AI_PROFILES[this.settings.ai?.difficulty || 'normal'] || AI_PROFILES.normal;
    return trainedSkills(prof, this.training[key]?.level || 0);
  }

  /** Sıradaki atışı planlar (topu fırlatmaz, sadece plan + başlangıç durumu). */
  _planNext(instant = false) {
    const idx = this.shotIndex;
    const shooter = idx % 2; // 0,1,0,1...
    const side = shooter === 0 ? -1 : 1;
    const c = this.court;
    const sk = this._prof(shooter);
    const oppSide = 1 - shooter;
    const cand = this.targets.filter((t) => t.side === oppSide);
    const target = cand[Math.floor(this.rng() * cand.length)];
    // vuruş tipi: çoğunlukla topspin / düz, biraz slice
    const r = this.rng();
    const shotType = r < 0.4 ? 'topspin' : r < 0.75 ? 'flat' : 'slice';
    // başlangıç noktası: kendi yarısında baseline yakını, rastgele yan
    const fx = side * (c.halfLength - 1.0 + 1.2 * this.rng());
    const fz = (this.rng() * 2 - 1) * c.halfSingles * 0.55;
    const from = [fx, 0.95 + 0.35 * this.rng(), fz];
    // nişan: hedef merkez + yeteneğe bağlı Gauss hatası
    // antrenmanda hata seviyesi maçtan biraz yüksek tutulur (seviye farkı belirgin olsun)
    const aimX = target.x + gaussian(this.rng) * sk.aimErr * 0.8;
    const aimZ = target.z + gaussian(this.rng) * sk.aimErr * 1.5;
    const shot = solveShot(this.phys, from, [aimX, aimZ], { shotType, spinScale: 0.95 + 0.1 * this.rng() });
    if (!shot) return null;
    const landing = shot.landing || [aimX, aimZ];
    const dist = Math.hypot(landing[0] - target.x, landing[1] - target.z);
    const hit = dist <= target.r && !shot.netHit && c.sideOf(landing[0]) === oppSide && c.inSingles(landing[0], landing[1]);
    return {
      index: idx, shooter, side, shotType, target, targetIdx: target.idx, aim: [aimX, aimZ], from,
      v0: shot.v0, spin: shot.spin, speed: shot.speed, flightTime: shot.flightTime,
      landing, dist, hit, netHit: shot.netHit, r: target.r,
    };
  }

  /** Tek atışı anında çözer (canlı fizik adımı olmadan) ve kaydeder. */
  _finish(plan, landedPos, netHit = false) {
    const key = plan.shooter === 0 ? 'p1' : 'p2';
    const tr = this.training[key];
    const landing = landedPos || plan.landing;
    const dist = Math.hypot(landing[0] - plan.target.x, landing[1] - plan.target.z);
    const inHalf = this.court.sideOf(landing[0]) === 1 - plan.shooter && this.court.inSingles(landing[0], landing[1]);
    const hit = !netHit && inHalf && dist <= plan.target.r;
    const xpBefore = tr.xp;
    tr.level = Math.min(TRAIN_MAX_LEVEL, Math.floor(tr.xp / TRAIN_XP_PER_LEVEL));
    const lvlBefore = tr.level;
    tr.xp += TRAIN_SHOT_XP + (hit ? TRAIN_HIT_XP : 0);
    tr.shots += 1;
    if (hit) { tr.hits += 1; tr.streak += 1; tr.bestStreak = Math.max(tr.bestStreak || 0, tr.streak); } else { tr.streak = 0; }
    tr.level = Math.min(TRAIN_MAX_LEVEL, Math.floor(tr.xp / TRAIN_XP_PER_LEVEL));
    if (tr.level > lvlBefore) tr.levelUps = (tr.levelUps || 0) + 1;
    const res = { ...plan, landing, dist, hit, netHit, xpGain: tr.xp - xpBefore, levelUp: tr.level > lvlBefore, level: tr.level, totalXp: tr.xp };
    this.results.push(res);
    this.shotIndex += 1;
    this.plan = null;
    this._emit({ type: 'train_shot', result: res, training: this.training });
    return res;
  }

  _emit(evt) { try { this.hooks.onEvent?.(evt); } catch (e) { /* yut */ } }

  /** Hızlı eğitim: kalan (veya istenen) atışları anında simüle eder. */
  fastTrain(count = 24) {
    const n = Math.max(1, Math.min(400, Math.floor(count)));
    const key0 = this.training.p1, key1 = this.training.p2;
    const lvl0 = key0.level, lvl1 = key1.level;
    const hits0 = key0.hits, hits1 = key1.hits, shots0 = key0.shots, shots1 = key1.shots;
    if (!this.live) { this.shotIndex = 0; this.results = []; }
    const hitsBefore = key0.hits + key1.hits, shotsBefore = key0.shots + key1.shots;
    let made = 0, guard = 0;
    while (made < n && guard++ < n * 3) {
      const plan = this._planNext(true);
      if (!plan) continue;
      this._finish(plan, plan.landing, plan.netHit);
      made++;
    }
    key0.sessions = (key0.sessions || 0) + 1; key1.sessions = (key1.sessions || 0) + 1;
    const summary = {
      shots: made,
      hits: (key0.hits + key1.hits) - hitsBefore,
      xp: (key0.xp + key1.xp),
      levelUps: { p1: key0.level - lvl0, p2: key1.level - lvl1 },
      levels: { p1: key0.level, p2: key1.level },
    };
    void shotsBefore; void shots0; void shots1; void hits0; void hits1; void lvl0; void lvl1;
    this._emit({ type: 'train_done', summary, training: this.training });
    return summary;
  }

  /** Canlı antrenman oturumu başlat: totalShots atış izlenir. */
  reset(totalShots = 12) {
    this.live = true;
    this.phase = 'idle';
    this.totalShots = Math.max(2, Math.min(200, Math.floor(totalShots)));
    this.shotIndex = 0;
    this.results = [];
    this.plan = null;
    this.ball.active = false;
    this.pauseT = 0;
    this.training.p1.sessions = (this.training.p1.sessions || 0) + 1;
    this.training.p2.sessions = (this.training.p2.sessions || 0) + 1;
    this._emit({ type: 'train_start', training: this.training, totalShots: this.totalShots });
    return this;
  }

  /** Canlı modda bir sonraki atışı başlatır (topu fırlatır). */
  _launch() {
    const plan = this._planNext(false);
    if (!plan) { this.phase = 'done'; this._emit({ type: 'train_done', summary: this._summary(), training: this.training }); return; }
    this.plan = plan;
    this.ball.state = this.phys.makeState(plan.from, plan.v0, plan.spin);
    this.ball.active = true;
    this.phase = 'flight';
    this.phaseT = 0;
    this._emit({ type: 'train_launch', plan, training: this.training });
  }

  _summary() {
    const n = this.results.length;
    const hits = this.results.filter((r) => r.hit).length;
    return { shots: n, hits, xp: (this.training.p1.xp || 0) + (this.training.p2.xp || 0), levels: { p1: this.training.p1.level, p2: this.training.p2.level } };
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
          this.ball.active = false;
          this.ball.state.pos[1] = this.phys.radius;
          const done = this._finish(this.plan, [ev.pos[0], ev.pos[2]], false);
          this.phase = 'pause';
          this.pauseT = 0.95;
          this.lastFinished = done;
          if (this.shotIndex >= this.totalShots) {
            // son atış: kısa duraklamadan sonra bitir
            this._ending = true;
          }
          return;
        }
        if (ev.type === 'left_arena') {
          this.ball.active = false;
          const done = this._finish(this.plan, [ev.pos[0], ev.pos[2]], false);
          this.phase = 'pause'; this.pauseT = 0.6; this.lastFinished = done;
          if (this.shotIndex >= this.totalShots) this._ending = true;
          return;
        }
      }
      if (this.phaseT > 14) { // güvenlik: top kaybolduysa atışı bitir
        this.ball.active = false;
        const done = this._finish(this.plan, [this.ball.state.pos[0], this.ball.state.pos[2]], false);
        this.phase = 'pause'; this.pauseT = 0.5; this.lastFinished = done;
        if (this.shotIndex >= this.totalShots) this._ending = true;
      }
      return;
    }
    if (this.phase === 'pause') {
      this.pauseT -= dt;
      if (this.pauseT <= 0) {
        if (this.shotIndex >= this.totalShots) {
          this.phase = 'done';
          this._ending = false;
          this._emit({ type: 'train_done', summary: this._summary(), training: this.training });
        } else {
          this.phase = 'idle'; this.phaseT = 0;
        }
      }
    }
  }
}

/** Kort şekline göre antrenman oturumu: 'flat' → TrainingSession, aksi (küre) → SphereTrainingSession. */
export function createTraining(settings, training, opts = {}) {
  return settings?.court?.shape === 'flat' ? new TrainingSession(settings, training, opts) : new SphereTrainingSession(settings, training, opts);
}
export { SphereTrainingSession };
