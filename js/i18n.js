// OrbitTennis — iki dilli arayüz (TR/EN). t(key, vars) ve DOM çevirisi (data-i18n).
export const I18N = {
  // ---- genel
  appName: ['OrbitTennis', 'OrbitTennis'],
  tagline: ['Geleceğin Tenisi · OrbitCAD çekirdeğiyle', 'Future Tennis · powered by the OrbitCAD core'],
  btnStart: ['Maçı Başlat', 'Start Match'],
  btnPlayHuman: ['🎮 1. Şahıs Oyna — AI\'ya Karşı', '🎮 Play First-Person — vs AI'],
  youName: ['SEN', 'YOU'],
  btnTraining: ['AI Eğitimi', 'AI Training'],
  btnSettings: ['Ayarlar', 'Settings'],
  btnRules: ['Kurallar & Düşünce Deneyi', 'Rules & Thought Experiment'],
  btnReport: ['Maç Raporu & Teknik Çizim', 'Match Report & Technical Drawing'],
  btnMenu: ['Menü', 'Menu'],
  btnBack: ['Geri', 'Back'],
  btnClose: ['Kapat', 'Close'],
  btnApply: ['Kaydet ve Uygula', 'Save & Apply'],
  btnResetDefaults: ['Varsayılana Sıfırla', 'Reset to Defaults'],
  btnPlayAgain: ['Tekrar Oyna', 'Play Again'],
  btnDownloadSvg: ['SVG indir', 'Download SVG'],
  btnDownloadPng: ['PNG indir', 'Download PNG'],
  btnDownloadDxf: ['DXF indir', 'Download DXF'],
  btnReplayLast: ['Son sayıyı tekrar oynat', 'Replay last point'],
  btnSkip: ['Atla', 'Skip'],
  btnStop: ['Durdur', 'Stop'],
  btnStartLive: ['Canlı antrenman başlat (12 atış)', 'Start live training (12 shots)'],
  btnFastTrain: ['Hızlı eğitim (+24 atış)', 'Fast training (+24 shots)'],
  soundOn: ['Ses açık', 'Sound on'],
  soundOff: ['Ses kapalı', 'Sound off'],

  // ---- menü
  menuLead: ['Küçük bir Ay gezegeninin (R ≈ 15 m) TÜM YÜZEYİ korttur: iki robot tenisçi manyetik ayakkabılarla zıt yarımkürelerde oynar, file ekvatordan çepeçevre geçen alçak bir çittir, top kürenin etrafında yörünge çizer. Fizik OrbitCAD çekirdeğiyle (RK45, sürükleme, Magnus, sekme), kurallar ise geleceğin esnek sekme kuralıyla hesaplanıyor.', 'The WHOLE SURFACE of a small Moon-planet (R ≈ 15 m) is the court: two robot tennis players meet with magnetic shoes on opposite hemispheres, a low circular fence runs all the way around the equator as the net, and the ball orbits the sphere. Physics runs on the OrbitCAD core (RK45, drag, Magnus, bounce); the rules follow the flexible future-tennis bounce rule.'],
  menuHint: ['İzle, ayarları değiştir (küre ya da düz kort), robotları antrene et; maç sonunda ısı haritası ve 2B teknik çizim seni bekliyor.', 'Watch, tweak the setup (sphere or flat court), train the robots; a heatmap and a 2D technical drawing await at the end of the match.'],
  setupTitle: ['Güncel kurulum', 'Current setup'],
  setupPlanet: ['Gezegen', 'Planet'],
  setupGravity: ['Yerçekimi (etkin)', 'Gravity (effective)'],
  setupAtmo: ['Atmosfer', 'Atmosphere'],
  setupCourt: ['Kort', 'Court'],
  setupSurface: ['Zemin', 'Surface'],
  setupAI: ['Yapay zekâ', 'AI'],
  setupMatch: ['Maç', 'Match'],
  setupTraining: ['AI seviyeleri', 'AI levels'],
  atmoOff: ['yok (vakum)', 'none (vacuum)'],
  atmoOnFmt: ['açık · ρ₀={rho} kg/m³', 'on · ρ₀={rho} kg/m³'],
  gamesFmt: ['ilk {n} oyun', 'first to {n} games'],
  courtFmt: ['{scale}× · {l}×{w} m', '{scale}× · {l}×{w} m'],
  levelFmt: ['Sv {n}', 'Lv {n}'],
  footerCredit: ['OrbitCAD hesap çekirdeği (RK45, Planet, yörünge elemanları) · Three.js (MIT) · MITNC-1.0 lisansı', 'OrbitCAD calculation core (RK45, Planet, orbital elements) · Three.js (MIT) · MITNC-1.0 license'],

  // ---- ayarlar
  setTitle: ['Ayarlar', 'Settings'],
  secPlanet: ['Gezegen & Yerçekimi', 'Planet & Gravity'],
  secCourt: ['Kort', 'Court'],
  secBall: ['Top & Fizik', 'Ball & Physics'],
  secAI: ['Yapay Zekâ & Maç', 'AI & Match'],
  secUI: ['Görünüm & Ses', 'Display & Sound'],
  planetPreset: ['Gezegen preseti', 'Planet preset'],
  planetCustomName: ['Özel gezegen', 'Custom planet'],
  rotMode: ['Model', 'Model'],
  rotStatic: ['Sabit küre', 'Static sphere'],
  rotRotating: ['Dönen küre', 'Rotating sphere'],
  rotRotatingOblate: ['Dönen + basık (J2)', 'Rotating + oblate (J2)'],
  rotOblateStatic: ['Basık sabit', 'Static oblate'],
  linkedPair: ['Bağımsız parametreler (ikisi serbest, ikisi türetilir)', 'Independent parameters (two free, two derived)'],
  paramR: ['R — yarıçap', 'R — radius'],
  paramM: ['M — kütle', 'M — mass'],
  paramG: ['g — çekim', 'g — gravity'],
  paramRho: ['ρ — yoğunluk', 'ρ — density'],
  fR: ['R (km)', 'R (km)'],
  fM: ['M (kg)', 'M (kg)'],
  fG: ['g = GM/R² (m/s²)', 'g = GM/R² (m/s²)'],
  fRho: ['ρ (kg/m³)', 'ρ (kg/m³)'],
  fRotPeriod: ['Dönme periyodu (sa)', 'Rotation period (h)'],
  retro: ['Retrograd dönüş', 'Retrograde rotation'],
  fFlattening: ['Basıklık f', 'Flattening f'],
  fJ2: ['J2', 'J2'],
  atmoEnable: ['Atmosfer açık (sürükleme + Magnus)', 'Atmosphere on (drag + Magnus)'],
  fRho0: ['ρ₀ (kg/m³)', 'ρ₀ (kg/m³)'],
  fH: ['Ölçek yüksekliği H (km)', 'Scale height H (km)'],
  fTop: ['Üst irtifa (km)', 'Top altitude (km)'],
  envReadoutG: ['Etkin yüzey çekimi', 'Effective surface gravity'],
  envReadoutAtmo: ['Hava yoğunluğu (kortta)', 'Air density (at court)'],
  envReadoutVs: ['Kaçış hızı (yüzey)', 'Escape speed (surface)'],
  envReadoutMagnus: ['Magnus uçuşta', 'Magnus in flight'],
  envActive: ['etkin', 'active'],
  envInactive: ['etkisiz (vakum)', 'inactive (vacuum)'],
  envDensityFmt: ['ρ = {rho} kg/m³', 'ρ = {rho} kg/m³'],
  courtShape: ['Kort şekli', 'Court shape'],
  courtShapeSphere: ['Küre-gezegen (tüm gezegen kort)', 'Sphere-planet (whole-planet court)'],
  courtShapeFlat: ['Düz kort (klasik)', 'Flat court (classic)'],
  sphereRadius: ['Küre yarıçapı R (m)', 'Sphere radius R (m)'],
  sphereNetHeight: ['Ekvator filesi yüksekliği (m)', 'Equatorial net height (m)'],
  sphereDimsFmt: ['Küre R={R} m · TÜM YÜZEY oyun alanı: çevre {circ} m, kutuptan kutuba {pole} m · yüzey alanı {area} m² · file ekvator halkası {h} m · servis yayı {s} m', 'Sphere R={R} m · WHOLE SURFACE is the court: circumference {circ} m, pole to pole {pole} m · surface area {area} m² · equatorial net ring {h} m · service arc {s} m'],
  sphereGravityFmt: ['Çekim gezegen ayarından gelir: g_eff = {g} m/s² → küre çekimi μ = g·R² = {mu} m³/s². Oyuncular manyetik ayakkabılarla dış yüzeyde oynar; file ekvator çitidir; tüm yüzey oyundur.', 'Gravity comes from the planet setting: g_eff = {g} m/s² → sphere pull μ = g·R² = {mu} m³/s². Players stand on the outer surface with magnetic shoes; the net is an equatorial fence; the whole surface is the court.'],
  courtSphereShort: ['Küre R={R} m · tüm gezegen kort · file {h} m', 'Sphere R={R} m · whole-planet court · net {h} m'],
  courtSphereFmt: ['Küre · R={R} m · tüm gezegen kort · file {h} m', 'Sphere · R={R} m · whole-planet court · net {h} m'],
  courtSphereCourt: ['Küre-gezegen R={R} m', 'Sphere-planet R={R} m'],
  courtPreset: ['Kort ölçüsü (düz kort)', 'Court size (flat court)'],
  courtMoon: ['Ay için büyütülmüş (×2)', 'Enlarged for the Moon (×2)'],
  courtStandard: ['Standart tenis (×1)', 'Standard tennis (×1)'],
  courtLarge: ['Büyük arena (×2.5)', 'Large arena (×2.5)'],
  courtCompact: ['Kompakt (×0.72)', 'Compact (×0.72)'],
  courtCustom: ['Özel ölçek', 'Custom scale'],
  courtScaleNum: ['Ölçek (×)', 'Scale (×)'],
  courtDims: ['Kort ölçüleri', 'Court dimensions'],
  courtDimsFmt: ['{l} × {w} m (tekler) · servis çizgisi {s} m · file {h} m', '{l} × {w} m (singles) · service line {s} m · net {h} m'],
  netHeight: ['File yüksekliği (m)', 'Net height (m)'],
  surface: ['Zemin', 'Surface'],
  surHard: ['Sert kort (e=0.75)', 'Hard court (e=0.75)'],
  surRegolith: ['Ay regoliti (e=0.45)', 'Lunar regolith (e=0.45)'],
  surClay: ['Toprak (e=0.70)', 'Clay (e=0.70)'],
  surGrass: ['Çim (e=0.66)', 'Grass (e=0.66)'],
  surEnergy: ['Enerji zemin (e=0.90)', 'Energy floor (e=0.90)'],
  restitution: ['Restitüsyon e (boş = zemin varsayılanı)', 'Restitution e (blank = surface default)'],
  friction: ['Sürtünme μ (boş = varsayılan)', 'Friction μ (blank = default)'],
  ballMass: ['Kütle (kg)', 'Mass (kg)'],
  ballRadius: ['Yarıçap (m)', 'Radius (m)'],
  ballCd: ['Sürükleme katsayısı C_D', 'Drag coefficient C_D'],
  magnus: ['Magnus / spin etkisi (havada)', 'Magnus / spin effect (in air)'],
  difficulty: ['AI zorluğu', 'AI difficulty'],
  aiEasy: ['Kolay', 'Easy'],
  aiNormal: ['Orta', 'Normal'],
  aiHard: ['Zor', 'Hard'],
  gamesToWin: ['Kazanılacak oyun', 'Games to win'],
  autoReplay: ['Sayı sonu otomatik tekrar', 'Auto replay after each point'],
  setLang: ['Dil', 'Language'],
  setCamera: ['Varsayılan kamera', 'Default camera'],
  setPrediction: ['Tahmin çizgisi açık başlasın', 'Prediction line on by default'],
  setTrails: ['İzler açık başlasın', 'Trails on by default'],
  setHeatmap: ['Isı haritası açık başlasın', 'Heatmap on by default'],
  setSound: ['Ses', 'Sound'],
  settingsSaved: ['Ayarlar kaydedildi; maç yeni ayarlarla başlayacak.', 'Settings saved; the match will use the new setup.'],
  settingsDefaults: ['Varsayılan Ay kurulumuna dönüldü.', 'Reset to the default Moon setup.'],
  trainingInfo: ['Eğitimli robotlar maçta daha isabetli oynar (nişan hatası −%3.5/seviye, hata −%5/seviye, hız +%0.8/seviye).', 'Trained robots play more accurately in matches (−3.5% aim error/level, −5% error rate/level, +0.8% speed/level).'],

  // ---- HUD
  scoreServe: ['SERVİS', 'SERVE'],
  scoreGames: ['Oyun', 'Games'],
  scoreRally: ['Ralli', 'Rally'],
  scorePoints: ['Sayı', 'Points'],
  hudTelemetry: ['Canlı Telemetri', 'Live Telemetry'],
  hudOrbit: ['Yörünge (osculating)', 'Orbit (osculating)'],
  telSpeed: ['Hız', 'Speed'],
  telAlt: ['İrtifa', 'Altitude'],
  telVertical: ['Dikey hız', 'Vertical speed'],
  telFlight: ['Uçuş süresi', 'Flight time'],
  telSpin: ['Spin', 'Spin'],
  telLast: ['Son vuruş', 'Last shot'],
  telNoHit: ['— (henüz vuruş yok)', '— (no shot yet)'],
  telHitFmt: ['{shot} · {kmh} km/sa', '{shot} · {kmh} km/h'],
  orbConic: ['Konik', 'Conic'],
  orbA: ['Yarı büyük eksen a', 'Semi-major axis a'],
  orbE: ['Eksantriklik e', 'Eccentricity e'],
  orbRp: ['Periapsis r_p', 'Periapsis r_p'],
  orbRa: ['Apoapsis r_a', 'Apoapsis r_a'],
  orbT: ['Periyot T', 'Period T'],
  orbNoteBelow: ['r_p < R: balistik yörünge gezegen yüzeyine gömülü (top kısa süreli bir yörünge uçar).', 'r_p < R: the ballistic orbit is embedded in the planet (the ball flies a short-lived orbit).'],
  orbNoteClear: ['r_p ≥ R: yörünge yüzeyin üzerinde.', 'r_p ≥ R: the orbit clears the surface.'],
  conicCircular: ['dairesel', 'circular'],
  conicElliptic: ['eliptik', 'elliptic'],
  conicParabolic: ['parabol', 'parabolic'],
  conicHyperbolic: ['hiperbol', 'hyperbolic'],
  conicRadial: ['radyal', 'radial'],
  ctrlSpeed: ['Hız', 'Speed'],
  ctrlCamera: ['Kamera', 'Camera'],
  ctrlPrediction: ['Tahmin çizgisi', 'Prediction line'],
  ctrlTrails: ['İzler', 'Trails'],
  ctrlHeatmap: ['Isı haritası', 'Heatmap'],
  ctrlReplay: ['Tekrar', 'Replay'],
  ctrlSound: ['Ses', 'Sound'],
  camOrbit: ['Serbest orbit', 'Free orbit'],
  camBroadcast: ['Yayın kamerası', 'Broadcast'],
  camFollow: ['Top takibi', 'Ball follow'],
  camTop: ['Tepeden CAD', 'Top-down CAD'],
  camAuto: ['Sinematik', 'Cinematic'],
  camFps: ['1. Şahıs (FPS)', 'First-person (FPS)'],
  hpLegend: ['WASD: koş · Fare: nişan al · TIK / Boşluk: vur · 1–5 / tekerlek: vuruş tipi · C: kamera · R: tekrar · Esc: fareyi bırak', 'WASD: move · Mouse: aim · CLICK / Space: hit · 1–5 / wheel: shot type · C: camera · R: replay · Esc: release mouse'],
  hpClickToLock: ['Fareyi kilitlemek ve oynamak için ekrana TIKLA', 'CLICK the screen to lock the mouse and play'],
  hpServe: ['SERVİS: TIKLA / Boşluk — top havaya atılır ve düşerken vurulur', 'SERVE: CLICK / Space — the ball is tossed and hit as it drops'],
  hpPaused: ['DURAKLATILDI — devam için ekrana tıkla (Esc fareyi bırakır)', 'PAUSED — click the screen to resume (Esc releases the mouse)'],
  hpShotLabel: ['Vuruş', 'Shot'],
  hpAimBad: ['Hedef kendi yarımkürende (radarda kırmızı) — fareyi YUKARI hareket ettir: daha derine, rakip yarımküreye nişan alırsın', 'Target is on your own hemisphere (red on radar) — move the mouse UP to aim deeper into the opponent\'s hemisphere'],
  replayBadge: ['TEKRAR OYNATILIYOR', 'REPLAYING'],
  replayHint: ['0.6× ağır çekim · Atla: Esc', '0.6× slow motion · Skip: Esc'],
  pausedBadge: ['DURAKLATILDI', 'PAUSED'],
  speedFmt: ['{x}×', '{x}×'],
  pointBanner: ['SAYI: {name}', 'POINT: {name}'],
  gameBanner: ['OYUN: {name} ({a}–{b})', 'GAME: {name} ({a}–{b})'],
  matchBanner: ['MAÇ: {name} KAZANDI!', 'MATCH: {name} WINS!'],
  serveBanner: ['Servis: {name}', 'Serve: {name}'],
  rallyFmt: ['Ralli: {n} vuruş', 'Rally: {n} hits'],
  replayToast: ['Son sayı tekrar oynatılıyor…', 'Replaying the last point…'],

  // ---- vuruş & nedenler
  shotFlat: ['Düz', 'Flat'],
  shotTopspin: ['Topspin', 'Topspin'],
  shotSlice: ['Slice', 'Slice'],
  shotLob: ['Lob', 'Lob'],
  shotSmash: ['Smaç', 'Smash'],
  reasonOut: ['dışarı (aut)', 'out'],
  reasonNet: ['fileye takıldı', 'into the net'],
  reasonOwnSide: ['kendi yarısına düştü', 'landed on own side'],
  reasonFault: ['servis hatası', 'service fault'],
  reasonDoubleBounce: ['çift sekme', 'double bounce'],
  reasonReturnedBounce: ['geri dönen top', 'returned ball'],
  reasonLeftArenaOut: ['oyun alanından çıktı (aut)', 'left play (out)'],
  reasonLeftArenaAfter: ['oyun alanından çıktı (dönmedi)', 'left play (no return)'],
  reasonNetNoBounce: ['file', 'net'],

  // ---- rapor
  reportTitle: ['Maç Raporu', 'Match Report'],
  reportWinner: ['Kazanan', 'Winner'],
  reportScore: ['Skor', 'Score'],
  reportDuration: ['Süre', 'Duration'],
  reportStats: ['İstatistikler', 'Statistics'],
  statPoints: ['Kazanılan sayı', 'Points won'],
  statWinners: ['Winner', 'Winners'],
  statErrors: ['Zorunlu olmayan hata', 'Unforced errors'],
  statAces: ['Ace', 'Aces'],
  statNetFaults: ['File hatası', 'Net faults'],
  statServeFaults: ['Servis hatası', 'Service faults'],
  statMaxRally: ['En uzun ralli', 'Longest rally'],
  statFastest: ['En hızlı vuruş', 'Fastest shot'],
  statShots: ['Toplam vuruş', 'Total hits'],
  statReasonMix: ['Sayı bitiş nedenleri', 'Point endings'],
  durFmt: ['{m} dk {s} sn', '{m} min {s} s'],
  rallyHitsFmt: ['{n} vuruş', '{n} hits'],
  fastestFmt: ['{kmh} km/sa ({name}, {shot})', '{kmh} km/h ({name}, {shot})'],
  heatTitle: ['Isı haritası — topun yere değdiği noktalar', 'Heatmap — where the ball touched the ground'],
  heatLegendLow: ['az', 'few'],
  heatLegendHigh: ['çok', 'many'],
  heatEmpty: ['Bu maçta henüz sekme verisi yok.', 'No bounce data in this match yet.'],
  drawTitle: ['Teknik çizim (2B)', 'Technical drawing (2D)'],
  drawLayers: ['Katmanlar', 'Layers'],
  layerGrid: ['Izgara', 'Grid'],
  layerPaths: ['Yörüngeler', 'Trajectories'],
  layerMarkers: ['Sekme işaretleri', 'Bounce markers'],
  layerDims: ['Ölçüler', 'Dimensions'],
  layerTitle: ['Antet', 'Title block'],
  drawNote: ['Tüm sayıların top izdüşümü; açık renk eski sayılar, kalın renk son sayı. Kesikli çerçeve oyun alanı sınırı (arena).', 'Top-view projection of every point; pale = earlier points, bold = last point. Dashed frame = arena boundary.'],
  noReport: ['Henüz tamamlanmış maç yok. Önce bir maç izle.', 'No finished match yet. Watch a match first.'],
  reportTrainingTitle: ['AI eğitimi durumu', 'AI training status'],

  // ---- antrenman
  trainTitle: ['AI Eğitimi', 'AI Training'],
  trainLead: ['Robot tenisçiler hedef bölgelere vuruş yaparak antrenman yapar. İsabet → XP → seviye. Seviye arttıkça maçta daha isabetli oynarlar.', 'Robot tennis players train by hitting target zones. Hits → XP → level. Higher levels play more accurately in matches.'],
  trainLiveBadge: ['CANLI ANTRENMAN', 'LIVE TRAINING'],
  trainShotNo: ['Atış {i}/{n}', 'Shot {i}/{n}'],
  trainHit: ['İSABET!', 'HIT!'],
  trainMiss: ['Iskaladı', 'Missed'],
  trainHitFmt: ['Hedefe {d} m', '{d} m from target'],
  trainLevel: ['Seviye', 'Level'],
  trainXp: ['XP', 'XP'],
  trainAcc: ['İsabet oranı', 'Accuracy'],
  trainStreak: ['En iyi seri', 'Best streak'],
  trainSessionDone: ['Antrenman tamamlandı', 'Training complete'],
  trainSummaryFmt: ['{hits}/{shots} isabet · +{xp} XP', '{hits}/{shots} hits · +{xp} XP'],
  trainLevelUp: ['SEVİYE ATLADI', 'LEVEL UP'],
  trainTargetsHint: ['Hedef halkaları sahada; topun düştüğü nokta halkanın içindeyse isabettir.', 'Target rings sit on the court; a landing inside the ring counts as a hit.'],
  trainLevelsInfo: ['Eğitim seviyesi maçtaki AI yeteneklerini belirler.', 'Training level drives the AI skill used in matches.'],

  // ---- kurallar
  rulesTitle: ['Kurallar & Düşünce Deneyi', 'Rules & Thought Experiment'],
  rulesHtml: [`<h3>Gelecekte tenis</h3>
    <p>Bu bir düşünce deneyi: küçük bir <b>Ay gezegeninin (R ≈ 15 m) TÜM YÜZEYİ korttur</b>; ince bir kubbe havası altında iki robot tenisçi oynar. Oyuncular manyetik ayakkabılarla zıt yarımkürelerde durur; <b>file, kürenin tam ortasından (ekvatordan) çepeçevre geçen alçak bir çittir</b>. Çizgi dışı yoktur: her iki yarımkürenin her noktası oyun alanıdır; aut yalnızca topun gezegenden kaçıp uzaya çıkmasıdır. Top kürenin etrafında gerçek bir yörünge çizer: hızlı vuruşlar neredeyse dairesel bir yörüngeye girer, yavaşlayınca yüzeye düşer, bazen yörüngede asılı kalır. Topun uçuşu <b>OrbitCAD hesap çekirdeğiyle</b> (Dormand–Prince RK45, merkeze doğru çekim μ = g_eff·R², üstel atmosfer sürüklemesi, Magnus etkisi, küre yüzeyinden sekme, esnek file çiti) gerçek zamanlı hesaplanır. Yerçekimi, hava, gezegen, küre yarıçapı, file yüksekliği ve top ayarlarının tamamı değiştirilebilir: Dünya'da 9.8 m/s², Mars'ta 3.7, Ay'da 1.62… Düz kort ise ayarlardan <b>Kort şekli: Düz kort</b> ile seçilir.</p>
    <h3>Esnek sekme kuralı (geleceğin tenisi)</h3>
    <ul>
      <li><b>İlk sekme:</b> Bir vuruştan sonra top ilk kez <b>rakip yarımküreye</b> düşmelidir (yarımkürenin her yeri geçerlidir). Aksi halde kendi yarısına düşen top, file ya da uzaya kaçış → sayıyı rakip alır.</li>
      <li><b>Tek sekme hakkı:</b> Her oyuncu top kendi yarımküresindeyken en fazla <b>1 sekme</b> sonra vurabilir; vuruş sekme hakkını sıfırlar.</li>
      <li><b>Geri dönen top:</b> Top rakip yarımkürede bir kez sekip size geri dönerse yine vurabilirsiniz (son vuran oyuncu da). "Sekince geri gelen top" oyunda kalır.</li>
      <li><b>2. sekme:</b> Aynı yarımkürede ikinci kez seken top (ya da geçerli sekmeden sonra gezegenden kaçan top) sayıyı <b>son vuran</b> oyuncuya kazandırır.</li>
      <li><b>File:</b> File çitine takılıp kendi tarafına düşen top kaybedilir; çitin üstünden aşıp rakip yarımküreye düşen top oyunda kalır.</li>
      <li><b>Servis:</b> Basit servis — tek hak; servis rakip yarımküreye düşmezse "servis hatası" ve sayı karşılayana gider.</li>
      <li><b>Tüm gezegen kort:</b> Gezegenden 30 m'den fazla uzaklaşan (merkezden 45 m) top uzaya kaçmış sayılır (aut); hiçbir olay üretmeden yörüngede asılı kalan top (~32 s) de oyun dışıdır.</li>
    </ul>
    <h3>Puanlama</h3>
    <p>Tam tenis puanlaması: 0–15–30–40, avantaj/deuce; bir oyun en az 4 sayı ve 2 farkla kazanılır. Servis her oyunda el değiştirir. Maç: <b>ilk 4 oyunu</b> alan kazanır (ayarlardan değiştirilebilir).</p>
    <h3>Robotlar ve AI eğitimi</h3>
    <p>İki robot (ORBIT-1 turkuaz, ORBIT-2 turuncu) manyetik ayakkabılarla kendi yarımkürelerinde (kutba kadar) koşar; topun geleceğini fizik motoruyla öngörür, 5 vuruştan birini seçer (düz, topspin, slice, lob, smaç) ve rakip yarımkürede açık bir hedefi vuruş çözücüyle hesaplar. <b>AI Eğitimi</b> ekranında rakip yarımküredeki hedef bölgelere yapılan antrenmanlar XP kazandırır; seviye arttıkça nişan hatası, tepki süresi ve hata oranı azalır. Isı haritası topun yüzeye değdiği noktaları, teknik çizim ise tüm sayıların 2B dünya haritası izdüşümünü gösterir.</p>
    <h3>1. Şahıs (AI vs İnsan)</h3>
    <p>Menüdeki <b>1. Şahıs Oyna — AI'ya Karşı</b> ile ORBIT-1'i sen yönetirsin (rakipte eğitimli ORBIT-2 AI'si oynar; zorluk ayarlardan gelir). <b>WASD</b> (veya oklar) ile kendi yarımkürende koşarsın, <b>fareyle</b> nişan alırsın (işaretçi kilitlenir; Esc bırakır, ekrana tıklayınca yeniden kilitlenir). Ekranın ortasındaki nişangâhın yüzeyde gösterdiği halka hedefindir: <b>yeşil</b> = rakip yarımküre (geçerli), <b>kırmızı</b> = geçersiz; gökyüzüne bakarsan hedef ufukta aynı yönde seçilir. <b>Sol tık / Boşluk</b> ile vurursun (top erişimde değilse 0.30 s'lik erken vuruş penceresi devreye girer). <b>1–5</b>, Q/E veya fare tekerleği ile vuruş tipini seçersin: düz, topspin, slice, lob, smaç. Servis sende iken tıklaman topu havaya atar; düşerken uygun anda otomatik vurulur. Top yalnızca erişim alanındayken (yaklaşık 1.6 m yan, 3.2 m yüksek) vurulabilir; HUD'daki güç/hız ayarı insan modunda kilitlidir.</p>
    <h3>Kamera ve ipuçları</h3>
    <p>Varsayılan kamera serbest orbit: fareyle (veya tek parmakla) gezegenin her yönüne döndür — üstten, alttan, arkadan ve yanlardan —, tekerlekle (iki parmakla) yüzeye yakınlaş, sağ tıkla (iki parmak sürükle) kaydır; çift tıkla görünümü sıfırla. Kamera gezegen merkezi etrafında döner, dikey sınır yoktur. Üstteki düğmelerle kamera, oynatma hızı (0.5×–8×), tahmin çizgisi, izler, ısı haritası, ses ve tekrar oynatma denetlenir. Sayı bitince son ralli otomatik olarak ağır çekimde tekrarlanır (Atla: Esc). Boşluk: duraklat; C: kamera; R: son sayıyı tekrar oynat.</p>
    <h3>Lisans</h3>
    <p>OrbitTennis — MITNC-1.0 (MIT + NO CLAUDE License). OrbitCAD hesap çekirdeği bu projede yeniden kullanılır; Three.js MIT lisanslıdır.</p>`,
    `<h3>Tennis in the future</h3>
    <p>A thought experiment: the <b>WHOLE SURFACE of a small Moon-planet (R ≈ 15 m) is the court</b>; two robot tennis players meet under a thin dome atmosphere. The players stand with magnetic shoes on opposite hemispheres; the <b>net is a low circular fence that runs all the way around the equator at the very middle of the sphere</b>. There is no out-of-bounds: every point of each hemisphere is in play; a ball is out only when it escapes the planet into space. The ball draws a real orbit around the sphere: fast shots almost enter a circular orbit, slower ones fall to the surface, and sometimes it hangs in orbit. The ball's flight is computed in real time by the <b>OrbitCAD calculation core</b> (Dormand–Prince RK45, central gravity μ = g_eff·R², exponential atmosphere drag, Magnus effect, sphere-surface bounce, elastic net fence). Gravity, air, planet, sphere radius, net height and ball are all adjustable: 9.8 m/s² on Earth, 3.7 on Mars, 1.62 on the Moon… A flat court is available in settings under <b>Court shape: Flat court</b>.</p>
    <h3>The flexible bounce rule (future tennis)</h3>
    <ul>
      <li><b>First bounce:</b> after a shot, the ball's first bounce must land on the <b>opponent's hemisphere</b> (every point of it counts). Otherwise a ball landing on the hitter's own side, the net, or escaping into space → point to the opponent.</li>
      <li><b>One bounce allowance:</b> each player may hit the ball while it is on their own hemisphere after at most <b>one bounce</b>; a hit resets the allowance.</li>
      <li><b>The returning ball:</b> if the ball bounces once on the opponent's hemisphere and comes back to you, you may hit it again (the last hitter may too). A ball that comes back after a bounce stays live.</li>
      <li><b>Second bounce:</b> a second bounce on the same hemisphere (or the ball escaping the planet after a valid bounce) awards the point to the <b>last hitter</b>.</li>
      <li><b>Net:</b> a ball that hits the net fence and falls back on the hitter's side is lost; one that clears the fence and lands on the opponent's hemisphere stays in play.</li>
      <li><b>Serve:</b> simple serve — one attempt; if it does not land on the opponent's hemisphere it is a service fault and the point goes to the receiver.</li>
      <li><b>Whole-planet court:</b> a ball that moves more than 30 m away from the surface (45 m from the centre) has escaped into space (out); a ball that hangs in orbit without any event (~32 s) is called out as well.</li>
    </ul>
    <h3>Scoring</h3>
    <p>Full tennis scoring: 0–15–30–40, advantage/deuce; a game needs at least 4 points and a 2-point lead. Serve alternates every game. The match goes to the <b>first 4 games</b> (adjustable in settings).</p>
    <h3>Robots and AI training</h3>
    <p>Two robots (ORBIT-1 cyan, ORBIT-2 orange) run on magnetic shoes anywhere on their own hemisphere (up to the pole); they predict the ball with the physics engine, pick one of 5 shots (flat, topspin, slice, lob, smash) and solve an open target on the opponent's hemisphere with the shot solver. In the <b>AI Training</b> screen, drills at target zones on the opponent hemisphere earn XP; as the level rises, aim error, reaction time and error rate drop. The heatmap shows where the ball touched the ground; the technical drawing plots every point on a 2D world map of the sphere.</p>
    <h3>First-person (AI vs Human)</h3>
    <p>With <b>Play First-Person — vs AI</b> in the menu you control ORBIT-1 (the trained ORBIT-2 AI plays against you; difficulty comes from settings). <b>WASD</b> (or arrows) runs you across your hemisphere, the <b>mouse</b> aims (the pointer is locked; Esc releases it, click the screen to re-lock). The ring shown on the surface at the crosshair is your target: <b>green</b> = opponent hemisphere (valid), <b>red</b> = invalid; if you look at the sky the target is chosen on the horizon in the same direction. <b>Left click / Space</b> swings (if the ball is not yet in reach a 0.30 s early-swing window applies). Pick the shot type with <b>1–5</b>, Q/E or the mouse wheel: flat, topspin, slice, lob, smash. When you serve, clicking tosses the ball and it is hit automatically as it drops. The ball can only be hit within reach (~1.6 m sideways, 3.2 m high); the HUD speed control is locked in human mode.</p>
    <h3>Camera and tips</h3>
    <p>Default camera is free orbit: drag with the mouse (or one finger) to rotate to any side of the planet — from above, below, behind and the sides —, wheel (or two fingers) to zoom in to the surface, right-drag (or two-finger drag) to pan; double-click to reset the view. The camera orbits the planet's centre with no vertical limit. The HUD switches camera, playback speed (0.5×–8×), prediction line, trails, heatmap, sound and replay. After each point the last rally is replayed in slow motion (Skip: Esc). Space: pause; C: camera; R: replay last point.</p>
    <h3>License</h3>
    <p>OrbitTennis — MITNC-1.0 (MIT + NO CLAUDE License). The OrbitCAD calculation core is reused in this project; Three.js is MIT licensed.</p>`],
};

