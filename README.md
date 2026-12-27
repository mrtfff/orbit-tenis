# OrbitTennis — Geleceğin Tenisi

Küçük bir **Ay gezegeninin (R ≈ 15 m) dış yüzeyinde**, Dünya gökyüzü altında, ince bir kubbe havası içinde iki robot
tenisçinin (**ORBIT-1** ve **ORBIT-2**) gerçek zamanlı oynadığı bir **düşünce deneyi**: "gelecekte tenis nasıl olur?"

- **Kort artık bir küre-gezegendir.** Oyuncular manyetik ayakkabılarla dış yüzeyde, zıt yarımkürelerde durur;
  **file, kürenin tam ortasından (ekvatordan) çepeçevre geçen alçak bir çittir** (x=0 düzleminde Rc…Rc+hNet halkası).
- **Top kürenin etrafında gerçek bir yörünge çizer:** merkeze doğru Ay çekimi (μ = g_eff·R² ≈ 365 m³/s²; yüzeyde
  dairesel hız 4.94 m/s, kaçış hızı 6.98 m/s). Hızlı vuruşlar neredeyse dairesel bir yörüngeye girer, yavaşlayan top
  yüzeye düşer, bazen yörüngede asılı kalır; çok hızlı vuruş kaçar (saha dışı).
- Topun uçuşu **OrbitCAD hesap çekirdeğiyle** (Dormand–Prince RK45, merkeze doğru çekim, üstel atmosfer sürüklemesi,
  Magnus/spin, küre yüzeyinden sekme, esnek file çiti) gerçek zamanlı hesaplanır; kurallar geleceğin **esnek sekme kuralıyla** esnetilmiştir.
- Gezegen, yerçekimi, hava, **küre yarıçapı, ekvator filesi**, top ayarlarının tamamı OrbitCAD'deki gibi değiştirilebilir.
  Klasik **düz kort** da ayarlardan (Kort şekli: Düz kort) seçilebilir.

> Tek sayfalık, tamamen çevrimdışı çalışan bir web uygulaması (saf JS ES modülleri + Three.js + WebAudio).
> Arayüz iki dilli (TR/EN), tema "Minimal CAD" (koyu zemin, turkuaz/turuncu, teknik çizim estetiği).

## Çalıştırma

```bash
cd tenis
python3 -m http.server 8090
# tarayıcı: http://127.0.0.1:8090/
```

`file://` ile değil, basit bir HTTP sunucusuyla açın (ES modülleri + importmap). Tüm kütüphaneler `vendor/` altında yereldir.

## Neler var?

### Küre-gezegen kort (varsayılan)
- **Geometri** (`js/physics/sphere_court.js`): yüzey noktası `dir(α,β) = (sin α, cos α·sin β, cos α·cos β)`.
  α = −90°…+90° kort boyu (kutuplar ±X; α = 0 ekvator = file düzlemi), β ekvator boyunca açı (β = 0 ön +Z).
  Baseline ±62°, tekler yan çizgisi ±30°, çiftler ±40°, servis çizgisi α = 33.4° (0.5385·α_L).
  R = 15 m için yüzeyde oyun alanı **32.46 × 15.71 m**, çevre 94.25 m; arena (koşu payı) α ≤ 74°, |β| ≤ 47°.
  Rapor / ısı haritası / teknik çizim koordinatları **yüzey açılımıdır**: x = R·α, z = R·β (yay uzunluğu, metre).
- **File çiti**: x = 0 düzleminde Rc ≤ ρ ≤ Rc + 1.0 m halkası (360°). Top fileye çarpınca sönümlü olarak geldiği
  tarafa döner (kaybedilir); çitin üstünden aşarsa (ρ > Rc + hNet) oyunda kalır.
- **Fizik** (`js/physics/sphere_ball.js`): çekim `a = −μ·r/|r|³` (μ = g_eff·Rc²), yükseklikle ters-kare değişen
  g(h) = g_eff·(Rc/(Rc+h))², üstel atmosfer (ρ₀·e^(−h/H), tavan 20 km), Magnus (C_L = min(0.45, 1.2·r·|ω|/v)),
  yüzeyden sekme (restitüsyon e = 0.75 + kayma sürtünmesi μ = 0.35, spin etkili; temas noktası kayma hızı v_t − r(ω×n)),
  sahadan 90 m uzaklaşan top "saha dışı". Entegratör: OrbitCAD Dormand–Prince RK45; yüzey/file/kaçış olayları bisection ile.
