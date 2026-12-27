#!/usr/bin/env python3
"""OrbitTennis — Playwright uçtan uca test (gerçek Chromium, WebGL/swiftshader).

Kapsam: KÜRE-GEZEGEN kort (varsayılan) + düz kort seçeneği; menü, TR/EN, ayarlar,
antrenman (küre), maç, kameralar, HUD, tekrar, rapor (ısı haritası, SVG/PNG/DXF), mobil.

Kullanım:
    # sunucu:  cd tenis && python3 -m http.server 8090
    # test:    cd tenis && python3 tests/e2e_tenis.py
    # farklı adres: ORBIT_TENIS_BASE=http://127.0.0.1:8090/ python3 tests/e2e_tenis.py
    # çıktı klasörü: ORBIT_TENIS_TMP=$HOME/tenis_out python3 tests/e2e_tenis.py
Gereksinim: pip install playwright && python3 -m playwright install chromium
"""
import json, os, sys, tempfile, time
from playwright.sync_api import sync_playwright

BASE = os.environ.get('ORBIT_TENIS_BASE', 'http://127.0.0.1:8090/')
TMP = os.environ.get('ORBIT_TENIS_TMP') or tempfile.mkdtemp(prefix='orbit_tenis_e2e_')
os.makedirs(TMP, exist_ok=True)
SHOT = os.path.join(TMP, 'shots'); os.makedirs(SHOT, exist_ok=True)
RESULTS, ERRORS = [], []
print('BASE', BASE, 'TMP', TMP)

def chk(name, cond, extra=''):
    RESULTS.append((name, bool(cond), str(extra)[:400]))
    print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)[:400]) if (extra and not cond) else ''))

def attach(page, tag):
    page.on('console', lambda m: ERRORS.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: ERRORS.append((tag, 'PAGEERROR ' + str(e))))
    page.on('requestfailed', lambda r: ERRORS.append((tag, 'REQFAIL ' + r.url)))

def no_errors(tag):
    errs = [e for e in ERRORS if e[0] == tag]
    chk(f'[{tag}] konsol/sayfa hatası yok', len(errs) == 0, errs[:3])

def js(page, expr, arg=None):
    return page.evaluate(expr) if arg is None else page.evaluate(expr, arg)

