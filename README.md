# OrbitTennis — Geleceğin Tenisi

Küçük bir **Ay gezegeninin (R ≈ 15 m) TÜM YÜZEYİ korttur**: Dünya gökyüzü altında, ince bir kubbe havası içinde iki robot
tenisçi (**ORBIT-1** ve **ORBIT-2**) manyetik ayakkabılarla zıt yarımkürelerde oynar. Bu bir **düşünce deneyi**:
"gelecekte tenis nasıl olur?"

- **Kort = gezegenin kendisi.** Belirli bir saha alanı yoktur: her iki yarımkürenin her noktası (kutba kadar) oyun alanıdır.
  Çizgi dışı yoktur; **aut yalnızca topun gezegenden kaçıp uzaya çıkmasıdır**. Sahnede iki robot tenisçi, ekvator file çiti;
  servis yayları/başlangıç meridyenleri yalnızca yön bulma amaçlı ince işaretlerdir.
- **File, kürenin tam ortasından (ekvatordan, x=0 düzleminden) çepeçevre geçen alçak bir çittir** (Rc…Rc+hNet halkası, 360°).
  Top çite çarpınca sönümlü olarak geldiği yarımküreye döner (kaybedilir); çitin üstünden aşarsa (ρ > Rc + hNet) oyunda kalır.
- **Top kürenin etrafında gerçek bir yörünge çizer:** merkeze doğru Ay çekimi (μ = g_eff·R² ≈ 365 m³/s²; yüzeyde
  dairesel hız 4.94 m/s, kaçış hızı 6.98 m/s). Hızlı vuruşlar neredeyse dairesel bir yörüngeye girer, yavaşlayan top
  yüzeye düşer, bazen yörüngede asılı kalır; kaçış hızını aşan top uzaya kaçar (aut).
- Topun uçuşu **OrbitCAD hesap çekirdeğiyle** (Dormand–Prince RK45, merkeze doğru çekim, üstel atmosfer sürüklemesi,
  Magnus/spin, küre yüzeyinden sekme, esnek file çiti) gerçek zamanlı hesaplanır; kurallar geleceğin **esnek sekme kuralıyla** esnetilmiştir.
- Gezegen, yerçekimi, hava, **küre yarıçapı, ekvator filesi**, top ayarlarının tamamı OrbitCAD'deki gibi değiştirilebilir.
  Klasik **düz kort** da ayarlardan (Kort şekli: Düz kort) seçilebilir.

> Tek sayfalık, tamamen çevrimdışı çalışan bir web uygulaması (saf JS ES modülleri + Three.js + WebAudio).
> Arayüz iki dilli (TR/EN), tema "Minimal CAD" (koyu zemin, turkuaz/turuncu, teknik çizim estetiği).

**Canlı oyna (GitHub Pages):** <https://mrtfff.github.io/orbit-tenis/> — ya da yerelde `python3 -m http.server 8090`.

## Çalıştırma

```bash
cd tenis
python3 -m http.server 8090
# tarayıcı: http://127.0.0.1:8090/
```

`file://` ile değil, basit bir HTTP sunucusuyla açın (ES modülleri + importmap). Tüm kütüphaneler `vendor/` altında yereldir.

## Neler var?

### Tüm gezegen kort (varsayılan)
- **Geometri** (`js/physics/sphere_court.js`): yüzey noktası `dir(α,β) = (sin α, cos α·sin β, cos α·cos β)`.
  α = −90°…+90° kutuptan kutba enlem (P1 kutbu −X, P2 kutbu +X; α = 0 ekvator = file düzlemi),
  β ∈ (−180°, 180°] boylam. Oyuncu yarımküreleri: **ORBIT-1 α<0, ORBIT-2 α>0**; oyuncular kendi yarımkürelerinin
  tamamında (kutba ~2° kalana kadar, her boylamda) hareket eder, file bölgesine (|α| < α_net ≈ 3.6°) giremez.
  R = 15 m için: **çevre 94.248 m**, kutuptan kutuba **47.124 m**, yüzey alanı **2827.43 m²**;
  servis yayı ekvatordan α_S = 33.4° (R·α_S = 8.744 m) uzaklıkta görsel bir halkadır.
  Harita (rapor / ısı haritası / teknik çizim) koordinatları **eşdikdörtgen (equirect)**: x = Rc·α ∈ ±πRc/2, z = Rc·β ∈ ±πRc.
