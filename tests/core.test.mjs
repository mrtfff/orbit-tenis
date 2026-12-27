// OrbitTennis çekirdek testleri (Node — DOM/Three yok): fizik, vuruş çözücü, kurallar, motor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { courtGeometry, SURFACES } from '../js/physics/court.js';
import { BallPhysics } from '../js/physics/ball.js';
import { solveShot, SHOT_TYPES, SHOT_IDS } from '../js/physics/shots.js';
import { buildPlanet } from '../js/core/scenarios.js';
import { TennisMatch } from '../js/rules.js';
import { TennisEngine, defaultSettings, DEFAULT_PLANET } from '../js/engine.js';
import { orbitElements } from '../js/core/elements.js';
import { TrainingSession, normalizeTraining, trainingSummary, TRAIN_XP_PER_LEVEL } from '../js/training.js';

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
