// OrbitTennis maç motoru (headless: DOM/Three yok; Node testlerinde doğrudan çalışır).
// Akış: setup → serve (atış + servis vuruşu) → rally → point_over / game_over → setup ... → match_over.
// Fizik: OrbitCAD çekirdeği (Planet + RK45 top fiziği, çekirdek elemanlar). AI: RobotAI (ai.js). Kurallar: TennisMatch (rules.js).

import { buildPlanetDesc } from './world.js';
import { orbitElements } from './core/elements.js';
import { courtGeometry, SURFACES } from './physics/court.js';
import { BallPhysics } from './physics/ball.js';
import { solveShot } from './physics/shots.js';
import { TennisMatch } from './rules.js';
import { RobotAI } from './ai.js';
import { SphereEngine } from './engine_sphere.js';
import { mulberry32 } from './physics/rand.js';

/** Varsayılan Ay kurulumu: Ay preseti + ince kubbe havası (ρ0=0.6 kg/m³, H=8 km, tavan 20 km). */
export const DEFAULT_PLANET = {
  preset: 'moon',
  atmosphere: { enabled: true, rho0: 0.6, scale_height: 8000, top_altitude: 20000, reference: 'Ay kubbesi (ince hava)' },
};

export function defaultSettings() {
  return {
    version: 1,
    planet: JSON.parse(JSON.stringify(DEFAULT_PLANET)),
    // shape: 'sphere' = küre-gezegen kortu (varsayılan; Rc = sphereRadius, ekvator filesi = sphereNetHeight)
    //        'flat'   = klasik düz kort (scale × 23.77 m, netHeight)
    court: { shape: 'sphere', sphereRadius: 15, sphereNetHeight: 1.0, scale: 2.0, netHeight: 0.914, surface: 'hard', restitution: null, friction: null },
    ball: { mass: 0.057, radius: 0.0335, drag_coefficient: 0.55 },
    magnus: true,
    ai: { difficulty: 'normal' },
    match: { gamesToWin: 4 },
    replay: { auto: true },
    training: { p1: { level: 0 }, p2: { level: 0 } },
    ui: { lang: 'tr', sound: true, heatmap: false, prediction: true, trails: true, camera: 'orbit', speed: 1 },
  };
}

export const PHASE_SETUP = 'setup', PHASE_SERVE = 'serve', PHASE_RALLY = 'rally', PHASE_POINT_OVER = 'point_over',
  PHASE_GAME_OVER = 'game_over', PHASE_MATCH_OVER = 'match_over', PHASE_IDLE = 'idle';

/** Kort şekline göre motor: 'sphere' → SphereEngine (küre-gezegen), 'flat' → TennisEngine (düz kort). */
export function createEngine(settings, opts = {}) {
  return (settings?.court?.shape === 'flat') ? new TennisEngine(settings, opts) : new SphereEngine(settings, opts);
}
export { SphereEngine };

export class TennisEngine {
  constructor(settings, { hooks = {}, seed = 20261227, names = ['ORBIT-1', 'ORBIT-2'] } = {}) {
    this.hooks = hooks;
    this.seed = seed;
    this.names = names;
    this.rng = mulberry32((seed ^ 0x5bd1e995) >>> 0);
    this.settings = JSON.parse(JSON.stringify(settings));
    this.applySettings(this.settings);
    this.match = new TennisMatch({ gamesToWin: this.settings.match.gamesToWin, names });
    this._makeAIs();
    this.resetMatch();
  }

  /** Ayarları (gezegen, kort, top, AI, maç) uygular; maç sıfırlanmadan önce çağrılır. */
  applySettings(settings) {
    const s = JSON.parse(JSON.stringify(settings));
    // training alanı sadece seviye içerir; engine saklar
    this.settings = s;
    this.planet = buildPlanetDesc(s.planet);
    const c = s.court || {};
    this.court = courtGeometry(c.scale ?? 2, { netHeight: c.netHeight ?? 0.914 });
    const baseS = SURFACES[c.surface] || SURFACES.hard;
    this.surface = { ...baseS, e: c.restitution ?? baseS.e, mu: c.friction ?? baseS.mu };
    this.phys = new BallPhysics({ planet: this.planet, court: this.court, surface: this.surface, ball: s.ball, magnus: s.magnus !== false });
    this.g0 = this.phys.g0;
    this.atmoOn = this.phys.atmoOn;
    return this;
  }

