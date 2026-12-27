// OrbitTennis — 1. ŞAHIS (AI vs İnsan) denetleyicisi: işaretçi kilidi + WASD + fareyle nişan + tık/Boşluk vuruşu.
// İnsan oyuncu (varsayılan ORBIT-1, güney yarımküresi) manyetik ayakkabılarla küre yüzeyinde koşar; küre motoru bu
// oyuncu için AI çalıştırmaz, her tick'te engine.hooks.humanTick → HumanController.tick çağrılır.
//
// Kontroller: W/S/A/D (veya oklar): yüzeyde koş · Fare: bak/nişan al (işaretçi kilidinde) · Sol tık / Boşluk: vur
// (top erişimde değilse 0.30 s'lik "erken vuruş" penceresi) · 1–5 / Q-E / tekerlek: vuruş tipi (düz, topspin, slice, lob, smaç)
// Servis (insan servis atıyorsa): tıkla → top havaya atılır, düşerken uygun anda otomatik vurulur.

import { clamp, dot, cross } from './core/constants.js';
import { sphereAngles, sphereAngleBetween } from './physics/sphere_court.js';

export const HUMAN_SHOTS = ['flat', 'topspin', 'slice', 'lob', 'smash'];
const DEG = Math.PI / 180;
const norm3 = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };

export class HumanController {
  constructor() {
    this.engine = null; this.humanIdx = 0; this.enabled = false;
    this.yaw = 0;            // 0 = fileye dönük (ekvatora doğru); + sağa
    this.pitch = -0.35;      // + yukarı (varsayılan: ufka ~20° aşağı → yüzey önde, gökyüzü üstte)
    this.sens = 0.0023;      // rad / piksel
    this.aimDepthGain = 2.6; // ufkun üstünde: pitch → hedef derinliği (rad yay / rad pitch)
    this.aimMaxArc = 2.44;   // en fazla ~140° yay (tüm vuruş tipleri bu menzile güvenle çözülür; rakip yarımküre içinde)
    this.keys = new Set();
    this.shotType = 'flat';
    this.pendingSwing = 0;   // erken tıklama penceresi [s]
    this.servePending = false;
    this.retryT = 0;         // başarısız çözüm sonrası kısa bekleme (her tick'te çözmeyi denememek için)
    this.locked = false;
    this.vmax = 5.3;         // m/s (manyetik ayakkabı; orta AI 4.37 m/s)
    this.eye = 1.52;         // göz yüksekliği [m]
    this.swingAnim = 0.34;
    this.dom = null; this.hooks = {};
    this._bound = false;
  }