- **Vuruş çözücü** (`solveSphereShot`): hedef yön (α,β) ve vuruş tipi için yerel ufuktan açı θ ve hız v aranır;
  v = kısa/uzun sınırlar arasında ikiye bölme ile menzil açısı (sweep) hedefe eşitlenir. Varsayılan açılar:
  düz 4.8°, topspin 13° (ω = 230 rad/s), slice 10° (−170), lob 44° (60), smaç aşağı (v ≈ 1.8× düz).
  Uzak köşede lob kaçış hızını aşarsa daha alçak lob açıları / topspin'e düşülür (motor `doHit` yedek zinciri).
- **Kameralar (küre)**: Serbest orbit (küre merkezi etrafında; varsayılan), Yayın (yan çizgiden +Z), Top takibi
  (topun radyal dışından, hafif yukarıdan), Tepeden CAD (önden ortografik yükseliş), Sinematik (küre çevresinde yavaş salınım).
- **Sahnede**: prosedürel ızgaralı küre gövdesi, yüzeye oturan ayrık apron + kort yaması, yüzey üzerinde şerit çizgiler,
  ekvator file halkası (örgü dokulu silindirik yama + turuncu üst kenar halkası), ince kubbe atmosferi halesi,
  küre yüzeyine oturan **ısı haritası yaması**, hedef halkaları, 3B izler, yüzeye teğet tahmin halkası ve sekme işaretleri.

### Maç (iki AI, otomatik)
- **İki robot tenisçi (AI vs AI)** (`js/ai_sphere.js`): manyetik ayakkabılarla kendi yarımkürelerinde büyük-daire
  boyunca koşarlar; topun geleceğini küre fiziğiyle öngörür, uygun vuruş anını seçer, 5 vuruştan birini planlar:
  **düz, topspin, slice, lob, smaç**. Hedefi vuruş çözücüyle hesaplar; basınç (uzun ralli) ve zorlanma hata olasılığını artırır.
- **Zorluk**: Kolay / Orta / Zor (nişan hatası, tepki süresi, hız, hata oranı, smaç/lob eğilimi).
- **Tam tenis puanlaması**: 0–15–30–40, avantaj/deuce; oyun = en az 4 sayı + 2 fark; servis her oyunda el değiştirir.
  Maç: **ilk 4 oyun** (ayarlardan 1/2/4/6). Servis: basit servis (tek hak; atış + servis vuruşu; çift hata yok).
- **Esnek sekme kuralı (geleceğin tenisi)**:
  1. Bir vuruştan sonra **ilk sekme** rakip yarımkürede geçerli tekler alanına düşmelidir; aksi halde aut / file / kendi sahası → sayıyı rakip alır.
  2. Sonrasında top oyunda kalır: her oyuncu kendi yarısında top en fazla **1 kez** sektikten sonra vurabilir; vuruş sekme hakkını sıfırlar.
  3. Top rakip yarıda bir kez sekip size geri dönerse **siz de (son vuran olarak) vurabilirsiniz**.
  4. Aynı yarıda 2. sekme (ya da geçerli sekmeden sonra saha dışına çıkış) sayıyı **son vuran** oyuncuya kazandırır.
  5. File çitine çarpıp kendi tarafına düşen top kaybedilir; çitin üstünden aşıp geçerli alana düşen top oyunda kalır (let).
  6. Hiçbir olay üretmeden yörüngede asılı kalan top (32 s) oyun dışı sayılır (sahanın dışına çıkmış gibi).
- **Sayı sonu otomatik tekrar**: son ralli 0.6× ağır çekimde (son ~2.8 s) oynatılır; `Atla` / `Esc`. Ayarlardan kapatılabilir;
  HUD'daki "Tekrar" veya `R` ile son sayı istenildiğinde de oynatılabilir.

