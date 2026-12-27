// OrbitTennis KÜRE KORT motoru (headless: DOM/Three yok; Node testlerinde doğrudan çalışır).
// Küçük bir "kort-gezegen" (Rc ≈ 15 m) etrafında gerçek yörünge fiziği: merkeze doğru çekim (μ = g_eff·Rc²),
// üstel atmosfer, Magnus, küre yüzeyinden sekme, ekvatordaki dairesel file çiti. Oyuncular manyetik ayakkabılarla
// dış yüzeyde zıt yarımkürelerde oynar. Kural/puanlama düz kortla ortak (TennisMatch). AI: RobotAISphere.
//
// Durum: top konumu/hesapları küre merkezli 3B; rapor/ısı haritası için yüzey açılımı x = Rc·α, z = Rc·β.

import { buildPlanetDesc } from './world.js';
import { orbitElements } from './core/elements.js';
import { sphereCourt, sphereDir, sphereAngles, sphereAngleBetween, SPHERE_DEFAULTS } from './physics/sphere_court.js';
import { SpherePhysics, solveSphereShot } from './physics/sphere_ball.js';
import { SURFACES } from './physics/court.js';
import { TennisMatch } from './rules.js';
import { RobotAISphere } from './ai_sphere.js';
import { mulberry32 } from './physics/rand.js';
import { clamp, dot } from './core/constants.js';

const PHASE_SETUP = 'setup', PHASE_SERVE = 'serve', PHASE_RALLY = 'rally', PHASE_POINT_OVER = 'point_over',
  PHASE_GAME_OVER = 'game_over', PHASE_MATCH_OVER = 'match_over', PHASE_IDLE = 'idle';
const norm3 = (v) => Math.hypot(v[0], v[1], v[2]);
const normalize3 = (v) => { const n = norm3(v) || 1e-12; return [v[0] / n, v[1] / n, v[2] / n]; };
const STUCK_LIMIT_S = 32; // top yörüngede kalıp hiçbir olay üretmezse (vakumda dairesel yörünge) oyun dışı say

export class SphereEngine {
  /** opts.human: 0 ya da 1 → o oyuncuyu AI sürmez; app'teki HumanController (hooks.humanTick) yönetir (1. şahıs). */
  constructor(settings, { hooks = {}, seed = 20261227, names = ['ORBIT-1', 'ORBIT-2'], human = null } = {}) {
    this.hooks = hooks;
    this.seed = seed;
    this.names = names;
    this.humanIdx = (human === 0 || human === 1) ? human : null;
    this.rng = mulberry32((seed ^ 0x5bd1e995) >>> 0);
    this.settings = JSON.parse(JSON.stringify(settings));
    this.match = new TennisMatch({ gamesToWin: this.settings.match?.gamesToWin ?? 4, names });
    this.applySettings(this.settings);
    this._makeAIs();
    this.resetMatch();
  }

  /** Ayarları uygular: küre kort (yarıçap, ekvator filesi), gezegen çekimi/atmosferi, zemin, top, Magnus. */
  applySettings(settings) {
    const s = JSON.parse(JSON.stringify(settings));
    this.settings = s;
    this.planet = buildPlanetDesc(s.planet);
    const c = s.court || {};
    this.court = sphereCourt({
      radius: c.sphereRadius ?? SPHERE_DEFAULTS.radius,
      netHeight: c.sphereNetHeight ?? SPHERE_DEFAULTS.netHeight,
    });
    const baseS = SURFACES[c.surface] || SURFACES.hard;
    this.surface = { ...baseS, e: c.restitution ?? baseS.e, mu: c.friction ?? baseS.mu };
    this.phys = new SpherePhysics({ planet: this.planet, court: this.court, surface: this.surface, ball: s.ball, magnus: s.magnus !== false });
    this.g0 = this.phys.g0;       // gezegen ayarındaki etkin yüzey çekimi (Ay ≈ 1.624 m/s², kullanıcı değiştirebilir)
    this.atmoOn = this.phys.atmoOn;
    return this;
  }

  _makeAIs() {
    const tr = this.settings.training || {};
    this.ais = [0, 1].map((i) => new RobotAISphere(i, {
      side: i === 0 ? -1 : 1,
      rng: mulberry32((this.seed + i * 7919 + 13) >>> 0),
      difficulty: this.settings.ai?.difficulty || 'normal',
      trainingLevel: tr[i === 0 ? 'p1' : 'p2']?.level || 0,
      court: this.court,
    }));
    if (this.humanIdx !== null && this.ais[this.humanIdx]) { this.ais[this.humanIdx].isHuman = true; this.ais[this.humanIdx].plan = null; }
  }

