// OrbitTennis — uygulama denetleyicisi: menü, ayarlar, maç oynatma, tekrar, rapor, antrenman, dil, ses.
import { Scene3D } from './view/scene3d.js';
import { AudioFX } from './view/audio.js';
import { drawHeatCanvas, buildTechnicalSvg, buildTechnicalDxf, downloadText, downloadBlob, svgToPngBlob } from './view/drawing2d.js';
import { createEngine, defaultSettings, DEFAULT_PLANET } from './engine.js';
import { createTraining, normalizeTraining, trainingSummary, TRAIN_MAX_LEVEL, TRAIN_XP_PER_LEVEL } from './training.js';
import { PRESETS } from './core/presets-data.js';
import { buildPlanetDesc } from './world.js';
import { Planet } from './core/planet.js';
import { courtGeometry, SURFACES } from './physics/court.js';
import { sphereCourt } from './physics/sphere_court.js';
import { HumanController, HUMAN_SHOTS } from './human.js';
import { t, setLang, getLang, applyI18nDom, SHOT_KEY, REASON_KEY, CONIC_KEY, CAMERA_KEY, planetPresetName } from './i18n.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const deep = (o) => JSON.parse(JSON.stringify(o));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const SETTINGS_KEY = 'orbittennis.settings.v1', TRAIN_KEY = 'orbittennis.training.v1';
const NAMES = ['ORBIT-1', 'ORBIT-2'];
const PRESET_ORDER = ['moon', 'earth', 'mars', 'mercury', 'venus', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'ceres', 'vesta', 'titan', 'ganymede', 'europa', 'enceladus', 'mimas',
  'gezengenek_1m_kaya', 'gezengenek_10m_kaya', 'gezengenek_1km_kaya', 'gezengenek_10km_demir', 'gezengenek_100km_buhar_placeholder'];
const SMALL_KEYS = ['gezengenek_1m_kaya', 'gezengenek_10m_kaya', 'gezengenek_1km_kaya', 'gezengenek_10km_demir', 'gezengenek_100km_buz', 'gezengenek_1000km_kaya'];
const PLANET_KEYS = PRESET_ORDER.filter((k) => PRESETS[k] && k !== 'gezengenek_100km_buhar_placeholder').concat(SMALL_KEYS.filter((k) => PRESETS[k] && !PRESET_ORDER.includes(k)));
const REASON_ORDER = ['out', 'net', 'ownSide', 'fault', 'doubleBounce', 'returnedBounce', 'leftArenaOut', 'leftArenaAfter'];
const REPLAY_SPEED = 0.6, REPLAY_SPAN_SIM = 2.8;
const CAMERA_ORDER = ['orbit', 'broadcast', 'follow', 'top', 'auto'];
const HUMAN_CAMERA = 'fps';

// ---------------------------------------------------------------------------
// Yardımcı biçimlendirme
// ---------------------------------------------------------------------------
function fmtNum(x, sig = 4) {
  if (x === null || x === undefined || Number.isNaN(x)) return '—';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e5 || a < 1e-3)) return x.toExponential(Math.max(1, sig - 1)).replace('e+', 'e');
  return String(Number(x.toPrecision(sig)));
}
function fmtTimeShort(s) {
  if (s === null || s === undefined || !Number.isFinite(s)) return '—';
  const a = Math.abs(s);
  if (a < 90) return `${fmtNum(s, 4)} s`;
  if (a < 5400) return `${fmtNum(s / 60, 4)} dk`;
  if (a < 172800) return `${fmtNum(s / 3600, 4)} sa`;
  return `${fmtNum(s / 86400, 4)} gün`;
}
function fmtDur(s) { const m = Math.floor(s / 60), ss = Math.round(s % 60); return t('durFmt', { m, s: ss }); }
function fmtAlt(m) { return `${fmtNum(m, 4)} m`; }
const skinKey = (k) => k;

// ---------------------------------------------------------------------------
// Kort şekli yardımcıları: 'sphere' (küre-gezegen) / 'flat' (düz kort)
// ---------------------------------------------------------------------------
const isSphereCourt = (c) => !!c && c.shape !== 'flat';
const dirOf = (p) => { const n = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / n, p[1] / n, p[2] / n]; };
function courtFromSettings(c = {}) {
  if (isSphereCourt(c)) return sphereCourt({ radius: c.sphereRadius ?? 15, netHeight: c.sphereNetHeight ?? 1.0 });
  return courtGeometry(c.scale ?? 2, { netHeight: c.netHeight ?? 0.914 });
}
function surfaceFromSettings(c = {}) {
  const baseS = SURFACES[c.surface] || SURFACES.hard;
  return { ...baseS, e: c.restitution ?? baseS.e, mu: c.friction ?? baseS.mu };
}
function courtSummary(c) {
  if (isSphereCourt(c)) return t('courtSphereFmt', { R: fmtNum(c.Rc, 4), h: fmtNum(c.netHeight, 3) });
  return t('courtFmt', { scale: fmtNum(c.scale, 3), l: fmtNum(c.halfLength * 2, 4), w: fmtNum(c.halfSingles * 2, 4) });
}

// ---------------------------------------------------------------------------
// Kalıcı durum
// ---------------------------------------------------------------------------
function loadSettings() {
  const d = defaultSettings();
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        ...d, ...raw, planet: raw.planet || d.planet,
        court: { ...d.court, ...(raw.court || {}) }, ball: { ...d.ball, ...(raw.ball || {}) },
        ai: { ...d.ai, ...(raw.ai || {}) }, match: { ...d.match, ...(raw.match || {}) },
        replay: { ...d.replay, ...(raw.replay || {}) }, ui: { ...d.ui, ...(raw.ui || {}) }, training: d.training,
      };
    }
  } catch (e) { /* bozuk kayıt → varsayılan */ }
  return d;
}
function loadTraining() {
  try { return normalizeTraining(JSON.parse(localStorage.getItem(TRAIN_KEY) || 'null') || {}); } catch (e) { return normalizeTraining({}); }
}
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...state.settings, training: undefined })); } catch (e) { /* yut */ } }
function saveTraining() { try { localStorage.setItem(TRAIN_KEY, JSON.stringify(state.training)); } catch (e) { /* yut */ } }

const state = {
  settings: loadSettings(), training: loadTraining(),
  screen: 'menu', engine: null, lastEngine: null, preview: null, scene: null, audio: new AudioFX(),
  trainingSession: null, train: { active: null, traj: [], marks: [], swing: [0, 0], msgT: 0 },
  paused: false, cameraMode: 'orbit', ui: { prediction: true, trails: true, heatmap: false },
  replay: null, replayShown: 0, report: null, draft: null, lang: 'tr',
  hudAcc: 0, predKey: '', toastTimer: null, bannerTimer: null, lastTs: 0, trainAcc: 0, truthy: true,
  human: new HumanController(), humanMatch: false, humanLocked: false,
};
function cameraOrder() { return state.humanMatch ? [HUMAN_CAMERA, ...CAMERA_ORDER] : CAMERA_ORDER; }
window.__tennis = state;

function applyUiFromSettings() {
  const ui = state.settings.ui || {};
  state.lang = ui.lang === 'en' ? 'en' : 'tr';
  state.cameraMode = CAMERA_ORDER.includes(ui.camera) ? ui.camera : 'orbit';
  state.ui = { prediction: ui.prediction !== false, trails: ui.trails !== false, heatmap: !!ui.heatmap };
  setLang(state.lang);
}
function engineSettings() {
  const s = deep(state.settings);
  s.training = { p1: { level: state.training.p1.level }, p2: { level: state.training.p2.level } };
  return s;
}

// ---------------------------------------------------------------------------
// Toast & bildirim bayrağı
// ---------------------------------------------------------------------------
function showToast(msg, ms = 2200) {
  let el = $('toast'); if (!el) return;
  el.textContent = msg; el.hidden = false; el.style.opacity = '1';
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { el.style.opacity = '0'; setTimeout(() => { el.hidden = true; }, 300); }, ms);
}
function bannerShow(main, sub = '', cls = '', ms = 2200) {
  const b = $('banner'); if (!b) return;
  b.className = 'banner ' + cls;
  $('bannerMain').textContent = main; $('bannerSub').textContent = sub || '';
  $('bannerSub').style.display = sub ? '' : 'none';
  b.classList.remove('hidden');
  clearTimeout(state.bannerTimer);
  if (ms > 0) state.bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
}
function bannerHide() { $('banner').classList.add('hidden'); clearTimeout(state.bannerTimer); }

// ---------------------------------------------------------------------------
// Kamera seçicileri, dil, ses
// ---------------------------------------------------------------------------
function fillCameraSelects() {
  const order = cameraOrder(); // insan modunda 'fps' de seçilebilir (varsayılan)
  for (const id of ['selCamera', 'setCamera']) {
    const sel = $(id); if (!sel) continue;
    const list = id === 'setCamera' ? CAMERA_ORDER : order;
    sel.innerHTML = list.map((k) => `<option value="${k}">${esc(t(CAMERA_KEY[k]))}</option>`).join('');
    if (id === 'selCamera') sel.value = state.cameraMode;
    else sel.value = (state.draft && state.draft.ui && state.draft.ui.camera) || state.settings.ui.camera || 'orbit';
  }
}
function refreshLanguage() {
  setLang(state.lang);
  applyI18nDom();
  document.title = 'OrbitTennis — ' + t('tagline');
  $('rulesBody').innerHTML = t('rulesHtml');
  fillCameraSelects();
  fillShotChips();
  updateHumanHud();
  $('btnLang').textContent = state.lang === 'tr' ? 'TR | EN' : 'TR | EN';
  updateTopInfo(); updateMenuSetup();
  if (state.screen === 'settings' && state.draft) fillSettingsForm(state.draft, { keepDraft: true });
  if (state.screen === 'training') updateTrainPanel();
  if (state.screen === 'report' && state.report?.engine) buildReport(state.report.engine);
  updateSoundButton();
}
function updateSoundButton() {
  const on = !!state.settings.ui.sound;
  $('btnSoundTop').textContent = on ? '🔊' : '🔇';
  $('btnSoundTop').title = t(on ? 'soundOn' : 'soundOff');
  if ($('btnSoundTop')) $('btnSoundTop').classList.toggle('off', !on);
}
function toggleSound() { state.settings.ui.sound = !state.settings.ui.sound; state.audio.setEnabled(state.settings.ui.sound); saveSettings(); updateSoundButton(); if (state.audio.ensure()) state.audio.toss(); }
function toggleLang() { state.lang = state.lang === 'tr' ? 'en' : 'tr'; state.settings.ui.lang = state.lang; saveSettings(); refreshLanguage(); }