  _makeAIs() {
    const tr = this.settings.training || {};
    this.ais = [0, 1].map((i) => new RobotAI(i, {
      side: i === 0 ? -1 : 1,
      rng: mulberry32((this.seed + i * 7919 + 13) >>> 0),
      difficulty: this.settings.ai?.difficulty || 'normal',
      trainingLevel: tr[i === 0 ? 'p1' : 'p2']?.level || 0,
    }));
  }

  resetMatch() {
    this.match.reset();
    this.time = 0;
    this.hitSerial = 0;
    this.phase = 'idle';
    this.phaseT = 0;
    this.ball = { active: false, state: this.phys.makeState([0, 1.5, 0], [0, 0, 0]) };
    this.serve = { tossed: false, hit: false };
    this.pred = null; this.predAbsT = 0;
    this.traj = []; this.bounceMarks = []; this.flightIndex = 0; this.trailAcc = 0;
    this.pointLog = []; this.allBounces = [];
    this.heat = this._makeHeat();
    this.lastReplay = null; this.record = frames();
    this.lastHit = null; this.pointStartTime = 0;
    this.currentPoint = null;
    this._tickCount = 0;
    const srv = this.match.server, rec = 1 - srv;
    this.ais[srv].placeAt(...this.court.servePos(srv));
    this.ais[rec].placeAt(...this.court.receivePos(rec));
    this._beginSetup();
    return this;
  }

  /** Yeni maç başlat (isteğe bağlı yeni ayarlarla). */
  startMatch(settings = null) {
    if (settings) { this.settings = JSON.parse(JSON.stringify(settings)); this.applySettings(this.settings); this.match = new TennisMatch({ gamesToWin: this.settings.match.gamesToWin, names: this.names }); this._makeAIs(); }
    this.resetMatch();
  }

  emit(evt) {
    if (this.hooks && typeof this.hooks.onEvent === 'function') {
      try { this.hooks.onEvent(evt); } catch (e) { /* UI hatası simülasyonu bozmasın */ }
    }
  }

  // ---------------------------------------------------------------- kurulum
  _beginSetup() {
    this.match.startPoint(this.time);
    this.phase = PHASE_SETUP;
    this.phaseT = 0.5;
    const srv = this.match.server, rec = 1 - srv;
    this.setupTargets = [null, null];
    this.setupTargets[srv] = this.court.servePos(srv);
    this.setupTargets[rec] = this.court.receivePos(rec);
    this.serve = { tossed: false, hit: false };
    this.ball.active = false;
    const sp = this.setupTargets[srv];
    this.ball.state = this.phys.makeState([sp[0] + (srv === 0 ? -0.22 : 0.22), 1.42, sp[1] + 0.2], [0, 0, 0]);
    this.traj = []; this.bounceMarks = []; this.flightIndex = 0; this.trailAcc = 0; this.flightOwner = {};
    this.pred = null;
    this.pointStartTime = this.time;
    this.currentPoint = { traj: [], bounces: [], index: this.match.history.length };
    for (const ai of this.ais) { ai.plan = null; ai.react = 0; ai.servePlan = null; ai.seenHit = this.hitSerial; }
    this.record = frames();
    this.emit({ type: 'setup', server: srv, phase: this.phase });
  }

  _toss() {
    const srv = this.match.server, ai = this.ais[srv];
    this.serve.tossed = true; this.serve.hit = false;
    const g = this.g0;
    // Atış süresi yerçekimine göre: Ay'da 0.9 s (alçak atış), Dünya'da ~0.5 s
    const Tup = Math.min(0.9, Math.max(0.3, 0.5 * Math.sqrt(9.81 / g)));
    const vy = g * Tup;
    const sg = srv === 0 ? -1 : 1;
    this.ball.state = this.phys.makeState([ai.x + sg * 0.28, 1.72, ai.z + 0.12], [0, vy, 0], [0, 0, 0]);
    this.ball.active = true;
    this.traj = []; this.flightIndex = 1; // servis uçuşu = 1. uçuş
    this._pushTraj();
    this.emit({ type: 'toss', player: srv });
  }

  _retoss() {
    const srv = this.match.server, ai = this.ais[srv];
    this.ball.active = false; this.serve.tossed = false; this.serve.hit = false;
    const sg = srv === 0 ? -1 : 1;
    this.ball.state = this.phys.makeState([ai.x + sg * 0.28, 1.6, ai.z + 0.12], [0, 0, 0], [0, 0, 0]);
    ai.servePlan = null;
    this.emit({ type: 'retoss' });
  }

