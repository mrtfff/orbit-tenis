// Küre kort top fiziği: küçük "kort-gezegen"in merkezine doğru çekim (μ = g_eff·Rc²), üstel atmosfer
// sürüklemesi, Magnus ve küre yüzeyinden sekme; ekvatordaki file çiti (x=0 düzleminde Rc..Rc+hNet halkası)
// ile çarpışma; küreden uzaklaşan top "saha dışı". Entegratör: OrbitCAD Dormand–Prince RK45.
// Durum vektörü y = [x,y,z, vx,vy,vz, ωx,ωy,ωz] (merkez orijin, metre / m/s / rad/s).

import { dpStep } from './rk45.js';
import { TENNIS_BALL } from './ball.js';
import { SHOT_TYPES } from './shots.js';
import { clamp, dot, cross } from '../core/constants.js';

const norm3 = (v) => Math.hypot(v[0], v[1], v[2]);
const normalize3 = (v) => { const n = norm3(v) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };

export class SpherePhysics {
  constructor(env = {}) {
    if (env.court) this.setEnv(env);
  }

  setEnv(env) {
    this.planet = env.planet;
    this.court = env.court;
    this.Rc = env.court.Rc;
    this.netHeight = env.court.netHeight;
    this.escapeDist = env.court.escapeDist;
    this.escapeCallAlt = this.netHeight + (env.court.escapeAboveNet ?? 3.0); // net üstünde "kaçtı" ilan etme yüksekliği
    this.surface = env.surface || { e: 0.75, mu: 0.35 };
    this.ball = { ...TENNIS_BALL, ...(env.ball || {}) };
    this.mass = this.ball.mass; this.radius = this.ball.radius; this.Cd = this.ball.drag_coefficient;
    this.A = env.area ?? Math.PI * this.radius * this.radius;
    this.g0 = this.planet.surfaceGravityEffective(0);   // Ay ≈ 1.624 m/s² (gezegen ayarından)
    this.mu = this.g0 * this.Rc * this.Rc;                // mini gezegen kütle çekim parametresi
    this.vc = Math.sqrt(this.mu / this.Rc);               // yüzeyde dairesel hız ≈ 4.94 m/s
    this.vesc = Math.sqrt(2 * this.mu / this.Rc);         // yüzeyde kaçış hızı ≈ 6.98 m/s
    this.planetRadius = this.Rc;                          // motor/telemetri "R" olarak küre yarıçapını kullanır
    const atm = this.planet.atmosphere;
    const atmoFlag = env.atmosphereEnabled === undefined ? !!atm.enabled : !!env.atmosphereEnabled;
    this.atmoOn = !!(atmoFlag && atm.enabled);
    this.rho0 = atm.rho0; this.scaleHeight = atm.scale_height; this.topAltitude = atm.top_altitude;
    this.magnusOn = env.magnus === undefined ? true : !!env.magnus;
    return this;
  }

  makeState(pos, vel, spin = [0, 0, 0]) { return { pos: [...pos], vel: [...vel], spin: [...spin] }; }
  cloneState(st) { return { pos: [...st.pos], vel: [...st.vel], spin: [...st.spin] }; }
  toY(st) { return [...st.pos, ...st.vel, ...st.spin]; }
  fromY(y) { return { pos: [y[0], y[1], y[2]], vel: [y[3], y[4], y[5]], spin: [y[6], y[7], y[8]] }; }

  altitude(pos) { return norm3(pos) - this.Rc; }

  densityAt(rn) {
    const alt = rn - this.Rc;
    if (!this.atmoOn || alt > this.topAltitude || alt < -2) return 0;
    return this.rho0 * Math.exp(-Math.max(0, alt) / this.scaleHeight);
  }

  /** y' = f(t, y): merkeze doğru çekim + sürükleme + Magnus (spin sönümü havada). */
  rhs(t, y) {
    const rx = y[0], ry = y[1], rz = y[2];
    const vx = y[3], vy = y[4], vz = y[5];
    const wx = y[6], wy = y[7], wz = y[8];
    const rn = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1e-9;
    const kg = -this.mu / (rn * rn * rn);
    let ax = kg * rx, ay = kg * ry, az = kg * rz;
    const rho = this.densityAt(rn);
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    let dw = 0;
    if (rho > 0 && speed > 1e-9) {
      const k = -0.5 * rho * this.Cd * this.A / this.mass * speed;
      ax += k * vx; ay += k * vy; az += k * vz;
      const wMag = Math.sqrt(wx * wx + wy * wy + wz * wz);
      if (this.magnusOn && wMag > 1e-9) {
        const CL = Math.min(0.45, 1.2 * this.radius * wMag / speed);
        const km = 0.5 * rho * this.A / this.mass * CL * speed / wMag;
        ax += km * (wy * vz - wz * vy);
        ay += km * (wz * vx - wx * vz);
        az += km * (wx * vy - wy * vx);
      }
      dw = -0.012;
    }
    return [vx, vy, vz, ax, ay, az, dw * wx, dw * wy, dw * wz];
  }