  _holdBallPos(playerIdx) {
    const c = this.court, d = c.serveDir(playerIdx);
    const ang = sphereAngles(d), f = c.frame(ang.alpha, ang.beta);
    const toNet = playerIdx === 0 ? 1 : -1; // P1 (α<0) için fileye doğru +eAlpha, P2 için −eAlpha
    const h = 1.42, R = this.court.Rc;
    return [
      d[0] * (R + h) + f.eAlpha[0] * toNet * 0.26 + f.eBeta[0] * 0.14,
      d[1] * (R + h) + f.eAlpha[1] * toNet * 0.26 + f.eBeta[1] * 0.14,
      d[2] * (R + h) + f.eAlpha[2] * toNet * 0.26 + f.eBeta[2] * 0.14,
    ];
  }

  resetMatch() {
    this.match.reset();
    this.time = 0; this.hitSerial = 0;
    this.phase = PHASE_IDLE; this.phaseT = 0;
    const R = this.court.Rc;
    this.ball = { active: false, state: this.phys.makeState([0, R * 0.2, R], [0, 0, 0], [0, 0, 0]) };
    this.serve = { tossed: false, hit: false };
    this.pred = null; this.predAbsT = 0;
    this.traj = []; this.bounceMarks = []; this.flightIndex = 0; this.trailAcc = 0; this.flightOwner = {};
    this.pointLog = []; this.allBounces = [];
    this.heat = this._makeHeat();
    this.lastReplay = null; this.record = makeFrames();
    this.lastHit = null; this.pointStartTime = 0; this.currentPoint = null;
    this._tickCount = 0;
    const srv = this.match.server, rec = 1 - srv;
    this.ais[srv].placeAtPos(this.court.serveDir(srv));
    this.ais[rec].placeAtPos(this.court.receiveDir(rec));
    this._beginSetup();
    return this;
  }

  /** Yeni maç başlat (isteğe bağlı yeni ayarlarla). */
  startMatch(settings = null) {
    if (settings) {
      this.settings = JSON.parse(JSON.stringify(settings));
      this.applySettings(this.settings);
      this.match = new TennisMatch({ gamesToWin: this.settings.match?.gamesToWin ?? 4, names: this.names });
      this._makeAIs();
    }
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
    this.phase = PHASE_SETUP; this.phaseT = 0.45;
    const srv = this.match.server, rec = 1 - srv;
    this.setupTargets = [null, null];
    this.setupTargets[srv] = this.court.serveDir(srv);
    this.setupTargets[rec] = this.court.receiveDir(rec);
    this.serve = { tossed: false, hit: false };
    this.ball.active = false;
    this.ball.state = this.phys.makeState(this._holdBallPos(srv), [0, 0, 0], [0, 0, 0]);
    this.traj = []; this.bounceMarks = []; this.flightIndex = 0; this.trailAcc = 0; this.flightOwner = {};
    this.pred = null;
    this.pointStartTime = this.time;
    this.currentPoint = { traj: [], bounces: [], index: this.match.history.length };
    for (const ai of this.ais) { ai.plan = null; ai.react = 0; ai.servePlan = null; ai.seenHit = this.hitSerial; }
    this.record = makeFrames();
    this.emit({ type: 'setup', server: srv, phase: this.phase });
  }

  _toss() {
    const srv = this.match.server, ai = this.ais[srv], c = this.court, R = c.Rc;
    this.serve.tossed = true; this.serve.hit = false;
    const g = this.g0;
    const Tup = Math.min(0.9, Math.max(0.3, 0.5 * Math.sqrt(9.81 / g))); // Ay'da 0.9 s (yükseklik ≈ 0.66 m)
    const vOut = g * Tup;
    const d = ai.dir; const ang = sphereAngles(d), f = c.frame(ang.alpha, ang.beta);
    const toNet = srv === 0 ? 1 : -1;
    const h = 1.45, fwd = 0.10;
    const pos = [
      d[0] * (R + h) + f.eAlpha[0] * toNet * 0.26 + f.eBeta[0] * 0.12,
      d[1] * (R + h) + f.eAlpha[1] * toNet * 0.26 + f.eBeta[1] * 0.12,
      d[2] * (R + h) + f.eAlpha[2] * toNet * 0.26 + f.eBeta[2] * 0.12,
    ];
    const vel = [
      d[0] * vOut + f.eAlpha[0] * toNet * fwd,
      d[1] * vOut + f.eAlpha[1] * toNet * fwd,
      d[2] * vOut + f.eAlpha[2] * toNet * fwd,
    ];
    this.ball.state = this.phys.makeState(pos, vel, [0, 0, 0]);
    this.ball.active = true;
    this.traj = []; this.flightIndex = 1; // servis uçuşu = 1. uçuş
    this._pushTraj();
    this.emit({ type: 'toss', player: srv });
  }

