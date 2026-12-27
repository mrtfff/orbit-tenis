# OrbitTennis — Geleceğin Tenisi

Ay yüzeyinde, Dünya gökyüzü altında, ince bir kubbe havası içinde büyütülmüş bir sert kortta iki robot tenisçinin
(**ORBIT-1** ve **ORBIT-2**) gerçek zamanlı oynadığı bir **düşünce deneyi**: "gelecekte tenis nasıl olur?"
Topun uçuşu **OrbitCAD hesap çekirdeğiyle** (Dormand–Prince RK45, gezegen çekimi, üstel atmosfer sürüklemesi,
Magnus/spin, zemin sekmesi) gerçek zamanlı hesaplanır; kurallar geleceğin **esnek sekme kuralıyla** esnetilmiştir.
Gezegen, yerçekimi, hava, kort ve top ayarlarının tamamı OrbitCAD'deki gibi değiştirilebilir.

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

### Maç (iki AI, otomatik)
- **İki robot tenisçi (AI vs AI)**: manyetik ayakkabılarla kendi yarılarında koşarlar; topun geleceğini fizik motoruyla
  öngörür, uygun vuruş anını seçer, 5 vuruştan birini planlar: **düz, topspin, slice, lob, smaç**. Hedefi vuruş çözücü
  (dirençsiz balistik tahmin + tam RK45 fiziğiyle 2–14 düzeltme) hesaplar.
- **Zorluk**: Kolay / Orta / Zor (nişan hatası, tepki süresi, hız, hata oranı, smaç/lob eğilimi).
- **Tam tenis puanlaması**: 0–15–30–40, avantaj/deuce; oyun = en az 4 sayı + 2 fark; servis her oyunda el değiştirir.
  Maç: **ilk 4 oyun** (ayarlardan 1/2/4/6). Servis: basit servis (tek hak; geçerli alana düşmezse servis hatası).
- **Esnek sekme kuralı (geleceğin tenisi)**:
  1. Bir vuruştan sonra **ilk sekme** rakip yarıda geçerli tekler alanına düşmelidir; aksi halde aut / file / kendi sahası → sayıyı rakip alır.
  2. Sonrasında top oyunda kalır: her oyuncu kendi yarısında top en fazla **1 kez** sektikten sonra vurabilir; vuruş sekme hakkını sıfırlar.
  3. Top rakip yarıda bir kez sekip size geri dönerse **siz de (son vuran olarak) vurabilirsiniz**.
  4. Aynı yarıda 2. sekme (ya da geçerli sekmeden sonra saha dışına çıkış) sayıyı **son vuran** oyuncuya kazandırır.
  5. Fileye takılıp kendi tarafına düşen top kaybedilir; file üstünden aşıp geçerli alana düşen top oyunda kalır (let).
- **Sayı sonu otomatik tekrar**: son ralli 0.6× ağır çekimde (son ~2.8 s) oynatılır; `Atla` / `Esc`. Ayarlardan kapatılabilir;
  HUD'daki "Tekrar" veya `R` ile son sayı istenildiğinde de oynatılabilir.

### Fizik — OrbitCAD çekirdeği
- **Top fiziği**: yerçekimi `g(h) = g_eff·(R/(R+h))²` (gezegenin etkin yüzey çekimi; dönme + J2 dahil), üstel atmosfer
  sürüklemesi `ρ(h)=ρ₀·e^(−h/H)`, **Magnus** (C_L = min(0.45, 1.2·r·|ω|/v)), zemin sekmesi (restitüsyon e + Coulomb
  kayma sürtünmesi μ; spin sekmede hızı değiştirir: topspin korur/ileri iter, slice frenler), file çarpması (gelen tarafta kalır),
  arena sınırları (açık saha — top kaçarsa sayı biter).
- **Entegratör**: Dormand–Prince RK45 (5(4) gömülü, uyarlanabilir; OrbitCAD `simulate.js` katsayıları). Zemin/file/sınır
  olayları ikiye bölmeyle (bisection) bulunur; uçuş 1/120 s'lik oyun adımları içinde entegre edilir.
