// Tenis topu fiziği — OrbitCAD çekirdeğindeki Dormand–Prince RK45 ile.
// Yerel kort çerçevesi: x = kort boyu (P1 sol x<0, P2 sağ x>0), y = yukarı, z = en.
// Kuvvetler: yerçekimi (yükseklikle R/(R+y)² azalır; gezegenin etkin yüzey çekimi g0),
// hava sürüklemesi (üstel atmosfer, ρ0·e^(−y/H)), Magnus (spin × hız) ve zemin sekmesi
// (restitüsyon e + kayma sürtünmesi μ; spin sekmede hızı etkiler).

import { dpStep } from './rk45.js';

export const TENNIS_BALL = { mass: 0.057, radius: 0.0335, drag_coefficient: 0.55 };

export class BallPhysics {
  constructor(env = {}) {
    if (env.planet) this.setEnv(env);
  }

  /** Ortamı ayarlar: gezegen, kort, zemin, top, atmosfer, Magnus. */
  setEnv(env) {
    this.planet = env.planet;
    this.court = env.court;
    this.surface = env.surface || { e: 0.75, mu: 0.35 };
    this.ball = { ...TENNIS_BALL, ...(env.ball || {}) };
    this.mass = this.ball.mass;
    this.radius = this.ball.radius;
    this.Cd = this.ball.drag_coefficient;
    this.A = env.area ?? Math.PI * this.radius * this.radius;
    this.R = this.planet.radius;
    // Kort ekvatorda kabul edilir: etkin yüzey çekimi (dönme + J2 dahil, OrbitCAD Planet).
    this.g0 = this.planet.surfaceGravityEffective(0);
    const atm = this.planet.atmosphere;
    const atmoFlag = env.atmosphereEnabled === undefined ? !!atm.enabled : !!env.atmosphereEnabled;
    this.atmoOn = !!(atmoFlag && atm.enabled);
    this.rho0 = atm.rho0;
    this.scaleHeight = atm.scale_height;
    this.topAltitude = atm.top_altitude;
    this.magnusOn = env.magnus === undefined ? true : !!env.magnus;
    return this;
  }

  /** Yerçekimi ivmesi (aşağı, negatif): g0·(R/(R+y))². */
  gravityAt(y) {
    const f = this.R / (this.R + Math.max(0, y));
    return -this.g0 * f * f;
  }

  /** Hava yoğunluğu ρ(y) [kg/m³]; atmosfer kapalıysa 0. */
  densityAt(y) {
    if (!this.atmoOn || y > this.topAltitude || y < -2) return 0;
    return this.rho0 * Math.exp(-Math.max(0, y) / this.scaleHeight);
  }

  makeState(pos, vel, spin = [0, 0, 0]) {
    return { pos: [pos[0], pos[1], pos[2]], vel: [vel[0], vel[1], vel[2]], spin: [spin[0], spin[1], spin[2]] };
  }
  cloneState(st) { return { pos: [...st.pos], vel: [...st.vel], spin: [...st.spin] }; }
  toY(st) { return [st.pos[0], st.pos[1], st.pos[2], st.vel[0], st.vel[1], st.vel[2], st.spin[0], st.spin[1], st.spin[2]]; }
  fromY(y) { return { pos: [y[0], y[1], y[2]], vel: [y[3], y[4], y[5]], spin: [y[6], y[7], y[8]] }; }