  // ---------------------------------------------------------------- vuruş
  /** Oyuncu vuruşu: hedefe çözer, topu fırlatır, kurala ve AI'ya bildirir. */
  doHit(playerIdx, shot, opts = {}) {
    if (!this.ball.active) return false;
    const phys = this.phys;
    const from = [...this.ball.state.pos];
    let res = solveShot(phys, from, shot.target, { shotType: shot.shotType, spinScale: shot.spinScale });
    if (!res) res = solveShot(phys, from, shot.target, { shotType: 'flat' });
    if (!res) return false;
    if (shot.errorMode === 'net') {
      // planlı hata: hızı düşürerek topu fileye takacak çarpanı ara (bulunamazsa kısa düşer)
      let picked = null;
      for (const k of [0.86, 0.8, 0.74, 0.68, 0.62, 0.56, 0.5, 0.44]) {
        const v0 = res.v0.map((v) => v * k);
        const pr = phys.predict({ pos: [...from], vel: v0, spin: [...res.spin] }, { maxTime: 3.5, sampleDt: 0.08, stopAfterBounces: 1 });
        if (pr.nets.length && pr.nets[0].t < 3.2) { picked = { v0, speed: res.speed * k }; break; }
      }
      if (!picked) { const k = 0.56 + 0.08 * this.rng(); picked = { v0: res.v0.map((v) => v * k), speed: res.speed * k }; }
      res = { ...res, v0: picked.v0, speed: picked.speed };
    }
    this.ball.state.vel = [...res.v0];
    this.ball.state.spin = [...res.spin];
    this.ball.active = true;
    const speed = Math.hypot(res.v0[0], res.v0[1], res.v0[2]);
    if (opts.serve) { this.serve.hit = true; if (this.phase === PHASE_SERVE) this.phase = PHASE_RALLY; }
    const info = this.match.registerHit(playerIdx, { speed, shotType: shot.shotType, simTime: this.time });
    // servis vuruşu da 1. uçuşun devamıdır (flightIndex zaten 1); normal vuruş yeni uçuş açar
    if (!info.wasServe) this.flightIndex += 1;
    this.flightOwner[this.flightIndex] = playerIdx;
    this.hitSerial += 1;
    this.lastHit = { by: playerIdx, shotType: shot.shotType, speed, kmh: speed * 3.6, t: this.time, landing: res.landing, flightTime: res.flightTime, clearance: res.clearance, serve: !!info.wasServe };
    const aiP = this.ais[playerIdx];
    if (aiP && aiP.shotCounts && aiP.shotCounts[shot.shotType] !== undefined) aiP.shotCounts[shot.shotType] += 1;
    this.pred = null;
    for (const a of this.ais) a.onHit(this, a.index === playerIdx);
    this.emit({ type: 'hit', player: playerIdx, shotType: shot.shotType, speed, kmh: speed * 3.6, pos: from, landing: res.landing, flightTime: res.flightTime, clearance: res.clearance, serve: !!info.wasServe });
    return true;
  }

  // ---------------------------------------------------------------- top ilerletme + olaylar
  _advanceBall(h) {
    if (!this.ball.active) return;
    const res = this.phys.step(this.ball.state, h);
    for (const ev of res.events) {
      if (ev.type === 'bounce') {
        const x = ev.pos[0], z = ev.pos[2], side = this.court.sideOf(x);
        if (this.match.lastHitter === null) {
          if (this.phase === PHASE_SERVE) { this._retoss(); return; }
          continue;
        }
        const inCourt = this.court.inSingles(x, z);
        const mark = { x, z, side, inCourt, t: this.time, point: this.match.history.length, speed: ev.speedIn };
        this.bounceMarks.push(mark); this.allBounces.push(mark);
        this._heatAdd(x, z);
        const r = this.match.registerBounce(side, inCourt, { x, z, speed: ev.speedIn });
        this.emit({ type: 'bounce', side, inCourt, x, z, speedIn: ev.speedIn, speedAfter: ev.speedAfter, rule: r.type, vyIn: ev.vyIn });
        if (r.type === 'point') { this._endPoint(r); return; }
      } else if (ev.type === 'net') {
        this.match.noteNet();
        this.emit({ type: 'net', pos: ev.pos, y: ev.y, z: ev.z });
      } else if (ev.type === 'left_arena') {
        if (this.match.lastHitter === null) { if (this.phase === PHASE_SERVE) { this._retoss(); return; } continue; }
        const r = this.match.registerLeftArena();
        this.emit({ type: 'left_arena', pos: ev.pos });
        if (r.type === 'point') { this._endPoint(r); return; }
      }
    }
  }