### Düz kort (klasik seçenek)
- Ayarlardan **Kort şekli: Düz kort** seçilince eski düz kort motoru devreye girer (`js/engine.js` `TennisEngine`, `js/ai.js`,
  `js/physics/ball.js` + `shots.js` + `court.js`): ITF ölçüleri × ölçek (varsayılan Ay için ×2 → 47.54 × 16.46 m), file profili,
  `g(h) = g_eff·(R/(R+h))²` gezegen merkezli çekim, aynı kurallar/puanlama/rapor. Tüm ayarlar (gezegen, atmosfer, top,
  zemin, e/μ) iki kort şeklinde de geçerlidir. Düz kortta ısı haritası zemine serilen düzlemdir, teknik çizim üstten görünümdür.

### Fizik — OrbitCAD çekirdeği
- **Entegratör**: Dormand–Prince RK45 (5(4) gömülü, uyarlanabilir; OrbitCAD `simulate.js` katsayıları).
- **Yörünge elemanları**: `telemetry()` her iki motorda da OrbitCAD `orbitElements` kullanır. Küre kortta topun konum/hızı
  mini-gezegen merkezli olduğundan elemanlar **gerçek anlam taşır**: a, e, r_p, r_a, T metre/saniye cinsinden HUD'da görünür
  (R = 15 m, μ = g_eff·R²). Düz kortta elemanlar gezegen merkezlidir (km).
- **Varsayılan Ay kurulumu**: Ay preseti (R = 1737.4 km, g_eff ≈ 1.624 m/s²) + **ince kubbe havası** (ρ₀ = 0.6 kg/m³, H = 8 km,
  tavan 20 km) + **küre kort R = 15 m, ekvator filesi 1.0 m**, sert zemin (e = 0.75, μ = 0.35), standart tenis topu (57 g, 33.5 mm, C_D = 0.55).

### Ayarlar (tamamı değiştirilebilir, `localStorage`)
- **Gezegen & Yerçekimi**: 23 OrbitCAD preseti (Ay, Dünya, Mars, Jüpiter, gezengenekler…) veya **özel gezegen**;
  bağımlılıklı çift seçilebilir **R / M / g / ρ** (ikisi serbest, ikisi türetilir); 4 dönme modeli (sabit küre, dönen küre,
  dönen + basık J2, basık sabit); dönme periyodu, retrograd, basıklık f, J2 (boş = (2f−f²)/5); **atmosfer** aç/kapa + ρ₀, H, tavan.
  Dört alan da canlı türetilir; ortam özeti (g_eff, ρ, v_esc, Magnus etkin mi) anında güncellenir.
  **Küre kortta çekim bu gezegen ayarından gelir**: g_eff → μ = g_eff·Rc² (Ay, Dünya, Mars… veya özel R/M/g/ρ seçilebilir).
- **Kort**: **Kort şekli** (Küre-gezegen kortu / Düz kort). Küre: **küre yarıçapı R** (5–80 m, varsayılan 15) ve
  **ekvator filesi yüksekliği** (0.3–4 m, varsayılan 1.0). Düz: hazır ölçekler (Ay ×2, Standart ×1, Büyük ×2.5, Kompakt ×0.72)
  veya özel ölçek (0.5–5), file yüksekliği. İkisinde de zemin (sert 0.75, regolit 0.45, toprak 0.70, çim 0.66, enerji 0.90)
  ve isteğe bağlı e / μ geçersiz kılma. Okuma satırı küre yüzey ölçülerini, çevreyi ve μ = g·R²'yi gösterir.
- **Top & Fizik**: kütle, yarıçap, C_D; Magnus aç/kapa.
- **AI & Maç**: zorluk, kazanılacak oyun (1/2/4/6), otomatik tekrar.
- **Görünüm & Ses**: dil (TR/EN), varsayılan kamera, tahmin çizgisi / izler / ısı haritası / ses varsayılanları.

### HUD ve görünüm
- **Skorboard**: isimler, oyunlar, puanlar (15/30/40/AD), servis göstergesi, format, ralli sayacı.
- **Canlı telemetri**: hız (km/sa), irtifa (yüzeyden), dikey hız (radyal), uçuş süresi, spin (rpm), son vuruş (tip + hız).
- **Yörünge (osculating)**: anlık yörünge elemanları — konik, a, e, r_p, r_a, T. Küre kortta metre/saniye; top çoğu zaman
  yüzeye gömülü kısa ömürlü bir elips çizer (r_p < R), bazen yörüngeye yaklaşır.