let LANG = 'tr';
export function setLang(lang) { LANG = lang === 'en' ? 'en' : 'tr'; document.documentElement.lang = LANG; }
export function getLang() { return LANG; }

export function t(key, vars = null) {
  const e = I18N[key];
  let s = e ? (LANG === 'en' ? e[1] : e[0]) : key;
  if (vars) for (const k of Object.keys(vars)) s = s.replaceAll(`{${k}}`, String(vars[k]));
  return s;
}

/** data-i18n, data-i18n-title, data-i18n-html, data-i18n-ph taşıyan DOM öğelerini günceller. */
export function applyI18nDom(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
  for (const el of root.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
}

export const SHOT_KEY = { flat: 'shotFlat', topspin: 'shotTopspin', slice: 'shotSlice', lob: 'shotLob', smash: 'shotSmash' };
export const REASON_KEY = {
  out: 'reasonOut', net: 'reasonNet', ownSide: 'reasonOwnSide', fault: 'reasonFault',
  doubleBounce: 'reasonDoubleBounce', returnedBounce: 'reasonReturnedBounce',
  leftArenaOut: 'reasonLeftArenaOut', leftArenaAfter: 'reasonLeftArenaAfter',
};
export const CONIC_KEY = { circular: 'conicCircular', elliptic: 'conicElliptic', parabolic: 'conicParabolic', hyperbolic: 'conicHyperbolic', radial: 'conicRadial' };
export const CAMERA_KEY = { fps: 'camFps', orbit: 'camOrbit', broadcast: 'camBroadcast', follow: 'camFollow', top: 'camTop', auto: 'camAuto' };

const PLANET_EN = {
  moon: 'Moon', earth: 'Earth', mars: 'Mars', mercury: 'Mercury', venus: 'Venus', jupiter: 'Jupiter', saturn: 'Saturn',
  uranus: 'Uranus', neptune: 'Neptune', pluto: 'Pluto', ceres: 'Ceres', vesta: 'Vesta', titan: 'Titan', ganymede: 'Ganymede',
  europa: 'Europa', enceladus: 'Enceladus', mimas: 'Mimas', gezengenek_1m_kaya: 'Rock asteroid 1 m',
  gezengenek_10m_kaya: 'Rock asteroid 10 m', gezengenek_1km_kaya: 'Rock asteroid 1 km', gezengenek_10km_demir: 'Iron asteroid 10 km',
  gezengenek_100km_buz: 'Ice asteroid 100 km', gezengenek_1000km_kaya: 'Rock asteroid 1000 km', custom: 'Custom planet',
};
export function planetPresetName(key, trName) {
  if (LANG === 'en' && PLANET_EN[key]) return PLANET_EN[key];
  return trName;
}
