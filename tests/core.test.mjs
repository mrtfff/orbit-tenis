// OrbitTennis çekirdek testleri (Node — DOM/Three yok): fizik, vuruş çözücü, kurallar, motor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { courtGeometry, SURFACES } from '../js/physics/court.js';
import { BallPhysics } from '../js/physics/ball.js';
import { solveShot, SHOT_TYPES, SHOT_IDS } from '../js/physics/shots.js';
import { buildPlanet } from '../js/core/scenarios.js';
import { TennisMatch } from '../js/rules.js';
import { TennisEngine, SphereEngine, createEngine, defaultSettings, DEFAULT_PLANET } from '../js/engine.js';
import { sphereCourt, sphereDir, sphereAngles, sphereAngleBetween } from '../js/physics/sphere_court.js';
import { SpherePhysics, solveSphereShot, spinVectorSphere } from '../js/physics/sphere_ball.js';
import { orbitElements } from '../js/core/elements.js';
import { TrainingSession, SphereTrainingSession, createTraining, normalizeTraining, trainingSummary, TRAIN_XP_PER_LEVEL } from '../js/training.js';

const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} |${a} - ${b}| = ${Math.abs(a - b)} > ${tol}`);

function makeEnv(planetDesc, scale = 2, surface = 'hard') {
  const planet = buildPlanet(planetDesc);
  const court = courtGeometry(scale, { netHeight: 0.914 });
  const srf = SURFACES[surface];
  const phys = new BallPhysics({ planet, court, surface: srf, magnus: true });
  return { planet, court, phys };
}

test('kort geometrisi: Ay için ×2 ölçek ve standart file', () => {
  const c = courtGeometry(2);
  close(c.halfLength, 23.77, 1e-9); close(c.halfSingles, 8.23, 1e-9); close(c.halfDoubles, 10.97, 1e-9);
  close(c.serviceLine, 12.8, 1e-9); close(c.netCenter, 0.914, 1e-9); close(c.netPost, 1.07, 1e-9);
  close(c.netHeightAt(0), 0.914, 1e-12); close(c.netHeightAt(c.netHalfWidth), 1.07, 1e-12);
  assert.ok(c.inSingles(10, 5) && !c.inSingles(24, 0) && !c.inSingles(0, 9));
  assert.equal(c.sideOf(-3), 0); assert.equal(c.sideOf(3), 1);
  const c1 = courtGeometry(1);
  close(c1.halfLength, 11.885, 1e-9); close(c1.serviceLine, 6.4, 1e-9);
  const [x, z] = c.clampToHalf(0, 5, 0); assert.ok(x < 0 && z === 0, 'P1 sağ yarıya geçemez');
  const [x2] = c.clampToHalf(1, -5, 0); assert.ok(x2 > 0, 'P2 sol yarıya geçemez');
});

test('varsayılan Ay ortamı: g≈1.62 m/s², ince kubbe havası açık', () => {
  const { phys, planet } = makeEnv(DEFAULT_PLANET, 2);
  close(phys.g0, 1.624, 0.01, 'Ay etkin yüzey çekimi');
  assert.equal(planet.name, 'Ay');
  assert.equal(phys.atmoOn, true);
  close(phys.rho0, 0.6, 1e-12);
  close(phys.densityAt(0), 0.6, 1e-12);
  assert.ok(phys.densityAt(100) < 0.6);
  const vac = makeEnv({ preset: 'moon' }, 2);
  assert.equal(vac.phys.atmoOn, false); assert.equal(vac.phys.densityAt(0), 0);
});

test('vuruş çözücü: 5 vuruş tipi hedefe düşer ve fileden geçer', () => {
  const { phys, court } = makeEnv(DEFAULT_PLANET, 2);
  const from = [-21, 1.05, -2];
  const target = [15, 4];
  for (const id of SHOT_IDS) {
    const r = solveShot(phys, from, target, { shotType: id });
    assert.ok(r, `${id} çözülemedi`);
    const d = Math.hypot(r.landing[0] - target[0], r.landing[1] - target[1]);
    assert.ok(d < 0.25, `${id} hedefe uzak: ${d}`);
    assert.equal(r.netHit, false, `${id} fileye takıldı`);
    assert.ok(r.speed > 3 && r.speed < 80, `${id} hız aralığı: ${r.speed}`);
    assert.ok(r.flightTime > 0.2 && r.flightTime < 12, `${id} uçuş süresi: ${r.flightTime}`);
    if (id !== 'smash') assert.ok(r.clearance > 0.03, `${id} net açıklığı: ${r.clearance}`);
  }
  // düz vuruş top-spinden hızlı ve daha kısa sürede varır
  const flat = solveShot(phys, from, target, { shotType: 'flat' });
  const top = solveShot(phys, from, target, { shotType: 'topspin' });
  const lob = solveShot(phys, from, target, { shotType: 'lob' });
  assert.ok(flat.speed > top.speed, 'düz > topspin hızı');
  assert.ok(lob.flightTime > flat.flightTime * 1.8, 'lob çok daha uzun havada kalmalı');
  assert.ok(top.spin[2] < 0, 'topspin (+x yönünde) ωz negatif olmalı');
  assert.ok(solveShot(phys, from, target, { shotType: 'slice' }).spin[2] > 0);
  void court;
});

test('smash: yüksek toptan aşağı doğru, hızlı ve hedefe düşer', () => {
  const { phys } = makeEnv(DEFAULT_PLANET, 2);
  const r = solveShot(phys, [2, 2.5, 1], [-15, -4], { shotType: 'smash' });
  assert.ok(r);
  assert.ok(r.thetaDeg <= 0.5, 'smash açısı aşağı olmalı: ' + r.thetaDeg);
  assert.ok(Math.hypot(r.landing[0] + 15, r.landing[1] + 4) < 0.25);
  assert.ok(r.speed > 14, 'smash hızlı olmalı: ' + r.speed);
  assert.equal(r.netHit, false);
});

test('Dünya ortamı: g≈9.8 ve düz vuruş ~25-35 m/s', () => {
  const { phys } = makeEnv({ preset: 'earth' }, 1);
  close(phys.g0, 9.78, 0.02);
  assert.equal(phys.atmoOn, true);
  const r = solveShot(phys, [-10.5, 1.0, 0], [8.5, 2.5], { shotType: 'flat' });
  assert.ok(r && r.speed > 18 && r.speed < 45, 'Dünya düz vuruş hızı: ' + (r && r.speed));
  assert.ok(Math.hypot(r.landing[0] - 8.5, r.landing[1] - 2.5) < 0.3);
});

test('Magnus: havalı ortamda topspin kısaltır, slice uzatır; vakumda etki yok', () => {
  const envAir = makeEnv(DEFAULT_PLANET, 2);
  const envVac = makeEnv({ preset: 'moon', atmosphere: { enabled: false } }, 2);
  const run = (phys, spinRate) => {
    const v0 = [8.5, 3.4, 0];
    const spin = [0, 0, -spinRate]; // +x yönünde: spinRate>0 → topspin (ωz<0)
    const st = { pos: [-12, 1.0, 0], vel: [...v0], spin };
    const pr = phys.predict(st, { maxTime: 8, sampleDt: 0.05, stopAfterBounces: 1 });
    return pr.bounces[0];
  };
  const airTop = run(envAir.phys, 260), airNone = run(envAir.phys, 0), airSlice = run(envAir.phys, -260);
  assert.ok(airTop.x < airNone.x - 0.4, `topspin daha kısa düşmeli: ${airTop.x} vs ${airNone.x}`);
  assert.ok(airSlice.x > airNone.x + 0.4, `slice daha uzun: ${airSlice.x} vs ${airNone.x}`);
  const vacTop = run(envVac.phys, 260), vacNone = run(envVac.phys, 0);
  close(vacTop.x, vacNone.x, 1e-6, 'vakumda Magnus yok');
});

test('sekme: restitüsyon e≈0.75 ve spin sekmede hızı değiştirir', () => {
  const { phys } = makeEnv(DEFAULT_PLANET, 2);
  const surf = { e: 0.75, mu: 0.35 };
  const mk = (spin) => phys.makeState([0, 0.5, 0], [8, -8, 0], spin);
  const plain = mk([0, 0, 0]);
  phys.bounce(plain, surf);
  close(plain.vel[1], 6.0, 1e-9, 'düşey hız −e·vy');
  assert.ok(plain.vel[0] < 8, 'sürtünme yatay hızı azaltır');
  // topspin (+x'te ωz<0) kaymayı azaltır → hızı korur; slice (ωz>0) kaymayı artırır → daha çok frenler
  const top = mk([0, 0, -220]), sli = mk([0, 0, 220]);
  phys.bounce(top, surf); phys.bounce(sli, surf);
  assert.ok(top.vel[0] > 7, 'topspin sekmede hızı korur: ' + top.vel[0]);
  assert.ok(sli.vel[0] < plain.vel[0], 'slice sekmede daha çok yavaşlatır: ' + sli.vel[0] + ' vs ' + plain.vel[0]);
  assert.ok(Math.abs(top.spin[2]) < 220 && top.spin[2] < 0, 'spin sekmede azalır');
});

test('kurallar: puanlama (0-15-30-40, deuce, avantaj, oyun, maç)', () => {
  const m = new TennisMatch({ gamesToWin: 4 });
  m.startPoint();
  const winPoint = (w) => { m.startPoint(); return m.endPoint(w, 'out', { hitter: 1 - w }); };
  winPoint(0); winPoint(0); winPoint(0);
  assert.deepEqual(m.pointStrings(), ['40', '0']);
  winPoint(0);
  assert.deepEqual(m.games, [1, 0]); assert.equal(m.server, 1, 'servis oyunda değişir');
  // deuce & avantaj
  for (let i = 0; i < 3; i++) { winPoint(0); winPoint(1); }
  assert.deepEqual(m.pointStrings(), ['40', '40']);
  winPoint(1); assert.deepEqual(m.pointStrings(), ['40', 'AD']);
  winPoint(0); assert.deepEqual(m.pointStrings(), ['40', '40']);
  winPoint(1); assert.deepEqual(m.pointStrings(), ['40', 'AD']);
  winPoint(1); assert.deepEqual(m.games, [1, 1]); assert.equal(m.server, 0);
  // maç: 0 üst üste 3 oyun daha (toplam 4) → maçı kazanır
  for (let g = 0; g < 3; g++) { for (let k = 0; k < 4; k++) winPoint(0); }
  assert.equal(m.games[0], 4); assert.equal(m.matchOver, true); assert.equal(m.winner, 0); assert.equal(m.phase, 'match_over');
  assert.ok(m.stats.pointsWon[0] > m.stats.pointsWon[1]);
});

test('kurallar: esnek sekme kuralı (ilk sekme geçerli olmalı; geri dönen topa vurulabilir)', () => {
  const m = new TennisMatch({ gamesToWin: 4 });
  m.startPoint();
  // Servis: oyuncu 0 → top 1'in yarısında geçerli sekme
  m.registerHit(0, { speed: 12, shotType: 'flat' });
  let r = m.registerBounce(1, true, { x: 8, z: 0 });
  assert.equal(r.type, 'validBounce'); assert.equal(m.validBounce, true);
  assert.equal(m.canHit(1), true, '1 tek sekme sonra vurabilir');
  // 1 vurur: top 0'ın yarısına gider
  m.registerHit(1, { speed: 14, shotType: 'flat' });
  assert.equal(m.canHit(0), true); assert.equal(m.canHit(1), false, '1 kendi vuruşundan hemen sonra vuramaz');
  // 1'in vuruşu 0'ın yarısında seker (geçerli)
  r = m.registerBounce(0, true, { x: -6, z: 1 }); assert.equal(r.type, 'validBounce');
  assert.equal(m.canHit(0), true, '0 tek sekme sonra vurabilir');
  // 0 vurmaz; top 1'in yarısına geri döner ve orada bir kez seker → son vuran (1) yine vurabilir
  r = m.registerBounce(1, true, { x: 4, z: 1 }); assert.equal(r.type, 'bounce');
  assert.equal(m.canHit(1), true, 'geri dönen topa son vuran vurabilir');
  // 1 de vurmazsa aynı yarıda 2. sekme → sayıyı son vuran (1) kazanır
  r = m.registerBounce(1, true, { x: 5, z: 1 });
  assert.equal(r.type, 'point'); assert.equal(r.winner, 1); assert.equal(r.reason, 'returnedBounce');
  // Standart durum: alıcı tek sekme sonra vurabilir; 2. sekmede sayıyı vuran alır
  m.startPoint(); m.registerHit(0, { speed: 12 }); m.registerBounce(1, true);
  assert.equal(m.canHit(1), true);
  r = m.registerBounce(1, true);
  assert.equal(r.winner, 0); assert.equal(r.reason, 'doubleBounce');
});

test('kurallar: aut, file, çift sekme, servis hatası, saha dışı', () => {
  const m = new TennisMatch({ gamesToWin: 4 });
  // çift sekme: vuran kazanır
  m.startPoint(); m.registerHit(0, { speed: 10, shotType: 'flat' });
  m.registerBounce(1, true); let r = m.registerBounce(1, true);
  assert.equal(r.type, 'point'); assert.equal(r.winner, 0); assert.equal(r.reason, 'doubleBounce');
  // servis hatası: tek hak, rakip alır (ilk sekme dışarıda)
  m.startPoint(); m.registerHit(0, { speed: 10 }); // servis
  r = m.registerBounce(1, false); assert.equal(r.winner, 1); assert.equal(r.reason, 'fault'); assert.equal(m.stats.serveFaults[0], 1);
  // servis hatası: kendi sahasına düşen servis
  m.startPoint(); m.registerHit(1, { speed: 10 });
  r = m.registerBounce(1, false); assert.equal(r.winner, 0); assert.equal(r.reason, 'fault'); assert.equal(m.stats.serveFaults[1], 1);
  // --- aşağıdakiler ralli içi (servis geçerli sekme yapmış, karşı taraf vurmuş varsayılır)
  const rally = (hitter) => {
    m.startPoint(); m.registerHit(0, { speed: 10 }); m.registerBounce(1, true);
    m.registerHit(1, { speed: 10 }); m.registerBounce(0, true);
    m.registerHit(hitter, { speed: 10 });
  };
  // aut: ilk sekme rakip yarıda dışarıda → rakip (0) kazanır
  rally(1); r = m.registerBounce(0, false); assert.equal(r.winner, 0); assert.equal(r.reason, 'out');
  // kendi sahasında ilk sekme (filesiz) → rakip
  rally(0); r = m.registerBounce(0, true); assert.equal(r.winner, 1); assert.equal(r.reason, 'ownSide');
  // fileye çarpıp kendi tarafına düşen top → net
  rally(0); m.noteNet(); r = m.registerBounce(0, false); assert.equal(r.winner, 1); assert.equal(r.reason, 'net');
  // file üstünden aşıp geçerli alana düşen (let) → oyun devam
  rally(0); m.noteNet(); r = m.registerBounce(1, true); assert.equal(r.type, 'validBounce');
  // geçerli sekmeden sonra saha dışına çıkan top → son vuran (1) kazanır
  rally(1); r = m.registerBounce(0, true); assert.equal(r.type, 'validBounce');
  r = m.registerLeftArena(); assert.equal(r.winner, 1); assert.equal(r.reason, 'leftArenaAfter');
  // geçerli sekme olmadan saha dışına uçan top → rakip kazanır
  rally(1); r = m.registerLeftArena(); assert.equal(r.winner, 0); assert.equal(r.reason, 'leftArenaOut');
});

function runEngine(settings, seed = 20261227, maxSim = 60 * 60) {
  const events = [];
  const eng = new TennisEngine(settings, { seed, hooks: { onEvent: (e) => { if (e.type === 'point' || e.type === 'match' || e.type === 'game') events.push(e); } } });
  const dt = 1 / 60; let t = 0;
  while (eng.phase !== 'match_over' && t < maxSim) { eng.update(dt); t += dt; }
  return { eng, events, simT: t };
}

test('motor: varsayılan Ay kurulumunda (tam maç, ilk 4 oyun) AI-AI maç tamamlanır', () => {
  const s = defaultSettings();
  const { eng, simT } = runEngine(s, 20261227, 60 * 60);
  assert.equal(eng.phase, 'match_over', `maç bitmedi (simT=${simT.toFixed(0)} s)`);
  assert.equal(eng.match.matchOver, true);
  assert.ok(eng.match.games[eng.match.winner] === 4, 'kazanan 4 oyun almalı: ' + eng.match.games);
  assert.ok(eng.match.history.length >= 16, 'en az 16 sayı oynanmalı: ' + eng.match.history.length);
  const totalPts = eng.match.stats.pointsWon[0] + eng.match.stats.pointsWon[1];
  assert.equal(totalPts, eng.match.history.length);
  const st = eng.match.stats;
  const reasonSum = ['out', 'net', 'fault', 'ownSide', 'leftArenaOut', 'doubleBounce', 'returnedBounce', 'leftArenaAfter']
    .reduce((a, r) => a + eng.match.history.filter((p) => p.reason === r).length, 0);
  assert.equal(reasonSum, eng.match.history.length, 'tüm sayıların geçerli bir bitiş nedeni olmalı');
  assert.ok(st.winners[0] + st.winners[1] + st.unforcedErrors[0] + st.unforcedErrors[1] > 0);
  assert.ok(st.maxRallyHits >= 2 && st.longestRally !== null);
  assert.ok(st.fastestShot.kmh > 20, 'en hızlı vuruş kaydı');
  // her sayı: geçerli günlük, iz, tekrar kaydı
  for (const p of eng.pointLog) {
    assert.ok(Number.isFinite(p.duration) && p.duration > 0);
    assert.ok(Array.isArray(p.traj) && p.traj.length > 2, 'yörünge izi');
    assert.ok(p.traj.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z)));
    assert.ok(p.replay && p.replay.frames.length > 2, 'tekrar kaydı');
    assert.ok(p.bounces.length >= 1 || p.serveFault, 'sekme kaydı');
  }
  assert.ok(eng.heat.total > 10, 'ısı haritası verisi');
  // ortalama ralli: 3–25 vuruş arası (ne çok kısa ne sonsuz)
  const avgHits = eng.match.history.reduce((a, p) => a + p.hits, 0) / eng.match.history.length;
  assert.ok(avgHits >= 2.5 && avgHits <= 30, 'ortalama ralli: ' + avgHits.toFixed(1));
  console.log(`  [motor] sim ${simT.toFixed(0)} s, ${eng.match.history.length} sayı, oyunlar ${eng.match.games}, ort. ${avgHits.toFixed(1)} vuruş/sayı, en uzun ${st.maxRallyHits}, en hızlı ${st.fastestShot.kmh.toFixed(0)} km/sa`);
});

test('motor: Dünya (×1 standart kort) ve tek oyunluk hızlı maç da çalışır', () => {
  const s = defaultSettings();
  s.planet = { preset: 'earth' };
  s.court.scale = 1.0;
  s.match.gamesToWin = 1;
  const { eng, simT } = runEngine(s, 4242, 30 * 60);
  assert.equal(eng.phase, 'match_over', `Dünya maçı bitmedi (simT=${simT.toFixed(0)})`);
  assert.equal(eng.match.games[eng.match.winner], 1);
  close(eng.g0, 9.78, 0.02);
  assert.ok(eng.match.history.length >= 4);
  // tekrar oynatma kayıtları sonlu
  const fr = eng.lastReplay.frames;
  assert.ok(fr.length > 3);
  assert.ok(fr.every((f) => f.ball.every(Number.isFinite) && f.p0.every(Number.isFinite) && f.p1.every(Number.isFinite)));
});

test('telemetri: topun gezegen merkezli osculating yörünge elemanları (rp yüzeyin altında)', () => {
  const s = defaultSettings();
  const eng = new TennisEngine(s, { seed: 7 });
  // servis atışından sonra top havada
  let t = 0; while (!eng.ball.active && t < 8) { eng.update(1 / 60); t += 1 / 60; }
  assert.ok(eng.ball.active, 'top havada olmalı');
  eng.ball.state.pos = [-10, 3.0, 1];
  eng.ball.state.vel = [14, 3, 0.5];
  const tel = eng.telemetry();
  assert.ok(tel.els, 'osculating elemanlar hesaplandı');
  assert.ok(Number.isFinite(tel.els.a) && Number.isFinite(tel.els.e) && Number.isFinite(tel.els.rp));
  assert.ok(tel.els.energy < 0 && tel.els.conic === 'elliptic', 'yavaş top bağlı (eliptik) yörünge');
  assert.ok(tel.rpBelowSurface, 'rp gezegen yarıçapının altında (yüzeye gömülü)');
  assert.ok(tel.kmh > 30 && tel.kmh < 80);
  // çekirdeğin orbitElements fonksiyonuyla tutarlılık
  const R = eng.planet.radius; const p = eng.ball.state.pos, v = eng.ball.state.vel;
  const els2 = orbitElements([R + p[1], p[0], p[2]], [v[1], v[0], v[2]], eng.planet.mu, null);
  close(tel.els.a, els2.a, 1e-9);
});

test('ayarlar: özel gezegen (R/M bağlantılı) ve zorluk profili motora yansır', () => {
  const s = defaultSettings();
  s.planet = { name: 'Test Cüce', R_m: 2.5e6, M_kg: 2.0e23, atmosphere: { enabled: false } };
  s.court.scale = 1.5;
  s.ai.difficulty = 'hard';
  const eng = new TennisEngine(s, { seed: 99 });
  const gExp = 6.67430e-11 * 2.0e23 / (2.5e6) ** 2;
  close(eng.g0, gExp, 1e-9);
  assert.equal(eng.phys.atmoOn, false);
  close(eng.court.halfLength, 23.77 / 2 * 1.5, 1e-9);
  assert.equal(eng.ais[0].difficulty, 'hard');
  assert.ok(eng.ais[0].aimErr < 0.8);
  // eğitim seviyesi AI isabetini artırır
  const s2 = defaultSettings(); s2.training = { p1: { level: 10 }, p2: { level: 0 } };
  const eng2 = new TennisEngine(s2, { seed: 99 });
  assert.ok(eng2.ais[0].aimErr < eng2.ais[1].aimErr * 0.7, 'eğitimli AI daha isabetli');
  assert.ok(eng2.ais[0].errRate < eng2.ais[1].errRate * 0.6, 'eğitimli AI daha az hata yapar');
  void SHOT_TYPES;
});

test('AI eğitimi (antrenman): hızlı ve canlı oturum XP/seviye kazandırır', () => {
  const tr = normalizeTraining({});
  const s = defaultSettings();
  const ses = new TrainingSession(s, tr, { seed: 123 });
  const sum = ses.fastTrain(24);
  assert.equal(sum.shots, 24);
  assert.equal(tr.p1.shots + tr.p2.shots, 24, 'her atış bir robota yazılmalı');
  assert.ok(sum.xp > 0 && tr.p1.xp + tr.p2.xp === sum.xp);
  assert.ok(tr.p1.xp >= TRAIN_XP_PER_LEVEL && tr.p1.level >= 1, 'yeterli XP ile seviye atlanmalı');
  const ts = trainingSummary(tr);
  assert.ok(ts.p1.acc > 0 && ts.p1.acc <= 100);
  assert.ok(ts.p1.shots >= 10 && ts.p2.shots >= 10, 'atışlar iki robota dağılmalı');
  // seviye AI isabetini artırır (ai.test ile aynı mekanizma)
  assert.ok(tr.p1.level >= 1);
  // canlı oturum: 4 atış izlenir ve tamamlanır
  const tr2 = normalizeTraining({});
  const ses2 = new TrainingSession(s, tr2, { seed: 5, hooks: { onEvent: () => {} } });
  ses2.reset(4);
  let t = 0; while (ses2.phase !== 'done' && t < 90) { ses2.update(1 / 30); t += 1 / 30; }
  assert.equal(ses2.phase, 'done', 'canlı oturum bitmeli');
  assert.equal(ses2.results.length, 4);
  assert.equal(tr2.p1.shots + tr2.p2.shots, 4);
  assert.ok(tr2.p1.xp + tr2.p2.xp > 0);
  assert.ok(ses2.results.every((r) => Number.isFinite(r.dist) && Number.isFinite(r.xpGain)));
  // yüksek seviyeli antrenman daha isabetli: 8 seviye farkıyla isabet oranı artmalı (istatistiksel)
  const lo = normalizeTraining({}); const hi = normalizeTraining({ p1: { xp: 800 }, p2: { xp: 800 } });
  const sLo = new TrainingSession(s, lo, { seed: 77 }); sLo.fastTrain(80);
  const sHi = new TrainingSession(s, hi, { seed: 77 }); sHi.fastTrain(80);
  const accLo = (lo.p1.hits + lo.p2.hits) / 80, accHi = (hi.p1.hits + hi.p2.hits) / 80;
  assert.ok(accHi > accLo, `eğitimli robot daha isabetli olmalı: ${accHi.toFixed(2)} vs ${accLo.toFixed(2)}`);
  assert.ok(accHi > 0.7 && accLo > 0.3 && accLo < 0.88, `isabet oranları makul: ${accLo.toFixed(2)} / ${accHi.toFixed(2)}`);
  void sum;
});


// =====================================================================================
// KÜRE-GEZEGEN KORT (varsayılan)
// =====================================================================================
const DEG = Math.PI / 180;
function sphereEnv(planetDesc, { radius = 15, netHeight = 1.0, surface = 'hard', magnus = true } = {}) {
  const planet = buildPlanet(planetDesc);
  const court = sphereCourt({ radius, netHeight });
  const srf = SURFACES[surface];
  const phys = new SpherePhysics({ planet, court, surface: srf, magnus });
  return { planet, court, phys, surface: srf };
}

test('tüm gezegen kort geometrisi: R=15 m yüzeyin tamamı oyun alanı, yarımküreler, varsayılan ayar ve motor seçimi', () => {
  const c = sphereCourt({ radius: 15, netHeight: 1.0 });
  assert.equal(c.shape, 'sphere'); assert.equal(c.wholePlanet, true);
  close(c.halfLength, 15 * Math.PI / 2, 1e-9); close(c.halfSingles, 15 * Math.PI, 1e-9); close(c.halfDoubles, 15 * Math.PI, 1e-9);
  close(c.halfLength * 2, 47.124, 0.01, 'kutuptan kutuba πR'); close(c.circumference, 94.248, 0.01, 'çevre 2πR'); close(c.area, 2827.43, 0.05, 'yüzey alanı 4πR²');
  close(c.serviceLine, 15 * 33.4 * DEG, 1e-9, 'servis yayı R·αS'); close(c.serviceLine, 8.744, 0.01);
  assert.equal(c.netHeight, 1.0); assert.equal(c.Rc, 15);
  // TÜM YÜZEY oyundur: kutba yakın, boylamca en uzak, ekvatora yakın her nokta geçerli
  assert.ok(c.inSinglesDir(sphereDir(60 * DEG, 150 * DEG)) && c.inSinglesDir(sphereDir(-85 * DEG, -170 * DEG)) && c.inSinglesDir(sphereDir(5 * DEG, 0)) && c.inSinglesDir(sphereDir(-88 * DEG, 179 * DEG)), 'her yüzey noktası geçerli');
  assert.equal(c.sideOfDir(sphereDir(-10 * DEG, 0)), 0); assert.equal(c.sideOfDir(sphereDir(10 * DEG, 0)), 1);
  // oyuncular kendi yarımkürelerinin TAMAMINDA (kutba kadar, her boylamda) hareket edebilir; file bölgesine giremez
  const p1 = c.clampDir(0, sphereDir(-40 * DEG, 50 * DEG)), a1 = sphereAngles(p1);
  close(a1.alpha, -40 * DEG, 1e-12); close(a1.beta, 50 * DEG, 1e-12); assert.ok(p1[0] < 0);
  const p1b = sphereAngles(c.clampDir(0, sphereDir(-89.9 * DEG, 179 * DEG)));
  close(p1b.alpha, -c.alphaMax, 1e-12); assert.ok(Math.abs(p1b.alpha) > 87 * DEG, 'kutba kadar gidebilir'); close(Math.abs(p1b.beta), 179 * DEG, 1e-9, 'boylam serbest');
  const p1n = sphereAngles(c.clampDir(0, sphereDir(10 * DEG, -170 * DEG))); // rakip yarıya geçemez, file bölgesine giremez
  close(p1n.alpha, -c.alphaNet, 1e-12); close(p1n.beta, -170 * DEG, 1e-9);
  const p2 = sphereAngles(c.clampDir(1, sphereDir(40 * DEG, -50 * DEG)));
  close(p2.alpha, 40 * DEG, 1e-12); close(p2.beta, -50 * DEG, 1e-9);
  const p2n = sphereAngles(c.clampDir(1, sphereDir(-70 * DEG, 170 * DEG)));
  close(p2n.alpha, c.alphaNet, 1e-12, 'P2 file bölgesine giremez (α ≥ +alphaNet)');
  assert.ok(c.serveDir(0)[0] < 0 && c.serveDir(1)[0] > 0, 'servis yönleri zıt yarımkürelerde'); assert.ok(c.homeDir(0)[0] < 0 && c.homeDir(1)[0] > 0);
  // harita: x = Rc·α ∈ ±πRc/2, z = Rc·β ∈ ±πRc
  close(c.map.x0, -15 * Math.PI / 2, 1e-9); close(c.map.z1, 15 * Math.PI, 1e-9);
  // aynı (α,β) → aynı nokta; açıortay; harita koordinatı = Rc·açı
  close(sphereAngleBetween(sphereDir(-62 * DEG, 0), sphereDir(62 * DEG, 0)) / DEG, 124, 1e-9);
  const ang = sphereAngles(sphereDir(25 * DEG, -15 * DEG));
  close(ang.alpha, 25 * DEG, 1e-12); close(ang.beta, -15 * DEG, 1e-12);
  // varsayılan ayarlar: küre kort (tüm gezegen), R=15, file 1 m, ince kubbe havası; motor fabrikası
  const s = defaultSettings();
  assert.equal(s.court.shape, 'sphere'); assert.equal(s.court.sphereRadius, 15); assert.equal(s.court.sphereNetHeight, 1.0);
  const eng = createEngine(s, { seed: 1 }); assert.ok(eng instanceof SphereEngine); assert.equal(eng.court.shape, 'sphere'); assert.equal(eng.court.wholePlanet, true);
  const sf = defaultSettings(); sf.court.shape = 'flat';
  const engF = createEngine(sf, { seed: 1 }); assert.ok(engF instanceof TennisEngine); assert.equal(engF.court.wholePlanet, undefined);
});

test('küre fiziği: merkeze doğru Ay çekimi μ=g·R², dairesel yörünge ve kaçış', () => {
  const vac = sphereEnv({ preset: 'moon' }, { magnus: false });
  const { phys, court } = vac, Rc = court.Rc;
  close(phys.g0, 1.6243, 2e-3, 'Ay etkin yüzey çekimi'); close(phys.mu, phys.g0 * Rc * Rc, 1e-9);
  close(phys.vc, Math.sqrt(phys.g0 * Rc), 1e-9); close(phys.vesc, Math.sqrt(2 * phys.g0 * Rc), 1e-9);
  close(phys.vc, 4.936, 0.01); close(phys.vesc, 6.981, 0.01);
  assert.equal(phys.atmoOn, false);
  // dairesel yörünge: yüzeyden 1.3 m yukarıda (file çitinin üstünde) teğetsel hız = sqrt(μ/r) → sekmeden tur atar
  const rb = phys.radius, r0 = Rc + rb + 1.3, a0 = -60 * DEG;
  const n = sphereDir(a0, 0), f = court.frame(a0, 0);
  const vc = Math.sqrt(phys.mu / r0);
  const st = phys.makeState(n.map((v) => v * r0), f.eAlpha.map((v) => v * vc), [0, 0, 0]);
  const pr = phys.predict(st, { maxTime: 12, sampleDt: 0.1, stopAfterBounces: 1 });
  assert.equal(pr.bounces.length, 0, 'dairesel yörünge yüzeye değmemeli');
  assert.equal(pr.nets.length, 0, 'yörünge ekvatordaki file çitinin (1 m) üstünden geçmeli');
  const minAlt = Math.min(...pr.samples.map((s) => Math.hypot(s.x, s.y, s.z) - Rc - rb));
  assert.ok(minAlt > 1.2, 'yörünge yüzeyden güvenle yüksekte: ' + minAlt);
  assert.ok(!pr.leftArena, 'kaçmamalı');
  const rs = pr.samples.map((s) => Math.hypot(s.x, s.y, s.z));
  assert.ok(Math.max(...rs) < r0 + 0.02 && Math.min(...rs) > r0 - 0.08, `yarıçap korunmalı: ${Math.min(...rs).toFixed(3)}..${Math.max(...rs).toFixed(3)}`);
  const lastS = pr.samples[pr.samples.length - 1];
  const swept = sphereAngleBetween(n, sphereAngles([lastS.x, lastS.y, lastS.z]).d) / DEG;
  assert.ok(swept > 150, `12 s'de büyük açı taramalı (ω≈0.29 rad/s → ~200°): ${swept.toFixed(1)}°`);
  assert.ok(pr.duration >= 11.9, 'yörünge 12 s boyunca kesintisiz sürmeli');
  // kaçış hızının üstünde → saha dışı (escapeDist = 90 m)
  const stEsc = phys.makeState(n.map((v) => v * r0), f.eAlpha.map((v) => v * phys.vesc * 1.05), [0, 0, 0]);
  const prE = phys.predict(stEsc, { maxTime: 90, sampleDt: 0.5, stopAfterBounces: 1 });
  assert.ok(prE.leftArena, 'kaçış hızı üstünde top küreden uzaklaşıp saha dışına çıkmalı');
  assert.equal(prE.bounces.length, 0);
  // atmosferli varsayılan: yoğunluk yüzeyde ρ₀=0.6, H=8 km ölçeğinde azalır
  const def = sphereEnv(DEFAULT_PLANET);
  assert.equal(def.phys.atmoOn, true); close(def.phys.rho0, 0.6, 1e-12);
  close(def.phys.densityAt(Rc), 0.6, 1e-12, 'yüzeyde ρ₀'); close(def.phys.densityAt(Rc + 8000) / 0.6, Math.exp(-1), 1e-9, 'H=8 km ölçek yüksekliği');
  assert.equal(def.phys.densityAt(Rc + 25000), 0, 'atmosfer tavanı (20 km) üstünde yoğunluk 0');
});