// ---------------------------------------------------------------------------
// Önizleme dünyası + üst bilgi + menü kurulum kartı
// ---------------------------------------------------------------------------
function buildPreviewWorld() {
  try {
    const s = state.settings;
    const planet = buildPlanetDesc(s.planet);
    const court = courtFromSettings(s.court);
    const surface = surfaceFromSettings(s.court);
    state.preview = { planet, court, surface };
    const sc = state.scene; if (!sc) return;
    sc.setWorld(planet, court, surface);
    sc.setCameraMode('auto');
    sc.updateFrame({ ball: null, robots: sc.idleRobots(), traj: [], bounceMarks: [], pred: null, showTrails: false, showPrediction: false });
    sc.setHeatVisible(false);
    sc.setTargetsVisible(false);
  } catch (e) {
    console.error(e);
    showBannerError(e);
  }
}
function showBannerError(e) { const b = $('offline-banner'); if (b) { b.textContent = String(e.message || e); b.classList.remove('hidden'); setTimeout(() => b.classList.add('hidden'), 5000); } }
function summaryBits() {
  const p = state.preview || {}; const s = state.settings;
  if (!p.planet) return null;
  const planet = p.planet, court = p.court;
  const g = planet.surfaceGravityEffective(0);
  const atmo = planet.atmosphere.enabled ? t('atmoOnFmt', { rho: fmtNum(planet.atmosphere.rho0, 3) }) : t('atmoOff');
  const diffKey = { easy: 'aiEasy', normal: 'aiNormal', hard: 'aiHard' }[s.ai.difficulty] || 'aiNormal';
  return { planet, court, g, atmo, diff: t(diffKey), tr: { p1: state.training.p1.level, p2: state.training.p2.level } };
}
function updateTopInfo() {
  const b = summaryBits(); const el = $('topInfo'); if (!el) return;
  if (!b) { el.textContent = '—'; return; }
  const sc = state.settings.court;
  const courtTxt = isSphereCourt(sc)
    ? t('courtSphereShort', { R: fmtNum(b.court.Rc, 4), h: fmtNum(b.court.netHeight, 3) })
    : `${fmtNum(b.court.halfLength * 2, 4)}×${fmtNum(b.court.halfSingles * 2, 4)} m (×${fmtNum(sc.scale, 3)})`;
  el.textContent = `${planetDisplayName(state.settings.planet)} · g_eff=${fmtNum(b.g, 4)} m/s² · ${b.atmo} · ${courtTxt} · AI ${b.diff} · ${t('gamesFmt', { n: state.settings.match.gamesToWin })}`;
}
function planetDisplayName(desc) {
  if (desc && desc.preset) return planetPresetName(desc.preset, PRESETS[desc.preset]?.name || desc.preset);
  return (desc && desc.name) || t('planetCustomName');
}
function updateMenuSetup() {
  const el = $('menuSetup'); const b = summaryBits(); if (!el || !b) return;
  const s = state.settings; const surfName = { hard: 'surHard', regolith: 'surRegolith', clay: 'surClay', grass: 'surGrass', energy: 'surEnergy' }[s.court.surface] || 'surHard';
  const items = [
    [t('setupPlanet'), `${planetDisplayName(s.planet)} · ${t('setupGravity')}: ${fmtNum(b.g, 4)} m/s²`],
    [t('setupAtmo'), b.atmo],
    [t('setupCourt'), courtSummary(b.court) + ' · ' + t(surfName).split(' (')[0]],
    [t('setupAI'), `${b.diff} · ${t('setupTraining')}: ORBIT-1 ${t('levelFmt', { n: b.tr.p1 })}, ORBIT-2 ${t('levelFmt', { n: b.tr.p2 })}`],
    [t('setupMatch'), t('gamesFmt', { n: s.match.gamesToWin }) + ' · ' + (s.replay.auto ? t('autoReplay') : '—')],
    [t('setupTitle'), t('hudTelemetry') + ' + ' + t('hudOrbit')],
  ];
  el.innerHTML = items.map(([k, v]) => `<div class="setup-item"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('');
}

// ---------------------------------------------------------------------------
// Ekran geçişleri
// ---------------------------------------------------------------------------
const SCREENS = ['screen-menu', 'screen-settings', 'screen-rules', 'screen-report'];
function hideScreens() { for (const id of SCREENS) $(id).classList.add('hidden'); $('hud').classList.add('hidden'); $('hud-training').classList.add('hidden'); $('trainPanel').classList.add('hidden'); }
function gotoMenu() {
  if (state.replay) state.replay.active = false;
  state.human.end(); state.humanMatch = false;
  $('hud').classList.remove('human-mode'); $('selSpeed').disabled = false;
  state.screen = 'menu'; state.replay = null; hideScreens();
  $('screen-menu').classList.remove('hidden');
  $('replayBadge').classList.add('hidden'); bannerHide();
  buildPreviewWorld(); updateTopInfo(); updateMenuSetup();
  state.scene.setCameraMode('auto');
}
function openSettings() {
  state.screen = 'settings'; hideScreens(); $('screen-settings').classList.remove('hidden');
  fillSettingsForm(deep(state.settings));
  state.scene.setCameraMode('auto');
}
function openRules() { state.screen = 'rules'; hideScreens(); $('rulesBody').innerHTML = t('rulesHtml'); $('screen-rules').classList.remove('hidden'); state.scene.setCameraMode('auto'); }

// ---------------------------------------------------------------------------
// AYARLAR formu
// ---------------------------------------------------------------------------
function readParamFromForm(k) {
  if (k === 'R') return Number($('setR').value) * 1000;
  if (k === 'M') return Number($('setM').value);
  if (k === 'g') return Number($('setG').value);
  if (k === 'rho') return Number($('setRho').value);
  return NaN;
}
function writePlanetFields(planet) {
  $('setR').value = fmtNum(planet.radius / 1000, 9); $('setM').value = fmtNum(planet.mass, 10);
  $('setG').value = fmtNum(planet.g, 9); $('setRho').value = fmtNum(planet.density, 9);
  const mode = { static: 'static', rotating_sphere: 'rotating', rotating_oblate: 'rotating_oblate', oblate_static: 'oblate_static' }[planet.rotationMode] || 'static';
  $('setRotMode').value = mode;
  const perH = Number.isFinite(planet.rotationPeriod) ? planet.rotationPeriod / 3600 : '';
  $('setRotPeriod').value = perH === '' ? '' : fmtNum(perH, 8);
  $('setRetro').checked = planet.omega < 0;
  $('setFlattening').value = planet.isOblate ? fmtNum(planet.flattening, 8) : '';
  $('setJ2').value = planet.isOblate ? fmtNum(planet.j2Value, 8) : '';
  const atm = planet.atmosphere;
  $('setAtmo').checked = !!atm.enabled; $('setRho0').value = fmtNum(atm.rho0, 6); $('setH').value = fmtNum(atm.scale_height / 1000, 6); $('setTop').value = fmtNum(atm.top_altitude / 1000, 6);
  applyPlanetLocks();
}
function applyPlanetLocks() {
  const a = $('setParamA').value, b = $('setParamB').value;
  const map = { R: 'setR', M: 'setM', g: 'setG', rho: 'setRho' };
  for (const k of ['R', 'M', 'g', 'rho']) { const el = $(map[k]); const indep = (k === a || k === b); el.readOnly = !indep; el.title = indep ? '' : '—'; }
  const mode = $('setRotMode').value;
  const rotating = mode === 'rotating' || mode === 'rotating_oblate';
  const oblate = mode === 'rotating_oblate' || mode === 'oblate_static';
  $('setRotPeriod').disabled = !rotating; $('setRetro').disabled = !rotating;
  $('setFlattening').disabled = !oblate; $('setJ2').disabled = !oblate;
  const atmo = $('setAtmo').checked;
  for (const id of ['setRho0', 'setH', 'setTop']) $(id).disabled = !atmo;
}
function updateEnvReadout() {
  const el = $('setEnvReadout'); if (!el) return;
  try {
    const planet = buildPlanetDesc(planetFormDescriptor());
    const g = planet.surfaceGravityEffective(0);
    const atmo = planet.atmosphere.enabled;
    const rho = atmo ? planet.atmosphere.rho0 : 0;
    const vesc = planet.escapeSpeedSurface(0);
    el.innerHTML = `${esc(t('envReadoutG'))}: <b>${fmtNum(g, 5)} m/s²</b> · ρ = <b>${fmtNum(rho, 4)} kg/m³</b><br>${esc(t('envReadoutVs'))}: <b>${fmtNum(vesc / 1000, 5)} km/s</b> · ${esc(t('envReadoutMagnus'))}: <b>${esc(atmo ? t('envActive') : t('envInactive'))}</b><br>${esc(t('setupPlanet'))}: ${esc(planet.name)} · ${esc(planet.rotationMode)}`;
  } catch (e) { el.textContent = '⚠ ' + e.message; }
}
function planetFormDescriptor() {
  const mode = $('setRotMode').value;
  const a = $('setParamA').value, b = $('setParamB').value;
  const keys = { R: 'R_m', M: 'M_kg', g: 'g_m_s2', rho: 'rho_kg_m3' };
  const desc = {
    name: (state.draft && state.draft.presetName) || t('planetCustomName'), rotation_mode: mode,
    atmosphere: { enabled: $('setAtmo').checked, rho0: Number($('setRho0').value) || 0, scale_height: (Number($('setH').value) || 8.5) * 1000, top_altitude: (Number($('setTop').value) || 100) * 1000, reference: '' },
  };
  desc[keys[a]] = readParamFromForm(a); desc[keys[b]] = readParamFromForm(b);
  desc.retrograde = $('setRetro').checked;
  if (mode === 'rotating' || mode === 'rotating_oblate') desc.rotation_period_h = Math.abs(Number($('setRotPeriod').value)) || 23.9345;
  if (mode === 'rotating_oblate' || mode === 'oblate_static') {
    desc.flattening = Number($('setFlattening').value) || 0.0033528;
    const j2v = $('setJ2').value.trim(); desc.j2 = j2v === '' ? null : Number(j2v);
  }
  return desc;
}
function refreshFromDraftPlanet({ keepAtmoFields = false } = {}) {
  try {
    const planet = buildPlanetDesc(state.draft.planet);
    if (keepAtmoFields) { // sadece kilitler & özet; atmosfer alanlarını kullanıcı yazıyor olabilir
      applyPlanetLocks();
    } else {
      writePlanetFields(planet);
    }
    updateEnvReadout(); updateCourtReadout();
  } catch (e) { $('setEnvReadout').textContent = '⚠ ' + e.message; }
}
function fillSettingsForm(s, { keepDraft = false } = {}) {
  const d = deep(s);
  state.draft = { ...d, isPreset: !!(d.planet && d.planet.preset), presetKey: d.planet?.preset || null, presetName: d.planet?.preset ? (PRESETS[d.planet.preset]?.name || d.planet.preset) : (d.planet?.name || t('planetCustomName')), ui: d.ui || {}, planet: deep(d.planet) };
  const draft = state.draft;
  // gezegen preseti seçenekleri
  const sel = $('setPlanetPreset');
  if (!sel.dataset.filled) {
    let html = '<optgroup label="Güneş Sistemi">';
    for (const k of PLANET_KEYS.slice(0, 17)) html += `<option value="${k}">${esc(PRESETS[k].name)}</option>`;
    html += '</optgroup><optgroup label="Küçük gezegenler">';
    for (const k of SMALL_KEYS) html += `<option value="${k}">${esc(PRESETS[k].name)}</option>`;
    html += '</optgroup><option value="__custom__">—</option>';
    sel.innerHTML = html; sel.dataset.filled = '1';
  }
  sel.value = draft.isPreset ? draft.presetKey : '__custom__';
  // parametre çifti: mevcut seçim geçerliyse koru
  if ($('setParamA').value === $('setParamB').value) $('setParamB').value = 'M';
  // kort
  $('setCourtShape').value = isSphereCourt(d.court) ? 'sphere' : 'flat';
  $('setSphereRadius').value = fmtNum(d.court.sphereRadius ?? 15, 4);
  $('setSphereNetHeight').value = fmtNum(d.court.sphereNetHeight ?? 1.0, 4);
  $('setScale').value = fmtNum(d.court.scale, 4);
  $('setNetHeight').value = fmtNum(d.court.netHeight, 4);
  syncCourtShapeFields($('setCourtShape').value);
  $('setSurface').value = d.court.surface || 'hard';
  $('setRestitution').value = d.court.restitution === null || d.court.restitution === undefined ? '' : d.court.restitution;
  $('setFriction').value = d.court.friction === null || d.court.friction === undefined ? '' : d.court.friction;
  syncCourtPresetFromScale();
  // top
  $('setBallMass').value = d.ball.mass; $('setBallRadius').value = d.ball.radius; $('setBallCd').value = d.ball.drag_coefficient;
  $('setMagnus').checked = d.magnus !== false;
  // AI & maç
  $('setDifficulty').value = d.ai.difficulty || 'normal'; $('setGamesToWin').value = String(d.match.gamesToWin || 4);
  $('setAutoReplay').checked = d.replay.auto !== false;
  // görünüm
  $('setLang').value = (d.ui.lang === 'en') ? 'en' : 'tr';
  $('setCamera').value = d.ui.camera || 'orbit';
  $('setPrediction').checked = d.ui.prediction !== false; $('setTrails').checked = d.ui.trails !== false;
  $('setHeatmap').checked = !!d.ui.heatmap; $('setSound').checked = d.ui.sound !== false;
  refreshFromDraftPlanet();
  void keepDraft;
}
function syncCourtShapeFields(shape) {
  const sphere = shape !== 'flat';
  for (const id of ['fldCourtPreset', 'fldScale', 'fldNetHeight']) $(id).classList.toggle('hidden', sphere);
  for (const id of ['fldSphereRadius', 'fldSphereNet']) $(id).classList.toggle('hidden', !sphere);
}
function syncCourtPresetFromScale() {
  const sc = Number($('setScale').value);
  const match = [['moon', 2.0], ['standard', 1.0], ['large', 2.5], ['compact', 0.72]].find(([, v]) => Math.abs(v - sc) < 1e-6);
  $('setCourtPreset').value = match ? match[0] : 'custom';
}
function updateCourtReadout() {
  const el = $('setCourtReadout'); if (!el) return;
  try {
    const shape = $('setCourtShape').value === 'flat' ? 'flat' : 'sphere';
    const surf = SURFACES[$('setSurface').value] || SURFACES.hard;
    const e = $('setRestitution').value.trim() === '' ? surf.e : Number($('setRestitution').value);
    const mu = $('setFriction').value.trim() === '' ? surf.mu : Number($('setFriction').value);
    if (shape === 'sphere') {
      const Rc = clamp(Number($('setSphereRadius').value) || 15, 5, 80);
      const nh = clamp(Number($('setSphereNetHeight').value) || 1.0, 0.3, 4);
      const c = sphereCourt({ radius: Rc, netHeight: nh });
      let g = NaN; try { g = buildPlanetDesc(planetFormDescriptor()).surfaceGravityEffective(0); } catch (err) { /* gezegen alanları geçersizse atla */ }
      const gLine = Number.isFinite(g) ? t('sphereGravityFmt', { g: fmtNum(g, 5), mu: fmtNum(g * Rc * Rc, 5) }) : '';
      el.innerHTML = `${esc(t('sphereDimsFmt', { R: fmtNum(Rc, 4), circ: fmtNum(c.circumference, 5), pole: fmtNum(c.poleToPole, 5), area: fmtNum(c.area, 6), s: fmtNum(c.serviceLine, 4), h: fmtNum(nh, 3) }))}<br>e = <b>${fmtNum(e, 3)}</b> · μ = <b>${fmtNum(mu, 3)}</b> · ${esc(gLine)}`;
      return;
    }
    const scale = clamp(Number($('setScale').value) || 2, 0.5, 5); const nh = clamp(Number($('setNetHeight').value) || 0.914, 0.3, 1.5);
    const c = courtGeometry(scale, { netHeight: nh });
    el.innerHTML = `${t('courtDimsFmt', { l: fmtNum(c.halfLength * 2, 5), w: fmtNum(c.halfSingles * 2, 5), s: fmtNum(c.serviceLine, 5), h: fmtNum(c.netCenter, 3) })}<br>e = <b>${fmtNum(e, 3)}</b> · μ = <b>${fmtNum(mu, 3)}</b> · ${esc(t('setupCourt'))}: ${fmtNum(c.arenaHalfX * 2, 4)} × ${fmtNum(c.arenaHalfZ * 2, 4)} m (${esc(t('setupTitle').toLowerCase())})`;
  } catch (e) { el.textContent = '⚠ ' + e.message; }
}
function readSettingsFromForm() {
  const d = state.draft;
  const s = deep(state.settings);
  s.planet = d.isPreset ? deep(d.planet) : planetFormDescriptor();
  const numOrNull = (id) => { const t0 = $(id).value.trim(); return t0 === '' ? null : Number(t0); };
  s.court = {
    shape: $('setCourtShape').value === 'flat' ? 'flat' : 'sphere',
    sphereRadius: clamp(Number($('setSphereRadius').value) || 15, 5, 80),
    sphereNetHeight: clamp(Number($('setSphereNetHeight').value) || 1.0, 0.3, 4),
    scale: clamp(Number($('setScale').value) || 2, 0.5, 5), netHeight: clamp(Number($('setNetHeight').value) || 0.914, 0.3, 1.5),
    surface: $('setSurface').value, restitution: numOrNull('setRestitution'), friction: numOrNull('setFriction'),
  };
  s.ball = { mass: Number($('setBallMass').value) || 0.057, radius: Number($('setBallRadius').value) || 0.0335, drag_coefficient: Number($('setBallCd').value) || 0 };
  s.magnus = $('setMagnus').checked;
  s.ai = { difficulty: $('setDifficulty').value };
  s.match = { gamesToWin: Math.max(1, Math.floor(Number($('setGamesToWin').value) || 4)) };
  s.replay = { auto: $('setAutoReplay').checked };
  s.ui = { ...state.settings.ui, lang: $('setLang').value === 'en' ? 'en' : 'tr', camera: $('setCamera').value, prediction: $('setPrediction').checked, trails: $('setTrails').checked, heatmap: $('setHeatmap').checked, sound: $('setSound').checked };
  return s;
}
function applySettingsFromForm() {
  let s;
  try { s = readSettingsFromForm(); } catch (e) { showToast('Ayarlar okunamadı: ' + e.message, 3000); return; }
  try {
    const test = { ...s, training: { p1: { level: state.training.p1.level }, p2: { level: state.training.p2.level } } };
    createEngine(test, { seed: 1 });
  } catch (e) { $('setEnvReadout').textContent = '⚠ ' + e.message; showToast('Geçersiz ayar: ' + e.message, 3200); return; }
  state.settings = s; saveSettings();
  if (s.ui.sound !== undefined) state.audio.setEnabled(!!s.ui.sound);
  const langChanged = (s.ui.lang !== state.lang);
  applyUiFromSettings();
  if (langChanged) refreshLanguage();
  // maç başlamadan önce mevcut görünüm bayrakları
  $('selCamera').value = state.cameraMode;
  syncUiButtons();
  buildPreviewWorld(); updateTopInfo(); updateMenuSetup(); updateSoundButton();
  gotoMenu(); // menüye dön + önizleme
  state.scene.setCameraMode('auto');
  showToast(t('settingsSaved'), 2600);
}
function resetSettingsForm() {
  const d = defaultSettings(); d.ui.lang = state.lang;
  state.draft = null; fillSettingsForm(d);
  showToast(t('settingsDefaults'), 2200);
}

// ---------------------------------------------------------------------------
// MAÇ / motor bağlantısı
// ---------------------------------------------------------------------------
/** Maç başlat: human=false → AI vs AI (izle), human=true → AI vs İnsan (1. şahıs; ORBIT-1'i kullanıcı yönetir). */
function startMatch({ human = false } = {}) {
  state.audio.ensure();
  const es = engineSettings();
  const names = human ? [t('youName'), 'ORBIT-2'] : NAMES;
  let eng;
  try {
    eng = createEngine(es, {
      hooks: { onEvent: handleEngineEvent, humanTick: human ? ((e, h) => state.human.tick(e, h)) : undefined },
      names, human: human ? 0 : null,
    });
  } catch (e) { showToast('Motor başlatılamadı: ' + e.message, 4000); return; }
  state.engine = eng;
  state.humanMatch = !!human;
  state.replay = null; state.replayShown = 0; state.paused = false; state.screen = 'game';
  hideScreens();
  $('hud').classList.remove('hidden'); $('hud-training').classList.add('hidden'); $('trainPanel').classList.add('hidden');
  $('replayBadge').classList.add('hidden'); bannerHide();
  $('btnPause').textContent = '❚❚';
  // görünüm & ayarlar
  state.scene.setWorld(eng.planet, eng.court, eng.surface);
  if (human) { state.human.begin(eng, 0); state.cameraMode = HUMAN_CAMERA; }
  else {
    state.human.end();
    state.cameraMode = CAMERA_ORDER.includes(state.settings.ui.camera) ? state.settings.ui.camera : 'orbit';
  }
  fillCameraSelects();
  state.scene.setCameraMode(state.cameraMode);
  state.scene.clearAim();
  state.scene.cacheTargets([]); state.scene.setTargetsVisible(false);
  state.scene.setHeatVisible(false); state.scene.setTargets([], -1);
  state.ui = { prediction: state.settings.ui.prediction !== false, trails: state.settings.ui.trails !== false, heatmap: !!state.settings.ui.heatmap };
  syncUiButtons();
  $('selSpeed').value = '1'; state.speed = 1; $('selSpeed').disabled = !!human; // insan modu gerçek zamanlı oynanır
  $('selCamera').value = state.cameraMode;
  $('hud').classList.toggle('human-mode', !!human);
  updateHeatTexture(true);
  updateScoreboard(true); updateHud(true);
  if (human) {
    updateHumanHud();
    bannerShow(t('serveBanner', { name: eng.names[eng.match.server] }), t('hpClickToLock'), 'info', 2200);
    state.human.requestLock(); // tıklama hareketi içindeyiz → fare kilidi istenir (reddedilirse ekrana tıkla ipucu görünür)
  } else {
    bannerShow(t('serveBanner', { name: eng.names[eng.match.server] }), t('gamesFmt', { n: eng.match.gamesToWin }) + ' · ' + planetDisplayName(state.settings.planet), 'info', 1800);
  }
}
function syncUiButtons() {
  $('btnPrediction').classList.toggle('active', state.ui.prediction);
  $('btnTrails').classList.toggle('active', state.ui.trails);
  $('btnHeat').classList.toggle('active', state.ui.heatmap);
  const on = !!state.settings.ui.sound;
  $('btnSoundTop').textContent = on ? '🔊' : '🔇';
  const tb = $('trainPanel'); void tb;
}
function shortReason(reason) { const k = REASON_KEY[reason]; return k ? t(k) : reason; }
function handleEngineEvent(evt) {
  const eng = state.engine; if (!eng) return;
  switch (evt.type) {
    case 'setup': state.human.resetPoint(); break;
    case 'hit': state.audio.hit(0.5 + 0.5 * Math.min(1, evt.speed / 20)); break;
    case 'bounce': state.audio.bounce(Math.min(1.2, 0.4 + Math.abs(evt.speedIn || 0) / 9)); break;
    case 'net': state.audio.net(); break;
    case 'toss': state.audio.toss(); break;
    case 'retoss': break;
    case 'serve_ready': if (!state.replay) bannerShow(t('serveBanner', { name: eng.names[eng.match.server] }), '', 'info', 1500); updateHumanHud(); break;
    case 'point': {
      state.human.resetPoint();
      const name = eng.names[evt.winner];
      const sub = `${shortReason(evt.reason)} · ${t('rallyHitsFmt', { n: evt.hits })}`;
      const cls = evt.matchWon ? 'match' : (evt.gameWon ? 'game' : (evt.winner === 0 ? 'p1' : 'p2'));
      if (!state.replay) bannerShow(evt.matchWon ? t('matchBanner', { name }) : t('pointBanner', { name }), sub + (evt.gameWon && !evt.matchWon ? ` · ${t('gameBanner', { name, a: eng.match.games[0], b: eng.match.games[1] })}` : ''), cls, evt.matchWon ? 6000 : 2400);
      state.audio.point(true);
      break;
    }
    case 'game': state.audio.game(); break;
    case 'match': {
      state.audio.match();
      state.lastEngine = eng;
      const g = deep(eng);
      setTimeout(() => { if (state.engine === eng && state.screen === 'game' && !state.replay) showReport(eng); }, 1600);
      void g;
      break;
    }
    default: break;
  }
}

// ---------------------------------------------------------------------------
// Tekrar oynatma
// ---------------------------------------------------------------------------
function startReplay(frames, { returnTo = 'game', label = '' } = {}) {
  if (!frames || frames.length < 4) return false;
  const nSpan = Math.min(frames.length, Math.ceil(REPLAY_SPAN_SIM * 30));
  const slice = frames.slice(frames.length - nSpan);
  state.replay = { active: true, frames: slice, idx: 0, returnTo, label };
  $('replayBadge').classList.remove('hidden');
  $('replayBadgeText').textContent = `${t('replayBadge')} · ${(slice.length / 30).toFixed(1)} s`;
  bannerHide();
  if (returnTo === 'report') { hideScreens(); $('hud').classList.remove('hidden'); $('hud-training').classList.add('hidden'); $('trainPanel').classList.add('hidden'); state.screen = 'game'; if (!state.humanMatch) { state.scene.cameraMode = state.cameraMode; state.scene.setCameraMode(state.cameraMode); } }
  // 1. şahıs maçında tekrar her zaman üçüncü şahıs sinematik kamerayla izlenir; bitince oyuncunun kamerasına dönülür
  if (state.humanMatch) state.scene.setCameraMode('auto');
  else if (returnTo === 'report') state.scene.setCameraMode(state.cameraMode);
  return true;
}
function endReplay({ skipped = false } = {}) {
  const rp = state.replay; if (!rp) return;
  state.replay = null;
  $('replayBadge').classList.add('hidden');
  if (rp.returnTo === 'report') {
    state.screen = 'report';
    hideScreens(); $('screen-report').classList.remove('hidden');
    state.scene.setCameraMode('auto');
    return;
  }
  // oyuna dön: sayı arası duraklamayı kısalt; insan modunda oyuncunun kamerasına dön
  const eng = state.engine;
  if (eng && eng.phase === 'point_over') { eng.phaseT = Math.min(eng.phaseT, skipped ? 0.35 : 0.7); }
  if (state.humanMatch) state.scene.setCameraMode(state.cameraMode);
  void rp;
}
function updateReplay(dtReal) {
  const rp = state.replay; if (!rp || !rp.active) return;
  rp.idx += dtReal * 30 * REPLAY_SPEED;
  if (rp.idx >= rp.frames.length - 1) { rp.idx = rp.frames.length - 1; endReplay(); }
}
function replayLastPoint() {
  const eng = state.engine; if (!eng) return;
  const p = eng.pointLog[eng.pointLog.length - 1];
  if (!p || !p.replay || p.replay.frames.length < 6) { showToast(t('noReport'), 1800); return; }
  if (state.replay) endReplay({ skipped: true });
  startReplay(p.replay.frames, { returnTo: 'game' });
}
function maybeAutoReplay() {
  const eng = state.engine; if (!eng || state.replay) return;
  if (eng.phase !== 'point_over') return;
  if (state.replayShown === eng.pointLog.length) return;
  state.replayShown = eng.pointLog.length;
  if (!state.settings.replay.auto) return;
  const p = eng.pointLog[eng.pointLog.length - 1];
  if (!p || !p.replay || p.replay.frames.length < 10) return;
  startReplay(p.replay.frames, { returnTo: 'game' });
}

// ---------------------------------------------------------------------------
// Oyun adımı / kare
// ---------------------------------------------------------------------------
function stepGame(dtReal) {
  const eng = state.engine; if (!eng) return;
  if (state.replay && state.replay.active) return;
  if (!state.paused) {
    const dtSim = Math.min(0.3, dtReal * state.speed);
    eng.update(dtSim);
    maybeAutoReplay();
  }
}
function buildPredictionForHud(eng) {
  const pred = eng.pred; if (!pred) return null;
  const c = eng.court, m = eng.match;
  const b0 = pred.bounces[0];
  const netHit = pred.nets.length > 0 && (!b0 || pred.nets[0].t < b0.t);
  let tEnd, ring = null, color = 0x45d483;
  if (c.shape === 'sphere') {
    // Küre: örnekler 3B mutlak; halka sekme noktasında yüzeye teğet (normal = radyal)
    const mk = (p, r = 0.55) => ({ pos: p, normal: dirOf(p), r });
    if (netHit) { tEnd = pred.nets[0].t; ring = mk(pred.nets[0].pos); color = 0xf87171; }
    else if (b0) {
      tEnd = b0.t; const d = dirOf(b0.pos), side = c.sideOfDir(d), hitter = m.lastHitter;
      const valid = hitter === null ? (side === m.receiver && c.inSinglesDir(d)) : (side === 1 - hitter && c.inSinglesDir(d));
      ring = mk(b0.pos); color = valid ? 0x45d483 : 0xf87171;
    } else if (pred.leftArena) { tEnd = pred.leftArena.t; ring = mk(pred.leftArena.pos); color = 0xf87171; }
    else { tEnd = pred.duration; color = 0x9be8ff; }
    const samples = [];
    for (const s of pred.samples) { if (s.t > tEnd + 1e-6) break; samples.push(s); }
    if (samples.length < 2) return null;
    return { samples, ring, color, key: `${eng.hitSerial}:${Math.round(eng.time * 20)}` };
  }
  if (netHit) { tEnd = pred.nets[0].t; ring = { x: 0, z: pred.nets[0].pos[2] }; color = 0xf87171; }
  else if (b0) {
    tEnd = b0.t;
    const hitter = m.lastHitter;
    let valid;
    if (hitter === null) valid = c.sideOf(b0.x) === m.receiver && c.inSingles(b0.x, b0.z);
    else valid = c.sideOf(b0.x) === 1 - hitter && c.inSingles(b0.x, b0.z);
    ring = { x: b0.x, z: b0.z }; color = valid ? 0x45d483 : 0xf87171;
  } else if (pred.leftArena) { tEnd = pred.leftArena.t; ring = { x: pred.leftArena.pos[0], z: pred.leftArena.pos[2] }; color = 0xf87171; }
  else { tEnd = pred.duration; color = 0x9be8ff; }
  const samples = [];
  for (const s of pred.samples) { if (s.t > tEnd + 1e-6) break; samples.push(s); }
  if (samples.length < 2) return null;
  return { samples, ring, color, key: `${eng.hitSerial}:${Math.round(eng.time * 20)}` };
}
function renderGame(dtReal) {
  const eng = state.engine; const sc = state.scene; if (!eng || !sc) return;
  if (state.replay && state.replay.active) {
    const rp = state.replay; const iF = Math.min(rp.frames.length - 1, Math.floor(rp.idx)); const fr = rp.frames[iF];
    const traj = [];
    for (let i = 0; i <= iF; i++) { const f = rp.frames[i]; traj.push({ x: f.ball[0], y: f.ball[1], z: f.ball[2], f: f.f ?? 1, p: f.owner ?? 0, t: f.t }); }
    const robots = sc.shape === 'sphere'
      ? [{ dir: fr.p0, swing: fr.swing0 || 0 }, { dir: fr.p1, swing: fr.swing1 || 0 }]
      : [{ x: fr.p0[0], z: fr.p0[1], swing: fr.swing0 || 0 }, { x: fr.p1[0], z: fr.p1[1], swing: fr.swing1 || 0 }];
    sc.updateFrame({ ball: fr.ball, robots, traj, bounceMarks: [], pred: null, showTrails: state.ui.trails, showPrediction: false });
    sc.setHeatVisible(false);
    sc.clearAim(); // tekrar sırasında nişan işareti görünmez
    sc.updateCamera(dtReal, fr.ball); sc.render();
    return;
  }
  let pred = null;
  if (state.ui.prediction && eng.ball.active && (eng.phase === 'rally' || eng.phase === 'serve')) pred = buildPredictionForHud(eng);
  const isS = eng.court.shape === 'sphere';
  // 1. ŞAHIS: kamera oyuncunun gözünde; kendi robotu (fps kamerasında) gizlenir; nişan halkası hedefi gösterir
  const human = state.humanMatch && state.human.enabled && eng.humanIdx !== null;
  if (human) {
    const hi = eng.humanIdx, aiH = eng.ais[hi];
    sc.setFpsState(aiH.dir, state.human.yaw, state.human.pitch, state.human.eye, aiH.side);
    if (state.human.isPaused()) sc.clearAim();
    else {
      const aim = state.human.aim(eng);
      if (aim) { sc.setAimTarget(aim.dir, aim.valid); state.humanAimValid = aim.valid; } else sc.clearAim();
    }
  } else sc.clearAim();
  const hideIdx = human && sc.cameraMode === 'fps' ? eng.humanIdx : -1;
  const robots = isS
    ? eng.ais.map((ai, i) => ({ dir: ai.dir, swing: ai.swing, vx: ai.vel3[0], vz: ai.vel3[2], visible: i !== hideIdx }))
    : eng.ais.map((ai, i) => ({ x: ai.x, z: ai.z, swing: ai.swing, vx: ai.vx, vz: ai.vz, visible: i !== hideIdx }));
  const marks = eng.bounceMarks.map((b) => (isS ? { pos: b.pos, normal: b.dir, valid: b.inCourt } : { x: b.x, z: b.z, valid: b.inCourt }));
  // 1. şahıs fps kamerasında: elde tutulan top (henüz atılmamış) ve parlama halesi gösterilmez; top atılınca görünür
  const fpsNow = human && sc.cameraMode === 'fps';
  const ballPos = (fpsNow && !eng.ball.active) ? null : eng.ball.state.pos;
  sc.updateFrame({ ball: ballPos, robots, traj: eng.traj, bounceMarks: marks, pred, showTrails: state.ui.trails, showPrediction: state.ui.prediction, fps: fpsNow });
  if (state.ui.heatmap) { updateHeatTexture(false); }
  sc.setHeatVisible(state.ui.heatmap);
  if (human) drawFpsRadar(eng);
  sc.updateCamera(dtReal, eng.ball.state.pos); sc.render();
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
function updateScoreboard(force = false) {
  const eng = state.engine; if (!eng) return;
  const m = eng.match; const ps = m.pointStrings();
  $('sbName1').textContent = m.names[0]; $('sbName2').textContent = m.names[1];
  $('sbGames1').textContent = String(m.games[0]); $('sbGames2').textContent = String(m.games[1]);
  $('sbPoints1').textContent = ps[0]; $('sbPoints2').textContent = ps[1];
  const serving = ['setup', 'serve', 'rally'].includes(eng.phase) || eng.phase === 'point_over' || eng.phase === 'game_over';
  $('sbServe1').classList.toggle('on', serving && m.server === 0);
  $('sbServe2').classList.toggle('on', serving && m.server === 1);
  $('sbFormat').textContent = t('gamesFmt', { n: m.gamesToWin });
  const rallyTxt = (eng.phase === 'rally' || eng.phase === 'serve') ? `${t('scoreRally')}: ${m.rallyHits}` : (m.lastPoint ? `${t('scorePoints')}: ${t('rallyHitsFmt', { n: m.lastPoint.hits })}` : '—');
  $('sbRally').textContent = rallyTxt;
  void force;
}
function telItem(label, value, cls = '') { return `<div class="tel-item ${cls}"><div class="tel-label">${esc(label)}</div><div class="tel-val">${value}</div></div>`; }
function updateHud(force = false) {
  const eng = state.engine; if (!eng) return;
  updateScoreboard(force);
  // telemetri
  const tel = eng.telemetry();
  const lh = tel.lastHit;
  const lhTxt = lh ? t('telHitFmt', { shot: t(SHOT_KEY[lh.shotType] || 'shotFlat'), kmh: fmtNum(lh.kmh, 4) }) : t('telNoHit');
  $('telGrid').innerHTML =
    telItem(t('telSpeed'), `${fmtNum(tel.kmh, 4)} <small>km/sa</small>`) +
    telItem(t('telAlt'), `${fmtNum(tel.altitude, 4)} <small>m</small>`, 'orange') +
    telItem(t('telVertical'), `${fmtNum(tel.vertical, 3)} <small>m/s</small>`) +
    telItem(t('telFlight'), `${fmtNum(tel.flightTime, 4)} <small>s</small>`, 'orange') +
    telItem(t('telSpin'), `${fmtNum(tel.spinRpm, 4)} <small>rpm</small>`, 'purple') +
    telItem(t('telLast'), esc(lhTxt), 'green wide');
  // yörünge elemanları (OrbitCAD orbitElements)
  const els = tel.els;
  if (els) {
    const conic = t(CONIC_KEY[els.conic] || 'conicElliptic');
    // küre kortta yörünge mini-gezegen (R ≈ 15 m) etrafındadır → metre; düz kortta gezegen merkezli → km
    const fmtKm = tel.sphere ? (m) => `${fmtNum(m, 5)} m` : (m) => `${fmtNum(m / 1000, 5)} km`;
    const aTxt = (els.a === null || !Number.isFinite(els.a)) ? '∞' : fmtKm(Math.abs(els.a)) + (els.a < 0 ? ' (−)' : '');
    $('orbitList').innerHTML = [
      [t('orbConic'), `${conic}${els.bound ? '' : ' · ' + (els.escapesEnergy ? 'kaçış' : '')}`],
      [t('orbA'), aTxt], [t('orbE'), fmtNum(els.e, 6)], [t('orbRp'), els.rp !== null ? fmtKm(els.rp) : '—'],
      [t('orbRa'), els.ra !== null && els.ra !== undefined ? fmtKm(els.ra) : '—'], [t('orbT'), els.period !== null && els.period !== undefined ? fmtTimeShort(els.period) : '—'],
    ].map(([k, v]) => `<div class="kv-row"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join('');
    $('orbitNote').textContent = tel.rpBelowSurface ? t('orbNoteBelow') : t('orbNoteClear');
  } else {
    $('orbitList').innerHTML = ''; $('orbitNote').textContent = '';
  }
  if (state.humanMatch) updateHumanHud();
}
// ---------------------------------------------------------------------------
// 1. ŞAHIS (AI vs İnsan) HUD: nişangâh bağlam ipucu + vuruş çipleri
// ---------------------------------------------------------------------------
function fillShotChips() {
  const el = $('fpsShots'); if (!el) return;
  el.innerHTML = HUMAN_SHOTS.map((sh, i) => `<button class="btn btn-mini fps-shot" type="button" data-shot="${sh}"><b>${i + 1}</b> ${esc(t(SHOT_KEY[sh]))}</button>`).join('');
  for (const b of el.querySelectorAll('button')) b.addEventListener('click', () => state.human.setShotType(b.dataset.shot));
  updateHumanHud();
}
function updateHumanHud() {
  const hud = $('hud'); if (!hud) return;
  const on = state.humanMatch && state.screen === 'game' && state.human.enabled;
  hud.classList.toggle('human-mode', on);
  if (!on) return;
  const eng = state.engine;
  for (const chip of document.querySelectorAll('#fpsShots [data-shot]')) chip.classList.toggle('active', chip.dataset.shot === state.human.shotType);
  const prompt = $('fpsPrompt'); if (!prompt) return;
  let txt = '';
  if (state.replay && state.replay.active) txt = '';
  else if (state.paused) txt = t('hpPaused');
  else if (!state.human.locked) txt = t('hpClickToLock');
  else if (eng) {
    if (eng.phase === 'serve' && eng.match.server === state.human.humanIdx && !eng.serve.tossed) txt = t('hpServe');
    else if (!state.humanAimValid && (eng.phase === 'rally' || (eng.phase === 'serve' && eng.match.server === state.human.humanIdx))) txt = t('hpAimBad');
  }
  prompt.textContent = txt; prompt.classList.toggle('hidden', !txt);
}
/**
 * 1. ŞAHIS RADARI (dünya haritası): yatay β·R (boylam ±πR), dikey α·R (enlem ±πR/2; üst SEN, alt ORBIT-2 yarımküresi).
 * Küçük gezegende ufuk ~7 m uzakta olduğundan rakip/file çoğu zaman ufkun ötesindedir; radar topu, tahmin yolunu,
 * sekme halkasını, rakipleri ve nişan hedefini (yeşil/kırmızı) gösterir.
 */