def select(page, sel, val):
    page.evaluate("([s,v])=>{const el=document.querySelector(s); el.value=v; el.dispatchEvent(new Event('change',{bubbles:true}));}", [sel, val])

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'])
        ctx = browser.new_context(viewport={'width': 1600, 'height': 1000}, accept_downloads=True)
        page = ctx.new_page()
        attach(page, 'main')
        page.goto(BASE + 'index.html', wait_until='networkidle', timeout=60000)
        page.wait_for_function("() => window.__tennis && window.__tennis.scene && window.__tennis.preview", timeout=30000)
        page.wait_for_timeout(1500)

        # ---------- 1. açılış & menü (varsayılan: KÜRE kort) ----------
        st = js(page, "() => ({screen: window.__tennis.screen, planet: window.__tennis.preview.planet.name, g: window.__tennis.preview.planet.surfaceGravityEffective(0), canvas: !!document.querySelector('#stage-bg canvas'), setup: document.querySelectorAll('#menuSetup .setup-item').length, top: document.getElementById('topInfo').textContent, title: document.title, shape: window.__tennis.scene.shape, Rc: window.__tennis.scene.court.Rc, net: window.__tennis.scene.court.netHeight, kchars: Object.keys(window.__tennis.scene.T).length, msetup: document.getElementById('menuSetup').textContent.replace(/\\s+/g,' ')})")
        chk('açılış: menü ekranı + Ay küre kortunun önizlemesi + WebGL tuvali', st['screen'] == 'menu' and st['planet'] == 'Ay' and st['canvas'] and st['setup'] == 6 and st['shape'] == 'sphere' and st['Rc'] == 15 and st['kchars'] >= 9, st)
        chk('varsayılan kurulum: Ay, etkin g≈1.624 m/s², ince kubbe havası ρ₀=0.6', abs(st['g'] - 1.6243) < 0.002 and 'g_eff=1.624' in st['top'] and 'ρ₀=0.6' in st['top'], st['top'])
        chk('varsayılan: küre R=15 m, TÜM GEZEGEN kort, file 1 m, AI Orta, ilk 4 oyun', 'Küre R=15 m' in st['top'] and 'tüm gezegen kort' in st['top'] and 'file 1 m' in st['top'] and 'AI Orta' in st['top'] and 'ilk 4 oyun' in st['top'], st['top'])
        chk('menü kurulum kartı: Küre · R=15 m · tüm gezegen kort · file 1 m · sert kort', 'Küre · R=15 m' in st['msetup'] and 'tüm gezegen kort' in st['msetup'] and 'file 1 m' in st['msetup'] and 'Sert kort' in st['msetup'], st['msetup'][:300])
        page.screenshot(path=SHOT + '/menu.png')

        # ---------- 2. dil & kurallar ----------
        page.click('#btnLang'); page.wait_for_timeout(400)
        en = js(page, "() => ({lang: window.__tennis.lang, lead: document.querySelector('.menu-panel .lead').textContent.slice(0,80), start: document.getElementById('btnStartMatch').textContent, top: document.getElementById('topInfo').textContent.slice(0,80), setup: document.getElementById('menuSetup').textContent.replace(/\\s+/g,' ').slice(0,120)})")
        chk('dil: TR→EN menü, düğmeler, üst bilgi ve kurulum kartı çevrildi', en['lang'] == 'en' and 'WHOLE SURFACE of a small Moon-planet' in en['lead'] and en['start'] == 'Start Match' and 'Moon' in en['top'] and 'Sphere R=15 m' in en['top'] and 'whole-planet court' in en['top'] and 'Sphere · R=15 m' in en['setup'] and 'whole-planet court' in en['setup'], en)
        page.click('#btnOpenRules'); page.wait_for_timeout(350)
        ru = js(page, "() => ({h2: document.querySelector('#screen-rules h2').textContent, h3: document.querySelector('#rulesBody h3').textContent, hasFlex: document.getElementById('rulesBody').textContent.includes('returning ball'), hasSphere: document.getElementById('rulesBody').textContent.includes('Whole-planet court') && document.getElementById('rulesBody').textContent.includes('WHOLE SURFACE')})")
        chk('kurallar sayfası (EN): başlık, esnek sekme kuralı ve tüm gezegen kort maddesi', ru['h2'] == 'Rules & Thought Experiment' and ru['h3'] == 'Tennis in the future' and ru['hasFlex'] and ru['hasSphere'], ru)
        page.click('#btnRulesClose'); page.wait_for_timeout(300)
        page.click('#btnLang'); page.wait_for_timeout(400)
        tr = js(page, "() => ({lang: window.__tennis.lang, start: document.getElementById('btnStartMatch').textContent, hint: document.getElementById('btnOpenRules').textContent})")
        chk('dil: EN→TR geri döndü', tr['lang'] == 'tr' and tr['start'] == 'Maçı Başlat' and 'Kurallar' in tr['hint'], tr)

        # ---------- 3. ayarlar ----------
        page.click('#btnOpenSettings'); page.wait_for_timeout(500)
        f0 = js(page, "() => ({screen: window.__tennis.screen, preset: setPlanetPreset.value, R: setR.value, G: setG.value, rho: setRho.value, rot: setRotMode.value, atmo: setAtmo.checked, rho0: setRho0.value, H: setH.value, top: setTop.value, shape: setCourtShape.value, Rc: setSphereRadius.value, hNet: setSphereNetHeight.value, visFlat: !document.getElementById('fldScale').classList.contains('hidden'), visSphere: !document.getElementById('fldSphereRadius').classList.contains('hidden'), visNetFlat: !document.getElementById('fldNetHeight').classList.contains('hidden'), surface: setSurface.value, ro: [setR.readOnly, setM.readOnly, setG.readOnly, setRho.readOnly], env: setEnvReadout.textContent, court: setCourtReadout.textContent})")
        chk('ayarlar: varsayılan Ay formu (R=1737.4 km, ρ₀=0.6, H=8 km, tavan 20 km)', f0['preset'] == 'moon' and f0['R'] == '1737.4' and f0['atmo'] and f0['rho0'] == '0.6' and f0['H'] == '8' and f0['top'] == '20' and f0['ro'] == [False, False, True, True], f0)
        chk('ayarlar: varsayılan kort şekli küre (R=15 m, ekvator filesi 1 m); düz kort alanları gizli', f0['shape'] == 'sphere' and f0['Rc'] == '15' and f0['hNet'] == '1' and (not f0['visFlat']) and f0['visSphere'] and (not f0['visNetFlat']), f0)
        chk('ayarlar: küre okuması TÜM YÜZEY oyun alanı, çevre 94.248 m, kutuptan kutuba 47.124 m, alan 2827.43 m², μ=g·R²', 'Küre R=15 m' in f0['court'] and 'TÜM YÜZEY oyun alanı' in f0['court'] and 'çevre 94.248 m' in f0['court'] and 'kutuptan kutuba 47.124 m' in f0['court'] and 'yüzey alanı 2827.43 m²' in f0['court'] and 'file ekvator halkası 1 m' in f0['court'] and 'servis yayı 8.744 m' in f0['court'] and 'μ = g·R² = 365.46' in f0['court'], f0['court'])
        chk('ayarlar: ortam özeti g_eff 1.6243, Magnus etkin', '1.6243' in f0['env'] and 'etkin' in f0['env'], f0['env'])
        page.screenshot(path=SHOT + '/settings.png')
        # küre yarıçapı / file değişince okuma güncellenir
        page.fill('#setSphereRadius', '12'); page.locator('#setSphereRadius').blur(); page.wait_for_timeout(250)
        page.fill('#setSphereNetHeight', '1.4'); page.locator('#setSphereNetHeight').blur(); page.wait_for_timeout(250)
        cr = js(page, "() => setCourtReadout.textContent")
        chk('ayarlar: küre R=12 m, file 1.4 m → çevre 75.398 m, kutuptan kutuba 37.699 m, alan 1809.56 m², μ = g·R² = 233.89', 'Küre R=12 m' in cr and 'çevre 75.398 m' in cr and 'kutuptan kutuba 37.699 m' in cr and 'yüzey alanı 1809.56 m²' in cr and 'file ekvator halkası 1.4 m' in cr and '233.89' in cr, cr)
        select(page, '#setPlanetPreset', 'earth'); page.wait_for_timeout(400)
        e = js(page, "() => ({rot: setRotMode.value, G: setG.value, R: setR.value, atmo: setAtmo.checked, rho0: setRho0.value, env: setEnvReadout.textContent, court: setCourtReadout.textContent})")
        chk('ayarlar: Dünya preseti → dönen+basık, g=9.8203, g_eff=9.7803, 1.225 kg/m³', e['rot'] == 'rotating_oblate' and abs(float(e['G']) - 9.82025) < 1e-4 and '9.7803' in e['env'] and e['atmo'] and e['rho0'] == '1.225', e)
        chk('ayarlar: küre çekimi gezegen ayarından gelir (Dünya → μ = 9.7803·12² = 1408.4)', 'g_eff = 9.7803' in e['court'] and '1408.4' in e['court'], e['court'])
        page.fill('#setR', '7000'); page.locator('#setR').blur(); page.wait_for_timeout(350)
        e2 = js(page, "() => ({preset: setPlanetPreset.value, R: setR.value, G: setG.value, rho: setRho.value, atmo: setAtmo.checked, rho0: setRho0.value, rot: setRotMode.value, env: setEnvReadout.textContent})")
        g_exp = 6.67430e-11 * 5.972168494e24 / (7000e3) ** 2
        chk('ayarlar: R=7000 km yazınca g=GM/R² ve ρ türetildi, özel gezegene geçti, atmosfer korundu', e2['preset'] == '__custom__' and abs(float(e2['G']) - g_exp) < 1e-3 and abs(float(e2['rho']) - 4156.7) < 0.5 and e2['atmo'] and e2['rho0'] == '1.225' and e2['rot'] == 'rotating_oblate', e2)
        select(page, '#setParamA', 'g'); page.wait_for_timeout(120); select(page, '#setParamB', 'rho'); page.wait_for_timeout(120)
        page.fill('#setG', '9.81'); page.locator('#setG').blur(); page.wait_for_timeout(350)
        e3 = js(page, "() => ({R: setR.value, M: setM.value, G: setG.value, ro: [setR.readOnly,setM.readOnly,setG.readOnly,setRho.readOnly]})")
        R_exp = 3 * 9.81 / (4 * 3.141592653589793 * 6.67430e-11 * 4156.70613)
        chk('ayarlar: g+ρ çifti → R = 3g/(4πGρ) ve M = gR²/G türetildi; R,M kilitli', e3['ro'] == [True, True, False, False] and abs(float(e3['R']) - R_exp / 1000) < 0.05 and abs(float(e3['M']) - 9.81 * R_exp ** 2 / 6.67430e-11) / float(e3['M']) < 1e-3, (e3, R_exp))
        select(page, '#setPlanetPreset', 'moon'); page.wait_for_timeout(400)
        m = js(page, "() => ({preset: setPlanetPreset.value, atmo: setAtmo.checked, rho0: setRho0.value, H: setH.value, top: setTop.value, G: setG.value})")
        chk('ayarlar: Ay presetine dönünce ince kubbe havası (ρ₀=0.6, H=8, tavan 20) geri gelir', m['preset'] == 'moon' and m['atmo'] and m['rho0'] == '0.6' and m['H'] == '8' and m['top'] == '20' and abs(float(m['G']) - 1.6243) < 0.002, m)
        page.click('#btnResetSettings'); page.wait_for_timeout(350)
        r0 = js(page, "() => ({preset: setPlanetPreset.value, shape: setCourtShape.value, Rc: setSphereRadius.value, hNet: setSphereNetHeight.value, rho0: setRho0.value, games: setGamesToWin.value, replay: setAutoReplay.checked})")
        chk('ayarlar: varsayılana sıfırla (Ay, küre R=15, file 1 m, oyun 4, otomatik tekrar açık)', r0['preset'] == 'moon' and r0['shape'] == 'sphere' and r0['Rc'] == '15' and r0['hNet'] == '1' and r0['rho0'] == '0.6' and r0['games'] == '4' and r0['replay'] is True, r0)
        # düz kort alanları: şekil = flat → ölçek/file/preset görünür
        select(page, '#setCourtShape', 'flat'); page.wait_for_timeout(300)
        fl = js(page, "() => ({visFlat: !document.getElementById('fldScale').classList.contains('hidden'), visSphere: !document.getElementById('fldSphereRadius').classList.contains('hidden'), visNetFlat: !document.getElementById('fldNetHeight').classList.contains('hidden'), court: setCourtReadout.textContent})")
        chk('ayarlar: şekil "Düz kort" → ölçek/file alanları görünür, küre alanları gizli, okuma düz kort (×2 → 47.54×16.46 m)', fl['visFlat'] and (not fl['visSphere']) and fl['visNetFlat'] and '47.54 × 16.46 m' in fl['court'] and 'servis çizgisi 12.8 m' in fl['court'] and 'file 0.914 m' in fl['court'], fl)
        select(page, '#setCourtPreset', 'standard'); page.wait_for_timeout(250)
        c1 = js(page, "() => ({scale: setScale.value, readout: setCourtReadout.textContent})")
        chk('ayarlar: standart düz kort ×1 → 23.77×8.23 m, servis 6.4 m, file 0.914 m', c1['scale'] == '1' and '23.77 × 8.23 m' in c1['readout'] and '6.4 m' in c1['readout'], c1)
        page.fill('#setScale', '1.5'); page.locator('#setScale').blur(); page.wait_for_timeout(250)
        chk('ayarlar: özel ölçek 1.5 → kort seçimi "custom"', js(page, "() => setCourtPreset.value") == 'custom')

        # Dünya'da düz kortta hızlı maç (standart kort, tek oyun)
        select(page, '#setPlanetPreset', 'earth'); page.wait_for_timeout(300)
        select(page, '#setCourtPreset', 'standard'); page.wait_for_timeout(200)
        select(page, '#setGamesToWin', '1'); page.uncheck('#setAutoReplay'); page.wait_for_timeout(150)
        page.click('#btnApplySettings'); page.wait_for_timeout(700)
        ap = js(page, "() => ({screen: window.__tennis.screen, planet: window.__tennis.preview.planet.name, shape: window.__tennis.preview.court.shape, halfLength: window.__tennis.preview.court.halfLength, scene: window.__tennis.scene.shape, ls: !!localStorage.getItem('orbittennis.settings.v1'), top: document.getElementById('topInfo').textContent, setup: document.getElementById('menuSetup').textContent.replace(/\\s+/g,' ')})")
        chk('ayarlar: uygula → menü, önizleme Dünya + DÜZ ×1 kort, localStorage kaydı', ap['screen'] == 'menu' and ap['planet'] == 'Dünya' and ap['shape'] == 'flat' and abs(ap['halfLength'] - 11.885) < 1e-9 and ap['scene'] == 'flat' and ap['ls'], ap)
        chk('menü (düz): üst bilgi 23.77×8.23 m (×1); kurulum kartı "1× · 23.77×8.23 m" (küre değil)', '23.77×8.23 m (×1)' in ap['top'] and 'Küre' not in ap['top'] and '1× · 23.77×8.23 m' in ap['setup'] and 'Küre' not in ap['setup'], (ap['top'], ap['setup'][:160]))
        page.screenshot(path=SHOT + '/menu_flat.png')
        page.click('#btnStartMatch'); page.wait_for_timeout(1500)
        em = js(page, "() => { const e=window.__tennis.engine; return e ? {eng: e.constructor.name, phase:e.phase, planet:e.planet.name, g0:+e.g0.toFixed(4), hl:+e.court.halfLength.toFixed(3), shape:e.court.shape, atmo:e.phys.atmoOn, rho0:e.phys.rho0, dims:[e.planet.rotationMode, e.planet.flattening], scene: window.__tennis.scene.shape} : null; }")
        chk('Dünya ayarıyla DÜZ kort maçı: TennisEngine, g_eff≈9.78, ×1 kort 11.885 m, 1 atm hava, oblate', em and em['eng'] == 'TennisEngine' and em['phase'] == 'rally' and em['planet'] == 'Dünya' and abs(em['g0'] - 9.7803) < 0.005 and abs(em['hl'] - 11.885) < 1e-6 and em['atmo'] and abs(em['rho0'] - 1.225) < 1e-9 and em['scene'] == 'flat', em)
        page.wait_for_timeout(1200)
        page.screenshot(path=SHOT + '/game_earth_flat.png')
        page.click('#btnGameMenu'); page.wait_for_timeout(500)
        chk('oyun → Menü: motor bırakıldı, menü açıldı', js(page, "() => ({screen: window.__tennis.screen, engine: window.__tennis.engine, menu: !document.getElementById('screen-menu').classList.contains('hidden')})") == {'screen': 'menu', 'engine': None, 'menu': True})

        # ---------- 4. antrenman (AI eğitimi) — küre kort, varsayılanlar ----------
        page.click('#btnOpenSettings'); page.wait_for_timeout(450)
        page.click('#btnResetSettings'); page.wait_for_timeout(300)
        page.click('#btnApplySettings'); page.wait_for_timeout(700)
        page.click('#btnOpenTraining'); page.wait_for_timeout(1200)
        t0 = js(page, "() => ({screen: window.__tennis.screen, targets: window.__tennis.trainingSession.targets.length, ses: window.__tennis.trainingSession.constructor.name, shape: window.__tennis.scene.shape, panel: !document.getElementById('trainPanel').classList.contains('hidden'), cards: document.querySelectorAll('.robot-card').length, tvis: window.__tennis.scene.T.targetGroup.visible, xp: [window.__tennis.training.p1.xp, window.__tennis.training.p2.xp], c0: window.__tennis.trainingSession.targets.every(t => Array.isArray(t.dir) && t.dir.length === 3)})")
        chk('antrenman: ekran açıldı, KÜRE antrenmanı (SphereTrainingSession), 6 yüzey hedefi, 2 robot kartı', t0['screen'] == 'training' and t0['targets'] == 6 and t0['ses'] == 'SphereTrainingSession' and t0['shape'] == 'sphere' and t0['panel'] and t0['cards'] == 2 and t0['tvis'] and t0['c0'], t0)
        page.screenshot(path=SHOT + '/training_idle.png')
        page.click('#btnFastTrain'); page.wait_for_timeout(500)
        t1 = js(page, "() => ({xp: [window.__tennis.training.p1.xp, window.__tennis.training.p2.xp], lvl: [window.__tennis.training.p1.level, window.__tennis.training.p2.level], shots: [window.__tennis.training.p1.shots, window.__tennis.training.p2.shots], hits: [window.__tennis.training.p1.hits, window.__tennis.training.p2.hits], msg: document.getElementById('trainMsg').textContent, ls: JSON.parse(localStorage.getItem('orbittennis.training.v1') || 'null')})")
        chk('antrenman: hızlı eğitim (+24 atış) → XP ve seviye arttı, localStorage’a yazıldı', t1['shots'] == [12, 12] and t1['xp'][0] > 0 and t1['xp'][1] > 0 and t1['lvl'][0] >= 1 and t1['ls'] and t1['ls']['p1']['xp'] == t1['xp'][0] and 'Antrenman tamamlandı' in t1['msg'] and 12 <= t1['hits'][0] + t1['hits'][1] <= 24, t1)
        page.click('#btnStartLive'); page.wait_for_timeout(600)
        page.wait_for_function("() => { const s = window.__tennis.trainingSession; return s && s.live && s.phase === 'flight' && s.ball.active; }", timeout=20000)
        lv = js(page, "() => { const s=window.__tennis, ses=s.trainingSession; return {phase: ses.phase, active: !!s.train.active, fromDir: !!(s.train.active && s.train.active.fromDir), trajN: s.train.traj.length, shotNo: document.getElementById('trainShotNo').textContent, liveHidden: document.getElementById('trainLive').classList.contains('hidden'), btnDisabled: document.getElementById('btnStartLive').disabled}; }")
        chk('antrenman: canlı oturum başladı, top küre üzerinde uçuyor, hedef aktif, ilerleme çubuğu görünür', lv['phase'] == 'flight' and lv['active'] and lv['fromDir'] and lv['trajN'] > 2 and 'Atış 1/12' in lv['shotNo'] and not lv['liveHidden'] and lv['btnDisabled'], lv)
        page.wait_for_timeout(600)
        page.screenshot(path=SHOT + '/training_live.png')
        page.wait_for_function("() => { const s = window.__tennis.trainingSession; return s && s.shotIndex >= 1; }", timeout=40000)
        lh = js(page, "() => ({marks: window.__tennis.train.marks.length, markPos: !!(window.__tennis.train.marks[0] && window.__tennis.train.marks[0].pos && window.__tennis.train.marks[0].normal), msg: document.getElementById('trainMsg').textContent.slice(0, 40), idx: window.__tennis.trainingSession.shotIndex})")
        chk('antrenman: canlı atış sekmede tamamlandı → yüzeyde sekme işareti (3B konum + normal), XP mesajı', lh['marks'] == 1 and lh['markPos'] and lh['idx'] >= 1 and ('İSABET' in lh['msg'] or 'Iskaladı' in lh['msg']), lh)
        page.click('#btnTrainStop'); page.wait_for_timeout(300)
        page.click('#btnTrainBack'); page.wait_for_timeout(700)
        tb = js(page, "() => ({screen: window.__tennis.screen, panelHidden: document.getElementById('trainPanel').classList.contains('hidden'), top: document.getElementById('topInfo').textContent})")
        ms = js(page, "() => document.getElementById('menuSetup').textContent")
        lv2 = js(page, "() => [window.__tennis.training.p1.level, window.__tennis.training.p2.level, window.__tennis.training.p1.xp + window.__tennis.training.p2.xp]")
        chk('antrenman: durdur + geri → menü; menü kurulum kartında yeni AI seviyeleri', tb['screen'] == 'menu' and tb['panelHidden'] and max(lv2[0], lv2[1]) >= 1 and ('ORBIT-1 Sv %d' % lv2[0]) in ms and ('ORBIT-2 Sv %d' % lv2[1]) in ms, (tb['screen'], lv2, ms[:200]))
        page.screenshot(path=SHOT + '/menu_after_training.png')

        # ---------- 5. küre kortta maç + HUD + tekrar + rapor ----------
        page.click('#btnOpenSettings'); page.wait_for_timeout(450)
        page.click('#btnResetSettings'); page.wait_for_timeout(250)
        select(page, '#setGamesToWin', '1'); page.uncheck('#setAutoReplay'); page.wait_for_timeout(150)
        page.click('#btnApplySettings'); page.wait_for_timeout(600)
        page.click('#btnStartMatch'); page.wait_for_timeout(500)
        page.select_option('#selSpeed', '8')
        hud = js(page, "() => ({hud: !document.getElementById('hud').classList.contains('hidden'), speed: document.getElementById('selSpeed').value, cams: [...document.querySelectorAll('#selCamera option')].map(o=>o.value), pred: window.__tennis.ui.prediction, trails: window.__tennis.ui.trails, heat: window.__tennis.ui.heatmap, eng: window.__tennis.engine.constructor.name, shape: window.__tennis.scene.shape, Rc: window.__tennis.engine.court.Rc})")
        chk('oyun HUD (küre): SphereEngine, hız 8×, 5 kamera seçeneği, tahmin/izler açık, ısı kapalı', hud['hud'] and hud['eng'] == 'SphereEngine' and hud['shape'] == 'sphere' and hud['Rc'] == 15 and hud['speed'] == '8' and hud['cams'] == ['orbit', 'broadcast', 'follow', 'top', 'auto'] and hud['pred'] and hud['trails'] and not hud['heat'], hud)
        for cam in ['broadcast', 'follow', 'top', 'auto', 'orbit']:
            select(page, '#selCamera', cam); page.wait_for_timeout(300)
            ok = js(page, "(m) => window.__tennis.scene.cameraMode === m && window.__tennis.cameraMode === m", cam)
            if cam in ('broadcast', 'auto'): page.screenshot(path=SHOT + f'/game_sphere_{cam}.png')
            chk(f'kamera (küre): {cam} seçildi', ok)
        # serbest orbit (küre): dikey sınır yok → gezegenin altına inilebilir, yüzeye yakın zoom yapılabilir, hedef merkezde
        orb0 = js(page, "() => { const sc=__tennis.scene, c=sc.controls; return {minPolar: c.minPolarAngle, maxPolar: c.maxPolarAngle, minDist: +c.minDistance.toFixed(2), target: [c.target.x, c.target.y, c.target.z], dist: +sc.camera.position.distanceTo(c.target).toFixed(1)}; }")
        chk('serbest orbit (küre): dikey sınır yok (0.02…π−0.02), hedef gezegen merkezi, yüzeye yakın zoom (Rc×1.06)', abs(orb0['minPolar'] - 0.02) < 1e-6 and orb0['maxPolar'] > 3.1 and orb0['target'] == [0, 0, 0] and abs(orb0['minDist'] - 15.9) < 0.01 and orb0['dist'] > 30, orb0)
        page.mouse.move(800, 820); page.mouse.down()
        for i in range(1, 15): page.mouse.move(800, 820 - 560 * i / 14); page.wait_for_timeout(25)
        page.mouse.up(); page.wait_for_timeout(500)
        orb1 = js(page, "() => { const sc=__tennis.scene, p=sc.camera.position; return {y: +p.y.toFixed(1), lat: +(Math.asin(p.y / p.length()) * 180 / Math.PI).toFixed(0), dist: +p.distanceTo(sc.controls.target).toFixed(1)}; }")
        chk('serbest orbit: fareyle yukarı sürükle → kamera gezegenin altına iner (enlem < −60°)', orb1['y'] < -30 and orb1['lat'] < -60 and abs(orb1['dist'] - 55.2) < 3, orb1)
        page.mouse.move(800, 500)
        for i in range(18): page.mouse.wheel(0, -500); page.wait_for_timeout(55)
        page.wait_for_timeout(500)
        orb2 = js(page, "() => { const sc=__tennis.scene, c=sc.controls, p=sc.camera.position; return {dist: +p.distanceTo(c.target).toFixed(2), Rc: sc.court.Rc, outside: p.length() > sc.court.Rc + 0.5}; }")
        chk('serbest orbit: tekerlekle yüzeye yakınlaşılır (min mesafe Rc×1.06 = 15.9 m, gezegenin dışında kalır)', abs(orb2['dist'] - 15.9) < 0.05 and orb2['outside'], orb2)
        page.screenshot(path=SHOT + '/orbit_free_close.png')
        js(page, "() => { const sc=__tennis.scene; sc._orbitSaved = null; sc._fitOrbit(true); }"); page.wait_for_timeout(350)
        page.click('#btnPrediction'); page.wait_for_timeout(80)
        p1 = js(page, "() => window.__tennis.ui.prediction"); page.click('#btnPrediction'); page.wait_for_timeout(80)
        page.click('#btnTrails'); page.wait_for_timeout(80)
        tr1 = js(page, "() => window.__tennis.ui.trails"); page.click('#btnTrails'); page.wait_for_timeout(80)
        page.click('#btnHeat'); page.wait_for_timeout(600)
        h1 = js(page, "() => ({ui: window.__tennis.ui.heatmap, plane: window.__tennis.scene.T.heatPlane.visible, mapped: !!window.__tennis.scene.T.heatPlane.material.map, active: document.getElementById('btnHeat').classList.contains('active'), pos: window.__tennis.scene.T.heatPlane.geometry.attributes.position.count})")
        chk('HUD düğmeleri: tahmin/izler aç-kapa, ısı haritası küre yüzey kaplaması olarak açıldı', p1 is False and tr1 is False and h1['ui'] and h1['plane'] and h1['mapped'] and h1['active'] and h1['pos'] > 100, (p1, tr1, h1))
        page.wait_for_timeout(600); page.screenshot(path=SHOT + '/game_sphere_heat.png')
        page.click('#btnHeat'); page.wait_for_timeout(100)
        page.click('#btnPause'); page.wait_for_timeout(150)
        pz = js(page, "() => ({paused: window.__tennis.paused, btn: document.getElementById('btnPause').textContent, banner: document.getElementById('bannerMain').textContent})")
        page.click('#btnPause'); page.wait_for_timeout(150)
        chk('duraklat: durum + düğme + "DURAKLATILDI" bildirimi', pz['paused'] and pz['btn'] == '▶' and 'DURAKLATILDI' in pz['banner'], pz)
        kb = js(page, "() => { window.dispatchEvent(new KeyboardEvent('keydown', {key:'c'})); return window.__tennis.cameraMode; }")
        chk('klavye C: kamera modu döngüsü', kb == 'broadcast', kb)
        select(page, '#selCamera', 'orbit'); page.wait_for_timeout(100)
        # telemetri: küre yörünge elemanları metre cinsinden ve konik/eliptik
        tel = js(page, "() => { const e=window.__tennis.engine, t=e.telemetry(); return {sphere: t.sphere, Rc: t.planetRadius, els: t.els ? {conic: t.els.conic, a: t.els.a, e: t.els.e, rp: t.els.rp} : null, alt: t.altitude, hud: document.getElementById('orbitList').textContent, note: document.getElementById('orbitNote').textContent}; }")
        chk('telemetri (küre): osculating yörünge elemanları mini-gezegen (R=15 m) etrafında, HUD metre biriminde', tel['sphere'] and tel['Rc'] == 15 and tel['els'] and tel['els']['conic'] in ('elliptic', 'circular', 'hyperbolic', 'parabolic') and ' m' in tel['hud'] and 'km' not in tel['hud'], tel)

        # ilk sayının bitmesini bekle
        page.wait_for_function("() => window.__tennis.engine && window.__tennis.engine.match.history.length >= 1", timeout=180000)
        page.wait_for_timeout(300)
        pt = js(page, "() => { const e=window.__tennis.engine; return {phase:e.phase, pts:e.match.history.map(p=>({w:p.winner,r:p.reason,h:p.hits})), sb:[sbPoints1.textContent,sbPoints2.textContent], banner: document.getElementById('bannerMain').textContent, sub: document.getElementById('bannerSub').textContent, replay: !!window.__tennis.replay, heat: e.heat.total, trajN: e.traj.length, trajPos: e.traj.filter(s=>Array.isArray(s.pos)).length, marks: e.allBounces.filter(b=>Array.isArray(b.pos) && Array.isArray(b.dir)).length, xmap: e.traj.length > 0 && Math.abs(e.traj[e.traj.length-1].x) <= e.court.halfLength + 3, el: e.match.history.length}; }")
        chk('maç (küre): ilk sayı oynandı (geçmiş, 3B yörünge izi, yüzey sekme verisi + açılım koordinatı)', pt['el'] >= 1 and pt['trajN'] > 10 and pt['trajPos'] > 10 and pt['heat'] > 0 and pt['marks'] >= 1 and pt['xmap'], pt)
        chk('maç: skorboard puanı güncellendi (0 değil)', pt['sb'][0] != '0' or pt['sb'][1] != '0', pt)
        # manuel tekrar oynatma
        page.click('#btnReplay'); page.wait_for_timeout(500)
        rp = js(page, "() => ({replay: window.__tennis.replay ? {active: window.__tennis.replay.active, frames: window.__tennis.replay.frames.length, returnTo: window.__tennis.replay.returnTo} : null, badge: !document.getElementById('replayBadge').classList.contains('hidden'), fr0: window.__tennis.replay && window.__tennis.replay.frames[0] ? {ball: window.__tennis.replay.frames[0].ball.length, dir: window.__tennis.replay.frames[0].p0.length} : null})")
        chk('tekrar (küre): "Tekrar" düğmesi son sayıyı oynatıyor (rozet görünür; kareler 3B top + yön robotlar)', rp['replay'] and rp['replay']['active'] and rp['replay']['frames'] >= 6 and rp['badge'] and rp['fr0'] and rp['fr0']['ball'] == 3 and rp['fr0']['dir'] == 3, rp)
        page.screenshot(path=SHOT + '/replay.png')
        page.click('#btnSkipReplay'); page.wait_for_timeout(350)
        chk('tekrar: Atla → oyuna dönüldü', js(page, "() => ({replay: window.__tennis.replay, badge: document.getElementById('replayBadge').classList.contains('hidden'), screen: window.__tennis.screen})") == {'replay': None, 'badge': True, 'screen': 'game'})
        # maç sonu raporu bekle
        page.wait_for_function("() => window.__tennis.screen === 'report'", timeout=300000)
        page.wait_for_timeout(600)
        rep = js(page, "() => { const s=window.__tennis, e=s.lastEngine; return {shape: e.court.shape, Rc: e.court.Rc, games: e.match.games, winner: e.match.winner, pts: e.match.history.length, hidden: document.getElementById('screen-report').classList.contains('hidden'), svgLen: s.report?.svg?.length || 0, dxfLen: s.report?.dxf?.length || 0, hero: document.querySelector('.report-hero')?.textContent.replace(/\\s+/g,' '), rows: document.querySelectorAll('.stat-table tr').length, chips: document.querySelectorAll('.reason-chip').length, layers: [...document.querySelectorAll('#drawLayers input')].map(i=>i.dataset.drawlayer), svgEl: !!document.querySelector('#drawHost svg'), svgPaths: document.querySelectorAll('#drawHost svg .ly-paths polyline').length, svgHasSphereNote: (s.report?.svg || '').includes('Küre yüzeyi dünya haritası: x=R·β, y=R·α.'), svgHasUnroll: (s.report?.svg || '').includes('küre yüzeyi dünya haritası (tüm gezegen kort)'), svgWhole: (s.report?.svg || '').includes('TÜM GEZEGEN') && (s.report?.svg || '').includes('ekvator file halkası (360°)'), dxfHasSphere: (s.report?.dxf || '').includes('WHOLE PLANET SPHERE'), stats: {winners: e.match.stats.winners, errors: e.match.stats.unforcedErrors, fastest: e.match.stats.fastestShot.kmh}}; }")
        chk('rapor (küre): maç bitti (ilk 1 oyun), kazanan ve skor doğru, rapor ekranı açıldı', rep['shape'] == 'sphere' and rep['Rc'] == 15 and rep['winner'] in (0, 1) and rep['games'][rep['winner']] == 1 and rep['pts'] >= 4 and not rep['hidden'], rep)
        chk('rapor: başlık küre kort + R=15 m + tüm gezegen + file 1 m bilgisini içerir', 'Küre · R=15 m' in rep['hero'] and 'tüm gezegen kort' in rep['hero'] and 'file 1 m' in rep['hero'] and 'g=1.624' in rep['hero'], rep['hero'])
        chk('rapor: istatistik tablosu, neden çipleri, SVG (dünya haritası izdüşümleri + tüm gezegen notları) ve DXF üretildi', rep['rows'] == 7 and rep['chips'] >= 2 and rep['svgLen'] > 15000 and rep['dxfLen'] > 15000 and rep['svgEl'] and rep['svgPaths'] >= 4 and rep['layers'] == ['grid', 'paths', 'markers', 'dims', 'title'] and rep['svgHasSphereNote'] and rep['svgHasUnroll'] and rep['svgWhole'] and rep['dxfHasSphere'], rep)
        page.screenshot(path=SHOT + '/report.png')
        # ısı haritası canvas dolu mu?
        heat_px = js(page, "() => { const cv=document.getElementById('heatCanvas'); const d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data; let colored=0; for (let i=0;i<d.length;i+=4){ if (d[i]>60 || d[i+1]>100) colored++; } return {w: cv.width, h: cv.height, colored}; }")
        chk('rapor: ısı haritası tuvali çizildi (renkli hücreler var)', heat_px['w'] == 640 and heat_px['colored'] > 2000, heat_px)
        # teknik çizim katmanları
        page.uncheck('#drawLayers input[data-drawlayer="paths"]'); page.wait_for_timeout(200)
        lc = js(page, "() => document.getElementById('drawHost').className")
        page.check('#drawLayers input[data-drawlayer="paths"]'); page.wait_for_timeout(150)
        chk('rapor: teknik çizim katmanı kapatma (yörüngeler)', 'hide-paths' in lc, lc)
        # indirmeler
        dl_ok = {}
        for bid, ext in [('#btnDlSvg', 'svg'), ('#btnDlPng', 'png'), ('#btnDlDxf', 'dxf')]:
            with page.expect_download(timeout=25000) as dl:
                page.click(bid)
            d = dl.value; path = os.path.join(TMP, 'dl.' + ext); d.save_as(path)
            dl_ok[ext] = (d.suggested_filename, os.path.getsize(path))
        svg = open(os.path.join(TMP, 'dl.svg'), encoding='utf-8').read()
        png = open(os.path.join(TMP, 'dl.png'), 'rb').read()
        dxf = open(os.path.join(TMP, 'dl.dxf'), encoding='utf-8').read()
        chk('indirme: SVG (katmanlı, antetli, tüm gezegen dünya haritası)', dl_ok['svg'][0].endswith('.svg') and svg.startswith('<svg') and 'ly-paths' in svg and 'ly-title' in svg and 'TEKNİK ÇİZİM' in svg and 'küre yüzeyi dünya haritası' in svg and 'TÜM GEZEGEN' in svg and 'R=15 m' in svg and dl_ok['svg'][1] > 15000, dl_ok['svg'])
        chk('indirme: PNG (geçerli, > 100 KB)', dl_ok['png'][0].endswith('.png') and png[:8] == b'\x89PNG\r\n\x1a\n' and dl_ok['png'][1] > 100000, dl_ok['png'])
        chk('indirme: DXF R12 (AC1009, katmanlar, tüm gezegen küre, EOF)', dl_ok['dxf'][0].endswith('.dxf') and 'AC1009' in dxf and 'PATHS' in dxf and 'COURT' in dxf and 'WHOLE PLANET SPHERE' in dxf and 'R=15 m' in dxf and 'EOF' in dxf, dl_ok['dxf'])
        # rapordan son sayı tekrar
        page.click('#btnReportReplay'); page.wait_for_timeout(600)
        rr = js(page, "() => ({screen: window.__tennis.screen, replay: window.__tennis.replay ? {active: window.__tennis.replay.active, returnTo: window.__tennis.replay.returnTo} : null, reportHidden: document.getElementById('screen-report').classList.contains('hidden'), hudHidden: document.getElementById('hud').classList.contains('hidden')})")
        chk('rapor: "Son sayıyı tekrar oynat" → oyun görünümünde tekrar başlar', rr['screen'] == 'game' and rr['replay'] and rr['replay']['active'] and rr['replay']['returnTo'] == 'report' and rr['reportHidden'] and not rr['hudHidden'], rr)
        page.wait_for_timeout(500)
        page.click('#btnSkipReplay'); page.wait_for_timeout(450)
        chk('rapor: tekrar atlanınca rapora dönülür', js(page, "() => ({screen: window.__tennis.screen, replay: !!window.__tennis.replay, reportHidden: document.getElementById('screen-report').classList.contains('hidden')})") == {'screen': 'report', 'replay': False, 'reportHidden': False})
        page.click('#btnReportAgain'); page.wait_for_timeout(900)
        ag = js(page, "() => ({screen: window.__tennis.screen, hud: !document.getElementById('hud').classList.contains('hidden'), phase: window.__tennis.engine?.phase, pts: window.__tennis.engine?.match.history.length, games: window.__tennis.engine?.match.games, eng: window.__tennis.engine?.constructor.name})")
        chk('rapor: "Tekrar Oyna" yeni KÜRE maçı başlatır (skor sıfır)', ag['screen'] == 'game' and ag['hud'] and ag['pts'] == 0 and ag['games'] == [0, 0] and ag['eng'] == 'SphereEngine', ag)
        page.click('#btnGameMenu'); page.wait_for_timeout(500)
        # rapordaki maç menüden yeniden açılabiliyor mu?
        page.click('#btnOpenReport'); page.wait_for_timeout(600)
        chk('menü: "Maç Raporu" son maçın raporunu yeniden açar', js(page, "() => ({screen: window.__tennis.screen, svg: !!document.querySelector('#drawHost svg')})") == {'screen': 'report', 'svg': True})
        page.click('#btnReportClose'); page.wait_for_timeout(400)

        # ---------- 6. 1. ŞAHİS (AI vs İnsan) ----------
        page.click('#btnStartHuman'); page.wait_for_timeout(1600)
        hs = js(page, "() => ({hm: __tennis.humanMatch, btn: document.getElementById('btnStartHuman').textContent, idx: __tennis.engine.humanIdx, names: __tennis.engine.names, cam: __tennis.scene.cameraMode, fov: __tennis.scene.camera.fov, hen: __tennis.human.enabled, hudHuman: document.getElementById('hud').classList.contains('human-mode'), camOpts: [...document.querySelectorAll('#selCamera option')].map(o=>o.value), camVal: document.getElementById('selCamera').value, speedDis: document.getElementById('selSpeed').disabled, ownVis: __tennis.scene.T.robots[0]?.root.visible, aiVis: __tennis.scene.T.robots[1]?.root.visible, phase: __tennis.engine.phase, crosshair: getComputedStyle(document.getElementById('fpsCrosshair')).display, chips: document.querySelectorAll('#fpsShots .fps-shot').length})")
        chk('1. şahıs: menü butonu → SphereEngine(human:0), ad SEN–ORBIT-2, fps kamera (fov 68), hız kilitli', hs['hm'] and '1. Şahıs' in hs['btn'] and hs['idx'] == 0 and hs['names'] == ['SEN', 'ORBIT-2'] and hs['cam'] == 'fps' and hs['fov'] == 68 and hs['hen'] and hs['speedDis'], hs)
        chk('1. şahıs HUD: insan-modu sınıfı, nişangâh, 5 vuruş çipi, kamera listesinde fps seçili, kendi robot gizli / rakip görünür', hs['hudHuman'] and hs['crosshair'] != 'none' and hs['chips'] == 5 and hs['camOpts'] == ['fps', 'orbit', 'broadcast', 'follow', 'top', 'auto'] and hs['camVal'] == 'fps' and hs['ownVis'] is False and hs['aiVis'] is True, hs)
        rad = js(page, "() => { const cv=document.getElementById('fpsRadar'); if (!cv) return null; const d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data; let n=0; for (let i=3;i<d.length;i+=4) if (d[i]>10) n++; return {w:cv.width, h:cv.height, opaque:n}; }")
        chk('1. şahıs radarı çizildi (dünya haritası tuvali dolu)', rad and rad['w'] == 520 and rad['h'] == 280 and rad['opaque'] > 100000, rad)
        page.screenshot(path=SHOT + '/human_start.png')
        js(page, "() => { if (!__tennis.human.locked) { __tennis.human.locked = true; } }")  # headless'ta kilit gelmezse test için
        mv = "([dx,dy]) => document.dispatchEvent(new MouseEvent('mousemove', {movementX: dx, movementY: dy, bubbles: true}))"
        l0 = js(page, "() => ({yaw: +__tennis.human.yaw.toFixed(3), pitch: +__tennis.human.pitch.toFixed(3), a: (()=>{const a=__tennis.human.aim(); return {valid:a.valid, arc:+a.arcDeg.toFixed(1)};})()})")
        page.evaluate(mv, [120, -170]); page.wait_for_timeout(150)
        l1 = js(page, "() => ({yaw: +__tennis.human.yaw.toFixed(3), pitch: +__tennis.human.pitch.toFixed(3), a: (()=>{const a=__tennis.human.aim(); return {valid:a.valid, arc:+a.arcDeg.toFixed(1)};})()})")
        chk('1. şahıs nişan: varsayılan pitch −20° → kısa/geçersiz (37°); fare sağa+yukarı → yaw/pitch değişir, hedef rakip yarımküreye geçer (~95°)', abs(l0['yaw']) < 1e-6 and abs(l0['pitch'] + 0.35) < 0.01 and (not l0['a']['valid']) and abs(l0['a']['arc'] - 37) < 3 and l1['yaw'] > 0.2 and l1['pitch'] > 0 and l1['a']['valid'] and l1['a']['arc'] > 80, (l0, l1))
        js(page, "() => window.dispatchEvent(new KeyboardEvent('keydown', {key:'2', bubbles:true}))")
        chk('1. şahıs vuruş tipi: 2 → topspin (çip aktif)', js(page, "() => ({t: __tennis.human.shotType, chip: [...document.querySelectorAll('#fpsShots .fps-shot.active')].map(c=>c.dataset.shot)})") == {'t': 'topspin', 'chip': ['topspin']})
        page.wait_for_function("() => { const e=window.__tennis.engine; return e && e.phase==='serve' && e.match.server===0; }", timeout=30000)
        page.wait_for_timeout(250)
        pr = js(page, "() => ({prompt: document.getElementById('fpsPrompt').textContent, hidden: document.getElementById('fpsPrompt').classList.contains('hidden')})")
        chk('1. şahıs servis ipucu: "SERVİS: TIKLA / Boşluk" görünür', (not pr['hidden']) and 'SERVİS' in pr['prompt'], pr)
        page.screenshot(path=SHOT + '/human_serve.png')
        SC = "() => { const c=__tennis.scene.renderer.domElement; c.dispatchEvent(new MouseEvent('mousedown', {button:0, bubbles:true, cancelable:true})); }"
        page.evaluate(SC); page.wait_for_timeout(250)
        ts = js(page, "() => ({tossed: __tennis.engine.serve.tossed, pending: __tennis.human.servePending})")
        page.wait_for_function("() => { const e=window.__tennis.engine; return e.serve.hit && e.lastHit && e.lastHit.by===0 && e.lastHit.serve; }", timeout=30000)
        hit = js(page, "() => { const h=__tennis.engine.lastHit, d=h.landingDir; return {by:h.by, type:h.shotType, serve:h.serve, v:+h.speed.toFixed(2), landX:+d[0].toFixed(2), phase:__tennis.engine.phase}; }")
        chk('1. şahıs servis: tıkla → top havaya atılır, düşerken otomatik vurulur; topspin servis rakip yarımküreye (x>0) düşer', ts['tossed'] and ts['pending'] and hit['by'] == 0 and hit['serve'] and hit['type'] == 'topspin' and hit['landX'] > 0.3 and hit['phase'] == 'rally', (ts, hit))
        page.wait_for_timeout(700); page.screenshot(path=SHOT + '/human_rally.png')
        p0 = js(page, "() => __tennis.engine.ais[0].pos3.map(v=>+v.toFixed(2))")
        js(page, "() => window.dispatchEvent(new KeyboardEvent('keydown', {key:'w', bubbles:true}))"); page.wait_for_timeout(1200)
        js(page, "() => window.dispatchEvent(new KeyboardEvent('keyup', {key:'w', bubbles:true}))")
        p1 = js(page, "() => ({pos: __tennis.engine.ais[0].pos3.map(v=>+v.toFixed(2)), dist: +__tennis.scene.camera.position.length().toFixed(2), cam: __tennis.scene.cameraMode})")
        moved = ((p1['pos'][0] - p0[0]) ** 2 + (p1['pos'][1] - p0[1]) ** 2 + (p1['pos'][2] - p0[2]) ** 2) ** 0.5
        chk('1. şahıs hareket: W ile yüzeyde koşu (≥ 1 m), kamera göz hizasında (|konum| ≈ R+1.52 = 16.52 m)', moved >= 1.0 and abs(p1['dist'] - 16.52) < 0.06 and p1['cam'] == 'fps', (p0, p1, round(moved, 2)))
        page.screenshot(path=SHOT + '/human_moved.png')
        select(page, '#selCamera', 'orbit'); page.wait_for_timeout(450)
        orb = js(page, "() => ({cam: __tennis.scene.cameraMode, ownVis: __tennis.scene.T.robots[0]?.root.visible, hm: __tennis.humanMatch, fov: __tennis.scene.camera.fov})")
        select(page, '#selCamera', 'fps'); page.wait_for_timeout(350)
        orb2 = js(page, "() => ({cam: __tennis.scene.cameraMode, ownVis: __tennis.scene.T.robots[0]?.root.visible, fov: __tennis.scene.camera.fov})")
        chk('1. şahıs kamera değişimi: orbit → insan modu korunur, kendi robot görünür (fov 45); fps’e dönüş (fov 68, robot gizli)', orb['cam'] == 'orbit' and orb['ownVis'] is True and orb['hm'] and orb['fov'] == 45 and orb2['cam'] == 'fps' and orb2['ownVis'] is False and orb2['fov'] == 68, (orb, orb2))
        js(page, "() => { __tennis.human.releaseLock(); if (document.pointerLockElement) document.exitPointerLock(); __tennis.human.locked = false; }")
        page.wait_for_timeout(400)
        page.click('#btnGameMenu'); page.wait_for_timeout(700)
        m3 = js(page, "() => ({screen: __tennis.screen, hm: __tennis.humanMatch, hen: __tennis.human.enabled, humanCls: document.getElementById('hud').classList.contains('human-mode')})")
        chk('1. şahıs → Menü: insan modu kapanır (humanMatch false, denetleyici pasif, fps katmanı gizli)', m3['screen'] == 'menu' and (not m3['hm']) and (not m3['hen']) and (not m3['humanCls']), m3)
        page.click('#btnStartMatch'); page.wait_for_timeout(1300)
        ai2 = js(page, "() => ({idx: __tennis.engine.humanIdx, hm: __tennis.humanMatch, cam: __tennis.scene.cameraMode, opts: [...document.querySelectorAll('#selCamera option')].map(o=>o.value), names: __tennis.engine.names, speedDis: document.getElementById('selSpeed').disabled})")
        chk('AI vs AI (insan modundan sonra): humanIdx null, kamera fps değil, listede fps yok, adlar ORBIT-1/2, hız açık', ai2['idx'] is None and (not ai2['hm']) and ai2['cam'] != 'fps' and 'fps' not in ai2['opts'] and ai2['names'] == ['ORBIT-1', 'ORBIT-2'] and (not ai2['speedDis']), ai2)
        page.click('#btnGameMenu'); page.wait_for_timeout(500)

        # ---------- 7. mobil ----------
        mp = ctx.new_page(); mp.set_viewport_size({'width': 390, 'height': 844})
        attach(mp, 'mobile')
        mp.goto(BASE + 'index.html', wait_until='networkidle', timeout=60000)
        mp.wait_for_function("() => window.__tennis && window.__tennis.scene && window.__tennis.preview", timeout=30000)
        mp.wait_for_timeout(900)
        mm = js(mp, "() => ({sw: document.documentElement.scrollWidth, iw: innerWidth, panel: Math.round(document.querySelector('.menu-panel').getBoundingClientRect().width), shape: window.__tennis.scene.shape})")
        chk('mobil (390 px): menü yatay taşma yok, küre önizlemesi', mm['sw'] <= mm['iw'] + 1 and mm['panel'] <= 376 and mm['shape'] == 'sphere', mm)
        mp.screenshot(path=SHOT + '/mobile_menu.png')
        mp.click('#btnStartMatch'); mp.wait_for_timeout(2500)
        mg = js(mp, "() => ({sw: document.documentElement.scrollWidth, iw: innerWidth, phase: window.__tennis.engine?.phase, sb: (()=>{const r=document.getElementById('scoreboard').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)];})(), ctrlBottom: Math.round(document.getElementById('controls').getBoundingClientRect().bottom), vh: innerHeight, eng: window.__tennis.engine?.constructor.name})")
        chk('mobil: küre maçı başladı, skorboard sığdı, kontroller ekranda', mg['sw'] <= mg['iw'] + 1 and mg['phase'] is not None and mg['eng'] == 'SphereEngine' and mg['sb'][1] <= 320 and mg['ctrlBottom'] <= mg['vh'], mg)
        mp.screenshot(path=SHOT + '/mobile_game.png')
        no_errors('mobile'); mp.close()

        no_errors('main'); page.close()
        browser.close()

    passed = sum(1 for _, ok, _ in RESULTS if ok)
    print('\n================ ÖZET ================')
    print(f'{passed}/{len(RESULTS)} kontrol geçti')
    if passed != len(RESULTS):
        print('BAŞARISIZLAR:')
        for n, ok, ex in RESULTS:
            if not ok: print(' -', n, '::', ex)
    if ERRORS:
        print('KONSOL HATALARI:', ERRORS[:6])
    sys.exit(0 if passed == len(RESULTS) and not ERRORS else 1)

if __name__ == '__main__':
    main()