test('küre sekmesi + Magnus: düşen top 0.75 ile seker, hava sürüklemesi yavaşlatır, topspin merkeze doğru büker', () => {
  const { phys, court } = sphereEnv(DEFAULT_PLANET);
  const Rc = court.Rc, rb = phys.radius;
  const a = -30 * DEG, n = sphereDir(a, 0);
  // vakumda serbest düşme: yüzeyden 3 m yukarıdan bırak → çarpma hızı sqrt(2g·3), sekme e=0.75
  const vac = sphereEnv({ preset: 'moon' });
  const st = vac.phys.makeState(n.map((v) => v * (Rc + 3)), [0, 0, 0], [0, 0, 0]);
  const pr = vac.phys.predict(st, { maxTime: 8, sampleDt: 0.05, stopAfterBounces: 1 });
  assert.equal(pr.bounces.length, 1, 'bir sekme olmalı');
  const b = pr.bounces[0];
  close(Math.hypot(...b.pos), Rc + rb, 1e-6, 'sekme yüzeyde (R+rb)');
  // enerji korunumu (ters-kare çekim): v² = 2μ(1/(R+rb) − 1/(R+3))
  const vExp = Math.sqrt(2 * vac.phys.mu * (1 / (Rc + rb) - 1 / (Rc + 3)));
  close(b.vn, vExp, 0.01, 'çarpma hızı enerji korunumuna uygun (ters-kare çekim)');
  close(b.vn, 2.831, 0.01, 'Ay çekimi (R≈15 m) ile sayısal: 2.83 m/s');
  close(b.speedAfter / b.speedIn, 0.75, 1e-6, 'restitüsyon e=0.75');
  assert.ok(b.speedIn > 2.8 && b.speedIn < 2.9, 'vakumda geliş hızı: ' + b.speedIn);
  // aynı düşüş ince kubbe havasında (ρ₀=0.6): sürükleme hızı düşürür, süre uzar
  const stA = phys.makeState(n.map((v) => v * (Rc + 3)), [0, 0, 0], [0, 0, 0]);
  const prA = phys.predict(stA, { maxTime: 8, sampleDt: 0.05, stopAfterBounces: 1 });
  const bA = prA.bounces[0];
  assert.ok(bA && bA.speedIn < b.speedIn * 0.995 && bA.speedIn > 2.6, `hava sürüklemesi hızı düşürür: ${bA && bA.speedIn.toFixed(4)} < ${b.speedIn.toFixed(4)}`);
  assert.ok(bA.t > b.t, 'havada daha uzun düşer');
  close(bA.speedAfter / bA.speedIn, 0.75, 1e-6, 'hava sekme oranını değiştirmez (saf normal)');
  // topspin: yatay fırlatılan topun yörüngesi merkeze doğru bükülür (spin yokken daha yüksek kalır)
  const f = court.frame(a, 0), r0 = Rc + 1.2, v = 4.6, w = 260;
  const v0 = [f.eBeta[0] * v, f.eBeta[1] * v, f.eBeta[2] * v]; // β yönünde (yukarı) teğetsel
  const up = f.eBeta; // yüzeye teğet "yukarı" yön (β artışı)
  const spinTop = spinVectorSphere(v0, n, w), spinZero = spinVectorSphere(v0, n, -w);
  assert.ok(Math.hypot(...spinTop) > 100 && Math.abs(Math.hypot(...spinTop) - w) < 1e-6);
  const run = (spin) => { const p = sphereEnv(DEFAULT_PLANET); const s = p.phys.makeState(n.map((q) => q * r0), v0, spin); const pred = p.phys.predict(s, { maxTime: 1.2, sampleDt: 0.02, stopAfterBounces: 1 }); const last = pred.samples[pred.samples.length - 1]; return (last.x * n[0] + last.y * n[1] + last.z * n[2]) - r0; };
  const dTop = run(spinTop), dBack = run(spinZero), dFlat = run([0, 0, 0]);
  assert.ok(dTop < dFlat && dFlat < dBack, `Magnus: topspin alçalmalı, backspin yükselmeli (dTop=${dTop.toFixed(3)}, dFlat=${dFlat.toFixed(3)}, dBack=${dBack.toFixed(3)})`);
  void up;
});

