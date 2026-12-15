# Test raporu — 15 Aralık 2026

## Ortam

- Ortam: başsız Chrome (Playwright) ve SwiftShader (yazılım WebGL), 1280×720, doku seviyesi 2K. 4K ve 1K seviyelerinin dosyaları aynı adlarla üretildi.
- Kontroller: `tsc --noEmit` hatasız, esbuild derlemesi başarılı.

## Hareket testi (`tests/movement.ts`, 64 tick)

| Ölçüm | Sonuç |
| --- | --- |
| Koşu hızı (bıçak) | 250 birim/sn |
| Zıplama | 0,73 sn havada, tepe 54,7 birim |
| İniş | dayanıklılık 14,9; 0,5 sn içinde en düşük hız 127, sonra 250'ye döner |
| Art arda zıplama (bhop) | 250 → 208 → 177 → 156 → 142 → 132 → 123 |
| Counter-strafe ile isabetli hıza (%34) iniş | 78 ms; sadece tuşu bırakınca 203 ms |
| Vurulduktan 0,25 sn sonra hız | 145 birim/sn |

## Bot simülasyonları (rekabetçi, 9 bot, harita başına 3 raund)

| Harita | Raundlar (kazanan:neden:süre sn) | Takılma | Hata |
| --- | --- | --- | --- |
| M01 Sandline | T:bomb:76, T:elim:58, T:elim:43 | 2 | yok |
| M02 Citadel | CT:defuse:93, CT:elim:28, CT:defuse:109 | 1 | yok |
| M03 Bell Quarter | CT:elim:84, CT:elim:62, CT:elim:73 | 0 | yok |
| M04 Reactor | CT:time:115, CT:elim:45, CT:elim:42 | 1 | yok |
| M05 Canalworks | CT:time:115, CT:elim:46, CT:time:115 | 0 | yok |
| M06 Relic | CT:elim:46, T:elim:62, T:elim:64 | 0 | yok |
| M07 Sun Temple | CT:time:115, CT:elim:30, CT:elim:16 | 0 | yok |
| M08 Highrise | T:bomb:103, T:elim:66, T:bomb:81 | 0 | yok |
| M09 Rail Depot | T:elim:69, T:elim:27, CT:elim:30 | 0 | yok |

Önceki turda doğrulanan modlar: Cold Office rehine, Foundry ölüm maçı ve silah yarışı, kanatçı, antrenman, sıradan.

## Görsel kontroller

- **Askerler:** iki SWAT modelinde nişan, çömelme, şarjör, yürüme, koşma, çömelerek yürüme, zıplama ve ölüm klipleri doğru oynuyor.
- **Retarget:** dinlenme pozları farklı olsa da kollar ve bacaklar doğru açıda.
- **Üçüncü şahıs:** maçtaki 6 botun tamamı iskeletli asker (`SkinnedCharacter`) ve silahları elde görünüyor.
- **Birinci şahıs, CT (siyah eldiven):**
  - AK-47, M4A4 ve AWP: sol el el kundağının altında, sağ el kabzada.
  - USP-S: tek el.
  - Karambit: yumruk kavrayışı.
  - C4: iki el yanlardan tutuyor, ekran okunuyor.
- **Birinci şahıs, T (multicam ve zeytin eldiven):** AK-47 ve C4 kurulumu (ilerleme çubuğu ve tuş kodu).

## Animasyon kontrolleri

- Üçüncü şahıs pozları kontrol edildi: bekleme, yürüme, koşma, yan adım, geri gitme, çömelme, çömelerek yürüme, zıplama, şarjör değiştirme, yukarı ve aşağı nişan. Şarjör dışındaki her pozda namlu yönü ile bakış yönü arasındaki fark 0°.
- Birinci şahısta 8 silahın tutuşu iki takımda da görüntülendi. M4 ve USP-S şarjör değiştirmede sol el şarjörü kavrıyor ve kol ekranı kapatmıyor.