  _retoss() {
    const srv = this.match.server, ai = this.ais[srv];
    this.ball.active = false; this.serve.tossed = false; this.serve.hit = false;
    this.ball.state = this.phys.makeState(this._holdBallPos(srv), [0, 0, 0], [0, 0, 0]);
    ai.servePlan = null;
    this.emit({ type: 'retoss' });
  }

  // ---------------------------------------------------------------- vuruş
  /** Oyuncu vuruşu: hedef yöne (küre yüzeyinde) çözer, topu fırlatır, kurala ve AI'ya bildirir.
   *  Hata modları (TÜM GEZEGEN KORT'ta çizgi dışı yoktur): 'net' → file çitine tak, 'short' → kendi yarımküresine kısa düşür,
   *  'escape' → aşırı güçle gezegenden kaçır (aut). */
  doHit(playerIdx, shot, opts = {}) {
    if (!this.ball.active) return false;
    const phys = this.phys, c = this.court;
    const from = [...this.ball.state.pos];
    if (!shot.targetDir) return false;
    let tgt = shot.targetDir;
    let shotType = shot.shotType || 'flat', thetaDeg = shot.thetaDeg;
    const spinScale = shot.spinScale;
    let errorMode = shot.errorMode || null;
    // 'short': topu kendi yarımküresine (fileye yakın) düşür → kendi sahası hatası
    if (errorMode === 'short') {
      const sg = playerIdx === 0 ? -1 : 1;
      const ownA = sg * (14 + 14 * this.rng()) * Math.PI / 180, ownB = (this.rng() * 2 - 1) * Math.PI * 0.6;
      tgt = sphereDir(ownA, ownB); shotType = 'flat'; thetaDeg = 24;
    }
    const solve = (st, th) => solveSphereShot(phys, from, tgt, { shotType: st, spinScale, thetaDeg: th });
    // önce istenen vuruş; olmazsa daha yüksek açı / lob / topspin ile dene (servis ve uzun hedefler için)
    let res = solve(shotType, thetaDeg);
    if (!res) res = solve(shotType, thetaDeg !== undefined ? thetaDeg + 8 : 17);
    if (!res && shotType === 'lob' && errorMode !== 'short') {
      for (const th of [36, 30, 26, 20, 14]) { res = solve('lob', th); if (res) break; } // 44° bu kürede uzun hedefte kaçış hızını aşar
    }
    if (!res) res = solve('topspin', 24);
    if (!res) res = solve('flat'); // en geniş menzil: düz (uzun hedeflerde topspin/slice çözülemezse)
    if (!res) res = solve('lob', 40);
    if (!res && errorMode === 'short') { // kısa hedef çözülemediyse: normal hedefe file hatası dene
      errorMode = 'net'; tgt = shot.targetDir; shotType = shot.shotType || 'flat';
      res = solveSphereShot(phys, from, tgt, { shotType, spinScale, thetaDeg: shot.thetaDeg });
      if (!res) res = solveSphereShot(phys, from, tgt, { shotType: 'flat', spinScale, thetaDeg: 17 });
    }
    if (!res) return false;
    if (errorMode === 'net') {
      // planlı hata: hızı düşürerek topu file çitine takacak çarpanı ara (bulunamazsa kısa düşer → yine hata)
      let picked = null;
      for (const k of [0.92, 0.86, 0.8, 0.74, 0.68, 0.62, 0.56, 0.5, 0.44, 0.38]) {
        const v0 = res.v0.map((v) => v * k);
        const pr = phys.predict({ pos: [...from], vel: v0, spin: [...res.spin] }, { maxTime: 4.5, sampleDt: 0.09, stopAfterBounces: 1 });
        const b = pr.bounces[0];
        if (pr.nets.length && (!b || pr.nets[0].t < b.t)) { picked = { v0, speed: res.speed * k }; break; }
      }
      if (!picked) { const k = 0.72 + 0.1 * this.rng(); picked = { v0: res.v0.map((v) => v * k), speed: res.speed * k }; }
      res = { ...res, v0: picked.v0, speed: picked.speed };
    } else if (errorMode === 'escape') {
      // aşırı güçlü vuruş: kaçış hızının üstünde, 32°–54° yükselişle rakip yarımküre yönüne → gezegenden kaçar (aut)
      const r0 = norm3(from), n0 = [from[0] / r0, from[1] / r0, from[2] / r0];
      const td = shot.targetDir || tgt; const ct = dot(n0, td);
      let tg = [td[0] - n0[0] * ct, td[1] - n0[1] * ct, td[2] - n0[2] * ct]; const tl = norm3(tg) || 1; tg = tg.map((v) => v / tl);
      const el = (32 + 22 * this.rng()) * Math.PI / 180, ce = Math.cos(el), se = Math.sin(el);
      const vEsc = Math.sqrt(2 * phys.mu / r0) * (1.06 + 0.07 * this.rng());
      const v0 = [0, 1, 2].map((i) => vEsc * (ce * tg[i] + se * n0[i]));
      res = { ...res, v0, spin: [0, 0, 0], speed: vEsc };
    }
    this.ball.state.vel = [...res.v0];
    this.ball.state.spin = [...res.spin];
    this.ball.active = true;
    const speed = norm3(res.v0);
    if (opts.serve) { this.serve.hit = true; if (this.phase === PHASE_SERVE) this.phase = PHASE_RALLY; }
    const info = this.match.registerHit(playerIdx, { speed, shotType: shot.shotType, simTime: this.time });
    if (!info.wasServe) this.flightIndex += 1;
    this.flightOwner[this.flightIndex] = playerIdx;
    this.hitSerial += 1;
    this.lastHit = {
      by: playerIdx, shotType: shot.shotType, speed, kmh: speed * 3.6, t: this.time, landing: res.landing, landingDir: res.landingDir,
      flightTime: res.flightTime, clearance: res.clearance, serve: !!info.wasServe, thetaDeg: res.thetaDeg,
    };
    const aiP = this.ais[playerIdx];
    if (aiP && aiP.shotCounts && aiP.shotCounts[shot.shotType] !== undefined) aiP.shotCounts[shot.shotType] += 1;
    this.pred = null;
    for (const a of this.ais) { a.onHit(this, a.index === playerIdx); }
    this.emit({
      type: 'hit', player: playerIdx, shotType: shot.shotType, speed, kmh: speed * 3.6, pos: from, landing: res.landing,
      flightTime: res.flightTime, clearance: res.clearance, serve: !!info.wasServe, thetaDeg: res.thetaDeg,
    });
    return true;
  }