- **Tahmin çizgisi** (aç/kapa): topun ilk sekme noktası + yolu (3B); geçerliyse yeşil, aut/file ise kırmızı halka (yüzeye teğet).
- **İzler**: uçuş izi vuran oyuncunun rengiyle (P1 turkuaz, P2 turuncu; eski uçuşlar soluk); sekme işaretleri (yeşil/kırmızı).
- **Isı haritası** (aç/kapa): topun yüzeye değdiği noktaların yoğunluğu (mavi→turkuaz→sarı→kırmızı); küre yüzeyine oturan
  saydam yama (açılım haritası doku olarak).
- **Oynatma**: hız 0.5×–8×; Boşluk: duraklat; Esc: tekrarı atla; C: kamera; R: tekrar; P: tahmin; H: ısı haritası.
- **Ses**: WebAudio ile sentetik (vuruş, sekme, file, sayı, oyun, maç, antrenman) — dosya yok; üst bardan aç/kapa.
  Küre kortta da oyun doğal temposunda yavaş-akıcıdır (vuruşlar ~5–6 m/s, uçuşlar 4–8 s); 2×–4× hız izlemeyi canlandırır.

### AI Eğitimi (antrenman)
- Menü → **AI Eğitimi**: robotlar küre yüzeyindeki 6 hedef bölgeye (her yarımkürede 2 derin köşe + 1 orta) vuruş yapar.
- **Hızlı eğitim (+24 atış)**: anında simüle edilir (XP: atış başına +3, isabet +12); **Canlı antrenman**: 12 atış 3B sahnede izlenir.
- Seviye = ⌊XP / 100⌋ (en fazla 10). Seviye başına: nişan hatası −%3.5, hata oranı −%5, tepki −%2.2, koşu hızı +%0.8.
  Eğitimli robotlar maçta daha isabetli oynar; ilerleme `localStorage` (`orbittennis.training.v1`) içinde kalıcıdır.

### Maç Raporu & Teknik Çizim
- Maç bitince (veya menüden "Maç Raporu"): kazanan, skor, süre, istatistik tablosu (sayılar, winner, hata, ace, file/servis
  hatası), sayı bitiş nedenleri, AI eğitim durumu; başlıkta gezegen, g, **kort şekli (Küre · R · yüzey · file)** ve zemin.
- **Isı haritası** (2B, yumuşatılmış): küre yüzeyinin açılımı üzerinde sekme yoğunluğu (düz kortta üstten görünüm).
- **Teknik çizim (SVG, 1400×920)**: küre kortta **yüzey açılımı** (32.46 × 15.71 m; α = x/R, β = z/R; file ekvator halkası
  tam boy ince çizgi); tüm sayıların top izdüşümü (eski sayılar soluk, son sayı kalın; renk sayıyı kazanan oyuncu),
  sekme işaretleri, kort + file + arena sınırı, ölçü çizgileri (yay boyu, tekler eni, servis çizgisi, file), ölçek çubuğu
  ve antet bloğu (gezegen, g, atmosfer, R, file, zemin, AI, istatistikler, notlar). Katmanlar açılıp kapatılabilir.
- **İndirme**: SVG, PNG (1600×1052), **DXF R12** (AC1009; katmanlar `COURT`, `PATHS`, `MARKERS`, `LABELS`, `ANNOT`; metre).
- Rapor ekranından **"Son sayıyı tekrar oynat"** ve **"Tekrar Oyna"**.

## Test

```bash
cd tenis
node --test tests/core.test.mjs      # 21 çekirdek testi (15 düz + 6 küre: fizik, vuruş çözücü, Magnus, sekme, kurallar, motor, telemetri, antrenman)
# Playwright uçtan uca (gerçek Chromium; WebGL için swiftshader):
#   pip install playwright && python3 -m playwright install chromium
#   sunucu ayrı terminalde: cd tenis && python3 -m http.server 8090
python3 tests/e2e_tenis.py            # 60 kontrol: küre varsayılanı, ayarlar, düz kort, antrenman, maç/tekrar/rapor/indirmeler, mobil
ORBIT_TENIS_BASE=http://127.0.0.1:8090/ ORBIT_TENIS_TMP=/tmp/tenis_out python3 tests/e2e_tenis.py
```

