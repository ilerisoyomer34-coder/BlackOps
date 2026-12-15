# Tactical Strike

Tarayıcıda çalışan, raund tabanlı taktik FPS. Özgün bir proje: **Vanguard (CT)** ve **Renegade (T)** takımları, bomba kurma/imha, ekonomi, botlar, 12 harita ve 6 oyun modu. Three.js r170 + TypeScript ile yazıldı, kurulum gerektirmez.

## Oynamak

`index.html` dosyasını bir web sunucusundan açın (GitHub Pages, `npx serve`, `python3 -m http.server` vb.). Dosyayı doğrudan `file://` ile açmak çalışmaz, çünkü modeller `fetch` ile yüklenir.

| Tuş | Eylem |
| --- | --- |
| W A S D | Hareket |
| Fare | Nişan, sol tık ateş, sağ tık dürbün / ağır bıçak |
| Boşluk / Ctrl / Shift | Zıpla / çömel / yürü |
| R | Şarjör değiştir |
| E | Bombayı imha et, rehine kurtar |
| 1–5, tekerlek | Silah seç (5 = bomba) |
| B | Satın alma menüsü |
| F | Silahı incele |
| Tab | Skor tablosu |
| Esc | Duraklat |

Tüm tuşlar Ayarlar → Tuşlar'dan değiştirilebilir.

### Telefon ve tablet

Oyun dokunmatik cihazı kendisi tanır ve yatay ekranda oynanır. Telefon dik tutulursa "yan çevir" uyarısı çıkar; maç başlarken tam ekrana geçer.

| Kontrol | Eylem |
| --- | --- |
| Sol başparmak (ekranın sol tarafı) | Hareket çubuğu. Hafif itiş yavaş ve isabetli yürüyüştür (Shift gibi). |
| Sağ taraf: sürükle | Nişan. Ateş butonuna basılıyken de sürüklenebilir. |
| Kırmızı nişan butonları (sağ büyük, sol küçük) | Ateş. Bomba elindeyse basılı tutunca kurar. |
| ◎ | Dürbün / ağır bıçak |
| ↑ / ↓ | Zıpla / çömel (aç-kapa) |
| ⟳ | Şarjör değiştir |
| E | Etkileşim: bombayı çöz, rehine (basılı tut) |
| $ | Satın alma menüsü |
| ☰ / ⏸ | Skor tablosu (basılı tut) / duraklat |
| Alttaki silah çubuğu | Silah seç. Aynı silaha tekrar dokunmak silahı inceler. |

Ayarlar → Dokunmatik'ten bakış hassasiyeti, buton boyutu, buton saydamlığı ve sol ateş butonu ayarlanabilir. Telefonda varsayılan ayarlar: gölgesiz grafik, 0,75 çözünürlük ölçeği ve 1K asker dokuları.

### Uygulama olarak kurma (PWA)

Oyun bir web sitesinde (https) yayınlandığında uygulama olarak kurulabilir:

- **Android / bilgisayar:** menüdeki *Uygulamayı yükle* butonu ya da tarayıcının yükle seçeneği.
- **iPhone:** Safari → Paylaş → *Ana Ekrana Ekle*.

Kurulan uygulama tam ekran ve yatay açılır. İlk açılıştan sonra modeller ve dokular cihazda saklanır, oyun internetsiz de çalışır. Yeni sürüm yayınlanınca bir sonraki açılışta kendiliğinden güncellenir.

## İçerik

- **CS2 hareket fiziği:**
  - CS2 değerleri: ivme 5.5, havada ivme 12, sürtünme 5.2, durma hızı 80, yerçekimi 800, zıplama 301.99 birim/sn.
  - Silaha göre en yüksek hız: bıçak 250, AK 215, M4 225, AWP 200 (dürbünlü 100). Shift ile 0,52 kat, çömelince 0,34 kat.
  - Zıplama ve iniş dayanıklılığı (stamina): art arda zıplamak yavaşlatır, yorgun zıplayış daha alçak olur.
  - Vurulunca yavaşlama (tagging): hız yarıya düşer, saniyede %40 toparlanır.
  - Çömelme tekrarı cezası.
  - Hızın %34'ünün altında tam isabet; counter-strafe ile yaklaşık 80 ms'de durulur.
- **Askerler:** her takımda bir gerçekçi S.W.A.T. operatörü. CT tarafında siyah klasik S.W.A.T., T tarafında multicam remaster kullanılıyor. Modeller Mateusz Woliński'nin çalışması (CC BY 4.0). 14 animasyon klibi dünya uzayında yeniden hedeflendi (retarget). Animasyon katmanlıdır:
  - **Alt gövde (prosedürel yürüyüş):** ayaklar kayan klip yerine adım adım yere basar. Basan ayak yere kilitlenir, kalkan ayak yay çizerek iner ve bir sonraki adımın tam ortasında kalçanın altına gelecek yere konar; bu yüzden hangi hızda ve yönde olursa olsun ayak kaymaz. Yan adımda bacaklar çapraz adım atar, geri giderken kalça düz kalır. Hız arttıkça adım boyu, adım temposu, havada kalma süresi ve diz kaldırma artar; koşarken topuk arkaya kıvrılır. Topuktan basma ve parmak ucundan itme (ayak bileği yuvarlanması), iki kemikli bacak IK'si, kalçanın adımlarla inip kalkması, yana sallanması ve dönmesi, hızlanınca öne, yana kaçarken yana eğilme, yerinde dönerken ayak düzeltme adımları ve inişte diz bükülmesi vardır. Göğüs adımlarla hafifçe yalpalar.
  - **Üst gövde:** tüfek duruşu, silahın süresine göre ayarlanmış şarjör değiştirme ve bomba kurma.
  - **Nişan çözücü:** omurgayı döndürerek namluyu oyuncunun tam baktığı yöne ve açıya çevirir.
  - **Tutuş:** silah sağ elde gerçek kabza noktasından tutulur, sol el IK ile el kundağına bağlanır.
  - **Ölüm:** tüm vücut animasyonu.