test('küre vuruş çözücü: 5 vuruş (düz, topspin, slice, lob, smaç) ve servis hedefe düşer', () => {
  const { phys, court } = sphereEnv(DEFAULT_PLANET);
  const Rc = court.Rc, rb = phys.radius;
  const fromDir = sphereDir(-58 * DEG, 0), from = fromDir.map((v) => v * (Rc + 1.1 + rb));
  for (const id of SHOT_IDS) {
    const tdir = sphereDir(35 * DEG, 0);
    const r = solveSphereShot(phys, from, tdir, { shotType: id });
    assert.ok(r, `${id} çözülemedi`);
    const errDeg = sphereAngleBetween(r.landingDir, tdir) / DEG;
    assert.ok(errDeg < 0.4, `${id} hedefe uzak: ${errDeg.toFixed(2)}°`);
    assert.equal(r.netHit, false, `${id} file çizgisinde`);
    assert.ok(r.speed > 3 && r.speed < phys.vesc, `${id} hız aralığı: ${r.speed}`);
    assert.ok(r.flightTime > 1.5 && r.flightTime < 20, `${id} uçuş süresi: ${r.flightTime}`);
    close(Math.hypot(...r.landing), Rc + rb, 1e-4, 'iniş yüzeyde');
    if (id !== 'smash') assert.ok(r.clearance > 0.05, `${id} file çiti açıklığı: ${r.clearance}`);
    assert.ok(r.thetaDeg > -25 && r.thetaDeg < 70, `${id} açı: ${r.thetaDeg}`);
  }
  // uzak çapraz köşe (Δ≈114°): düz / topspin / slice çözülür; lob 44° bu menzilde kaçış hızını aşacağı için ~93° hedefte çözülür
  for (const id of ['flat', 'topspin', 'slice']) {
    const tdir = sphereDir(56 * DEG, -22 * DEG);
    const r = solveSphereShot(phys, from, tdir, { shotType: id });
    assert.ok(r, `${id} uzak köşe çözülemedi`);
    assert.ok(sphereAngleBetween(r.landingDir, tdir) / DEG < 0.6, `${id} uzak köşe isabeti`);
    assert.ok(r.clearance > 0.05, `${id} uzak köşe net açıklığı: ${r.clearance}`);
  }
  {
    const tdir = sphereDir(35 * DEG, -20 * DEG);
    const r = solveSphereShot(phys, from, tdir, { shotType: 'lob' });
    assert.ok(r, 'lob (35°,-20°) çözülemedi');
    assert.ok(sphereAngleBetween(r.landingDir, tdir) / DEG < 0.6 && r.clearance > 1, 'lob isabeti ve yüksek net açıklığı');
  }
  // topspin merkeze doğru büker: ω, yüzey normali × hız yönünde
  const rt = solveSphereShot(phys, from, sphereDir(35 * DEG, 0), { shotType: 'topspin' }), rf = solveSphereShot(phys, from, sphereDir(35 * DEG, 0), { shotType: 'flat' });
  const radT = (rt.spin[0] * from[0] + rt.spin[1] * from[1] + rt.spin[2] * from[2]);
  const radF = (rf.spin[0] * from[0] + rf.spin[1] * from[1] + rf.spin[2] * from[2]);
  assert.ok(Math.abs(radF) < 1e-9 && Math.abs(radT) < 1e-9, 'spin vektörü yüzeye teğet (radyal bileşen 0)');
  // lob düz vuruştan çok daha uzun havada kalır
  const lob = solveSphereShot(phys, from, sphereDir(35 * DEG, 0), { shotType: 'lob' });
  assert.ok(lob.flightTime > rf.flightTime * 1.8, `lob daha uzun: ${lob.flightTime.toFixed(2)} vs ${rf.flightTime.toFixed(2)}`);
  // servis: baseline gerisinden rakip servis kutusuna (yükseltilmiş açıyla)
  const srvFrom = court.serveDir(0).map((v) => v * (Rc + 1.45 + rb));
  const sTarget = sphereDir(22 * DEG, 8 * DEG);
  for (const [st, th] of [['flat', 12], ['topspin', 13]]) {
    const rs = solveSphereShot(phys, srvFrom, sTarget, { shotType: st, thetaDeg: th });
    assert.ok(rs, `servis (${st}) çözülemedi`);
    assert.ok(sphereAngleBetween(rs.landingDir, sTarget) / DEG < 0.6, `servis (${st}) isabeti`);
    assert.ok(rs.clearance > 0, 'servis file çitini aşmalı');
  }
});