function drawFpsRadar(eng) {
  const cv = $('fpsRadar'); if (!cv || !eng || eng.court.shape !== 'sphere') return;
  const g = cv.getContext('2d'); if (!g) return;
  const W = 260, H = 140, c = eng.court, R = c.Rc, U = Math.PI * R, V = Math.PI * R / 2;
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H);
  const pad = 6, sc = Math.min((W - pad * 2) / (2 * U), (H - pad * 2) / (2 * V));
  const ox = (W - 2 * U * sc) / 2, oy = (H - 2 * V * sc) / 2;
  const px = (bm) => ox + (bm + U) * sc, py = (am) => oy + (am + V) * sc;
  const toMap = (p) => { const r = Math.hypot(p[0], p[1], p[2]) || 1; return [px(Math.atan2(p[1], p[2]) * R), py(Math.asin(clamp(p[0] / r, -1, 1)) * R)]; };
  g.fillStyle = 'rgba(7, 13, 25, 0.86)'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(79, 209, 255, 0.085)'; g.fillRect(px(-U), py(-V), 2 * U * sc, V * sc);
  g.fillStyle = 'rgba(255, 138, 76, 0.085)'; g.fillRect(px(-U), py(0), 2 * U * sc, V * sc);
  g.strokeStyle = 'rgba(70, 100, 140, 0.6)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, W - 1, H - 1);
  g.strokeStyle = 'rgba(240, 246, 255, 0.16)'; g.beginPath(); g.moveTo(px(0), py(-V)); g.lineTo(px(0), py(V)); g.stroke();
  for (const v of [-c.serviceLine, c.serviceLine]) { g.beginPath(); g.moveTo(px(-U), py(v)); g.lineTo(px(U), py(v)); g.stroke(); }
  g.strokeStyle = 'rgba(255, 255, 255, 0.85)'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(px(-U), py(0)); g.lineTo(px(U), py(0)); g.stroke(); // file (ekvator)
  // tahmin yolu + ilk sekme halkası
  const pred = eng.pred;
  if (pred && eng.ball.active) {
    const sm = pred.samples || [];
    g.fillStyle = 'rgba(155, 232, 255, 0.5)';
    for (let i = 0; i < sm.length; i += 4) { const s = sm[i], [x, y] = toMap([s.x, s.y, s.z]); g.beginPath(); g.arc(x, y, 1.05, 0, Math.PI * 2); g.fill(); }
    const b0 = pred.bounces[0];
    if (b0) {
      const d = dirOf(b0.pos), side = c.sideOfDir(d), hitter = eng.match.lastHitter;
      const valid = hitter === null ? (side === eng.match.receiver && c.inSinglesDir(d)) : (side === 1 - hitter && c.inSinglesDir(d));
      const [bx, by] = toMap(b0.pos);
      g.strokeStyle = valid ? 'rgba(69, 212, 131, 0.95)' : 'rgba(248, 113, 113, 0.95)'; g.lineWidth = 1.4;
      g.beginPath(); g.arc(bx, by, 3.4, 0, Math.PI * 2); g.stroke();
    }
  }
  // nişan: insandan hedefe kesikli çizgi + hedef halkası (yeşil geçerli / kırmızı geçersiz)
  const human = state.human, aiH = eng.ais[human.humanIdx];
  const [hx, hy] = toMap(aiH.pos3);
  const aim = human.aim(eng);
  if (aim) {
    const [ax, ay] = toMap(aim.dir);
    g.strokeStyle = 'rgba(233, 255, 77, 0.42)'; g.lineWidth = 1; g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(hx, hy); g.lineTo(ax, ay); g.stroke(); g.setLineDash([]);
    g.strokeStyle = aim.valid ? 'rgba(233, 255, 77, 0.98)' : 'rgba(248, 113, 113, 0.98)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(ax, ay, 4.2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(ax, ay, 1.2, 0, Math.PI * 2); g.fill();
  }
  // oyuncular (önce rakip, sonra insan üstte)
  for (let i = 1; i >= 0; i--) {
    const ai = eng.ais[i], [x, y] = toMap(ai.pos3);
    g.fillStyle = i === 0 ? '#4fd1ff' : '#ff8a4c';
    g.beginPath(); g.arc(x, y, i === 0 ? 3.1 : 2.6, 0, Math.PI * 2); g.fill();
    if (i === 0) { g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 4.9, 0, Math.PI * 2); g.stroke(); }
  }
  // top
  if (eng.ball.active) {
    const [x, y] = toMap(eng.ball.state.pos);
    g.fillStyle = '#e9ff4d'; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = 1;
    g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}