  /** Durum türevi y' = f(t, y), y = [x,y,z,vx,vy,vz,wx,wy,wz]. */
  rhs(t, y) {
    const px = y[0], py = y[1], pz = y[2];
    const vx = y[3], vy = y[4], vz = y[5];
    const wx = y[6], wy = y[7], wz = y[8];
    let ax = 0, ay = this.gravityAt(py), az = 0;
    const rho = this.densityAt(py);
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    let dw = 0;
    if (rho > 0 && speed > 1e-9) {
      const k = -0.5 * rho * this.Cd * this.A / this.mass * speed;
      ax += k * vx; ay += k * vy; az += k * vz;
      const wMag = Math.sqrt(wx * wx + wy * wy + wz * wz);
      if (this.magnusOn && wMag > 1e-9) {
        // C_L = min(0.45, 1.2·r·|ω|/v);  a_M = 0.5·ρ·A/m · C_L · |v| · (ω̂ × v)
        const CL = Math.min(0.45, 1.2 * this.radius * wMag / speed);
        const km = 0.5 * rho * this.A / this.mass * CL * speed / wMag;
        ax += km * (wy * vz - wz * vy);
        ay += km * (wz * vx - wx * vz);
        az += km * (wx * vy - wy * vx);
      }
      dw = -0.012; // havada çok hafif spin sönümü
    }
    return [vx, vy, vz, ax, ay, az, dw * wx, dw * wy, dw * wz];
  }

  /**
   * Zemin sekmesi (y = r düzlemi). Enerji: düşey hız −e·vy; teğetsel kayma sürtünmesi:
   * temas noktası kayması = v_t + spin etkisi; Coulomb sınırı μ(1+e)|vy|.
   * Topspin (v ileri, ω = s·(up×v̂)) kaymayı azaltır → hız korunur; slice kaymayı artırır → top "frenler".
   */
  bounce(st, surface = this.surface) {
    const r = this.radius, e = surface.e, mu = surface.mu;
    const vn = -st.vel[1];
    const before = { speed: Math.hypot(st.vel[0], st.vel[1], st.vel[2]), vy: st.vel[1], spin: [...st.spin] };
    st.vel[1] = Math.max(0, e * Math.max(vn, 0));
    st.pos[1] = r + 1e-7;
    // temas noktası hızı (yatay): (vx + r·ωz, vz − r·ωx)
    const slipX = st.vel[0] + r * st.spin[2];
    const slipZ = st.vel[2] - r * st.spin[0];
    const slip = Math.hypot(slipX, slipZ);
    const J = mu * (1 + e) * Math.max(vn, 0);
    if (slip > 1e-9 && J > 0) {
      const dv = Math.min(0.55 * slip, J);
      st.vel[0] -= dv * slipX / slip;
      st.vel[2] -= dv * slipZ / slip;
    }
    // sekmede spin sönümü
    st.spin[0] *= 0.68; st.spin[1] *= 0.68; st.spin[2] *= 0.68;
    return { ...before, vn, slip, J, speedAfter: Math.hypot(st.vel[0], st.vel[1], st.vel[2]) };
  }

  /** File çarpması: gelen tarafta kalacak şekilde hız büyük ölçüde yutulur. */
  applyNet(st, incomingSign) {
    st.vel[0] = -0.08 * st.vel[0];
    st.vel[1] = 0.18 * Math.abs(st.vel[1]) + 0.15;
    st.vel[2] = 0.2 * st.vel[2];
    st.spin = st.spin.map((w) => w * 0.2);
    st.pos[0] = incomingSign * (this.radius + 0.006);
  }