  _endPoint(res) {
    this.ball.active = false; // top donar (görselde son konumunda kalır)
    if (res.matchWon) { this.phase = PHASE_MATCH_OVER; this.phaseT = 0; this.match.stats.matchEndSim = this.time; }
    else if (res.gameWon) { this.phase = PHASE_GAME_OVER; this.phaseT = 2.9; }
    else { this.phase = PHASE_POINT_OVER; this.phaseT = 2.1; }
    const point = this.currentPoint || { traj: [], bounces: [], index: res.index };
    point.index = res.index; point.winner = res.winner; point.reason = res.reason; point.hits = res.hits;
    point.duration = this.time - this.pointStartTime;
    point.bounces = this.bounceMarks.map((b) => ({ ...b }));
    point.traj = this.traj.map((s) => ({ ...s }));
    point.finalBall = [...this.ball.state.pos];
    point.replay = { frames: this.record.frames.slice(), duration: this.record.t };
    point.gamesAfter = [...this.match.games]; point.pointsAfter = [...this.match.points];
    point.serveFault = res.reason === 'fault';
    this.pointLog.push(point);
    this.lastReplay = point.replay;
    this.currentPoint = null;
    this.record = frames();
    this.pred = null;
    this.emit({ type: 'point', ...res, point });
    if (res.gameWon) this.emit({ type: 'game', winner: res.winner, games: [...this.match.games], matchWon: res.matchWon });
    if (res.matchWon) this.emit({ type: 'match', winner: res.winner });
  }

  // ---------------------------------------------------------------- ısı haritası
  _makeHeat() {
    const nx = 64, nz = 32;
    return { nx, nz, counts: new Float32Array(nx * nz), x0: -this.court.halfLength - 2, x1: this.court.halfLength + 2, z0: -this.court.halfSingles - 2, z1: this.court.halfSingles + 2, total: 0 };
  }
  _heatAdd(x, z) {
    const h = this.heat; if (!h) return;
    const ix = Math.floor((x - h.x0) / (h.x1 - h.x0) * h.nx), iz = Math.floor((z - h.z0) / (h.z1 - h.z0) * h.nz);
    if (ix >= 0 && ix < h.nx && iz >= 0 && iz < h.nz) { h.counts[iz * h.nx + ix] += 1; h.total += 1; }
  }

  // ---------------------------------------------------------------- iz kaydı
  _pushTraj(flag = '') {
    const p = this.ball.state.pos, v = this.ball.state.vel;
    this.traj.push({ x: p[0], y: p[1], z: p[2], f: this.flightIndex, p: this.flightOwner[this.flightIndex] ?? 0, t: this.time, vx: v[0], vy: v[1], vz: v[2], flag });
    if (this.currentPoint) this.currentPoint.traj = this.traj;
    if (this.traj.length > 6000) this.traj.splice(0, 2000);
  }

  // ---------------------------------------------------------------- ana döngü
  _tick(h) {
    this.time += h;
    this._tickCount += 1;
    for (const ai of this.ais) if (ai.swing > 0) ai.swing = Math.max(0, ai.swing - h);
    const ph = this.phase;
    if (ph === PHASE_SETUP) {
      for (let i = 0; i < 2; i++) {
        const tg = this.setupTargets[i], ai = this.ais[i];
        ai._moveTo(this, tg[0], tg[1], h, Math.hypot(tg[0] - ai.x, tg[1] - ai.z) < 0.3);
        if (i === this.match.server && !this.serve.tossed) {
          this.ball.state.pos = [ai.x + (i === 0 ? -0.22 : 0.22), 1.42, ai.z + 0.2];
        }
      }
      this.phaseT -= h;
      if (this.phaseT <= 0) {
        const d0 = Math.hypot(this.ais[0].x - this.setupTargets[0][0], this.ais[0].z - this.setupTargets[0][1]);
        const d1 = Math.hypot(this.ais[1].x - this.setupTargets[1][0], this.ais[1].z - this.setupTargets[1][1]);
        if ((d0 < 0.32 && d1 < 0.32) || this.phaseT <= -3.5) {
          this.phase = PHASE_SERVE;
          this.emit({ type: 'serve_ready', server: this.match.server, phase: this.phase });
        }
      }
      return;
    }
    if (ph === PHASE_SERVE) {
      const srv = this.match.server, rec = 1 - srv;
      const aS = this.ais[srv].updateServe(this, h, true);
      this.ais[rec].updateServe(this, h, false);
      if (aS) {
        if (aS.type === 'toss' && !this.serve.tossed) this._toss();
        else if (aS.type === 'hit') {
          const ok = this.doHit(srv, aS.shot, { serve: true });
          if (!ok) this._retoss();
        }
      }
      if (this.phase === PHASE_SERVE && this.serve.tossed && !this.serve.hit) {
        this._advanceBall(h);
        this.trailAcc += h;
        if (this.trailAcc >= 1 / 36 && this.serve.tossed && !this.serve.hit) { this.trailAcc = 0; this._pushTraj(); }
      }
      return;
    }
    if (ph === PHASE_RALLY) {
      this._advanceBall(h);
      if (this.phase !== PHASE_RALLY) return;
      this.trailAcc += h;
      if (this.trailAcc >= 1 / 36) { this.trailAcc = 0; this._pushTraj(); }
      if (this.ball.active && (this._tickCount % 2 === 0 || !this.pred)) {
        this.pred = this.phys.predict(this.ball.state, { maxTime: 6.5, sampleDt: 0.035, stopAfterBounces: 2 });
        this.predAbsT = this.time;
      }
      for (const ai of this.ais) {
        const act = ai.updateRally(this, h);
        if (act && act.type === 'hit') {
          const ok = this.doHit(ai.index, act.shot);
          if (!ok) ai.plan = null;
          if (this.phase !== PHASE_RALLY) break;
        }
      }
      return;
    }
    if (ph === PHASE_POINT_OVER || ph === PHASE_GAME_OVER) {
      for (const ai of this.ais) { const hp = this.court.homePos(ai.index); ai._moveTo(this, hp[0], hp[1], h); }
      this.phaseT -= h;
      if (this.phaseT <= 0) {
        if (this.match.matchOver) { this.phase = PHASE_MATCH_OVER; return; }
        this._beginSetup();
      }
      return;
    }
    // 'idle' / 'match_over': oyuncular yavaşça ev pozisyonuna döner
    for (const ai of this.ais) { const hp = this.court.homePos(ai.index); ai._moveTo(this, hp[0], hp[1], h); }
  }