function updateHeatTexture(force = false) {
  const eng = state.engine; if (!eng || !eng.heat) return;
  const cv = $('heatCanvas'); if (!cv) return;
  const sphere = state.scene && state.scene.shape === 'sphere';
  drawHeatCanvas(cv, eng, { transparent: sphere }); // küre: saydam zemin (3B yüzey kaplaması)
  if (state.scene) state.scene.setHeatCanvas(cv, { x0: eng.heat.x0, x1: eng.heat.x1, z0: eng.heat.z0, z1: eng.heat.z1 });
  void force;
}

// ---------------------------------------------------------------------------
// RAPOR
// ---------------------------------------------------------------------------
function showReport(eng) {
  if (!eng || !eng.match.matchOver) return;
  state.lastEngine = eng;
  state.replay = null; $('replayBadge').classList.add('hidden');
  state.screen = 'report';
  if (state.screen === 'game') { /* önce oyun HUD'unu kapat */ }
  hideScreens(); $('screen-report').classList.remove('hidden');
  state.scene.setCameraMode('auto');
  buildReport(eng);
}
function statRow(label, a, b, hl = false, clsA = 'p1v', clsB = 'p2v') {
  return `<tr class="${hl ? 'hl' : ''}"><td>${esc(label)}</td><td class="${clsA}">${a}</td><td class="${clsB}">${b}</td></tr>`;
}
function buildReport(eng) {
  const m = eng.match, st = m.stats;
  const card = $('reportLeft');
  const winner = m.winner;
  const wName = winner === null ? '—' : m.names[winner];
  const durS = (st.matchStartSim !== null && st.matchEndSim !== null) ? st.matchEndSim - st.matchStartSim : eng.time;
  const fastest = st.fastestShot.by === null ? '—' : t('fastestFmt', { kmh: fmtNum(st.fastestShot.kmh, 4), name: m.names[st.fastestShot.by], shot: t(SHOT_KEY[st.fastestShot.shotType] || 'shotFlat') });
  const reasons = m.history.reduce((a, p) => { a[p.reason] = (a[p.reason] || 0) + 1; return a; }, {});
  const chips = REASON_ORDER.filter((r) => reasons[r]).map((r) => `<span class="reason-chip">${esc(shortReason(r))} · ${reasons[r]}</span>`).join('');
  const ts = trainingSummary(state.training);
  const surfName = { hard: 'surHard', regolith: 'surRegolith', clay: 'surClay', grass: 'surGrass', energy: 'surEnergy' }[eng.surface.id] || 'surHard';
  card.innerHTML = `
    <div class="report-card report-hero">
      <div class="kicker">${esc(t('reportWinner'))}</div>
      <div class="winner-name ${winner === 0 ? 'p1' : 'p2'}">${esc(wName)}</div>
      <div class="score-line">${m.games[0]} – ${m.games[1]} <span style="color:var(--muted);font-size:11px;">${esc(t('scoreGames'))}</span></div>
      <div class="score-sub">${esc(t('gamesFmt', { n: m.gamesToWin }))} · ${esc(fmtDur(durS))} · ${esc(planetDisplayName(eng.settings.planet))} · g=${fmtNum(eng.g0, 4)} m/s² · ${esc(courtSummary(eng.court))} · ${esc(t(surfName).split(' (')[0])}</div>
    </div>
    <div class="report-card">
      <h3>${esc(t('reportStats'))}</h3>
      <table class="stat-table"><thead><tr><th></th><th>${esc(m.names[0])}</th><th>${esc(m.names[1])}</th></tr></thead><tbody>
        ${statRow(t('statPoints'), st.pointsWon[0], st.pointsWon[1], true)}
        ${statRow(t('statWinners'), st.winners[0], st.winners[1])}
        ${statRow(t('statErrors'), st.unforcedErrors[0], st.unforcedErrors[1])}
        ${statRow(t('statAces'), st.aces[0], st.aces[1])}
        ${statRow(t('statNetFaults'), st.netFaults[0], st.netFaults[1])}
        ${statRow(t('statServeFaults'), st.serveFaults[0], st.serveFaults[1])}
      </tbody></table>
      <div class="kv-list" style="margin-top:8px;">
        <div class="kv-row"><span class="k">${esc(t('statMaxRally'))}</span><span class="v">${st.longestRally ? esc(t('rallyHitsFmt', { n: st.longestRally.hits })) : '—'}</span></div>
        <div class="kv-row"><span class="k">${esc(t('statFastest'))}</span><span class="v">${esc(fastest)}</span></div>
        <div class="kv-row"><span class="k">${esc(t('statShots'))}</span><span class="v">${st.totalHits}</span></div>
        <div class="kv-row"><span class="k">${esc(t('reportDuration'))}</span><span class="v">${esc(fmtDur(durS))}</span></div>
      </div>
      <div class="reason-chips">${chips || `<span class="reason-chip">${esc(t('heatEmpty'))}</span>`}</div>
    </div>
    <div class="report-card">
      <h3>${esc(t('reportTrainingTitle'))}</h3>
      <div class="kv-list">
        <div class="kv-row"><span class="k">${esc(m.names[0])}</span><span class="v">${esc(t('levelFmt', { n: ts.p1.level }))} · ${esc(t('trainAcc'))} %${fmtNum(ts.p1.acc, 3)}</span></div>
        <div class="kv-row"><span class="k">${esc(m.names[1])}</span><span class="v">${esc(t('levelFmt', { n: ts.p2.level }))} · ${esc(t('trainAcc'))} %${fmtNum(ts.p2.acc, 3)}</span></div>
      </div>
    </div>
    <div class="report-card">
      <div class="report-actions">
        <button class="btn btn-primary" id="btnReportAgain" type="button">${esc(t('btnPlayAgain'))}</button>
        <button class="btn" id="btnReportReplay" type="button">${esc(t('btnReplayLast'))}</button>
        <button class="btn btn-ghost" id="btnReportMenu" type="button">${esc(t('btnMenu'))}</button>
      </div>
    </div>`;
  // ısı haritası
  drawHeatCanvas($('heatCanvas'), eng);
  // teknik çizim
  const svg = buildTechnicalSvg(eng), dxf = buildTechnicalDxf(eng);
  state.report = { engine: eng, svg, dxf };
  const layers = [['grid', 'layerGrid'], ['paths', 'layerPaths'], ['markers', 'layerMarkers'], ['dims', 'layerDims'], ['title', 'layerTitle']];
  $('drawLayers').innerHTML = layers.map(([k, key]) => `<label><input type="checkbox" data-drawlayer="${k}" checked> ${esc(t(key))}</label>`).join('');
  for (const cb of $('drawLayers').querySelectorAll('input')) cb.addEventListener('change', applyDrawLayers);
  $('drawHost').innerHTML = svg;
  applyDrawLayers();
  // eylemler
  $('btnReportAgain').addEventListener('click', () => { startMatch({ human: eng.humanIdx !== null }); }); // aynı modda yeni maç
  $('btnReportMenu').addEventListener('click', () => { gotoMenu(); });
  $('btnReportReplay').addEventListener('click', () => {
    const p = eng.pointLog[eng.pointLog.length - 1];
    if (!p || !p.replay || p.replay.frames.length < 6) { showToast(t('noReport'), 1800); return; }
    if (!startReplay(p.replay.frames, { returnTo: 'report' })) showToast(t('noReport'), 1800);
  });
}
function applyDrawLayers() {
  const host = $('drawHost'); if (!host) return;
  const on = {}; for (const cb of $('drawLayers').querySelectorAll('input')) on[cb.dataset.drawlayer] = cb.checked;
  host.className = 'draw-wrap ' + Object.entries(on).filter(([, v]) => !v).map(([k]) => 'hide-' + k).join(' ');
}
function reportDownload(kind) {
  const rp = state.report; if (!rp) return;
  const base = 'orbittennis_teknik';
  if (kind === 'svg') downloadText(rp.svg, base + '.svg', 'image/svg+xml;charset=utf-8');
  else if (kind === 'dxf') downloadText(rp.dxf, base + '.dxf', 'application/dxf;charset=utf-8');
  else if (kind === 'png') svgToPngBlob(rp.svg, 1600, 1052).then((b) => downloadBlob(b, base + '.png')).catch((e) => showToast('PNG: ' + e.message, 2400));
}

