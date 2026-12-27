// Dormand–Prince RK45 (5(4) gömülü, adaptif) — OrbitCAD çekirdeğindeki katsayıların aynısı
// (bkz. OrbitCAD web/js/simulate.js). Tenis topunun uçuşu bu entegratörle hesaplanır.

export const DP_C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
export const DP_A = [
  [],
  [1 / 5],
  [3 / 40, 9 / 40],
  [44 / 45, -56 / 15, 32 / 9],
  [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
  [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84],
];
export const DP_B5 = [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84, 0];
export const DP_B4 = [5179 / 57600, 0, 7571 / 16695, 393 / 640, -92097 / 339200, 187 / 2100, 1 / 40];

/** Tek Dormand–Prince adımı: y5 (5. mertebe) ve hata tahmini döner. */
export function dpStep(f, t, y, h) {
  const n = y.length;
  const k = new Array(7);
  k[0] = f(t, y);
  for (let s = 1; s < 7; s++) {
    const ys = new Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < s; j++) sum += DP_A[s][j] * k[j][i];
      ys[i] = y[i] + h * sum;
    }
    k[s] = f(t + DP_C[s] * h, ys);
  }
  const y5 = new Array(n), y4 = new Array(n);
  for (let i = 0; i < n; i++) {
    let s5 = 0, s4 = 0;
    for (let j = 0; j < 7; j++) { s5 += DP_B5[j] * k[j][i]; s4 += DP_B4[j] * k[j][i]; }
    y5[i] = y[i] + h * s5;
    y4[i] = y[i] + h * s4;
  }
  return { y5, y4 };
}

/**
 * Uyarlanabilir RK45: y' = f(t, y), y(t0)=y0 noktasından t1'e kadar entegre eder.
 * Hata toleransı ölçekli: err_i = |y5_i - y4_i| / (atol + rtol*|y5_i|).
 * Geri çağırma `stop(t, y)` true dönerse durur (olay kancası).
 * Döner: { y, t, steps, rejected }.
 */
export function integrateAdaptive(f, t0, y0, t1, { rtol = 1e-8, atol = 1e-10, hMax = 0.025, hInit = 0.004, stop = null, maxSteps = 20000 } = {}) {
  let t = t0;
  let y = [...y0];
  let h = Math.min(hInit, hMax, Math.abs(t1 - t0) || hMax);
  let steps = 0, rejected = 0;
  const dir = t1 >= t0 ? 1 : -1;
  while ((t1 - t) * dir > 1e-13 && steps < maxSteps) {
    if (h > Math.abs(t1 - t)) h = Math.abs(t1 - t);
    const { y5, y4 } = dpStep(f, t, y, dir * h);
    let err = 0;
    for (let i = 0; i < y.length; i++) {
      const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(y5[i]));
      const e = Math.abs(y5[i] - y4[i]) / sc;
      if (e > err) err = e;
    }
    if (err <= 1) {
      t += dir * h;
      y = y5;
      steps++;
      if (stop && stop(t, y)) break;
      const fac = err === 0 ? 4 : Math.min(4, Math.max(0.2, 0.9 * Math.pow(err, -0.2)));
      h = Math.min(hMax, Math.max(1e-7, h * fac));
    } else {
      rejected++;
      const fac = Math.max(0.1, Math.min(0.5, 0.9 * Math.pow(err, -0.25)));
      h = Math.max(1e-7, h * fac);
    }
  }
  return { y, t, steps, rejected };
}