- **Birinci şahıs kollar:** her takım kendi askerinin eldivenli kollarını görür. Kollar aynı modelden kemik ağırlıklarına göre kesildi ve Blender'da iki seviye yumuşatıldı. İki kemikli IK ve parmak kavrama kullanılıyor. Eller her silahın modelinde ölçülen noktalara oturur (`HAND_ANCHORS`): sağ el kabzayı sarar, işaret parmağı tetiktedir. Sol el tüfeklerde el kundağının altındadır (başparmak solda ileri uzanır, parmaklar sağ yanı sarar), MP9'da ön tutamağı kavrar, tabancalarda sağ eli destekler. Karambit halka işaret parmağında, kanca bıçak yumruğun önünde tutulur. Şarjör değiştirirken sol el şarjörü kavrar. Silah sallanması CS2 tarzıdır: yürüyüşe bağlı bob, koşarken silah alçalır, yana kaçarken eğilir, zıplamada dikey gecikme olur.
- **Doku kalitesi:** Ayarlar → Görüntü → *Asker doku kalitesi*. Seçenekler: Ultra 4K (orijinal, yaklaşık 1,5 GB VRAM), Yüksek 2K (yaklaşık 0,8 GB) ve Orta 1K (yaklaşık 0,2 GB). Varsayılan seçim bellekten otomatik belirlenir. Ekran kartının belleği biterse oyun bir alt seviyeye geçip sayfayı yeniden yükler.
- **Silahlar (27):** CS2 satın alma menüsüyle aynı düzen.
  - Tabancalar: Glock-18, USP-S, P250, Tec-9, Five-SeveN, Desert Eagle.
  - Hafif makineli: MAC-10, MP9, MP7, UMP-45, P90.
  - Tüfekler: Galil AR, FAMAS, AK-47, M4A4, M4A1-S (susturuculu), AUG.
  - Keskin nişancı: SSG 08, AWP. Ağır: Nova, XM1014 (saçmalı, 9 ve 6 saçma), M249 (100 mermi).
  - Ayrıca karambit, HE/flaş/sis bombaları ve C4.
  - Yeni 19 model Sketchfab'dan, en yüksek çözünürlüklü PBR dokularıyla (renk, normal, metal/pürüz) alındı. Her silahın Blender'da çekme, ateş, şarjör değiştirme ve inceleme animasyonu vardır. Pompalılarda fişek fişek doldurma ve Nova'da pompa animasyonu, P90'da üstten şarjör değiştirme vardır.
  - Silah dokuları da *doku kalitesi* ayarına uyar: Ultra 2048, Yüksek 1024, Orta 512 piksel. Her silahın GPU bellek bütçesi sınırlıdır.
- **Haritalar (12):** Sandline, Citadel, Bell Quarter, Reactor, Canalworks, Relic, Sun Temple, Highrise, Rail Depot, Cold Office (rehine), Foundry (arena), Proving Yard (eğitim).
- **Modlar (6):** Rekabetçi, Sıradan, Kanatçı (2v2), Ölüm Maçı, Silah Yarışı, Antrenman.
- **Botlar:** A* gezinme ızgarası, harita zekâsı (rota ve tutuş noktaları), takım beyni (yarma ve rotasyon), ekonomiye göre satın alma, bomba kurma ve imha.

## Geliştirme

```bash
npm install
node build.mjs          # dist/ klasörüne derler (esbuild) ve varlıkları kopyalar
npx tsc --noEmit -p .   # tip kontrolü
```

| Klasör | İçerik |
| --- | --- |
| `src/core` | olay yolu, ayarlar, girdi, prosedürel ses |
| `src/data` | silahlar, kurallar, harita ızgaraları |
| `src/world` | harita kurulumu, prosedürel dokular, gezinme ızgarası |
| `src/game` | ajan fiziği (64 Hz, Source tarzı hareket), oyun kuralları, bot yapay zekâsı |
| `src/render` | varlık yükleme, iskeletli askerler ve FP kollar (`skinned.ts`), silah görünümü, efektler |
| `src/ui` | menüler, HUD, satın alma, skor tablosu, ayarlar, dokunmatik kontroller (`touch.ts`) |
| `src/core/pwa.ts`, `sw.js`, `manifest.webmanifest`, `icons/` | uygulama olarak kurma ve çevrimdışı önbellek |
| `tools/` | model işleme hattı (gltf-transform, Blender, paketleme) |
| `public/assets` | oyunun yüklediği hazır modeller ve 4K/2K/1K dokular |

Model işleme hattı ve kaynakları `ASSET_MANIFEST.md`, lisanslar `THIRD_PARTY_LICENSES.md`, test sonuçları `TEST_REPORT.md` dosyasında.