- **Fizik** (`js/physics/sphere_ball.js`): çekim `a = −μ·r/|r|³` (μ = g_eff·Rc²), yükseklikle ters-kare değişen
  g(h) = g_eff·(Rc/(Rc+h))², üstel atmosfer (ρ₀·e^(−h/H), tavan 20 km), Magnus (C_L = min(0.45, 1.2·r·|ω|/v)),
  yüzeyden sekme (restitüsyon e = 0.75 + kayma sürtünmesi μ = 0.35, spin etkili; temas noktası kayma hızı v_t − r(ω×n)).
  Entegratör: OrbitCAD Dormand–Prince RK45; yüzey/file/kaçış olayları bisection ile.
  **Aut / kaçış kuralı:** file çitinin 3 m üstünde, dışa giden ve **bağlı olmayan** (özgül enerji ≥ 0 → hiç dönmeyecek)
  yörünge aut sayılır; yüksek ama bağlı yaylar (ör. smaç sonrası büyük elips) aut değildir. Güvenlik sınırı Rc+250 m;
  hiçbir olay üretmeden yörüngede asılı kalan top (32 s) de oyun dışıdır.
- **Vuruş çözücü** (`solveSphereShot`): hedef yön (α,β) ve vuruş tipi için yerel ufuktan açı θ ve hız v aranır;
  v = kısa/uzun sınırlar arasında ikiye bölme ile menzil açısı (sweep) hedefe eşitlenir. Varsayılan açılar:
  düz 4.8°, topspin 13° (ω = 230 rad/s), slice 10° (−170), lob 44° (60), smaç aşağı (v ≈ 1.8× düz).
  Uzun hedefte lob kaçış hızını aşarsa daha alçak lob açıları / topspin'e düşülür (motor `doHit` yedek zinciri).
  **Hata modları** (çizgi dışı olmadığı için): `net` (file çitine tak), `short` (kendi yarımküresine kısa düşür → kendi yarısı),
  `escape` (kaçış hızının üstünde aşırı güçlü vuruş → uzaya kaçar).
- **Kameralar (küre)**: Serbest orbit (gezegen merkezi etrafında; varsayılan), Yayın (yan çizgiden +Z), Top takibi
  (topun radyal dışından, hafif yukarıdan), Tepeden CAD (önden ortografik yükseliş), Sinematik (gezegen çevresinde yavaş salınım).
- **Sahnede**: tek parça gezegen küresi üzerine equirect **kort dokusu** (seçilen zemin rengi + ince enlem/boylam CAD ızgarası +
  beyaz işaretler: ekvator çizgisi, iki servis yayı, başlangıç meridyenleri β=0/±180°, kutup halkaları), ekvator file halkası
  (örgü dokulu silindirik yama + turuncu üst kenar halkası + orta gergi halkası), ince kubbe atmosferi halesi,
  **tüm gezegen kabuğu olarak ısı haritası** (equirect doku), hedef halkaları, 3B izler, yüzeye teğet tahmin halkası ve sekme işaretleri.

### Maç (iki AI, otomatik)
- **İki robot tenisçi (AI vs AI)** (`js/ai_sphere.js`): manyetik ayakkabılarla kendi yarımkürelerinde büyük-daire
  boyunca koşarlar; topun geleceğini küre fiziğiyle öngörür, uygun vuruş anını seçer, 5 vuruştan birini planlar:
  **düz, topspin, slice, lob, smaç**. Hedefi, rakip yarımkürede rakipten uzak, çözücünün güvenilir menzilinde bir nokta olarak
  seçer (aday örnekleme + rakipten uzaklık/menzil puanı) ve vuruş çözücüyle hesaplar; basınç (uzun ralli) ve zorlanma hata
  olasılığını artırır.
- **Zorluk**: Kolay / Orta / Zor (nişan hatası, tepki süresi, hız, hata oranı, smaç/lob eğilimi).
- **Tam tenis puanlaması**: 0–15–30–40, avantaj/deuce; oyun = en az 4 sayı + 2 fark; servis her oyunda el değiştirir.
  Maç: **ilk 4 oyun** (ayarlardan 1/2/4/6). Servis: basit servis (tek hak; atış + servis vuruşu; çift hata yok).