test('küre motoru: Ay küre kortta AI-AI tek oyunluk maç tamamlanır (fizik, kurallar, telemetri, ısı, kayıt)', () => {
  const s = defaultSettings(); s.match.gamesToWin = 1; s.replay.auto = false;
  const evs = {}; let retoss = 0;
  const eng = createEngine(s, { seed: 20261227, hooks: { onEvent: (e) => { evs[e.type] = (evs[e.type] || 0) + 1; if (e.type === 'retoss') retoss++; } } });
  assert.ok(eng instanceof SphereEngine); assert.equal(eng.court.Rc, 15); assert.equal(eng.court.netHeight, 1.0);
  close(eng.g0, 1.6243, 2e-3); close(eng.phys.mu, eng.g0 * 225, 1e-9);
  assert.equal(eng.ais.length, 2); assert.equal(eng.ais[0].constructor.name, 'RobotAISphere'); assert.ok(eng.ais[0].side === -1 && eng.ais[1].side === 1);
  let guard = 0;
  while (eng.phase !== 'match_over' && guard++ < 4000) {
    eng.update(0.5);
    assert.ok(Number.isFinite(eng.ball.state.pos[0]) && Number.isFinite(eng.ball.state.pos[1]) && Number.isFinite(eng.ball.state.pos[2]), 'top konumu NaN olmamalı');
  }
  assert.equal(eng.phase, 'match_over', 'maç 2000 sim saniyesi içinde bitmeli');
  assert.ok(eng.time < 1500, 'tamamlama süresi makul: ' + eng.time);
  const m = eng.match;
  assert.ok(m.winner === 0 || m.winner === 1); assert.equal(m.games[m.winner], 1); assert.equal(m.games[1 - m.winner], 0);
  assert.ok(m.history.length >= 4, 'bir oyun için en az 4 sayı');
  assert.ok(m.history.every((p) => ['out', 'net', 'ownSide', 'fault', 'doubleBounce', 'returnedBounce', 'leftArenaOut', 'leftArenaAfter'].includes(p.reason)));
  assert.ok(m.stats.totalHits > 20 && m.stats.maxRallyHits >= 2);
  assert.ok(m.stats.fastestShot.kmh > 10 && m.stats.fastestShot.kmh < 40, 'küre hızları makul: ' + m.stats.fastestShot.kmh);
  assert.ok(evs.hit > 20 && evs.bounce > 5 && evs.point === m.history.length && evs.match === 1, JSON.stringify(evs));
  assert.ok(evs.serve_ready >= m.history.length, 'her sayı servis hazırlığıyla başlar');
  // ısı haritası + sekme işaretleri + iz (yüzey açılımı & 3B konum)
  assert.ok(eng.heat.total >= 5, 'ısı verisi toplanmalı: ' + eng.heat.total);
  assert.ok(eng.allBounces.length >= 5);
  let inHeat = 0;
  for (const b of eng.allBounces) {
    assert.ok(Array.isArray(b.pos) && b.pos.length === 3 && Array.isArray(b.dir) && b.dir.length === 3, 'sekme 3B konum + yön taşır');
    close(Math.hypot(...b.pos), eng.court.Rc + eng.phys.radius, 0.05, 'sekme yüzeyde');
    const ang = sphereAngles(b.dir);
    close(b.x, eng.court.Rc * ang.alpha, 1e-9); close(b.z, eng.court.Rc * ang.beta, 1e-9);
    assert.ok(Math.hypot(...b.pos) > 0);
    if (b.x > eng.heat.x0 && b.x < eng.heat.x1 && b.z > eng.heat.z0 && b.z < eng.heat.z1) inHeat++;
  }
  assert.equal(inHeat, eng.allBounces.length, 'tüm gezegen haritası: her sekme harita sınırları içindedir');
  assert.equal(eng.heat.total, eng.allBounces.length, 'ısı haritası tüm sekmeleri sayar');
  assert.ok(Math.abs(eng.heat.z1 - 15 * Math.PI) < 1e-9 && Math.abs(eng.heat.x1 - 15 * Math.PI / 2) < 1e-9, 'ısı ızgarası tüm gezegeni kaplar');
  const p0 = eng.pointLog[0];
  assert.ok(p0.traj.length > 10 && p0.traj.every((t) => Array.isArray(t.pos) && t.pos.length === 3 && Number.isFinite(t.x) && Number.isFinite(t.z)));
  assert.ok(p0.replay && p0.replay.frames.length > 15);
  const fr = p0.replay.frames[Math.floor(p0.replay.frames.length / 2)];
  assert.equal(fr.ball.length, 3); assert.equal(fr.p0.length, 3); assert.equal(fr.p1.length, 3);
  assert.ok(fr.p0.every(Number.isFinite) && fr.p1.every(Number.isFinite));
  // telemetri: mini-gezegen merkezli osculating elemanlar
  const t = eng.telemetry();
  assert.equal(t.sphere, true); assert.equal(t.planetRadius, 15); close(t.mu, eng.phys.mu, 1e-9);
  assert.ok(t.els && ['elliptic', 'circular', 'hyperbolic', 'parabolic', 'radial'].includes(t.els.conic));
  assert.ok(Number.isFinite(t.els.e) && t.els.e >= 0 && t.els.rp !== undefined);
  assert.ok(Number.isFinite(t.altitude) && Number.isFinite(t.speed) && Math.abs(t.vertical) <= t.speed + 1e-9);
  assert.ok(t.rpBelowSurface === (t.els.rp !== null && t.els.rp < 15 + eng.phys.radius));
  // AI vuruş çeşitliliği
  const sc = eng.ais[0].shotCounts, sc2 = eng.ais[1].shotCounts;
  const total = Object.values(sc).reduce((a, b) => a + b, 0) + Object.values(sc2).reduce((a, b) => a + b, 0);
  assert.ok(total >= m.stats.totalHits - m.history.length);
  assert.ok(sc.flat + sc.topspin + sc.slice + sc2.flat + sc2.topspin + sc2.slice > 10, 'düz/topspin/slice kullanılmalı');
  assert.ok(retoss <= 6, 'gereksiz atış tekrarı olmamalı: ' + retoss);
});