  /**
   * Topu dt kadar ilerletir; olayları (zemin sekmesi, file, saha dışına çıkış) döndürür.
   * İçeride Dormand–Prince RK45 uyarlanabilir adımlarla çalışır; olaylar ikiye bölmeyle bulunur.
   * Döner: { events: [{type:'bounce'|'net'|'left_arena', tRel, pos, ...}], dead }
   */
  step(st, dt, opts = {}) {
    const R = this.radius, court = this.court;
    const rtol = opts.rtol ?? 1e-8, atol = opts.atol ?? 1e-10;
    const hMax = Math.min(opts.hMax ?? 0.022, 0.02);
    const f = (t, y) => this.rhs(t, y);
    const events = [];
    let y = this.toY(st);
    let remaining = dt;
    let h = Math.min(hMax, Math.max(1e-4, remaining));
    let dead = false;
    let guard = 0;
    let tLocal = 0;
    while (remaining > 1e-12 && guard++ < 4000) {
      if (h > remaining) h = remaining;
      const { y5, y4 } = dpStep(f, 0, y, h);
      let err = 0;
      for (let i = 0; i < 9; i++) {
        const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(y5[i]));
        const e = Math.abs(y5[i] - y4[i]) / sc;
        if (e > err) err = e;
      }
      if (err > 1) { h = Math.max(1e-6, h * Math.max(0.15, Math.min(0.5, 0.9 * Math.pow(err, -0.25)))); continue; }
      // --- olay kontrolleri (adım içinde)
      const xOld = y[0], xNew = y5[0];
      // 1) zemin: y düşerken r'yi geçiş
      if (y[1] >= R && y5[1] < R) {
        const vnNow = -y[4];
        if (vnNow < 0.2) {
          // neredeyse durmuş top: yuvarlanma (yere yapış, sürtünmeyle yavaşla)
          const tR = Math.min(h, remaining);
          const vx = y[3], vz = y[5];
          const sp = Math.hypot(vx, vz);
          const a = this.surface.mu * this.g0;
          const tStop = a > 0 ? sp / a : Infinity;
          const tt = Math.min(tR, tStop);
          const disp = sp > 0 ? (sp * tt - 0.5 * a * tt * tt) / sp : 0;
          const nx = y[0] + vx * disp, nz = y[2] + vz * disp;
          const dec = sp > 0 ? Math.max(0, sp - a * tt) / sp : 0;
          tLocal += tR; remaining -= tR;
          y = [nx, R, nz, vx * dec, 0, vz * dec, 0, 0, 0];
          if (Math.abs(nx) > court.arenaHalfX + R || Math.abs(nz) > court.arenaHalfZ + R) {
            events.push({ type: 'left_arena', tRel: tLocal, pos: [nx, R, nz], vel: [0, 0, 0] });
            dead = true; break;
          }
          continue;
        }
        const hG = this._root((hh) => dpStep(f, 0, y, hh).y5[1] - R, 0, h, y[1] - R);
        const yr = dpStep(f, 0, y, hG).y5;
        tLocal += hG; remaining -= hG;
        const prev = { speed: Math.hypot(yr[3], yr[4], yr[5]), vy: yr[4] };
        y = yr;
        const stc = this.fromY(y);
        stc.pos[1] = R;
        const info = this.bounce(stc, this.surface);
        y = this.toY(stc); y[1] = R;
        events.push({ type: 'bounce', tRel: tLocal, pos: [stc.pos[0], R, stc.pos[2]], vel: [...stc.vel], spin: [...stc.spin], vyIn: info.vy, slip: info.slip, speedIn: info.speed, speedAfter: info.speedAfter });
        h = Math.min(hMax, Math.max(0.004, hG * 1.5));
        continue;
      }
      // 2) file düzlemi: x işaret değiştirirse
      if ((xOld > 0 && xNew < 0) || (xOld < 0 && xNew > 0)) {
        const hX = this._root((hh) => dpStep(f, 0, y, hh).y5[0], 0, h, xOld);
        const yr = dpStep(f, 0, y, hX).y5;
        const zC = yr[2], yC = yr[1];
        const hitsNet = Math.abs(zC) <= court.netHalfWidth + R * 0.5 && (yC - R) < court.netHeightAt(zC) + 0.025;
        if (hitsNet) {
          tLocal += hX; remaining -= hX;
          y = yr;
          const stc = this.fromY(y);
          const incomingSign = Math.sign(xOld) || 1;
          this.applyNet(stc, incomingSign);
          y = this.toY(stc);
          events.push({ type: 'net', tRel: tLocal, pos: [stc.pos[0], Math.max(R, yC), zC], y: yC, z: zC, incomingSign });
          h = Math.min(hMax, Math.max(0.004, hX * 1.5));
          continue;
        }
        // üstünden geçti → olay yok, normal adıma devam
      }
      // adımı kabul et
      const yPrev = y;
      tLocal += h; remaining -= h;
      y = y5;
      // 3) saha sınırları (arena) — geometrik kutu dışına çıkış
      if (Math.abs(y[0]) > court.arenaHalfX + R || Math.abs(y[2]) > court.arenaHalfZ + R || y[1] > court.maxHeight) {
        events.push({ type: 'left_arena', tRel: tLocal, pos: [y[0], y[1], y[2]], vel: [y[3], y[4], y[5]] });
        dead = true;
        break;
      }
      // uyarlanabilir adım büyüklüğü
      const fac = err === 0 ? 3.5 : Math.min(3.5, Math.max(0.3, 0.9 * Math.pow(err, -0.2)));
      h = Math.min(hMax, Math.max(1e-5, h * fac));
      void yPrev;
    }
    const out = this.fromY(y);
    st.pos = out.pos; st.vel = out.vel; st.spin = out.spin;
    return { events, dead };
  }

  /** [lo, hi] aralığında işaret değiştiren kök (f(lo) ve f(hi) zıt işaretli). */
  _root(fn, lo, hi, fLo) {
    let a = lo, b = hi, fa = fLo ?? fn(a);
    for (let k = 0; k < 26; k++) {
      const m = 0.5 * (a + b);
      const fm = fn(m);
      if ((fa > 0 && fm > 0) || (fa < 0 && fm < 0) || fm === 0) { a = m; fa = fm; } else b = m;
    }
    return 0.5 * (a + b);
  }

  /**
   * Geleceği öngörür: ilk (ve istenirse ikinci) zemin sekmesi, file çarpması, saha dışına çıkış.
   * AI kararları, HUD tahmin çizgisi ve vuruş çözücü kullanır.
   * Döner: { samples, bounces, nets, leftArena, duration, finalState }
   *   samples: [{t,x,y,z,vx,vy,vz}] ; bounces: [{t,x,z,y,vyIn,speedIn}]
   */
  predict(st0, opts = {}) {
    const maxTime = opts.maxTime ?? 8;
    const sampleDt = opts.sampleDt ?? 0.04;
    const stopAfterBounces = opts.stopAfterBounces ?? 2;
    const cur = this.cloneState(st0);
    const samples = [{ t: 0, x: cur.pos[0], y: cur.pos[1], z: cur.pos[2], vx: cur.vel[0], vy: cur.vel[1], vz: cur.vel[2] }];
    const bounces = [], nets = [];
    let leftArena = null, t = 0, acc = 0, nb = 0;
    const outer = Math.min(0.02, sampleDt);
    let guard = 0;
    while (t < maxTime && nb < stopAfterBounces && !leftArena && guard++ < 4000) {
      const dtStep = Math.min(outer, maxTime - t);
      const res = this.step(cur, dtStep);
      for (const ev of res.events) {
        const te = t + ev.tRel;
        if (ev.type === 'bounce') {
          nb++;
          bounces.push({ t: te, x: ev.pos[0], z: ev.pos[2], y: ev.pos[1], vyIn: ev.vyIn, speedIn: ev.speedIn });
          samples.push({ t: te, x: ev.pos[0], y: ev.pos[1], z: ev.pos[2], vx: cur.vel[0], vy: cur.vel[1], vz: cur.vel[2], bounce: nb });
        } else if (ev.type === 'net') {
          nets.push({ t: te, pos: ev.pos });
          samples.push({ t: te, x: ev.pos[0], y: ev.pos[1], z: ev.pos[2], vx: cur.vel[0], vy: cur.vel[1], vz: cur.vel[2], net: true });
        } else if (ev.type === 'left_arena') {
          leftArena = { t: te, pos: ev.pos };
          samples.push({ t: te, x: ev.pos[0], y: ev.pos[1], z: ev.pos[2], vx: cur.vel[0], vy: cur.vel[1], vz: cur.vel[2], out: true });
        }
      }
      t += dtStep;
      if (res.dead) break;
      acc += outer;
      if (acc >= sampleDt - 1e-9) {
        acc = 0;
        samples.push({ t, x: cur.pos[0], y: cur.pos[1], z: cur.pos[2], vx: cur.vel[0], vy: cur.vel[1], vz: cur.vel[2] });
      }
    }
    return { samples, bounces, nets, leftArena, duration: t, finalState: cur };
  }
}