- **Esnek sekme kuralı (geleceğin tenisi)**:
  1. Bir vuruştan sonra **ilk sekme** rakip yarımküreye (herhangi bir noktasına) düşmelidir; aksi halde kendi yarısına düşen top / file / uzaya kaçış → sayıyı rakip alır.
  2. Sonrasında top oyunda kalır: her oyuncu kendi yarımküresinde top en fazla **1 kez** sektikten sonra vurabilir; vuruş sekme hakkını sıfırlar.
  3. Top rakip yarımkürede bir kez sekip size geri dönerse **siz de (son vuran olarak) vurabilirsiniz**.
  4. Aynı yarımkürede 2. sekme (ya da geçerli sekmeden sonra gezegenden kaçış) sayıyı **son vuran** oyuncuya kazandırır.
  5. File çitine çarpıp kendi tarafına düşen top kaybedilir; çitin üstünden aşıp rakip yarımküreye düşen top oyunda kalır (let).
  6. Gezegenden kaçan top (bkz. yukarıdaki enerji kuralı) aut; yörüngede asılı kalan top (32 s) oyun dışı.
- **Sayı sonu otomatik tekrar**: son ralli 0.6× ağır çekimde (son ~2.8 s) oynatılır; `Atla` / `Esc`. Ayarlardan kapatılabilir;
  HUD'daki "Tekrar" veya `R` ile son sayı istenildiğinde de oynatılabilir.

