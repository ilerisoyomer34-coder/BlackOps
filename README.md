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

## İçerik

- **Askerler:** her takımda bir gerçekçi S.W.A.T. operatörü. CT tarafında siyah klasik S.W.A.T., T tarafında multicam remaster kullanılıyor. Modeller Mateusz Woliński'nin çalışması (CC BY 4.0). 14 animasyon klibi (bekleme, yürüme, koşma, çömelme, zıplama, şarjör, ateş, ölüm) dünya uzayında yeniden hedeflendi (retarget). Gövde hareket yönüne döner, üst gövde nişan açısını takip eder, silah sağ ele bağlıdır.
- **Birinci şahıs kollar:** her takım kendi askerinin eldivenli kollarını görür. Kollar aynı modelden kemik ağırlıklarına göre kesildi ve Blender'da iki seviye yumuşatıldı. İki kemikli IK ve parmak kavrama kullanılıyor; tüfek, tabanca, bıçak, bomba ve el bombası için ayrı tutuşlar var.
- **Doku kalitesi:** Ayarlar → Görüntü → *Asker doku kalitesi*. Seçenekler: Ultra 4K (orijinal, yaklaşık 1,5 GB VRAM), Yüksek 2K (yaklaşık 0,8 GB) ve Orta 1K (yaklaşık 0,2 GB). Varsayılan seçim bellekten otomatik belirlenir. Ekran kartının belleği biterse oyun bir alt seviyeye geçip sayfayı yeniden yükler.
- **Silahlar:** AK-47, M4A4, AWP, SSG 08, MP9, USP-S, Glock (yer tutucu), karambit, HE/flaş/sis bombaları ve C4. Çekme, şarjör değiştirme, inceleme ve bomba kurma animasyonları Blender'da hazırlandı.
- **Haritalar (12):** Sandline, Citadel, Bell Quarter, Reactor, Canalworks, Relic, Sun Temple, Highrise, Rail Depot, Cold Office (rehine), Foundry (arena), Proving Yard (eğitim).
- **Modlar (6):** Rekabetçi, Sıradan, Kanatçı (2v2), Ölüm Maçı, Silah Yarışı, Antrenman.
- **Botlar:** A* gezinme ızgarası, harita zekâsı (rota ve tutuş noktaları), takım beyni (yarma ve rotasyon), ekonomiye göre satın alma, bomba kurma ve imha.

## Geliştirme

```bash
npm install
node build.mjs          # game.js'i kök klasöre derler (esbuild); index.html + assets/ hazır
npx tsc --noEmit -p .   # tip kontrolü
```

| Klasör | İçerik |
| --- | --- |
| `src/core` | olay yolu, ayarlar, girdi, prosedürel ses |
| `src/data` | silahlar, kurallar, harita ızgaraları |
| `src/world` | harita kurulumu, prosedürel dokular, gezinme ızgarası |
| `src/game` | ajan fiziği (64 Hz, Source tarzı hareket), oyun kuralları, bot yapay zekâsı |
| `src/render` | varlık yükleme, iskeletli askerler ve FP kollar (`skinned.ts`), silah görünümü, efektler |
| `src/ui` | menüler, HUD, satın alma, skor tablosu, ayarlar |
| `tools/` | model işleme hattı (gltf-transform, Blender, paketleme) ve QA betikleri |
| `assets` | oyunun yüklediği hazır modeller ve 4K/2K/1K dokular |

Model işleme hattı ve kaynakları `ASSET_MANIFEST.md`, lisanslar `THIRD_PARTY_LICENSES.md`, test sonuçları `TEST_REPORT.md` dosyasında.