// ---------------------------------------------------------------------------
// ANTRENMAN
// ---------------------------------------------------------------------------
function openTraining() {
  state.audio.ensure();
  state.screen = 'training';
  hideScreens(); $('hud-training').classList.remove('hidden'); $('trainPanel').classList.remove('hidden');
  const es = engineSettings();
  state.trainingSession = createTraining(es, state.training, { hooks: { onEvent: handleTrainEvent }, names: NAMES });
  const ses = state.trainingSession;
  state.train = { active: null, traj: [], marks: [], swing: [0, 0], photoT: 0 };
  state.scene.setWorld(ses.planet, ses.court, ses.surface);
  state.scene.setCameraMode(state.cameraMode === 'top' ? 'top' : (state.cameraMode === 'orbit' ? 'orbit' : state.cameraMode));
  state.scene.cacheTargets(ses.targets); state.scene.setTargets(ses.targets, -1); state.scene.setTargetsVisible(true, -1);
  state.scene.setHeatVisible(false);
  state.scene.setCameraMode(state.cameraMode === 'orbit' ? 'orbit' : state.cameraMode);
  if (state.cameraMode === 'orbit') {
    state.scene._fitOrbit(true);
    // antrenman paneli sağda olduğundan sahneyi hafifçe sola kaydır (hedefler panel altında kalmasın)
    const shift = state.scene.shape === 'sphere' ? state.scene.court.Rc * 0.14 : Math.min(5.5, state.scene.court.halfLength * 0.22);
    state.scene.controls.target.x = shift; state.scene.camera.position.x += shift;
    state.scene.controls.update();
  }
  $('btnStartLive').disabled = false; $('btnFastTrain').disabled = false;
  $('trainLive').classList.add('hidden');
  $('trainShotNo').textContent = '';
  updateTrainPanel(); updateTrainMsg('', '', 0);
  bannerHide();
}
function trainLevelOf(key) { return state.training[key]?.level || 0; }
function updateTrainPanel() {
  const el = $('trainRobots'); if (!el) return;
  const ts = trainingSummary(state.training);
  const card = (key, name, cls) => {
    const s = ts[key]; const pct = s.level >= TRAIN_MAX_LEVEL ? 100 : Math.round((s.xp % TRAIN_XP_PER_LEVEL) / TRAIN_XP_PER_LEVEL * 100);
    return `<div class="robot-card ${cls}">
      <div class="robot-head"><span class="robot-name">${name}</span><span class="robot-level">${esc(t('trainLevel'))} ${s.level}${s.level >= TRAIN_MAX_LEVEL ? ' ★' : ''} · ${s.xp} XP</span></div>
      <div class="xp-bar"><div style="width:${pct}%"></div></div>
      <div class="robot-stats"><span>${esc(t('trainAcc'))}: <b>%${fmtNum(s.acc, 3)}</b></span><span>${esc(t('statShots'))}: <b>${s.shots}</b></span><span>${esc(t('trainStreak'))}: <b>${s.bestStreak}</b></span></div>
    </div>`;
  };
  el.innerHTML = card('p1', 'ORBIT-1', 'p1') + card('p2', 'ORBIT-2', 'p2');
  $('trainReadout').textContent = `${t('trainXp')}: ${ts.p1.xp} / ${ts.p2.xp} · ${t('trainLevel')}: ${ts.p1.level} / ${ts.p2.level}${state.lang === 'tr' ? ' · ' + t('trainLevelsInfo') : ''}`;
  updateTopInfo();
}
function updateTrainMsg(main, sub, ms = 1800, cls = '') {
  const el = $('trainMsg'); if (!el) return;
  if (!main) { el.classList.add('hidden'); return; }
  el.className = 'train-msg ' + cls; el.innerHTML = `${esc(main)}${sub ? `<small>${esc(sub)}</small>` : ''}`; el.classList.remove('hidden');
  clearTimeout(state.trainMsgTimer);
  if (ms > 0) state.trainMsgTimer = setTimeout(() => el.classList.add('hidden'), ms);
}
function handleTrainEvent(evt) {
  const ses = state.trainingSession; if (!ses) return;
  if (evt.type === 'train_start') {
    state.train.active = null; state.train.traj = []; state.train.marks = [];
    $('btnStartLive').disabled = true; $('btnFastTrain').disabled = true; $('btnTrainStop').disabled = false;
    $('trainLive').classList.remove('hidden');
  } else if (evt.type === 'train_launch') {
    const plan = evt.plan;
    state.train.active = plan; state.train.traj = []; state.train.swing[plan.shooter] = 0.34;
    state.scene.setTargets(ses.targets, plan.targetIdx); state.scene.setTargetsVisible(true, plan.targetIdx);
    state.scene.cacheTargets(ses.targets);
    $('trainShotNo').textContent = t('trainShotNo', { i: (plan.index + 1), n: ses.totalShots });
    state.audio.toss();
  } else if (evt.type === 'train_shot') {
    const r = evt.result;
    // sadece son sekme işareti (küre: 3B konum + yüzey normali; düz: x,z)
    const sphere = ses.court && ses.court.shape === 'sphere';
    state.train.marks = sphere
      ? (r.landingPos ? [{ pos: r.landingPos, normal: r.landingDir, valid: r.hit }] : [])
      : [{ x: r.landing[0], z: r.landing[1], valid: r.hit }];
    if (r.hit) state.audio.trainHit(); else state.audio.trainMiss();
    if (r.levelUp) setTimeout(() => state.audio.levelUp(), 180);
    const sub = `${r.hit ? t('trainHitFmt', { d: fmtNum(r.dist, 3) }) : t('trainHitFmt', { d: fmtNum(r.dist, 3) })} · +${r.xpGain} XP${r.levelUp ? ' · ' + t('trainLevelUp') + ' → ' + t('levelFmt', { n: r.level }) : ''}`;
    updateTrainMsg(r.hit ? t('trainHit') : t('trainMiss'), sub, r.levelUp ? 2600 : 1700, r.hit ? (r.levelUp ? 'levelup' : 'hit') : 'miss');
    saveTraining(); updateTrainPanel();
    const pr = (r.index + 1) / Math.max(1, ses.totalShots) * 100;
    $('trainProgressBar').style.width = `${Math.min(100, pr)}%`;
    $('trainProgressText').textContent = t('trainShotNo', { i: (r.index + 1), n: ses.totalShots });
  } else if (evt.type === 'train_done') {
    const sm = evt.summary;
    state.train.active = null;
    $('btnStartLive').disabled = false; $('btnFastTrain').disabled = false; $('btnTrainStop').disabled = true;
    $('trainLive').classList.add('hidden');
    updateTrainMsg(t('trainSessionDone'), t('trainSummaryFmt', { hits: sm.hits, shots: sm.shots, xp: sm.xp }), 4500, 'levelup');
    state.audio.game();
    saveTraining(); updateTrainPanel();
  }
}
function stopTrainingLive() {
  const ses = state.trainingSession; if (!ses) return;
  ses.live = false; ses.phase = 'idle'; ses.ball.active = false;
  state.train.active = null;
  $('trainLive').classList.add('hidden');
  $('btnStartLive').disabled = false; $('btnFastTrain').disabled = false; $('btnTrainStop').disabled = true;
  updateTrainMsg('', '', 0);
}
function startTrainingLive() {
  const ses = state.trainingSession; if (!ses) return;
  state.audio.ensure();
  ses.reset(12);
  state.train = { active: null, traj: [], marks: [], swing: [0, 0] };
  $('trainProgressBar').style.width = '0%'; $('trainProgressText').textContent = t('trainShotNo', { i: 0, n: ses.totalShots });
  $('trainLive').classList.remove('hidden');
  $('btnStartLive').disabled = true; $('btnFastTrain').disabled = true; $('btnTrainStop').disabled = false;
  updateTrainMsg('', '', 0);
}
function runFastTraining() {
  const ses = state.trainingSession; if (!ses) return;
  if (ses.live) stopTrainingLive();
  const before = { p1: state.training.p1.level, p2: state.training.p2.level };
  const sum = ses.fastTrain(24);
  saveTraining(); updateTrainPanel();
  const ups = (sum.levelUps.p1 || 0) + (sum.levelUps.p2 || 0);
  updateTrainMsg(t('trainSessionDone'), t('trainSummaryFmt', { hits: sum.hits, shots: sum.shots, xp: state.training.p1.xp + state.training.p2.xp }) + (ups ? ` · ${t('trainLevelUp')}!` : ''), 3600, ups ? 'levelup' : 'hit');
  if (ups) state.audio.levelUp(); else state.audio.trainHit();
  state.train.active = null; state.train.traj = []; state.train.marks = [];
  void before;
}
function leaveTraining() {
  const ses = state.trainingSession;
  if (ses) { ses.live = false; ses.ball.active = false; }
  state.trainingSession = null; state.train.active = null; state.train.traj = []; state.train.marks = [];
  saveTraining();
  gotoMenu();
}
function updateTraining(dtReal, ts) {
  const ses = state.trainingSession, sc = state.scene; if (!ses || !sc) return;
  if (ses.live && !state.paused) ses.update(Math.min(0.08, dtReal));
  for (let i = 0; i < 2; i++) if (state.train.swing[i] > 0) state.train.swing[i] = Math.max(0, state.train.swing[i] - dtReal);
  const plan = state.train.active;
  const c = ses.court;
  if (c.shape === 'sphere') {
    // Küre antrenmanı: robotlar ev yönlerinde (atış yapan kendi başlangıç yönünde), top 3B mutlak
    const hd = [c.homeDir(0), c.homeDir(1)];
    let r1 = { dir: hd[0], swing: state.train.swing[0] }, r2 = { dir: hd[1], swing: state.train.swing[1] };
    if (plan) { const d = plan.fromDir || dirOf(plan.from); if (plan.shooter === 0) r1 = { dir: d, swing: state.train.swing[0] }; else r2 = { dir: d, swing: state.train.swing[1] }; }
    let ball = null;
    if (ses.live && ses.ball.active) {
      const bp = ses.ball.state.pos; ball = [bp[0], bp[1], bp[2]];
      state.train.traj.push({ x: bp[0], y: bp[1], z: bp[2], f: (plan ? plan.index + 1 : 1), p: plan ? plan.shooter : 0 });
      if (state.train.traj.length > 500) state.train.traj.shift();
    }
    sc.updateFrame({ ball, robots: [r1, r2], traj: state.train.traj, bounceMarks: state.train.marks, pred: null, showTrails: true, showPrediction: false });
    sc.setHeatVisible(false);
    sc.updateCamera(dtReal, ball || [0, 0, c.Rc]);
    sc.render();
    void ts;
    return;
  }
  // robotlar
  const p1 = c.homePos(0), p2 = c.homePos(1);
  let r1 = { x: p1[0], z: p1[1], swing: state.train.swing[0], vx: 0, vz: 0 };
  let r2 = { x: p2[0], z: p2[1], swing: state.train.swing[1], vx: 0, vz: 0 };
  if (plan) {
    const from = { x: plan.from[0], z: plan.from[2] };
    if (plan.shooter === 0) r1 = { x: from.x, z: from.z, swing: state.train.swing[0], vx: 0, vz: 0 }; else r2 = { x: from.x, z: from.z, swing: state.train.swing[1], vx: 0, vz: 0 };
  }
  // top & iz
  let ball = null;
  if (ses.live && ses.ball.active) {
    ball = [ses.ball.state.pos[0], ses.ball.state.pos[1], ses.ball.state.pos[2]];
    state.train.traj.push({ x: ball[0], y: ball[1], z: ball[2], f: (plan ? plan.index + 1 : 1), p: plan ? plan.shooter : 0 });
    if (state.train.traj.length > 400) state.train.traj.shift();
  }
  sc.updateFrame({ ball, robots: [r1, r2], traj: state.train.traj, bounceMarks: state.train.marks, pred: null, showTrails: true, showPrediction: false });
  sc.setHeatVisible(false);
  if (sc.clock !== undefined) { /* scene kendi saatini updateCamera'de ilerletir */ }
  sc.updateCamera(dtReal, ball || [0, 1, 0]);
  sc.render();
  void ts;
}