### 1. Şahıs (AI vs İnsan)
- Menüdeki **🎮 1. Şahıs Oyna — AI'ya Karşı** butonu ORBIT-1'i sana verir (adın **SEN**; karşıda eğitimli ORBIT-2 AI'si, zorluk ayarlardan gelir). Küre motoru `SphereEngine` `human: 0` ile açılır: AI bu oyuncu için plan/vuruş üretmez, her tick'te `hooks.humanTick` → `HumanController.tick` çağrılır (`js/engine_sphere.js`, `js/human.js`).
- **Kamera:** gerçek birinci şahıs — göz oyuncunun radyal yönünde 1.52 m yukarıda, yukarı = radyal, FOV 68°, kendi robotun gizli. `WASD` / oklarla yüzeyde 5.3 m/s koşarsın (manyetik ayakkabı; kendi yarımkürene kırpılır, file bölgesine giremezsin). Hız seçici insan modunda 1×'e kilitlidir.
- **Fare:** ekrana tıkla → işaretçi kilitlenir; fare sağa/sola döndürür (yaw), yukarı/aşağı bakar (pitch ±66°). `Esc` kilidi bırakır, tıklayınca yeniden kilitlenir. İlk tık yalnızca kilidi alır; kilitliyken sol tık = vuruş.
- **Nişan (yaw + pitch → yüzeyde hedef):** ufkun altına bakarsan nişangâh ışınının kestiği görünür yüzey (kısa top); ufuk ve üstünde **yukarı baktıkça daha derin** — yay = ufuk + (pitch + ufuk)·2.6, yatayda ~80°, +15°'de ~128°, en fazla **140°** (tüm vuruş tipleri güvenle çözülür). Hedef rakip yarımküredeyse **yeşil**, değilse **kırmızı**; geçersiz nişanda vuruş yapılmaz (ipucu: "fareyi yukarı hareket ettir").
- **Vuruş:** Sol tık / `Boşluk` — top erişimdeyse (≈1.6 m yan, 3.2 m yüksek) anında, değilse **0.30 s erken vuruş penceresi** (top erişime girince otomatik vurulur). `1–5`, `Q/E` veya fare tekerleği vuruş tipini değiştirir: Düz, Topspin, Slice, Lob, Smaç (uzun mesafede lob otomatik alçak açıya iner). Yetersiz çözümde 0.35 s bekleme (her tick'te çözücü zorlanmaz).
- **Servis (insan servis atıyorsa):** tıkla → top havaya atılır, düşerken uygun anda otomatik vurulur (topspin 13° / düz 12°). Kaçırılırsa top düşer, motor yeniden atışa döner.
- **HUD:** nişangâh, bağlam ipucu (servis / fare kilidi / geçersiz nişan / duraklatıldı), sol üstte **VURUŞ** çipleri, sol altta kontrol legendi ve **radar** — küçük gezegende ufuk yalnızca ~7 m uzakta olduğundan rakip ve file çoğu zaman ufkun ötesindedir; radar dünya haritası olarak (β yatay, α dikey; üst SEN) topu, tahmin yolunu, ilk sekme halkasını (yeşil/kırmızı), iki oyuncuyu, file çizgisini ve nişan hedefini (kesikli çizgi + halka) gösterir. 3B'de tahmin çizgisi, yaklaşan top (parlama halesi 2.4 m'den uzakta görünür) ve yakındaki hedeflerde nişan halkası çizilir.
- **Tekrar:** insan modunda sayı sonu tekrarı otomatik olarak üçüncü şahıs sinematik kamerayla oynatılır, bitince oyuncunun kamerasına dönülür. `R` / HUD "Tekrar" da aynı. Diğer kameralar (orbit, yayın, top takibi, CAD, sinematik) listede kalır — `C` ile döngü; fps dışındayken kendi robotun görünür.
- **Rapor:** insan maçı da aynı raporu üretir (adlar SEN / ORBIT-2; ısı haritası, dünya haritası teknik çizimi, SVG/PNG/DXF). "Tekrar Oyna" aynı modda (insan/AI) yeni maç başlatır.
- Mobilde 1. şahıs önerilmez (fare/klavye gerekir); radar ve kontrol paneli ≤720 px'te gizlenir.

### Düz kort (klasik seçenek)
- Ayarlardan **Kort şekli: Düz kort** seçilince eski düz kort motoru devreye girer (`js/engine.js` `TennisEngine`, `js/ai.js`,
  `js/physics/ball.js` + `shots.js` + `court.js`): ITF ölçüleri × ölçek (varsayılan Ay için ×2 → 47.54 × 16.46 m), file profili,
  `g(h) = g_eff·(R/(R+h))²` gezegen merkezli çekim, aynı kurallar/puanlama/rapor (düz kortta çizgi dışı vardır: aut/file/kendi sahası).
  Tüm ayarlar (gezegen, atmosfer, top, zemin, e/μ) iki kort şeklinde de geçerlidir.

### Fizik — OrbitCAD çekirdeği
- **Entegratör**: Dormand–Prince RK45 (5(4) gömülü, uyarlanabilir; OrbitCAD `simulate.js` katsayıları).
- **Yörünge elemanları**: `telemetry()` her iki motorda da OrbitCAD `orbitElements` kullanır. Küre kortta topun konum/hızı
  mini-gezegen merkezli olduğundan elemanlar **gerçek anlam taşır**: a, e, r_p, r_a, T metre/saniye cinsinden HUD'da görünür
  (R = 15 m, μ = g_eff·R²). Düz kortta elemanlar gezegen merkezlidir (km).
- **Varsayılan Ay kurulumu**: Ay preseti (R = 1737.4 km, g_eff ≈ 1.624 m/s²) + **ince kubbe havası** (ρ₀ = 0.6 kg/m³, H = 8 km,
  tavan 20 km) + **tüm gezegen küre kort R = 15 m, ekvator filesi 1.0 m**, sert zemin (e = 0.75, μ = 0.35),
  standart tenis topu (57 g, 33.5 mm, C_D = 0.55).

### Ayarlar (tamamı değiştirilebilir, `localStorage`)
- **Gezegen & Yerçekimi**: 23 OrbitCAD preseti (Ay, Dünya, Mars, Jüpiter, gezengenekler…) veya **özel gezegen**;
  bağımlılıklı çift seçilebilir **R / M / g / ρ** (ikisi serbest, ikisi türetilir); 4 dönme modeli (sabit küre, dönen küre,
  dönen + basık J2, basık sabit); dönme periyodu, retrograd, basıklık f, J2 (boş = (2f−f²)/5); **atmosfer** aç/kapa + ρ₀, H, tavan.
  Dört alan da canlı türetilir; ortam özeti (g_eff, ρ, v_esc, Magnus etkin mi) anında güncellenir.
  **Küre kortta çekim bu gezegen ayarından gelir**: g_eff → μ = g_eff·Rc² (Ay, Dünya, Mars… veya özel R/M/g/ρ seçilebilir).
- **Kort**: **Kort şekli** (Küre-gezegen / Düz kort). Küre: **küre yarıçapı R** (5–80 m, varsayılan 15) ve
  **ekvator filesi yüksekliği** (0.3–4 m, varsayılan 1.0). Okuma satırı tüm yüzeyin ölçülerini gösterir:
  çevre 2πR, kutuptan kutuba πR, yüzey alanı 4πR², ekvator file halkası, servis yayı R·α_S ve μ = g·R².
  Düz kort: hazır ölçekler (Ay ×2, Standart ×1, Büyük ×2.5, Kompakt ×0.72) veya özel ölçek (0.5–5), file yüksekliği.
  İkisinde de zemin (sert 0.75, regolit 0.45, toprak 0.70, çim 0.66, enerji 0.90) ve isteğe bağlı e / μ geçersiz kılma.
- **Top & Fizik**: kütle, yarıçap, C_D; Magnus aç/kapa.
- **AI & Maç**: zorluk, kazanılacak oyun (1/2/4/6), otomatik tekrar.
- **Görünüm & Ses**: dil (TR/EN), varsayılan kamera, tahmin çizgisi / izler / ısı haritası / ses varsayılanları.

### HUD ve görünüm
- **Skorboard**: isimler, oyunlar, puanlar (15/30/40/AD), servis göstergesi, format, ralli sayacı.
- **Canlı telemetri**: hız (km/sa), irtifa (yüzeyden), dikey hız (radyal), uçuş süresi, spin (rpm), son vuruş (tip + hız).
- **Yörünge (osculating)**: anlık yörünge elemanları — konik, a, e, r_p, r_a, T. Küre kortta metre/saniye; top çoğu zaman
  yüzeye gömülü kısa ömürlü bir elips çizer (r_p < R), bazen yörüngeye yaklaşır, kaçış yörüngesi hiperbolik görünür.
- **Tahmin çizgisi** (aç/kapa): topun ilk sekme noktası + yolu (3B); geçerliyse yeşil, aut/file ise kırmızı halka (yüzeye teğet).
  Tüm gezegen kortta yüzeydeki her sekme geçerlidir; kırmızı yalnızca file/kaçış tahmininde görünür.
- **İzler**: uçuş izi vuran oyuncunun rengiyle (P1 turkuaz, P2 turuncu; eski uçuşlar soluk); sekme işaretleri.
- **Isı haritası** (aç/kapa): topun yüzeye değdiği noktaların yoğunluğu (mavi→turkuaz→sarı→kırmızı); küre yüzeyine equirect
  doku olarak kaplanır (tüm gezegen kabuğu).
- **Oynatma**: hız 0.5×–8×; Boşluk: duraklat; Esc: tekrarı atla; C: kamera; R: tekrar; P: tahmin; H: ısı haritası.
- **Ses**: WebAudio ile sentetik (vuruş, sekme, file, sayı, oyun, maç, antrenman) — dosya yok; üst bardan aç/kapa.
  Küre kortta oyun doğal temposunda yavaş-akıcıdır (vuruşlar ~5–6 m/s, uçuşlar 4–8 s); 2×–4× hız izlemeyi canlandırır.

### AI Eğitimi (antrenman)
- Menü → **AI Eğitimi**: robotlar rakip yarımküredeki 6 hedef bölgeye (her yarımkürede 2 derin köşe — kutba ve boylama yakın — + 1 orta) vuruş yapar.
  Atış, hedefe ~100–125° uzaklıktan yapılır; hedef yarıçapı ~2.25 m (R=15 m).
- **Hızlı eğitim (+24 atış)**: anında simüle edilir (XP: atış başına +3, isabet +12); **Canlı antrenman**: 12 atış 3B sahnede izlenir.
- Seviye = ⌊XP / 100⌋ (en fazla 10). Seviye başına: nişan hatası −%3.5, hata oranı −%5, tepki −%2.2, koşu hızı +%0.8.
  Eğitimli robotlar maçta daha isabetli oynar; ilerleme `localStorage` (`orbittennis.training.v1`) içinde kalıcıdır.
  İsabet oranı: seviye 0'da ~%75–80, seviye 8'de ~%90.

### Maç Raporu & Teknik Çizim
- Maç bitince (veya menüden "Maç Raporu"): kazanan, skor, süre, istatistik tablosu (sayılar, winner, hata, ace, file/servis
  hatası), sayı bitiş nedenleri (kendi yarısı, çift sekme, file, oyun alanından çıktı/aut, servis hatası), AI eğitim durumu;
  başlıkta gezegen, g, **kort şekli (Küre · R · tüm gezegen kort · file)** ve zemin.
- **Isı haritası** (2B, yumuşatılmış): **dünya haritası** görünümü — yatay β·R (boylam, ±47.1 m), dikey α·R (enlem, ±23.6 m);
  üst yarı ORBIT-1, alt yarı ORBIT-2 yarımküresi; orta yatay çizgi file; servis yayları, başlangıç meridyeni, kesim kenarları.
- **Teknik çizim (SVG, 1400×920)**: aynı dünya haritası düzeninde **tüm gezegen kort**: harita çerçevesi tüm yüzey, ekvator
  file halkası kalın yatay çizgi, servis yayları, başlangıç meridyeni β=0 ve kesim kenarları (β=±180°), kutup halkaları yok
  (harita sınırı); tüm sayıların top izdüşümü (eski sayılar soluk, son sayı kalın; renk sayıyı kazanan oyuncu; kesimden atlayan
  izler ayrı parçalara bölünür, gezegenden kaçan top harita dışına taşmaz), sekme işaretleri, ölçü çizgileri
  (çevre 2πR, kutuptan kutuba πR, servis yayı R·α_S, file), ölçek çubuğu ve antet bloğu (tüm gezegen, R, 4πR², file, zemin,
  AI, istatistikler, notlar). Katmanlar açılıp kapatılabilir.
- **İndirme**: SVG, PNG (1600×1052), **DXF R12** (AC1009; katmanlar `COURT`, `PATHS`, `MARKERS`, `LABELS`, `ANNOT`;
  metre; X = R·β boylam, Y = −R·α enlem; üstte ORBIT-1 yarımküresi).
- Rapor ekranından **"Son sayıyı tekrar oynat"** ve **"Tekrar Oyna"**.

## Test

```bash
cd tenis
node --test tests/core.test.mjs      # 22 çekirdek testi (15 düz + 6 tüm gezegen küre + 1 insan modu: fizik, vuruş çözücü, Magnus, sekme, kurallar, motor, telemetri, antrenman, 1. şahıs)
# Playwright uçtan uca (gerçek Chromium; WebGL için swiftshader):
#   pip install playwright && python3 -m playwright install chromium
#   sunucu ayrı terminalde: cd tenis && python3 -m http.server 8090
python3 tests/e2e_tenis.py            # 74 kontrol: küre varsayılanı, ayarlar, düz kort, antrenman, maç/tekrar/rapor/indirmeler, 1. şahıs (AI vs insan), mobil
ORBIT_TENIS_BASE=http://127.0.0.1:8090/ ORBIT_TENIS_TMP=/tmp/tenis_out python3 tests/e2e_tenis.py
```

`core.test.mjs` motoru headless çalıştırır:
- **Tüm gezegen küre kort (varsayılan Ay)**: tek oyunluk AI-AI maçı ~200–300 sim saniyesinde tamamlanır (≈6–8 sayı,
  ort. 4 vuruş/ralli, en hızlı vuruş ~27 km/sa); dairesel yörünge (file üstünde), kaçış yörüngesi, sekme katsayısı,
  Magnus bükülmesi, 5 vuruş + servis çözümü, ısı/sekme harita koordinatları (tüm sekmeler haritada), telemetri elemanları,
  antrenman (hedefler rakip yarımkürede, seviye 0 ~%77 / seviye 8 ~%90) doğrulanır.
- **1. şahıs (insan) modu**: `SphereEngine(human: 0)` ile AI'nın ORBIT-1 için plan üretmediği (counters.plans = 0), insan kancasının
  servis attığı, rallide vurduğu, AI'nın karşılık verdiği doğrulanır.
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
│   ├── engine_sphere.js   TÜM GEZEGEN KORT motoru (SphereEngine): fazlar, atış/vuruş (hata modları), olaylar, tekrar kaydı, ısı, telemetri
│   ├── ai.js              RobotAI (düz kort): hareket, plan, 5 vuruş, zorluk profilleri + eğitim etkisi
│   ├── ai_sphere.js       RobotAISphere (küre): yarımkürede büyük-daire hareketi, yörünge öngörüsüyle plan, açık hedef seçimi, 5 vuruş
│   ├── human.js           HumanController (1. şahıs): işaretçi kilidi, WASD hareketi, pitch derinlikli nişan, vuruş/servis, erken vuruş penceresi
│   ├── rules.js           TennisMatch: tam tenis puanlaması + esnek sekme kuralı + istatistikler (iki kort ortak)
│   ├── training.js        TrainingSession (düz) + createTraining fabrikası
│   ├── training_sphere.js SphereTrainingSession: rakip yarımkürede 6 hedef bölge, canlı/hızlı antrenman, XP/seviye
│   ├── i18n.js            TR/EN sözlük + DOM çevirisi
│   ├── world.js           gezegen kurucu (OrbitCAD preseti veya özel R/M/g/ρ + dönme modeli + atmosfer)
│   ├── physics/
│   │   ├── rk45.js        Dormand–Prince 5(4) (OrbitCAD katsayıları)
│   │   ├── ball.js        BallPhysics (düz): kuvvetler, RK45 adımı, sekme, file, tahmin
│   │   ├── court.js       ITF ölçüleri × ölçek, file profili, zeminler (düz)
│   │   ├── shots.js       SHOT_TYPES (düz, topspin, slice, lob, smaç) + solveShot (düz)
│   │   ├── sphere_court.js tüm gezegen kort geometrisi: (α,β) ↔ yön, yarımküreler, file halkası, kaçış kuralı, harita
│   │   ├── sphere_ball.js SpherePhysics: merkeze çekim, sürükleme, Magnus, yüzey sekmesi, file çiti, kaçış (aut), predict + solveSphereShot
│   │   └── rand.js        mulberry32 + Gauss
│   ├── view/
│   │   ├── scene3d.js     Three.js sahnesi: tüm gezegen kort dokusu, file halkası, robotlar, top, iz, tahmin, ısı kabuğu, hedefler, kameralar (+ düz kort dünyası)
│   │   ├── drawing2d.js   ısı haritası (küre: equirect kaplama + dünya haritası) + teknik SVG + DXF R12 + indirme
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
- Servis basitleştirilmiştir (tek hak, atış + servis vuruşu; çift hata yok; servis rakip yarımküreye düşerse geçerlidir).
- Tüm gezegen kortta çizgi dışı yoktur: "aut" yalnızca uzaya kaçıştır (enerji kuralı); file (kendi yarısına dönüş) ve
  "short" (kendi yarımküresine kısa düşen top) hataları da sayıyı rakip yapmaya yarar.
- Küre kortta çekim gezegen ayarındaki etkin yüzey çekiminden gelir (μ = g_eff·Rc²); J2/dönme yalnızca g_eff'e yansır.
  Oyuncu manyetik ayakkabıları ve raket vuruşu modellenmez (vuruş anında topun hızı doğrudan atanır).
- Isı haritası eşdikdörtgen (equirect) ızgaradır: kutba yakın hücreler boylamca gerilir (fiziksel alanları küçülür);
  tüm sekmeler haritaya girer. Raporda dünya haritası (β yatay, α dikey) kullanılır.
- Sekme katsayısı sabittir (top histerezisi yok), spin sekmede 0.68 ile sönümlenir; "tam spin dinamiği" kapsam dışıdır.
- Yüksek ama bağlı yaylar (ör. bir smaç sonrası büyük elips; apoapsis onlarca metre) aut sayılmaz; top hava sürüklemesiyle
  yüzeye döner. Vakumda (atmosfersiz gezegen) yüzeye dönmeyen bağlı bir yörünge 32 s sonra oyun dışı ilan edilir.
- Tarayıcı `localStorage` anahtarları: `orbittennis.settings.v1`, `orbittennis.training.v1`. Eski (küre alanı olmayan) kayıtlar
  varsayılan tüm gezegen küre kortla açılır; düz kort için ayarlardan Kort şekli: Düz kort seçin.
- Antrenman seviyeleri hızlı eğitimle çabuk yükselir (demo temposu).
- 1. şahıs: 15 m yarıçaplı gezegende ufuk ~7 m uzakta olduğundan rakipten gelen top ve file çoğunlukla ufkun ötesinden gelir; bu yüzden
  radara ve yukarı-baktıkça-derinleşen nişan modeline ihtiyaç vardır. Mobilde klavye/fare olmadığından oynanmaz; masaüstü tarayıcı gerekir
  (Pointer Lock API).

## Kaynak & lisans
- **Lisans:** MITNC-1.0 (MIT + NO CLAUDE License) — `LICENSE`. Özgün lisans: [`the-shop/mitnc` v1.0](https://github.com/the-shop/mitnc/blob/v1.0/LICENSE).
- **OrbitCAD çekirdeği:** `js/core/` modülleri, OrbitCAD projesinin (`web/js/`) hesap çekirdeğinden alınmıştır
  (Dormand–Prince RK45 katsayıları, gezegen modeli, yörünge elemanları, presetler). OrbitCAD: <https://github.com/mrtfff/orbitcad>.
- **Three.js 0.188** — MIT (`vendor/three/LICENSE`).

---

## English summary
**OrbitTennis — Future Tennis** is a single-page, offline thought experiment: **the WHOLE SURFACE of a small Moon-planet
(R ≈ 15 m) is the court**, under a thin dome atmosphere (ρ₀ = 0.6 kg/m³). Two AI robot tennis players (ORBIT-1 vs ORBIT-2)
stand with magnetic shoes on opposite hemispheres and **the net is a low circular fence running all the way around the
equator at the very middle of the sphere**. There is no out-of-bounds on the surface: every point of each hemisphere is in
play; a ball is out only when it escapes into space (unbound outward trajectory above the fence, called quickly by its
specific energy). The ball follows real orbits around the sphere (central gravity μ = g_eff·R² ≈ 365 m³/s²; circular speed
4.94 m/s, escape speed 6.98 m/s), computed in real time on the OrbitCAD core (Dormand–Prince RK45, inverse-square gravity,
exponential drag, Magnus spin, sphere-surface bounce with friction, elastic equatorial net ring). Everything is editable:
planet, gravity, atmosphere, **sphere radius, equatorial net height**, ball, surface. A classic **flat court** is available
in settings under "Court shape: Flat court". Scoring is full tennis (first to 4 games), the flexible bounce rule applies
identically (first bounce must land on the opponent's hemisphere; each side gets one bounce allowance; the last hitter may
play a returning ball; a second bounce on the same hemisphere, or escaping after a valid bounce, awards the point to the last
hitter; a ball hanging in orbit for ~32 s is called out). Features: AI training (surface target zones on the opponent
hemisphere → XP → levels), a **first-person AI vs Human mode** (human controls ORBIT-1 with WASD + mouse look/aim, click/Space to hit,
keys 1–5 for shot types, pitch-based depth aiming, a world-map radar for the tiny-planet horizon, pointer lock; auto replays switch to the
cinematic camera), live telemetry + osculating orbit elements around the mini-planet (metres/seconds), toggleable
3D prediction line, trails and heatmap mapped onto the whole sphere, five sphere cameras (orbit, broadcast, ball-follow,
orthographic CAD elevation, cinematic), auto slow-motion replay, synthesised WebAudio sound, bilingual TR/EN UI, match report
with a world-map heatmap and a layered 2D technical drawing of the sphere surface (SVG/PNG/DXF R12). Run with
`python3 -m http.server 8090` in this folder. Live: <https://mrtfff.github.io/orbit-tenis/>. Tests: `node --test tests/core.test.mjs` (22) and `python3 tests/e2e_tenis.py` (74 checks).
Licensed under MITNC-1.0; the OrbitCAD calculation core modules are reused in `js/core/`; Three.js is MIT.