- **Vuruş çözücü**: hedef (x,z) için balistik başlangıç hızı → tam fizikle 2–14 iterasyon; file açıklığı kontrolü;
  smaçta hız düz vuruşun ~1.8 katı alınıp aşağı açı çözülür.
- **Varsayılan Ay kurulumu**: Ay preseti (R = 1737.4 km, g_eff ≈ 1.624 m/s²) + **ince kubbe havası** (ρ₀ = 0.6 kg/m³, H = 8 km,
  tavan 20 km) → sürükleme ve Magnus uçuşta etkili.
- **Varsayılan kort**: Ay için büyütülmüş **×2** sert kort (47.54 × 16.46 m tekler; çiftler 21.94 m; servis çizgisi 12.8 m;
  standart file 0.914 m / direk 1.07 m; e = 0.75, μ = 0.35). Açık saha (tavan yok), arena 61.8 × 29.4 m.

### Ayarlar (tamamı değiştirilebilir, `localStorage`)
- **Gezegen & Yerçekimi**: 23 OrbitCAD preseti (Ay, Dünya, Mars, Jüpiter, gezengenekler…) veya **özel gezegen**;
  bağımlılıklı çift seçilebilir **R / M / g / ρ** (ikisi serbest, ikisi türetilir); 4 dönme modeli (sabit küre, dönen küre,
  dönen + basık J2, basık sabit); dönme periyodu, retrograd, basıklık f, J2 (boş = (2f−f²)/5); **atmosfer** aç/kapa + ρ₀, H, tavan.
  Dört alan da canlı türetilir; ortam özeti (g_eff, ρ, v_esc, Magnus etkin mi) anında güncellenir.
- **Kort**: hazır ölçekler (Ay ×2, Standart ×1, Büyük ×2.5, Kompakt ×0.72) veya özel ölçek (0.5–5); file yüksekliği;
  zemin (sert 0.75, regolit 0.45, toprak 0.70, çim 0.66, enerji 0.90); isteğe bağlı e / μ geçersiz kılma.
- **Top & Fizik**: kütle, yarıçap, C_D; Magnus aç/kapa.
- **AI & Maç**: zorluk, kazanılacak oyun (1/2/4/6), otomatik tekrar.
- **Görünüm & Ses**: dil (TR/EN), varsayılan kamera, tahmin çizgisi / izler / ısı haritası / ses varsayılanları.

### HUD ve görünüm
- **Skorboard**: isimler, oyunlar, puanlar (15/30/40/AD), servis göstergesi, format, ralli sayacı.
- **Canlı telemetri**: hız (km/sa), irtifa, dikey hız, uçuş süresi, spin (rpm), son vuruş (tip + hız).
- **Yörünge (osculating)**: topun gezegen merkezli anlık yörünge elemanları — konik, a, e, r_p, r_a, T (OrbitCAD `orbitElements`).
  Yavaş uçan topun eliptik yörüngesi gezegen yüzeyine gömülüdür (r_p < R) — "Newton'ın topu"nun minyatürü.
- **Tahmin çizgisi** (aç/kapa): topun ilk sekme noktası + yolu; geçerliyse yeşil, aut/file ise kırmızı halka.
- **İzler**: uçuş izi vuran oyuncunun rengiyle (P1 turkuaz, P2 turuncu; eski uçuşlar soluk); sekme işaretleri (yeşil/kırmızı).
- **Isı haritası** (aç/kapa): topun yere değdiği noktaların yoğunluğu (mavi→turkuaz→sarı→kırmızı), sahnede yarı saydam katman.
- **Kameralar (C ile döngü)**: Serbest orbit (varsayılan; OrbitControls), Yayın kamerası, Top takibi, Tepeden CAD (ortografik),
  Sinematik (yavaş salınan yayın).