`core.test.mjs` motoru headless çalıştırır:
- **Küre kort (varsayılan Ay)**: tek oyunluk AI-AI maçı ~220–330 sim saniyesinde tamamlanır (≈6 sayı, ort. 7–9 vuruş/ralli,
  en hızlı vuruş ~21 km/sa); dairesel yörünge (file üstünde), kaçış yörüngesi, sekme katsayısı, Magnus bükülmesi,
  5 vuruş + servis çözümü, ısı/sekme açılım koordinatları, telemetri elemanları, antrenman doğrulanır.
- **Düz kort**: varsayılan Ay kurulumunda tam maç (ilk 4 oyun) ~60 sim dakikasında tamamlanır (≈40 sayı, ort. 8–9 vuruş/ralli,
  en hızlı vuruş ~170 km/sa); Dünya ×1 kortta tek oyunluk maç da doğrulanır.

## Dosya yapısı

```
tenis/
├── index.html             tek sayfa: menü, ayarlar, kurallar, oyun HUD, antrenman paneli, rapor
├── css/style.css          Minimal CAD koyu tema (turkuaz P1 / turuncu P2)
├── js/
│   ├── app.js             denetleyici: ekranlar, ayarlar, maç döngüsü, tekrar, rapor, antrenman, klavye
│   ├── engine.js          düz kort motoru (TennisEngine) + defaultSettings + createEngine (kort şekline göre fabrika)
│   ├── engine_sphere.js   KÜRE KORT motoru (SphereEngine): fazlar, atış/vuruş, olaylar, tekrar kaydı, ısı, telemetri
│   ├── ai.js              RobotAI (düz kort): hareket, plan, 5 vuruş, zorluk profilleri + eğitim etkisi
│   ├── ai_sphere.js       RobotAISphere (küre): yüzeyde büyük-daire hareketi, yörünge öngörüsüyle plan, 5 vuruş
│   ├── rules.js           TennisMatch: tam tenis puanlaması + esnek sekme kuralı + istatistikler (iki kort ortak)
│   ├── training.js        TrainingSession (düz) + createTraining fabrikası
│   ├── training_sphere.js SphereTrainingSession: küre yüzeyi hedef bölgeleri, canlı/hızlı antrenman, XP/seviye
│   ├── i18n.js            TR/EN sözlük + DOM çevirisi
│   ├── world.js           gezegen kurucu (OrbitCAD preseti veya özel R/M/g/ρ + dönme modeli + atmosfer)
│   ├── physics/
│   │   ├── rk45.js        Dormand–Prince 5(4) (OrbitCAD katsayıları)
│   │   ├── ball.js        BallPhysics (düz): kuvvetler, RK45 adımı, sekme, file, tahmin
│   │   ├── court.js       ITF ölçüleri × ölçek, file profili, zeminler (düz)
│   │   ├── shots.js       SHOT_TYPES (düz, topspin, slice, lob, smaç) + solveShot (düz)
│   │   ├── sphere_court.js küre kort geometrisi: (α,β) ↔ yön, yarı saha, file halkası, açılım haritası
│   │   ├── sphere_ball.js SpherePhysics: merkeze çekim, sürükleme, Magnus, yüzey sekmesi, file çiti, predict + solveSphereShot
│   │   └── rand.js        mulberry32 + Gauss
│   ├── view/
│   │   ├── scene3d.js     Three.js sahnesi: küre-gezegen dünyası ve düz kort, robotlar, top, iz, tahmin, ısı, hedefler, kameralar
│   │   ├── drawing2d.js   ısı haritası canvas + teknik SVG + DXF R12 + indirme
│   │   └── audio.js       WebAudio sentetik sesler
│   └── core/              OrbitCAD çekirdeğinden alınan modüller (constants, planet, elements, kepler, launch,
│                          forces, scenarios, presets-data) — bkz. "Kaynak & lisans"
├── vendor/three/          Three.js 0.188 (three.module.js, three.core.js, OrbitControls) + MIT lisansı
├── tests/core.test.mjs    Node çekirdek testleri
├── tests/e2e_tenis.py     Playwright uçtan uca test
└── README.md
```