// ---------------------------------------------------------------------------
// Klavye & düğmeler
// ---------------------------------------------------------------------------
function togglePause() {
  if (state.screen !== 'game' || state.replay) return;
  state.paused = !state.paused;
  $('btnPause').textContent = state.paused ? '▶' : '❚❚';
  if (state.paused) bannerShow(t('pausedBadge'), '', 'info', 0); else if (state.engine && state.engine.phase !== 'point_over' && state.engine.phase !== 'game_over') bannerHide();
}
function setCamera(mode) {
  // 'orbit'e dönüşte setCameraMode kaydedilmiş kullanıcı görünümünü geri yükler (yoksa varsayılan kadraj);
  // burada ayrıca _fitOrbit çağırmak kullanıcının döndürdüğü/zoomladığı görünümü sıfırlardı.
  state.cameraMode = mode; state.scene.setCameraMode(mode); $('selCamera').value = mode;
}
function toggleUiFlag(flag) {
  state.ui[flag] = !state.ui[flag];
  syncUiButtons();
  if (flag === 'heatmap' && state.ui.heatmap) updateHeatTexture(true);
  if (flag === 'prediction' && !state.ui.prediction) { /* scene bir sonraki karede gizler */ }
}
function wireEvents() {
  // menü
  $('btnStartMatch').addEventListener('click', () => { state.audio.ensure(); startMatch({ human: false }); });
  $('btnStartHuman').addEventListener('click', () => { state.audio.ensure(); startMatch({ human: true }); });
  $('btnOpenSettings').addEventListener('click', openSettings);
  $('btnOpenRules').addEventListener('click', openRules);
  $('btnOpenTraining').addEventListener('click', openTraining);
  $('btnOpenReport').addEventListener('click', () => { if (state.lastEngine && state.lastEngine.match.matchOver) showReport(state.lastEngine); else showToast(t('noReport'), 2400); });
  // ayarlar
  $('btnSettingsClose').addEventListener('click', () => gotoMenu());
  $('btnApplySettings').addEventListener('click', applySettingsFromForm);
  $('btnResetSettings').addEventListener('click', resetSettingsForm);
  $('btnRulesClose').addEventListener('click', () => gotoMenu());
  // üst bar
  $('btnLang').addEventListener('click', toggleLang);
  $('btnSoundTop').addEventListener('click', toggleSound);
  // ayar formu — gezegen
  const onPlanetEdit = (kind, id) => () => {
    const draft = state.draft; if (!draft) return;
    try {
      if (kind === 'param') {
        let a = $('setParamA').value, b = $('setParamB').value;
        if (a === b) { if (id === 'setParamA') b = ({ R: 'M', M: 'R', g: 'rho', rho: 'g' })[a]; else a = ({ R: 'M', M: 'R', g: 'rho', rho: 'g' })[b]; $('setParamA').value = a; $('setParamB').value = b; }
        const pr = Planet.fromParameters({ [a]: readParamFromForm(a), [b]: readParamFromForm(b) });
        // yalnızca R/M/g/ρ alanlarını senkronla (dönme modeli, basıklık, atmosfer forma dokunulmadan korunur)
        $('setR').value = fmtNum(pr.radius / 1000, 9); $('setM').value = fmtNum(pr.mass, 10);
        $('setG').value = fmtNum(pr.g, 9); $('setRho').value = fmtNum(pr.density, 9);
        draft.planet = planetFormDescriptor(); draft.isPreset = false; draft.presetKey = null;
        applyPlanetLocks();
      } else if (kind === 'atmo') {
        if (draft.isPreset) {
          draft.planet = { ...draft.planet, atmosphere: { enabled: $('setAtmo').checked, rho0: Number($('setRho0').value) || 0, scale_height: (Number($('setH').value) || 8.5) * 1000, top_altitude: (Number($('setTop').value) || 100) * 1000, reference: '' } };
          refreshFromDraftPlanet({ keepAtmoFields: true }); updateEnvReadout(); updateCourtReadout();
        } else {
          draft.planet = planetFormDescriptor(); refreshFromDraftPlanet({ keepAtmoFields: true }); updateEnvReadout(); updateCourtReadout();
        }
      } else {
        draft.planet = planetFormDescriptor(); draft.isPreset = false; draft.presetKey = null;
        const pr = buildPlanetDesc(draft.planet); writePlanetFields(pr);
      }
      $('setPlanetPreset').value = draft.isPreset ? draft.presetKey : '__custom__';
      updateEnvReadout();
    } catch (e) { $('setEnvReadout').textContent = '⚠ ' + e.message; }
  };
  for (const id of ['setR', 'setM', 'setG', 'setRho', 'setParamA', 'setParamB']) $(id).addEventListener('change', onPlanetEdit('param', id));
  for (const id of ['setRotMode', 'setRotPeriod', 'setRetro', 'setFlattening', 'setJ2']) $(id).addEventListener('change', onPlanetEdit('other', id));
  for (const id of ['setAtmo', 'setRho0', 'setH', 'setTop']) $(id).addEventListener('change', onPlanetEdit('atmo', id));
  $('setPlanetPreset').addEventListener('change', () => {
    const draft = state.draft; if (!draft) return;
    const key = $('setPlanetPreset').value;
    if (key === '__custom__') {
      draft.planet = planetFormDescriptor(); draft.isPreset = false; draft.presetKey = null;
      refreshFromDraftPlanet(); updateEnvReadout();
    } else {
      const desc = { preset: key };
      if (key === 'moon') desc.atmosphere = deep(DEFAULT_PLANET.atmosphere);
      draft.planet = desc; draft.isPreset = true; draft.presetKey = key; draft.presetName = PRESETS[key]?.name || key;
      refreshFromDraftPlanet(); updateEnvReadout();
    }
  });
  // kort
  $('setCourtShape').addEventListener('change', () => { syncCourtShapeFields($('setCourtShape').value); updateCourtReadout(); });
  for (const id of ['setSphereRadius', 'setSphereNetHeight']) $(id).addEventListener('input', updateCourtReadout);
  $('setCourtPreset').addEventListener('change', () => {
    const scales = { moon: 2.0, standard: 1.0, large: 2.5, compact: 0.72 };
    const v = $('setCourtPreset').value; if (scales[v] !== undefined) $('setScale').value = String(scales[v]);
    updateCourtReadout();
  });
  $('setScale').addEventListener('input', () => { syncCourtPresetFromScale(); updateCourtReadout(); });
  for (const id of ['setNetHeight', 'setSurface', 'setRestitution', 'setFriction']) $(id).addEventListener('input', updateCourtReadout);
  $('setSurface').addEventListener('change', updateCourtReadout);
  // oyun HUD
  $('btnPause').addEventListener('click', togglePause);
  $('selSpeed').addEventListener('change', () => { state.speed = Number($('selSpeed').value) || 1; });
  $('selCamera').addEventListener('change', () => setCamera($('selCamera').value));
  $('btnPrediction').addEventListener('click', () => toggleUiFlag('prediction'));
  $('btnTrails').addEventListener('click', () => toggleUiFlag('trails'));
  $('btnHeat').addEventListener('click', () => toggleUiFlag('heatmap'));
  $('btnReplay').addEventListener('click', replayLastPoint);
  $('btnSkipReplay').addEventListener('click', () => endReplay({ skipped: true }));
  $('btnGameMenu').addEventListener('click', () => {
    // maçı kaydet (rapor için son motor) ve menüye dön
    if (state.engine && state.engine.match.history.length > 0) state.lastEngine = state.engine;
    state.engine = null; state.replay = null; $('replayBadge').classList.add('hidden'); bannerHide();
    gotoMenu();
  });
  // rapor indir
  $('btnDlSvg').addEventListener('click', () => reportDownload('svg'));
  $('btnDlPng').addEventListener('click', () => reportDownload('png'));
  $('btnDlDxf').addEventListener('click', () => reportDownload('dxf'));
  $('btnReportClose').addEventListener('click', () => gotoMenu());
  // antrenman
  $('btnStartLive').addEventListener('click', startTrainingLive);
  $('btnFastTrain').addEventListener('click', runFastTraining);
  $('btnTrainStop').addEventListener('click', stopTrainingLive);
  $('btnTrainBack').addEventListener('click', leaveTraining);
  // klavye
  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (state.screen === 'game') {
      const humanOn = state.humanMatch && state.human.enabled;
      if (e.key === ' ') { // insan modunda Boşluk = vuruş (HumanController); AI vs AI'da duraklat
        if (humanOn) return;
        e.preventDefault(); if (state.replay) return; togglePause();
      } else if (e.key === 'Escape' && state.replay) { endReplay({ skipped: true }); }
      else if ((e.key === 'c' || e.key === 'C') && !state.replay) { const order = cameraOrder(); const i = order.indexOf(state.cameraMode); setCamera(order[(i + 1) % order.length]); }
      else if ((e.key === 'r' || e.key === 'R') && !state.replay) replayLastPoint();
      else if ((e.key === 'h' || e.key === 'H')) toggleUiFlag('heatmap');
      else if ((e.key === 'p' || e.key === 'P')) toggleUiFlag('prediction');
    } else if (e.key === 'Escape') {
      if (state.screen === 'settings' || state.screen === 'rules' || state.screen === 'report') gotoMenu();
    }
  });
  window.addEventListener('resize', () => { if (state.scene) state.scene.resize(); });
  // ilk kullanıcı etkileşiminde ses bağlamını aç
  const unlock = () => { state.audio.ensure(); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);
}