test('küre ayarları: Dünya çekimi ve özel R/file motoru değiştirir; antrenman küre oturumu', () => {
  // Dünya çekimi + özel küre: R=12 m, file 1.2 m, atmosfersiz
  const s = defaultSettings();
  s.planet = { preset: 'earth' }; s.court.sphereRadius = 12; s.court.sphereNetHeight = 1.2; s.court.surface = 'clay'; s.court.restitution = 0.6;
  const eng = createEngine(s, { seed: 3 });
  close(eng.g0, 9.7803, 0.01, 'Dünya etkin çekimi küreye uygulanır'); close(eng.phys.mu, eng.g0 * 144, 1e-6);
  close(eng.phys.vc, Math.sqrt(eng.g0 * 12), 1e-9); assert.ok(eng.phys.vc > 10.5, 'Dünya çekiminde yörünge hızı yüksek');
  assert.equal(eng.court.Rc, 12); assert.equal(eng.court.netHeight, 1.2); close(eng.court.halfLength, 12 * Math.PI / 2, 1e-9); close(eng.court.serviceLine, 12 * 33.4 * DEG, 1e-9);
  close(eng.surface.e, 0.6, 1e-12); assert.equal(eng.surface.id, 'clay');
  assert.equal(eng.phys.atmoOn, true); close(eng.phys.rho0, 1.225, 1e-12, 'Dünya preseti 1 atm hava getirir');
  const vacS = defaultSettings(); vacS.planet = { preset: 'moon' }; const vacE = createEngine(vacS, { seed: 3 });
  assert.equal(vacE.phys.atmoOn, false, 'atmosfersiz Ay presetinde vakum');
  eng.update(3);
  const t = eng.telemetry(); assert.equal(t.planetRadius, 12); close(t.mu, eng.g0 * 144, 1e-6);
  // daha güçlü çekimde top daha çabuk düşer: aynı yükseklikten bırakılan topun ilk sekmesi daha erken
  const c12 = sphereCourt({ radius: 12, netHeight: 1.2 }), n = sphereDir(-20 * DEG, 0);
  const pE = new SpherePhysics({ planet: eng.planet, court: c12, surface: eng.surface, magnus: true });
  const prE = pE.predict(pE.makeState(n.map((v) => v * (12 + 3)), [0, 0, 0], [0, 0, 0]), { maxTime: 6, stopAfterBounces: 1 });
  const envM = sphereEnv({ preset: 'moon' }, { radius: 12, netHeight: 1.2 });
  const prM = envM.phys.predict(envM.phys.makeState(n.map((v) => v * (12 + 3)), [0, 0, 0], [0, 0, 0]), { maxTime: 6, stopAfterBounces: 1 });
  assert.ok(prE.bounces[0].t < prM.bounces[0].t * 0.6, `Dünya'da düşüş daha hızlı: ${prE.bounces[0].t.toFixed(2)} vs ${prM.bounces[0].t.toFixed(2)}`);
  // antrenman fabrikası: küre → SphereTrainingSession
  const tr = normalizeTraining({});
  const ses = createTraining(defaultSettings(), tr, { seed: 4242, hooks: { onEvent: () => {} } });
  assert.ok(ses instanceof SphereTrainingSession); assert.equal(ses.targets.length, 6);
  assert.ok(ses.targets.every((tg) => Math.abs(tg.alpha) < 90 * DEG && Math.abs(tg.alpha) > 10 * DEG && Math.abs(tg.beta) <= Math.PI && tg.dir.length === 3 && tg.r > 1));
  assert.ok(ses.targets.filter((t) => t.side === 1).every((t) => t.alpha > 0 && t.dir[0] > 0) && ses.targets.filter((t) => t.side === 0).every((t) => t.alpha < 0 && t.dir[0] < 0), 'hedefler rakip yarımkürelerde');
  assert.equal(ses.targets.filter((t) => t.side === 0).length, 3); assert.equal(ses.targets.filter((t) => t.side === 1).length, 3);
  const sum = ses.fastTrain(24);
  assert.equal(sum.shots, 24); assert.equal(tr.p1.shots + tr.p2.shots, 24); assert.equal(tr.p1.shots, 12);
  assert.ok(sum.hits >= 12 && sum.hits <= 23, 'küre antrenmanı isabetli ama kusursuz değil: ' + sum.hits);
  assert.ok(sum.xp > 0 && tr.p1.xp + tr.p2.xp === sum.xp); assert.ok(tr.p1.level >= 1 || tr.p2.level >= 1);
  const ts = trainingSummary(tr); assert.ok(ts.p1.acc > 30 && ts.p1.acc < 100);
  // canlı küre antrenmanı: 4 atış izlenir, yüzeyde sekme işaretleri üretilir
  const tr2 = normalizeTraining({});
  const ses2 = createTraining(defaultSettings(), tr2, { seed: 5, hooks: { onEvent: () => {} } });
  ses2.reset(4);
  let tt = 0, marks = 0;
  while (ses2.phase !== 'done' && tt < 120) { ses2.update(1 / 30); tt += 1 / 30; }
  assert.equal(ses2.phase, 'done', 'canlı küre oturumu bitmeli');
  assert.equal(ses2.results.length, 4);
  for (const r of ses2.results) {
    assert.ok(Array.isArray(r.landingPos) && r.landingPos.length === 3 && Array.isArray(r.landingDir));
    close(Math.hypot(...r.landingPos), 15 + 0.0335, 1e-3, 'canlı atış yüzeyde durur');
    const ang = sphereAngles(r.landingDir); close(r.landing[0], 15 * ang.alpha, 1e-9); close(r.landing[1], 15 * ang.beta, 1e-9);
    assert.ok(Number.isFinite(r.dist) && Number.isFinite(r.xpGain));
    if (r.hit) marks++;
  }
  assert.equal(ses2.results.length, 4);
  void marks;
});