- **Oynatma**: hız 0.5×–8×; Boşluk: duraklat; Esc: tekrarı atla; P: tahmin; H: ısı haritası.
- **Ses**: WebAudio ile sentetik (vuruş, sekme, file, sayı, oyun, maç, antrenman) — dosya yok; üst bardan aç/kapa.

### AI Eğitimi (antrenman)
- Menü → **AI Eğitimi**: robotlar sahada 6 hedef bölgeye (her yarıda derin köşeler + orta/kısa) vuruş yapar.
- **Hızlı eğitim (+24 atış)**: anında simüle edilir (XP: atış başına +3, isabet +12); **Canlı antrenman**: 12 atış 3B sahada izlenir.
- Seviye = ⌊XP / 100⌋ (en fazla 10). Seviye başına: nişan hatası −%3.5, hata oranı −%5, tepki −%2.2, koşu hızı +%0.8.
  Eğitimli robotlar maçta daha isabetli oynar; ilerleme `localStorage` (`orbittennis.training.v1`) içinde kalıcıdır.

### Maç Raporu & Teknik Çizim
- Maç bitince (veya menüden "Maç Raporu") : kazanan, skor, süre, istatistik tablosu (sayılar, winner, hata, ace, file/servis
  hatası), sayı bitiş nedenleri, AI eğitim durumu.
- **Isı haritası** (2B, yumuşatılmış): topun yere değdiği noktalar, kort çizgileriyle.
- **Teknik çizim (SVG, 1400×920)**: üstten görünüm; tüm sayıların top izdüşümü (eski sayılar soluk, son sayı kalın; renk sayıyı
  kazanan oyuncu), sekme işaretleri, kort + file + arena sınırı, ölçü çizgileri (boy, tekler eni, servis çizgisi, file), ölçek
  çubuğu ve antet bloğu (gezegen, g, atmosfer, zemin, AI, istatistikler). Katmanlar açılıp kapatılabilir.
- **İndirme**: SVG, PNG (1600×1052), **DXF R12** (AC1009; katmanlar `COURT`, `PATHS`, `MARKERS`, `LABELS`, `ANNOT`; metre).
- Rapor ekranından **"Son sayıyı tekrar oynat"** ve **"Tekrar Oyna"**.

## Test

```bash
cd tenis
node --test tests/core.test.mjs      # 15 çekirdek testi (fizik, vuruş çözücü, Magnus, sekme, kurallar, motor, telemetri, antrenman)
# Playwright uçtan uca (gerçek Chromium; WebGL için swiftshader):
#   pip install playwright && python3 -m playwright install chromium
#   sunucu ayrı terminalde: cd tenis && python3 -m http.server 8090
python3 tests/e2e_tenis.py            # menü, ayarlar, Dünya maçı, antrenman, maç/tekrar/rapor/indirmeler, mobil
ORBIT_TENIS_BASE=http://127.0.0.1:8090/ ORBIT_TENIS_TMP=/tmp/tenis_out python3 tests/e2e_tenis.py
```

`core.test.mjs` motoru headless çalıştırır: varsayılan Ay kurulumunda **tam maç (ilk 4 oyun)** 60 sim dakikası içinde
tamamlanır (≈40 sayı, ort. 8–9 vuruş/ralli, en hızlı vuruş ~170 km/sa); Dünya ×1 kortta tek oyunluk maç da doğrulanır.

## Dosya yapısı

