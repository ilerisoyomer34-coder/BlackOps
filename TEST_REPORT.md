# Test raporu — 15 Aralık 2026

## Ortam

- Ortam: başsız Chrome (Playwright) ve SwiftShader (yazılım WebGL), 1280×720, doku seviyesi 2K. 4K ve 1K seviyelerinin dosyaları aynı adlarla üretildi.
- Kontroller: `tsc --noEmit` hatasız, esbuild derlemesi başarılı.

## Bot simülasyonları (rekabetçi, 9 bot, harita başına 3 raund)

| Harita | Raundlar (kazanan:neden:süre sn) | Takılma | Hata |
| --- | --- | --- | --- |
| M01 Sandline | CT:time:115, CT:elim:73, CT:elim:35 | 0 | yok |
| M02 Citadel | CT:elim:27, CT:elim:63, T:elim:47 | 0 | yok |
| M03 Bell Quarter | CT:defuse:54, CT:defuse:72, T:elim:67 | 0 | yok |
| M04 Reactor | T:elim:85, T:elim:18, T:elim:31 | 0 | yok |
| M05 Canalworks | CT:time:115, CT:elim:57, CT:elim:16 | 0 | yok |
| M06 Relic | T:elim:64, T:elim:49, T:elim:40 | 0 | yok |
| M07–M09 | tamamlandı (bomba patlatma dahil) | 0 | yok |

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

## Bilinen sınırlar

- Ultra (4K) seviyesi yaklaşık 1,5 GB ekran belleği ister. Bellek yetmezse oyun otomatik olarak 2K'ya düşer ve sayfayı yeniden yükler.
- Glock ve el bombaları kod içi yer tutucu modellerdir.
- Animasyon kaynağının ateş klibi geniş bir duruşla başlıyor. Bu yüzden duran askerin bacakları biraz açık.