  /** Motoru dtSim saniye ilerletir (içeride 1/120 s'lik sabit adımlar). */
  update(dtSim) {
    let remaining = Math.max(0, Math.min(2, Number(dtSim) || 0));
    const hMax = 1 / 120;
    let guard = 0;
    while (remaining > 1e-9 && guard++ < 600) {
      const h = Math.min(hMax, remaining);
      remaining -= h;
      const before = this.phase;
      this._tick(h);
      // tekrar oynatma kaydı: servis + ralli sırasında 30 Hz
      if (before === PHASE_SERVE || before === PHASE_RALLY || this.phase === PHASE_RALLY) {
        this.record.acc += h; this.record.t += h;
        if (this.record.acc >= 1 / 30) {
          this.record.acc = 0;
          const p = this.ball.state.pos;
          this.record.frames.push({
            t: this.record.t, ball: [p[0], p[1], p[2]], active: this.ball.active,
            p0: [this.ais[0].x, this.ais[0].z], p1: [this.ais[1].x, this.ais[1].z],
            swing0: this.ais[0].swing, swing1: this.ais[1].swing,
            f: this.flightIndex, owner: this.flightOwner[this.flightIndex] ?? 0,
          });
          if (this.record.frames.length > 900) this.record.frames.splice(0, 300); // en fazla 30 s
        }
      }
    }
  }

  // ---------------------------------------------------------------- telemetri
  /**
   * Canlı top telemetrisi + gezegen merkezli osculating yörünge elemanları (OrbitCAD çekirdeği).
   * Yerel çerçeve: radyal yön = x, teğetsel = (x_kort, z_kort).
   */
  telemetry() {
    const st = this.ball.state;
    const pos = st.pos, vel = st.vel;
    const speed = Math.hypot(vel[0], vel[1], vel[2]);
    const spinMag = Math.hypot(st.spin[0], st.spin[1], st.spin[2]);
    const R = this.planet.radius;
    const rVec = [R + pos[1], pos[0], pos[2]];
    const vVec = [vel[1], vel[0], vel[2]];
    let els = null;
    try { els = orbitElements(rVec, vVec, this.planet.mu, null); } catch (e) { els = null; }
    return {
      x: pos[0], y: pos[1], z: pos[2], speed, kmh: speed * 3.6, altitude: pos[1] - this.phys.radius,
      vertical: vel[1], spinRpm: spinMag * 60 / (2 * Math.PI),
      flightTime: this.lastHit ? Math.max(0, this.time - this.lastHit.t) : 0,
      lastHit: this.lastHit, els, planetRadius: R,
      rpBelowSurface: els ? els.rp < R : false,
    };
  }
}

function frames() { return { frames: [], acc: 0, t: 0 }; }