// ---------------------------------------------------------------------------
// Ana döngü & başlatma
// ---------------------------------------------------------------------------
function frame(ts) {
  const now = ts || performance.now();
  const dtReal = state.lastTs ? clamp((now - state.lastTs) / 1000, 0.001, 0.08) : 0.016;
  state.lastTs = now;
  try {
    if (state.screen === 'game') {
      if (state.replay && state.replay.active) updateReplay(dtReal);
      stepGame(dtReal);
      renderGame(dtReal);
      state.hudAcc += dtReal;
      if (state.hudAcc >= 0.1) { state.hudAcc = 0; updateHud(); }
    } else if (state.screen === 'training') {
      updateTraining(dtReal, now);
    } else if (state.scene) {
      // menü / ayarlar / kurallar / rapor arka planı
      state.scene.updateFrame({ ball: null, robots: state.scene.idleRobots(), traj: [], bounceMarks: [], pred: null, showTrails: false, showPrediction: false });
      state.scene.updateCamera(dtReal, state.scene.shape === 'sphere' ? [0, 0, state.scene.court.Rc] : [0, 1, 0]);
      state.scene.render();
    }
  } catch (e) {
    if (!state._errShown) { console.error(e); state._errShown = true; showBannerError(e); }
  }
  requestAnimationFrame(frame);
}
function init() {
  applyUiFromSettings();
  state.audio.setEnabled(!!state.settings.ui.sound);
  state.scene = new Scene3D($('stage-bg'));
  // 1. şahıs denetleyicisi: fare kilidi + WASD + nişan/vuruş (tuval üzerinde)
  state.human.attach(state.scene.renderer.domElement, {
    isPaused: () => state.paused || !!(state.replay && state.replay.active) || state.screen !== 'game',
    onShot: () => updateHumanHud(),
    onLock: (l) => { state.humanLocked = l; updateHumanHud(); },
    onToss: () => {}, onSwing: () => {},
  });
  wireEvents();
  fillCameraSelects();
  fillShotChips();
  refreshLanguage();
  // ilk açılışta önizleme dünyası
  try { state.preview = null; buildPreviewWorld(); } catch (e) { showBannerError(e); }
  updateTopInfo(); updateMenuSetup();
  $('selSpeed').value = '1'; state.speed = 1;
  if (!(state.settings.ui.sound)) { /* ses kapalı */ }
  requestAnimationFrame(frame);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