test('1. şahıs (insan) modu: SphereEngine(human:0) ORBIT-1 için AI çalıştırmaz; insan kancası servis atar, AI karşılık verir', () => {
  const s = defaultSettings(); s.match.gamesToWin = 1; s.replay.auto = false;
  let humanHits = 0, serveHits = 0, aiHits = 0, tossDone = false, aimT = 0;
  const eng = new SphereEngine(s, {
    human: 0, names: ['SEN', 'ORBIT-2'],
    hooks: {
      onEvent: (e) => {
        if (e.type === 'hit') { if (e.player === 0) { humanHits++; if (e.serve) serveHits++; } else aiHits++; }
      },
      humanTick: (engine, h) => {
        aimT -= h;
        const ai = engine.ais[0];
        if (engine.phase === 'setup') { tossDone = false; return; } // her sayıda yeniden servis atılır
        if (engine.phase === 'serve' && engine.match.server === 0) {
          if (!engine.serve.tossed) { if (!tossDone) { engine._toss(); tossDone = true; } return; }
          const st = engine.ball.state, r = Math.hypot(st.pos[0], st.pos[1], st.pos[2]), up = st.pos.map((v) => v / r);
          const radialV = st.vel[0] * up[0] + st.vel[1] * up[1] + st.vel[2] * up[2];
          if (!engine.serve.hit && radialV < 0 && ai.inReach(st.pos)) engine.doHit(0, { shotType: 'topspin', targetDir: sphereDir(22 * DEG, 0), thetaDeg: 13 }, { serve: true });
        } else if (engine.phase === 'rally') {
          // senaryolu "insan": top kendi yarımküresinde ve vurulabilirken topa doğru koşar, erişince sabit bir noktaya vurur
          const bp = engine.ball.state.pos;
          if (engine.ball.active && bp[0] < 0 && engine.match.canHit(0)) {
            if (!ai.inReach(bp)) ai._moveToDir(engine, bp, h);
            else if (aimT <= 0) { aimT = 0.25; engine.doHit(0, { shotType: 'flat', targetDir: sphereDir(25 * DEG, 30 * DEG) }); }
          }
        }
      },
    },
  });
  assert.equal(eng.humanIdx, 0); assert.equal(eng.ais[0].isHuman, true); assert.equal(eng.ais[1].isHuman, undefined);
  assert.deepEqual(eng.match.names, ['SEN', 'ORBIT-2']);
  // kurulum: AI insan oyuncuyu yürütmez (kanca hareket ettirmedikçe insan yerinde kalır)
  const p0 = [...eng.ais[0].pos3];
  eng.update(0.25);
  assert.ok(Math.hypot(eng.ais[0].pos3[0] - p0[0], eng.ais[0].pos3[1] - p0[1], eng.ais[0].pos3[2] - p0[2]) < 1e-9, 'AI insan oyuncuyu hareket ettirmemeli');
  let g = 0; while (g++ < 4200 && humanHits < 2) eng.update(1 / 60);
  assert.ok(serveHits >= 1, 'insan servisi atılmalı (otomatik AI servisi yok; yalnız insan kancası atar)');
  assert.ok(humanHits >= 2, 'insan rallide de vurmalı: ' + humanHits);
  assert.ok(aiHits >= 1, 'rakip AI karşılık vermeli: ' + aiHits);
  assert.equal(eng.ais[0].counters.plans, 0, 'insan oyuncu için AI planı üretilmez');
  assert.ok(eng.ais[1].counters.plans >= 1, 'rakip AI normal oynar');
  assert.ok(eng.hitSerial >= 3);
  for (const v of eng.ball.state.pos) assert.ok(Number.isFinite(v), 'top konumu NaN değil');
  // AI vs AI modunda insan kancası yoktur: humanIdx null, iki taraf da AI
  const engAI = new SphereEngine(s, { seed: 5 }); assert.equal(engAI.humanIdx, null); assert.equal(engAI.ais[0].isHuman, undefined);
});