  /** Küre yüzeyinden sekme: v_n' = −e·v_n; teğetsel kayma sürtünmesi (spin etkili). */
  bounce(st, surface = this.surface) {
    const rb = this.radius, e = surface.e, mu = surface.mu;
    const rn = norm3(st.pos) || 1; const n = [st.pos[0] / rn, st.pos[1] / rn, st.pos[2] / rn];
    const vn = dot(st.vel, n); // negatif: yüzeye yaklaşıyor
    const vnIn = Math.max(0, -vn);
    const vt = [st.vel[0] - vn * n[0], st.vel[1] - vn * n[1], st.vel[2] - vn * n[2]];
    // temas noktası kayma hızı: v_t − r_b (ω × n)
    const wn = cross(st.spin, n);
    const slipV = [vt[0] - rb * wn[0], vt[1] - rb * wn[1], vt[2] - rb * wn[2]];
    const slip = norm3(slipV);
    const J = mu * (1 + e) * vnIn;
    if (slip > 1e-9 && J > 0) {
      const dv = Math.min(0.55 * slip, J) / slip;
      vt[0] -= dv * slipV[0]; vt[1] -= dv * slipV[1]; vt[2] -= dv * slipV[2];
    }
    const vnOut = e * vnIn;
    const speedIn = norm3(st.vel);
    st.vel = [vnOut * n[0] + vt[0], vnOut * n[1] + vt[1], vnOut * n[2] + vt[2]];
    st.spin = st.spin.map((w) => w * 0.68);
    st.pos = [n[0] * (this.Rc + rb), n[1] * (this.Rc + rb), n[2] * (this.Rc + rb)];
    return { vn: vnIn, slip, speedIn, speedAfter: norm3(st.vel) };
  }

  /** File çiti (ekvator halkası): top çite çarpar, geldiği tarafa doğru çok sönümlü sekerek geri döner. */
  applyNet(st, incomingSign) {
    const v = st.vel; const rho = Math.hypot(st.pos[1], st.pos[2]) || 1;
    const ny = st.pos[1] / rho, nz = st.pos[2] / rho;
    const vr = v[1] * ny + v[2] * nz;                 // çit düzlemindeki radyal bileşen
    const ty = v[1] - vr * ny, tz = v[2] - vr * nz;  // çit boyunca teğetsel
    const vrNew = -0.25 * vr;                         // yay gibi hafif geri sekme
    st.vel = [-0.07 * v[0], 0.35 * ty + vrNew * ny, 0.35 * tz + vrNew * nz];
    st.spin = st.spin.map((w) => w * 0.2);
    st.pos[0] = incomingSign * (this.radius + 0.04);
  }