  // ---------------------------------------------------------------- top ilerletme + olaylar
  _advanceBall(h) {
    if (!this.ball.active) return;
    const c = this.court, R = c.Rc;
    const res = this.phys.step(this.ball.state, h);
    for (const ev of res.events) {
      if (ev.type === 'bounce') {
        const dir = normalize3(ev.pos); const side = c.sideOfDir(dir); const ang = sphereAngles(dir);
        if (this.match.lastHitter === null) {
          if (this.phase === PHASE_SERVE) { this._retoss(); return; }
          continue;
        }
        const inCourt = c.inSinglesDir(dir);
        const mark = {
          x: R * ang.alpha, z: R * ang.beta, pos: [...ev.pos], dir: [...dir], side, inCourt, t: this.time,
          point: this.match.history.length, speed: ev.speedIn, alpha: ang.alpha, beta: ang.beta,
        };
        this.bounceMarks.push(mark); this.allBounces.push(mark);
        this._heatAdd(mark.x, mark.z);
        const r = this.match.registerBounce(side, inCourt, { pos: mark.pos, dir, x: mark.x, z: mark.z, speed: ev.speedIn });
        this.emit({ type: 'bounce', side, inCourt, x: mark.x, z: mark.z, pos: mark.pos, dir, speedIn: ev.speedIn, speedAfter: ev.speedAfter, rule: r.type });
        if (r.type === 'point') { this._endPoint(r); return; }
      } else if (ev.type === 'net') {
        this.match.noteNet();
        this.emit({ type: 'net', pos: ev.pos, rho: ev.rho });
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
    else if (res.gameWon) { this.phase = PHASE_GAME_OVER; this.phaseT = 1.6; }
    else { this.phase = PHASE_POINT_OVER; this.phaseT = 1.0; }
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
    this.record = makeFrames();
    this.pred = null;
    this.emit({ type: 'point', ...res, point });
    if (res.gameWon) this.emit({ type: 'game', winner: res.winner, games: [...this.match.games], matchWon: res.matchWon });
    if (res.matchWon) this.emit({ type: 'match', winner: res.winner });
  }

  // ---------------------------------------------------------------- ısı haritası (yüzey açılımı)
  _makeHeat() {
    // TÜM GEZEGEN: harita x = Rc·α (kutuptan kutba) ∈ ±πRc/2, z = Rc·β (boylam) ∈ ±πRc; hücreler ~0.5 m
    const c = this.court, m = c.map, nx = 96, nz = 192;
    return { nx, nz, counts: new Float32Array(nx * nz), x0: m.x0, x1: m.x1, z0: m.z0, z1: m.z1, total: 0 };
  }
  _heatAdd(x, z) {
    const h = this.heat; if (!h) return;
    const ix = Math.floor((x - h.x0) / (h.x1 - h.x0) * h.nx), iz = Math.floor((z - h.z0) / (h.z1 - h.z0) * h.nz);
    if (ix >= 0 && ix < h.nx && iz >= 0 && iz < h.nz) { h.counts[iz * h.nx + ix] += 1; h.total += 1; }
  }

  // ---------------------------------------------------------------- iz kaydı (x,z = yüzey açılımı; pos = 3B)
  _pushTraj(flag = '') {
    const p = this.ball.state.pos, v = this.ball.state.vel, c = this.court, R = c.Rc;
    const ang = sphereAngles(p); const alt = norm3(p) - R;
    this.traj.push({
      x: R * ang.alpha, y: alt, z: R * ang.beta, pos: [p[0], p[1], p[2]], f: this.flightIndex,
      p: this.flightOwner[this.flightIndex] ?? 0, t: this.time, vx: v[0], vy: v[1], vz: v[2], flag,
    });
    if (this.currentPoint) this.currentPoint.traj = this.traj;
    if (this.traj.length > 6000) this.traj.splice(0, 2000);
  }

  // ---------------------------------------------------------------- ana döngü
  _tick(h) {
    this.time += h;
    this._tickCount += 1;
    const c = this.court, R = c.Rc;
    for (const ai of this.ais) if (ai.swing > 0) ai.swing = Math.max(0, ai.swing - h);
    // 1. ŞAHIS: insan oyuncunun hareketi/vuruşu bu kancadan sürülür (fazdan önce çağrılır; vuruş aynı tickte işlenir)
    if (this.humanIdx !== null && this.hooks && typeof this.hooks.humanTick === 'function') {
      try { this.hooks.humanTick(this, h); } catch (e) { /* denetleyici hatası simülasyonu bozmasın */ }
    }
    const ph = this.phase;
    if (ph === PHASE_SETUP) {
      for (let i = 0; i < 2; i++) {
        if (i === this.humanIdx) continue; // insan oyuncuyu humanTick yürütür (tuş yoksa otomatik olarak servis/karşılama yerine yürür)
        const tg = this.setupTargets[i], ai = this.ais[i];
        const ang = sphereAngleBetween(ai.dir, tg) * R;
        ai._moveToDir(this, tg, h, ang < 0.3);
      }
      if (!this.serve.tossed) this.ball.state.pos = this._holdBallPos(this.match.server);
      this.phaseT -= h;
      if (this.phaseT <= 0) {
        const d0 = sphereAngleBetween(this.ais[0].dir, this.setupTargets[0]) * R;
        const d1 = sphereAngleBetween(this.ais[1].dir, this.setupTargets[1]) * R;
        if ((d0 < 0.3 && d1 < 0.3) || this.phaseT <= -3.5) {
          this.phase = PHASE_SERVE;
          this.emit({ type: 'serve_ready', server: this.match.server, phase: this.phase });
        }
      }
      return;
    }
    if (ph === PHASE_SERVE) {
      const srv = this.match.server, rec = 1 - srv;
      const aS = srv === this.humanIdx ? null : this.ais[srv].updateServe(this, h, true);
      if (rec !== this.humanIdx) this.ais[rec].updateServe(this, h, false);
      if (aS) {
        if (aS.type === 'toss' && !this.serve.tossed) this._toss();
        else if (aS.type === 'hit') {
          const ok = this.doHit(srv, aS.shot, { serve: true });
          if (!ok) this._retoss();
        }
      }
      if (this.phase === PHASE_SERVE && this.serve.tossed && !this.serve.hit) {
        const before = this.phase;
        this._advanceBall(h);
        if (this.phase !== before) return;
        this.trailAcc += h;
        if (this.trailAcc >= 1 / 36 && this.serve.tossed && !this.serve.hit) { this.trailAcc = 0; this._pushTraj(); }
      }
      return;
    }
    if (ph === PHASE_RALLY) {
      const before = this.phase;
      this._advanceBall(h);
      if (this.phase !== before) return;
      this.trailAcc += h;
      if (this.trailAcc >= 1 / 36) { this.trailAcc = 0; this._pushTraj(); }
      if (this.ball.active && this.match.lastHitter !== null) {
        // top yörüngede asılı kaldıysa (hiç sekmeden/fileye çarpmadan döngü) → oyun dışı
        const lastT = this.lastHit ? this.lastHit.t : this.pointStartTime;
        if (this.time - lastT > STUCK_LIMIT_S) {
          const r = this.match.registerLeftArena();
          this.emit({ type: 'left_arena', pos: [...this.ball.state.pos], stuck: true });
          if (r.type === 'point') this._endPoint(r);
          return;
        }
      }
      if (this.ball.active && (this._tickCount % 3 === 0 || !this.pred)) {
        this.pred = this.phys.predict(this.ball.state, { maxTime: 5.0, sampleDt: 0.04, stopAfterBounces: 2 });
        this.predAbsT = this.time;
      }
      for (const ai of this.ais) {
        if (ai.index === this.humanIdx) continue; // insan oyuncu: AI planı yok, vuruşu humanTick yapar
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
      for (const ai of this.ais) { if (ai.index !== this.humanIdx) ai._moveToDir(this, c.homeDir(ai.index), h); }
      this.phaseT -= h;
      if (this.phaseT <= 0) {
        if (this.match.matchOver) { this.phase = PHASE_MATCH_OVER; return; }
        this._beginSetup();
      }
      return;
    }
    // 'idle' / 'match_over': oyuncular eve döner
    for (const ai of this.ais) { if (ai.index !== this.humanIdx) ai._moveToDir(this, c.homeDir(ai.index), h); }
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
      // tekrar kaydı: servis + ralli sırasında 30 Hz (top 3B, robotlar birim yön)
      if (before === PHASE_SERVE || before === PHASE_RALLY || this.phase === PHASE_RALLY) {
        this.record.acc += h; this.record.t += h;
        if (this.record.acc >= 1 / 30) {
          this.record.acc = 0;
          const p = this.ball.state.pos;
          this.record.frames.push({
            t: this.record.t, ball: [p[0], p[1], p[2]], active: this.ball.active,
            p0: [...this.ais[0].dir], p1: [...this.ais[1].dir],
            swing0: this.ais[0].swing, swing1: this.ais[1].swing,
            f: this.flightIndex, owner: this.flightOwner[this.flightIndex] ?? 0,
          });
          if (this.record.frames.length > 900) this.record.frames.splice(0, 300);
        }
      }
    }
  }

  // ---------------------------------------------------------------- telemetri
  /**
   * Canlı top telemetrisi + mini-gezegen merkezli osculating yörünge elemanları (OrbitCAD orbitElements).
   * Çekim parametresi μ = g_eff·Rc²; topun konumu küre merkezine göre gerçek 3B vektördür.
   */
  telemetry() {
    const st = this.ball.state, pos = st.pos, vel = st.vel;
    const speed = norm3(vel), spinMag = norm3(st.spin);
    const R = this.court.Rc, mu = this.phys.mu;
    let els = null;
    try { els = orbitElements(pos, vel, mu, null); } catch (e) { els = null; }
    const alt = norm3(pos) - R - this.phys.radius;
    const dir = normalize3(pos);
    return {
      x: pos[0], y: pos[1], z: pos[2], speed, kmh: speed * 3.6, altitude: alt,
      vertical: dot(vel, dir), spinRpm: spinMag * 60 / (2 * Math.PI),
      flightTime: this.lastHit ? Math.max(0, this.time - this.lastHit.t) : 0,
      lastHit: this.lastHit, els, planetRadius: R, mu, sphere: true,
      rpBelowSurface: els ? (els.rp !== null && els.rp !== undefined && els.rp < R + this.phys.radius) : false,
    };
  }
}

function makeFrames() { return { frames: [], acc: 0, t: 0 }; }
// kullanılmayan importları sessizleştirme (clamp ileride kullanılabilir)
void clamp; void sphereDir;