## Tutuş kontrolü

- Her silah (AK-47, M4A4, AWP, SSG 08, MP9, USP-S, Glock, karambit) yandan ortografik olarak 1 cm ızgarayla görüntülendi. Kabza, tetik ve el kundağı noktaları ölçüldü. Eski rig hedefleri kabzanın 3–7 cm önünde ve el kundağının yaklaşık 9 cm altındaydı.
- Birinci şahıs görüntüleri göz, sol, sağ ve alt açılardan iki takımla kontrol edildi:
  - sağ el kabzayı sarıyor,
  - sol el el kundağında, MP9'da ön tutamakta, tabancalarda destekte,
  - şarjör değiştirirken sol el şarjöre geçiyor.
- Üçüncü şahısta botlar tüfeği iki elle tutuyor.
- 10 karakterin animasyon ve IK maliyeti kare başına 0,47 ms (CPU).

## Mobil ve PWA testi (Android Chrome emülasyonu, 844×390, dokunmatik)

| Kontrol | Sonuç |
| --- | --- |
| Dokunmatik algılama ve mobil varsayılanlar | evet (gölgesiz, 0,75 ölçek, 1K doku) |
| Service worker ve manifest | etkin; tam ekran, yatay, 3 simge |
| Hareket çubuğu ileri | oyuncu yürüdü (yaklaşık 8 m) |
| Sağdan 80 piksel sürükleme | 20° dönüş |
| Ateş butonu | şarjör azaldı |
| Zıplama, silah çubuğu | çalışıyor |
| Satın alma aç/kapat, duraklat/devam | çalışıyor |
| Dikey ekran | "yan çevir" uyarısı görünüyor |
| İkinci açılıştan sonra internetsiz açılış | başarılı (69 varlık önbellekte) |
| Masaüstü | dokunmatik katman yok, bot simülasyonu hatasız |

## Silah paketi ve animasyon testi

| Kontrol | Sonuç |
| --- | --- |
| 19 yeni modelin yüklenmesi (2K ve 1K seviyeleri) | hatasız |
| Birinci şahıs: 19 silahın duruşu, şarjör değiştirme ara kareleri (Glock, M4A1-S, P90, Nova, UMP-45, Deagle) | ekran görüntüleriyle kontrol edildi |
| Satın alma menüsü | 6 sütun, 25 eşya, küçük resimler tamam |
| Bot maçları (M02, M05, M08 rekabetçi 6 raunt; M03 ölüm maçı) | hatasız; ölüm maçında 108 leş |
| Yere basan ayak bileğinin hareketi (yeni yürüyüş; topuk kalkarken bileğin doğal ilerlemesi dahil) | koşu 0,36 m/sn, yürüyüş 0,30, çömelme 0,20 |
| Animasyon işlemci maliyeti (10 asker) | kare başına 0,65 ms |

## Bilinen sınırlar

- Uygulama kurma ve çevrimdışı oynama için oyunun kendi https sitesinden açılması gerekir. Claude önizlemesi gibi gömülü sayfalarda service worker çalışmayabilir; oyunun kendisi normal çalışır.
- iPhone'da tarayıcı içinden tam ekran ve yön kilidi yoktur; tam ekran için Ana Ekrana Ekle ile kurulmalıdır.

- Animasyon kaynağında yan adım ve geri yürüme klibi yok. Bu hareketler ileri yürüyüş klibinin kalçası döndürülerek ve adım tersine oynatılarak üretiliyor.

- Ultra (4K) seviyesi yaklaşık 1,5 GB ekran belleği ister. Bellek yetmezse oyun otomatik olarak 2K'ya düşer ve sayfayı yeniden yükler.
- Glock ve el bombaları kod içi yer tutucu modellerdir.
- Animasyon kaynağının ateş klibi geniş bir duruşla başlıyor. Bu yüzden duran askerin bacakları biraz açık.