  /**
   * Topu dt kadar ilerletir (RK45 + olay tespiti). Olaylar:
   *  - bounce: küre yüzeyine temas (pos, vel, spin, hızlar)
   *  - net: ekvator file çiti (x=0 geçişinde yarıçap < Rc + hNet + rb)
   *  - left_arena: top küreden escapeDist'ten fazla uzaklaştı (kaçtı)
   */
  step(st, dt, opts = {}) {
    const rb = this.radius, Rc = this.Rc, c = this.court;
    const rtol = opts.rtol ?? 1e-8, atol = opts.atol ?? 1e-10;
    const hMax = Math.min(opts.hMax ?? 0.022, 0.02);
    const f = (t, y) => this.rhs(t, y);
    const events = [];
    let y = this.toY(st);
    let remaining = dt, h = Math.min(hMax, Math.max(1e-4, remaining)), dead = false, guard = 0, tLocal = 0;
    const rSurf = Rc + rb;
    while (remaining > 1e-12 && guard++ < 4000) {
      if (h > remaining) h = remaining;
      const { y5, y4 } = dpStep(f, 0, y, h);
      let err = 0;
      for (let i = 0; i < 9; i++) {
        const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(y5[i]));
        const e = Math.abs(y5[i] - y4[i]) / sc; if (e > err) err = e;
      }
      if (err > 1) { h = Math.max(1e-6, h * Math.max(0.15, Math.min(0.5, 0.9 * Math.pow(err, -0.25)))); continue; }
      // 1) küre yüzeyi: |r| düşerken Rc+rb'yi geçiş
      const rOld = Math.hypot(y[0], y[1], y[2]), rNew = Math.hypot(y5[0], y5[1], y5[2]);
      const radV0 = (y[0] * y[3] + y[1] * y[4] + y[2] * y[5]) / (rOld || 1);
      if (rOld >= rSurf - 1e-9 && rNew < rSurf && radV0 < 0) {
        const hG = this._root((hh) => { const q = dpStep(f, 0, y, hh).y5; return Math.hypot(q[0], q[1], q[2]) - rSurf; }, 0, h, rOld - rSurf, 26);
        const yr = dpStep(f, 0, y, hG).y5;
        tLocal += hG; remaining -= hG;
        y = yr;
        const stc = this.fromY(y);
        stc.pos = normalize3(stc.pos).map((v) => v * rSurf);
        const info = this.bounce(stc, this.surface);
        y = this.toY(stc);
        events.push({ type: 'bounce', tRel: tLocal, pos: [...stc.pos], vel: [...stc.vel], spin: [...stc.spin], speedIn: info.speedIn, speedAfter: info.speedAfter, vn: info.vn, slip: info.slip });
        h = Math.min(hMax, Math.max(0.004, hG * 1.6));
        continue;
      }
      // 2) file çiti: x işaret değiştirirse
      const xOld = y[0], xNew = y5[0];
      if ((xOld > 0 && xNew < 0) || (xOld < 0 && xNew > 0)) {
        const hX = this._root((hh) => dpStep(f, 0, y, hh).y5[0], 0, h, xOld, 26);
        const yr = dpStep(f, 0, y, hX).y5;
        const rho = Math.hypot(yr[1], yr[2]);
        // topun alt kenarı çit tepesinin altındaysa (ve yüzeyin üstündeyse) çite çarpar
        if (rho - rb < Rc + this.netHeight + 0.02 && rho > Rc - 0.3) {
          tLocal += hX; remaining -= hX;
          y = yr;
          const stc = this.fromY(y);
          const incoming = Math.sign(xOld) || (xNew < 0 ? -1 : 1);
          this.applyNet(stc, incoming);
          y = this.toY(stc);
          events.push({ type: 'net', tRel: tLocal, pos: [stc.pos[0], stc.pos[1], stc.pos[2]], rho, incoming });
          h = Math.min(hMax, Math.max(0.004, hX * 1.6));
          continue;
        }
      }
      // adımı kabul et
      tLocal += h; remaining -= h;
      y = y5;
      // 3) kaçış (aut): (a) küreden çok uzaklaştı ya da (b) file bölgesini aşmış, dışa gidiyor ve yörünge bağlı değil
      //    (enerji ≥ 0 → hiç dönmeyecek; yüksek ama bağlı yaylar aut sayılmaz). Hava sürüklemesi bağlarsa top döner.
      const rr = Math.hypot(y[0], y[1], y[2]);
      let escaped = rr > Rc + this.escapeDist;
      if (!escaped && rr > Rc + this.escapeCallAlt) {
        const vrOut = (y[0] * y[3] + y[1] * y[4] + y[2] * y[5]) / rr;
        const eps = 0.5 * (y[3] * y[3] + y[4] * y[4] + y[5] * y[5]) - this.mu / rr;
        if (vrOut > 0.25 && eps > 0.02 * this.mu / rr) escaped = true;
      }
      if (escaped) {
        events.push({ type: 'left_arena', tRel: tLocal, pos: [y[0], y[1], y[2]], vel: [y[3], y[4], y[5]] });
        dead = true; break;
      }
      const fac = err === 0 ? 3.5 : Math.min(3.5, Math.max(0.3, 0.9 * Math.pow(err, -0.2)));
      h = Math.min(hMax, Math.max(1e-5, h * fac));
    }
    const out = this.fromY(y);
    st.pos = out.pos; st.vel = out.vel; st.spin = out.spin;
    return { events, dead };
  }

  _root(fn, lo, hi, fLo, iters = 26) {
    let a = lo, b = hi, fa = fLo ?? fn(a);
    for (let k = 0; k < iters; k++) {
      const m = 0.5 * (a + b); const fm = fn(m);
      if ((fa > 0 && fm > 0) || (fa < 0 && fm < 0) || fm === 0) { a = m; fa = fm; } else b = m;
    }
    return 0.5 * (a + b);
  }

  /**
   * Geleceği öngörür: ilk (ve istenirse ikinci) sekme, file çiti, kaçış. AI, tahmin çizgisi ve vuruş çözücü kullanır.
   * samples: [{t,x,y,z,vx,vy,vz,(bounce|net|out)}] ; bounces: [{t,pos,speedIn,vn,...}]
   */
  predict(st0, opts = {}) {
    const maxTime = opts.maxTime ?? 8;
    const sampleDt = opts.sampleDt ?? 0.04;
    const stopAfterBounces = opts.stopAfterBounces ?? 2;
    const cur = this.cloneState(st0);
    const samples = [{ t: 0, x: cur.pos[0], y: cur.pos[1], z: cur.pos[2], vx: cur.vel[0], vy: cur.vel[1], vz: cur.vel[2] }];
    const bounces = [], nets = [];
    let leftArena = null, t = 0, acc = 0, nb = 0;
    const outer = Math.min(0.03, sampleDt);
    let guard = 0;
    while (t < maxTime && nb < stopAfterBounces && !leftArena && guard++ < 5000) {
      const dtStep = Math.min(outer, maxTime - t);
      const res = this.step(cur, dtStep);
      for (const ev of res.events) {
        const te = t + ev.tRel;
        if (ev.type === 'bounce') {
          nb++;
          bounces.push({ t: te, pos: ev.pos, x: ev.pos[0], y: ev.pos[1], z: ev.pos[2], speedIn: ev.speedIn, speedAfter: ev.speedAfter, vn: ev.vn });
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
      acc += dtStep;
      if (acc >= sampleDt - 1e-9) {
        acc = 0;
        samples.push({ t, x: cur.pos[0], y: cur.pos[1], z: cur.pos[2], vx: cur.vel[0], vy: cur.vel[1], vz: cur.vel[2] });
      }
    }
    return { samples, bounces, nets, leftArena, duration: t, finalState: cur };
  }
}

/** Topspin için dönme vektörü: ω = spinRate · (n × v)  (n = yerel radyal yukarı; topspin merkeze doğru büker). */
export function spinVectorSphere(v0, n, spinRate) {
  if (!spinRate) return [0, 0, 0];
  const c = cross(n, v0);
  const m = norm3(c);
  if (m < 1e-12) return [0, 0, 0];
  return [spinRate * c[0] / m, spinRate * c[1] / m, spinRate * c[2] / m];
}

/**
 * Küre kort vuruş çözücü: fromPos (3B) → hedef yön (unit vektör, küre yüzeyinde).
 * Açı θ (yerel ufuktan yükseliş) tipin varsayılanı; hız v için [kısa, uzun] aralığında ikiye bölme:
 * menzil açısı (sweep) hedef açıya eşitlenir. Döner: {v0, spin, thetaDeg, speed, flightTime, landing:pos3,
 * landingDir, sweep, clearance, shotType} veya null.
 */
export function solveSphereShot(phys, fromPos, targetDirIn, opts = {}) {
  const type = SHOT_TYPES[opts.shotType] || SHOT_TYPES.flat;
  const Rc = phys.Rc, g = phys.g0, rb = phys.radius, mu = phys.mu;
  const r0n = norm3(fromPos); if (!(r0n > Rc)) return null;
  const n0 = [fromPos[0] / r0n, fromPos[1] / r0n, fromPos[2] / r0n];
  const hAlt = r0n - Rc - rb;
  const td = normalize3(targetDirIn);
  const cosD = clamp(dot(n0, td), -1, 1); const Delta = Math.acos(cosD);
  if (!(Delta > 1e-4)) return null;
  const tRaw = [td[0] - n0[0] * cosD, td[1] - n0[1] * cosD, td[2] - n0[2] * cosD];
  const tl = norm3(tRaw); if (tl < 1e-9) return null;
  const tHat = [tRaw[0] / tl, tRaw[1] / tl, tRaw[2] / tl];
  const spinRate = (type.spin || 0) * (opts.spinScale ?? 1);
  const vEscape0 = Math.sqrt(2 * mu / r0n);
  const evalV = (v, theta) => {
    const ct = Math.cos(theta), stn = Math.sin(theta);
    const v0 = [v * (ct * tHat[0] + stn * n0[0]), v * (ct * tHat[1] + stn * n0[1]), v * (ct * tHat[2] + stn * n0[2])];
    const spin = spinVectorSphere(v0, n0, spinRate);
    const pr = phys.predict({ pos: [...fromPos], vel: v0, spin }, { maxTime: 18, sampleDt: 0.09, stopAfterBounces: 1 });
    const b = pr.bounces[0];
    const netFirst = pr.nets.length > 0 && (!b || pr.nets[0].t < b.t);
    if (netFirst) return { net: true };
    if (!b) return { long: true, pr, v0, spin }; // yörünge/kaçış: menzil hedefin ötesinde (ya da hiç dönmüyor)
    const landN = normalize3(b.pos);
    let phi = Math.atan2(dot(landN, tHat), dot(landN, n0));
    if (phi < 0) phi += 2 * Math.PI;
    return { sweep: phi, landDir: landN, b, pr, v0, spin };
  };
  const clearanceOf = (pr) => {
    const sm = pr.samples; let best = Infinity;
    for (let i = 0; i + 1 < sm.length; i++) {
      const a = sm[i], b = sm[i + 1];
      if ((a.x < 0 && b.x >= 0) || (a.x > 0 && b.x <= 0)) {
        const f = a.x === b.x ? 0 : (0 - a.x) / (b.x - a.x);
        const yC = a.y + f * (b.y - a.y), zC = a.z + f * (b.z - a.z);
        const cl = Math.hypot(yC, zC) - (Rc + phys.netHeight);
        if (cl < best) best = cl;
      }
    }
    return best;
  };

  let theta = (opts.thetaDeg ?? type.theta) * Math.PI / 180;
  if (type.id === 'smash' && opts.thetaDeg === undefined) theta = (hAlt > 1.0 ? -16 : 4) * Math.PI / 180;
  const vCap = 0.975 * vEscape0;
  for (let attempt = 0; attempt < 12; attempt++) {
    const s2 = Math.sin(2 * Math.abs(theta));
    let v = Math.sqrt(g * Rc * Delta / Math.max(0.12, s2));
    // kısa sınır (net üstünden geçen, hedefe kısa düşen hız)
    let vLo = Math.min(vCap * 0.9, Math.max(0.45, v * 0.45));
    let lo = evalV(vLo, theta);
    let tries = 0;
    while ((lo.net || lo.long || (lo.sweep !== undefined && lo.sweep >= Delta)) && tries++ < 16) {
      if (lo.long) vLo *= 0.78; else if (lo.net) vLo *= 1.25; else vLo *= 0.72;
      if (vLo < 0.35) break;
      if (vLo > vCap) { vLo = vCap; break; }
      lo = evalV(vLo, theta);
    }
    if (lo.net) { theta += 2.2 * Math.PI / 180; if (theta > 80 * Math.PI / 180) break; continue; }
    if (lo.long) { theta += 3 * Math.PI / 180; if (theta > 80 * Math.PI / 180) break; continue; } // çok yavaşken bile uzun: garip
    if (lo.sweep === undefined || lo.sweep >= Delta) {
      // kısa sınır hâlâ hedefin ötesinde: daha yüksek açıyla dene
      theta += 2.5 * Math.PI / 180; if (theta > 82 * Math.PI / 180) break; continue;
    }
    // uzun sınır
    let vHi = Math.max(vLo * 1.2, Math.min(vCap, v * 2.2));
    let hi = evalV(vHi, theta);
    let guard = 0;
    while (hi.sweep !== undefined && !hi.net && hi.sweep < Delta && guard++ < 12) {
      vHi = Math.min(vCap, vHi * 1.3 + 0.05);
      if (vHi >= vCap - 1e-6) { vHi = vCap; hi = evalV(vHi, theta); break; }
      hi = evalV(vHi, theta);
    }
    if (hi.net || (hi.sweep !== undefined && hi.sweep < Delta)) { theta += 2.5 * Math.PI / 180; if (theta > 82 * Math.PI / 180) break; continue; }
    // ikiye bölme
    let a = vLo, bV = vHi, fin = null;
    for (let it = 0; it < 20; it++) {
      const vm = 0.5 * (a + bV);
      const r = evalV(vm, theta);
      if (r.net) { a = vm; continue; }
      if (r.sweep === undefined) { bV = vm; continue; }
      if (Math.abs(r.sweep - Delta) < 0.0035) { fin = r; break; }
      if (r.sweep < Delta) a = vm; else bV = vm;
      if (!fin || Math.abs(r.sweep - Delta) < Math.abs(fin.sweep - Delta)) fin = r;
    }
    if (fin && fin.sweep !== undefined && Math.abs(fin.sweep - Delta) < 0.008) {
      const vF = norm3(fin.v0);
      return {
        v0: fin.v0, spin: fin.spin, thetaDeg: theta * 180 / Math.PI, speed: vF, flightTime: fin.b.t,
        landing: fin.b.pos, landingDir: fin.landDir, sweep: fin.sweep, clearance: clearanceOf(fin.pr),
        netHit: false, shotType: type.id, spinRate,
      };
    }
    theta += 2.2 * Math.PI / 180; if (theta > 82 * Math.PI / 180) break;
  }
  return null;
}