## Notlar ve sınırlar
- İki tarafı da AI oynar (kullanıcı yönlendirmez); maç izlenir, ayarlar ve antrenmanla davranışı değiştirilir.
- Servis basitleştirilmiştir (tek hak, atış + servis vuruşu; çift hata yok, servis kutusu hedeflenir ama geçerli rakip alan kabul edilir).
- Küre kortta çekim gezegen ayarındaki etkin yüzey çekiminden gelir (μ = g_eff·Rc²); J2/dönme yalnızca g_eff'e yansır.
  Oyuncu manyetik ayakkabıları ve raket vuruşu modellenmez (vuruş anında topun hızı doğrudan atanır).
- Küre yüzeyinde ısı haritası yalnızca açılım haritası sınırlarındaki (±(halfLength+2) × ±(halfDoubles+2) m) sekmeleri sayar;
  çok dışarı taşan toplar grafikte görünmez. Sekmeler eğrilik nedeniyle haritada hafifçe gerilir.
- Sekme katsayısı sabittir (top histerezisi yok), spin sekmede 0.68 ile sönümlenir; "tam spin dinamiği" kapsam dışıdır.
- Küre kortta oyun doğal olarak yavaştır (Ay çekimi + küçük gezegen): 4 oyunluk maç ~30 sim dakikası sürer; 8× hızda izlenebilir.
- Tarayıcı `localStorage` anahtarları: `orbittennis.settings.v1`, `orbittennis.training.v1`. Eski (küre alanı olmayan) kayıtlar
  varsayılan küre kortla açılır; düz kort için ayarlardan Kort şekli: Düz kort seçin.
- Antrenman seviyeleri hızlı eğitimle çabuk yükselir (demo temposu).

## Kaynak & lisans
- **Lisans:** MITNC-1.0 (MIT + NO CLAUDE License) — `LICENSE`. Özgün lisans: [`the-shop/mitnc` v1.0](https://github.com/the-shop/mitnc/blob/v1.0/LICENSE).
- **OrbitCAD çekirdeği:** `js/core/` modülleri, OrbitCAD projesinin (`web/js/`) hesap çekirdeğinden alınmıştır
  (Dormand–Prince RK45 katsayıları, gezegen modeli, yörünge elemanları, presetler). OrbitCAD: <https://github.com/mrtfff/orbitcad>.
- **Three.js 0.188** — MIT (`vendor/three/LICENSE`).

---

## English summary
**OrbitTennis — Future Tennis** is a single-page, offline thought experiment: two AI robot tennis players (ORBIT-1 vs ORBIT-2)
meet on the **outer surface of a small Moon-planet (R ≈ 15 m)** under a thin dome atmosphere (ρ₀ = 0.6 kg/m³). The players stand
with magnetic shoes on opposite hemispheres and **the net is a low circular fence running around the equator at the very middle
of the sphere**. The ball follows real orbits around the sphere (central gravity μ = g_eff·R² ≈ 365 m³/s²; circular speed 4.94 m/s,
escape speed 6.98 m/s), computed in real time on the OrbitCAD core (Dormand–Prince RK45, inverse-square gravity, exponential drag,
Magnus spin, sphere-surface bounce with friction, elastic equatorial net ring, arena escape). Everything is editable: planet,
gravity, atmosphere, **sphere radius, equatorial net height**, ball, surface. A classic **flat court** is available in settings
under "Court shape: Flat court". Scoring is full tennis (first to 4 games), the flexible bounce rule applies identically (first
bounce must land in the opponent's valid half; each side gets one bounce allowance; the last hitter may play a returning ball;
a second bounce or leaving the arena after a valid bounce awards the point to the last hitter; a ball hanging in orbit for ~32 s
is called out). Features: AI training (surface target zones → XP → levels), live telemetry + osculating orbit elements around
the mini-planet (metres/seconds), toggleable 3D prediction line, trails and heatmap (mapped onto the sphere), five sphere cameras
(orbit, broadcast, ball-follow, orthographic CAD elevation, cinematic), auto slow-motion replay, synthesised WebAudio sound,
bilingual TR/EN UI, match report with heatmap and a layered 2D technical drawing of the unrolled sphere surface (SVG/PNG/DXF R12).
Run with `python3 -m http.server 8090` in this folder. Tests: `node --test tests/core.test.mjs` (21) and `python3 tests/e2e_tenis.py` (60 checks).
Licensed under MITNC-1.0; the OrbitCAD calculation core modules are reused in `js/core/`; Three.js is MIT.