  // ------------------------------------------------------------------ olay bağlama
  attach(dom, hooks = {}) {
    this.dom = dom; this.hooks = hooks || {};
    if (this._bound) return this;
    this._bound = true;
    document.addEventListener('pointerlockchange', () => {
      const l = document.pointerLockElement === this.dom;
      if (l === this.locked) return;
      this.locked = l;
      if (!l) this.keys.clear();
      this.hooks.onLock?.(l);
    });
    document.addEventListener('pointerlockerror', () => { if (this.locked) { this.locked = false; this.keys.clear(); this.hooks.onLock?.(false); } });
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.locked || this.isPaused()) return;
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      if (!dx && !dy) return;
      this.yaw += dx * this.sens;                                // sağa hareket → sağa dön
      this.pitch = clamp(this.pitch - dy * this.sens, -1.15, 1.15); // yukarı hareket → yukarı bak
      if (this.yaw > Math.PI) this.yaw -= 2 * Math.PI; else if (this.yaw < -Math.PI) this.yaw += 2 * Math.PI;
    });
    dom.addEventListener('mousedown', (e) => {
      if (!this.enabled || e.target !== this.dom) return;
      if (e.button !== 0) return;
      e.preventDefault();
      if (!this.locked) { this.requestLock(); return; } // ilk tık: fareyi kilitle
      if (this.isPaused()) return;
      this.swing();
    });
    dom.addEventListener('contextmenu', (e) => { if (this.enabled) e.preventDefault(); });
    dom.addEventListener('wheel', (e) => {
      if (!this.enabled || !this.locked || this.isPaused()) return;
      e.preventDefault(); this.cycleShot(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      const k = e.key;
      if (k === ' ' || k === 'Spacebar') { if (this.isPaused()) return; e.preventDefault(); this.swing(); return; }
      if (k >= '1' && k <= '5') { this.setShotType(HUMAN_SHOTS[Number(k) - 1]); return; }
      if (k === 'q' || k === 'Q') { this.cycleShot(-1); return; }
      if (k === 'e' || k === 'E') { this.cycleShot(1); return; }
      const key = HumanController.normKey(k);
      if (key) { this.keys.add(key); if (this.locked) e.preventDefault(); }
    });
    window.addEventListener('keyup', (e) => { const key = HumanController.normKey(e.key); if (key) this.keys.delete(key); });
    window.addEventListener('blur', () => this.keys.clear());
    return this;
  }
  static normKey(k) {
    switch (k) {
      case 'w': case 'W': case 'ArrowUp': return 'fwd';
      case 's': case 'S': case 'ArrowDown': return 'back';
      case 'a': case 'A': case 'ArrowLeft': return 'left';
      case 'd': case 'D': case 'ArrowRight': return 'right';
      default: return null;
    }
  }
  isPaused() { return !!(this.hooks && this.hooks.isPaused && this.hooks.isPaused()); }
  requestLock() {
    if (!this.dom || !this.dom.requestPointerLock) return;
    try { const p = this.dom.requestPointerLock(); if (p && typeof p.catch === 'function') p.catch(() => { /* kilit reddedilirse ipucu görünür */ }); } catch (e) { /* yut */ }
  }
  releaseLock() { if (document.pointerLockElement === this.dom) { try { document.exitPointerLock(); } catch (e) { /* yut */ } } }

  // ------------------------------------------------------------------ maç yaşam döngüsü
  begin(engine, idx = 0) {
    this.engine = engine; this.humanIdx = idx; this.enabled = true;
    this.yaw = 0; this.pitch = -0.35; this.keys.clear();
    this.pendingSwing = 0; this.servePending = false; this.retryT = 0; this.shotType = 'flat';
    this.hooks.onShot?.(this.shotType);
    this.hooks.onLock?.(this.locked);
  }
  end() {
    this.enabled = false; this.keys.clear(); this.pendingSwing = 0; this.servePending = false;
    this.releaseLock(); this.locked = false; this.engine = null;
  }
  resetPoint() { this.pendingSwing = 0; this.servePending = false; this.retryT = 0; }

  setShotType(t) { if (!HUMAN_SHOTS.includes(t) || t === this.shotType) return; this.shotType = t; this.hooks.onShot?.(t); }
  cycleShot(dir) { const i = HUMAN_SHOTS.indexOf(this.shotType); this.setShotType(HUMAN_SHOTS[(i + dir + HUMAN_SHOTS.length) % HUMAN_SHOTS.length]); }

  // ------------------------------------------------------------------ çerçeve & nişan
  /** Yüzeydeki yerel çerçeve: n = radyal yukarı, f0 = fileye dönük (yaw=0), yaw'a göre yatay ileri fwd. */
  _frame(dir) {
    const c = this.engine.court; const ang = sphereAngles(dir), fr = c.frame(ang.alpha, ang.beta);
    const toNet = this.humanIdx === 0 ? 1 : -1; // P1 (α<0) → +eAlpha; P2 → −eAlpha
    const f0 = [fr.eAlpha[0] * toNet, fr.eAlpha[1] * toNet, fr.eAlpha[2] * toNet];
    const r0 = cross(f0, dir); // sağ = ileri × yukarı
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const fwd = norm3([f0[0] * cy + r0[0] * sy, f0[1] * cy + r0[1] * sy, f0[2] * cy + r0[2] * sy]);
    return { n: dir, f0, r0, fwd };
  }

  /**
   * Nişan hedefi (yaw + pitch → yüzeyde bir nokta):
   *  - Ufkun altına (pitch ≤ −dip) bakılırsa: nişangâh ışınının kestiği görünür yüzey noktası (kısa top / yakın hedef).
   *  - Ufuk ve üstünde: derinlik yayı = dip + (pitch + dip)·gain → ufukta en yakın görünür nokta, yukarı baktıkça
   *    rakip yarımkürede daha derin (0° yatayda ~80°, +15°'de ~128°, +30°'de ~166° yay). Böylece fare hem yön hem derinlik seçer.
   */
  aim(engine = this.engine) {
    if (!engine) return null;
    const c = engine.court, R = c.Rc, ai = engine.ais[this.humanIdx], d = ai.dir;
    const fr = this._frame(d), n = d, fwd = fr.fwd;
    const dip = Math.acos(R / (R + this.eye)); // ufuk eğimi (rad; R=15 m, eye=1.52 → ~24.8°)
    let td = null, hit = false, arc = 0;
    if (this.pitch <= -dip + 1e-4) {
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const view = norm3([fwd[0] * cp + n[0] * sp, fwd[1] * cp + n[1] * sp, fwd[2] * cp + n[2] * sp]);
      const eh = R + this.eye, eye = [n[0] * eh, n[1] * eh, n[2] * eh];
      const b = dot(eye, view), cc = dot(eye, eye) - R * R, disc = b * b - cc;
      if (b < -1e-6 && disc > 1e-9) {
        const tt = -b - Math.sqrt(disc);
        if (tt > 0.05) { td = norm3([eye[0] + view[0] * tt, eye[1] + view[1] * tt, eye[2] + view[2] * tt]); hit = true; arc = Math.acos(clamp(dot(n, td), -1, 1)); }
      }
    }
    if (!td) {
      arc = clamp(dip + (this.pitch + dip) * this.aimDepthGain, dip, this.aimMaxArc);
      const ca = Math.cos(arc), sa = Math.sin(arc);
      td = norm3([n[0] * ca + fwd[0] * sa, n[1] * ca + fwd[1] * sa, n[2] * ca + fwd[2] * sa]);
    }
    const valid = c.sideOfDir(td) === 1 - this.humanIdx; // hedef rakip yarımkürede mi?
    return { dir: td, valid, hit, arc, arcDeg: arc / DEG, fwd, frame: fr };
  }

  // ------------------------------------------------------------------ motor kancası (her tick)
  tick(engine, h) {
    if (!this.enabled || !engine || engine !== this.engine) return;
    if (this.isPaused()) return;
    const ai = engine.ais[this.humanIdx], c = engine.court, R = c.Rc, phase = engine.phase;
    const fr = this._frame(ai.dir);
    const mz = (this.keys.has('fwd') ? 1 : 0) - (this.keys.has('back') ? 1 : 0);
    const mx = (this.keys.has('right') ? 1 : 0) - (this.keys.has('left') ? 1 : 0);
    if (mz || mx) {
      const ry = cross(fr.fwd, ai.dir); // sağ (yüzeye teğet)
      const md = norm3([fr.fwd[0] * mz + ry[0] * mx, fr.fwd[1] * mz + ry[1] * mx, fr.fwd[2] * mz + ry[2] * mx]);
      this._move(ai, c, md, this.vmax, h);
    } else if (phase === 'setup' && engine.setupTargets && engine.setupTargets[this.humanIdx]) {
      // tuş yok → servis/karşılama yerine otomatik yürü
      const tg = engine.setupTargets[this.humanIdx], ang = sphereAngleBetween(ai.dir, tg) * R;
      if (ang > 0.25) ai._moveToDir(engine, tg, h, ang < 0.6);
    } else if (phase === 'point_over' || phase === 'game_over' || phase === 'match_over' || phase === 'idle') {
      const hp = c.homeDir(this.humanIdx);
      if (sphereAngleBetween(ai.dir, hp) * R > 0.3) ai._moveToDir(engine, hp, h);
    }
    if (this.retryT > 0) this.retryT -= h;
    // bekleyen (erken) vuruş: top erişime girince otomatik vurulur
    if (phase === 'rally') {
      if (this.pendingSwing > 0) {
        this.pendingSwing -= h;
        if (this.retryT <= 0 && engine.ball.active && engine.match.canHit(this.humanIdx) && ai.inReach(engine.ball.state.pos)) this._hit(engine, false);
        if (this.pendingSwing < 0) this.pendingSwing = 0;
      }
    } else this.pendingSwing = 0;
    // servis (insan servis atıyorsa): tıklama topu atmıştır; düşerken uygun anda otomatik vurulur
    if (phase === 'serve' && engine.match.server === this.humanIdx) {
      if (!engine.serve.tossed) this.servePending = false;
      else if (this.servePending && !engine.serve.hit && this.retryT <= 0) {
        const st = engine.ball.state, up = norm3(st.pos), radialV = dot(st.vel, up);
        if (radialV < 0 && ai.inReach(st.pos)) this._hit(engine, true);
      }
    } else if (phase !== 'serve') this.servePending = false;
  }

  /** Küre yüzeyinde büyük-daire adımı (vmax m/s), kendi yarımküresine kırpılır. */
  _move(ai, c, moveDir, vmax, h) {
    const R = c.Rc, d = ai.dir, ang = (vmax * h) / R, ca = Math.cos(ang), sa = Math.sin(ang);
    const nd = norm3([d[0] * ca + moveDir[0] * sa, d[1] * ca + moveDir[1] * sa, d[2] * ca + moveDir[2] * sa]);
    const cd = c.clampDir(this.humanIdx, nd);
    const np = [cd[0] * R, cd[1] * R, cd[2] * R];
    if (h > 1e-6) ai.vel3 = [(np[0] - ai.pos3[0]) / h, (np[1] - ai.pos3[1]) / h, (np[2] - ai.pos3[2]) / h];
    ai.dir = cd; ai.pos3 = np; ai.targetDir = cd;
  }

  /** Vuruş isteği (tık/Boşluk): servis atışı, anında vuruş ya da 0.30 s'lik erken vuruş penceresi. */
  swing() {
    const eng = this.engine;
    if (!this.enabled || !eng || this.isPaused()) return false;
    const phase = eng.phase;
    if (phase === 'serve') {
      if (eng.match.server !== this.humanIdx) return false;
      if (!eng.serve.tossed) { eng._toss(); this.servePending = true; this.hooks.onToss?.(); return true; }
      return false;
    }
    if (phase !== 'rally') return false;
    const ai = eng.ais[this.humanIdx];
    if (eng.ball.active && eng.match.canHit(this.humanIdx) && ai.inReach(eng.ball.state.pos)) return this._hit(eng, false);
    this.pendingSwing = 0.30; // biraz erken tıklandı → top erişime girince vurulur
    return false;
  }

  _hit(engine, serve) {
    const ai = engine.ais[this.humanIdx];
    const a = this.aim(engine); if (!a) return false;
    // Geçersiz nişan (kendi yarımküresi / çok geri): vuruş yapılmaz (radarda kırmızı halka + ipucu). Böylece çözücü
    // ulaşılamayan hedef için boşuna zorlanmaz; oyuncu fareyi yukarı/yana çevirip yeniden dener.
    if (!a.valid) { this.hooks.onInvalidAim?.(); return false; }
    const type = serve && this.shotType === 'smash' ? 'flat' : this.shotType;
    const shot = { shotType: type, targetDir: a.dir };
    if (serve) shot.thetaDeg = type === 'lob' ? (a.arc > 85 * DEG ? 20 : 30) : (type === 'topspin' ? 13 : 12);
    else if (type === 'lob' && a.arc > 85 * DEG) shot.thetaDeg = 20; // uzun mesafede 44° lob kaçış hızını aşar → alçak lob
    const ok = engine.doHit(this.humanIdx, shot, { serve });
    if (ok) { ai.swing = this.swingAnim; this.pendingSwing = 0; this.servePending = false; this.retryT = 0; this.hooks.onSwing?.(); }
    else this.retryT = 0.35; // çözüm başarısız: her tick'te yeniden denememek için kısa bekleme
    return ok;
  }
}