```
tenis/
├── index.html             tek sayfa: menü, ayarlar, kurallar, oyun HUD, antrenman paneli, rapor
├── css/style.css          Minimal CAD koyu tema (turkuaz P1 / turuncu P2)
├── js/
│   ├── app.js             denetleyici: ekranlar, ayarlar, maç döngüsü, tekrar, rapor, antrenman, klavye
│   ├── engine.js          maç motoru (headless): fazlar, servis, vuruş, olaylar, tekrar kaydı, ısı, telemetri
│   ├── rules.js           TennisMatch: tam tenis puanlaması + esnek sekme kuralı + istatistikler
│   ├── ai.js              RobotAI: hareket, plan, 5 vuruş, zorluk profilleri + eğitim etkisi
│   ├── training.js        TrainingSession: hedef bölgeler, canlı/hızlı antrenman, XP/seviye
│   ├── i18n.js            TR/EN sözlük + DOM çevirisi
│   ├── world.js           gezegen kurucu (OrbitCAD preseti veya özel R/M/g/ρ + dönme modeli + atmosfer)
│   ├── physics/
│   │   ├── rk45.js        Dormand–Prince 5(4) (OrbitCAD katsayıları)
│   │   ├── ball.js        BallPhysics: kuvvetler, RK45 adımı, sekme, file, tahmin
│   │   ├── court.js       ITF ölçüleri × ölçek, file profili, zeminler
│   │   ├── shots.js       SHOT_TYPES (düz, topspin, slice, lob, smaç) + solveShot
│   │   └── rand.js        mulberry32 + Gauss
│   ├── view/
│   │   ├── scene3d.js     Three.js sahnesi: kort, file, robotlar, top, iz, tahmin, ısı, hedefler, kameralar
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
- Model noktasal iki-cisim + sabit g_eff (kort ekvatorda); J2 dönme etkisi yalnızca gezegenin etkin yüzey çekimine (OrbitCAD `surfaceGravityEffective`) yansır.
  Açık sahada hava yükseklikle seyrelir (üstel model, tavan 20 km).
- Sekme katsayısı sabittir (top histerezisi yok), spin sekmede 0.68 ile sönümlenir; "tam spin dinamiği" kapsam dışıdır.
- Tarayıcı `localStorage` anahtarları: `orbittennis.settings.v1`, `orbittennis.training.v1`.
- Antrenman seviyeleri hızlı eğitimle çabuk yükselir (demo temposu).

## Kaynak & lisans
- **Lisans:** MITNC-1.0 (MIT + NO CLAUDE License) — `LICENSE`. Özgün lisans: [`the-shop/mitnc` v1.0](https://github.com/the-shop/mitnc/blob/v1.0/LICENSE).
- **OrbitCAD çekirdeği:** `js/core/` modülleri, OrbitCAD projesinin (`web/js/`) hesap çekirdeğinden alınmıştır
  (Dormand–Prince RK45 katsayıları, gezegen modeli, yörünge elemanları, presetler). OrbitCAD: <https://github.com/mrtfff/orbitcad>.
- **Three.js 0.188** — MIT (`vendor/three/LICENSE`).

---

## English summary
**OrbitTennis — Future Tennis** is a single-page, offline thought experiment: two AI robot tennis players (ORBIT-1 vs ORBIT-2)
rally on a ×2 hard court on the Moon under a thin dome atmosphere (ρ₀ = 0.6 kg/m³), with the ball physics running on the
OrbitCAD core (Dormand–Prince RK45, gravity, exponential drag, Magnus spin, restitution/friction bounce, net & arena events).
Planet, gravity, atmosphere, court, ball and AI are fully editable; the default Moon setup, scoring (full tennis, first to 4 games),
the flexible bounce rule (first bounce must land in the opponent's valid court; each side gets one bounce allowance; a ball that
bounces on the opponent's side and returns may be played again by the last hitter; a second bounce, or leaving the arena after a
valid bounce, awards the point to the last hitter), AI training (target drills → XP → levels that sharpen the robots in matches),
live telemetry + osculating orbit elements, toggleable prediction line, trails and heatmap, five cameras, auto slow-motion replay,
synthesised WebAudio sounds, bilingual TR/EN UI, match report with heatmap and a layered 2D technical drawing (SVG/PNG/DXF R12).
Run with `python3 -m http.server 8090` in this folder. Tests: `node --test tests/core.test.mjs` (15) and `python3 tests/e2e_tenis.py`.
Licensed under MITNC-1.0; the OrbitCAD calculation core modules are reused in `js/core/`; Three.js is MIT.
