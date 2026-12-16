# Varlık listesi

## Askerler — `public/assets/chars/`

| Dosya | İçerik | Kaynak |
| --- | --- | --- |
| `swat_ct.json` | CT askeri: glTF, geometri gömülü, 10 malzeme, 29 doku | S.W.A.T. Operator |
| `swat_t.json` | T askeri: glTF, geometri gömülü, 3 malzeme, 8 doku | S.W.A.T. Operator 4k Remaster |
| `arms_ct.json`, `arms_t.json` | Birinci şahıs kollar (kol, ön kol, eldiven). Gövdeyle aynı doku dosyalarını kullanır. | aynı modeller |
| `anims.json` | 14 animasyon klibi, yalnız iskelet düğümleri | Modern Army Soldier (+24 animasyon) |
| `tex/4k/*.webp` | Orijinal çözünürlük (en fazla 4096): 30,8 MB indirme, yaklaşık 1,46 GB VRAM | |
| `tex/2k/*.webp` | En fazla 2048: 14,5 MB, yaklaşık 0,79 GB VRAM | |
| `tex/1k/*.webp` | En fazla 1024: 4,2 MB, yaklaşık 0,20 GB VRAM | |

Oyun, *Asker doku kalitesi* ayarına göre `tex/<seviye>/` klasörünü seçer. Üç klasördeki dosya adları aynıdır.

### İşleme hattı (`tools/`)

1. `charproc.mjs` (gltf-transform):
   - gömülü silah ve nişangâh gibi iskeletsiz meshleri siler,
   - kaynak animasyonu kaldırır,
   - `KHR_materials_transmission` uzantısını saydam karışıma çevirir,
   - dedup ve prune uygular,
   - dokuları WebP q90'a çevirir (en fazla 4096),
   - geometriyi nicemler.
2. `make_fp_arms.py` (Blender 5.3):
   - baskın kemiği kol, ön kol veya el olan ve ağırlığının en az %60'ı kolda olan köşeleri tutar,
   - üçgenleri dörtgene çevirir,
   - Catmull-Clark alt bölümlemeyi 2 seviye uygular.
3. `stripanims.mjs`: animasyon kaynağından mesh, deri ve dokuları atar, kullanılan 14 klibi tutar.
4. `pack_chars.py`:
   - tamponları JSON içine gömer,
   - görselleri `<id>_<n>.webp` olarak adlandırır,
   - 2K ve 1K kopyaları üretir,
   - kolların malzemelerini gövdenin aynı adlı malzemesiyle değiştirir (dokular ortak kullanılır).

### Çalışma anında (`src/render/skinned.ts`)

- **Retarget:** animasyon kaynağının her karesi örneklenir. Her kemiğin dünya dönüşü, dinlenme pozuna göre fark olarak hedef iskelete aktarılır. Dinlenme pozları farklıysa (T-poz ve A-poz) kemik yönleri eşlenir. Kalça yüksekliği bacak boyuna göre ölçeklenir.
- **Nişan duruşu:** `simple shoot` klibinin ilk kareleri.
- **Silah yeri:** sağ elin nişan duruşundaki konumundan kalibre edilir (kabza noktası ile sol el arasındaki yön).
- **FP kollar:** omuzlar kameraya sabitlenir, iki kemikli IK kullanılır. El yönü tutuş türüne göre belirlenir (tüfek, tabanca, bıçak, C4, el bombası). Parmaklar avuca doğru kıvrılır. Eller gerçek boyda tutulur (bilekten orta parmak köküne yaklaşık 10 cm).

## Silahlar — `public/assets/models/`

`vm_<id>.json` ve `vm_<id>_<n>.webp` dosyaları: ak47, m4a4, awp, ssg08, mp9, usps, karambit, c4. Dokuların küçültülmüş kopyaları `2k/` (en fazla 1024 px) ve `1k/` (en fazla 512 px) klasörlerindedir (`tools/tier_old.py`); telefonlar 1k kullanır. Blender rigleri şu parçaları içerir: `W` kök, `BODY`, `MAG`, `MUZZLE`, `IK_L`, `IK_R`. NLA klipleri: draw, reload, fire, inspect, plant.

Sketchfab silah paketi (19 model): glock, p250, fiveseven, tec9, deagle, mac10, mp7, ump45, p90, galil, famas, m4a1s, aug, nova, xm1014, m249, he, flash, smoke.

- Dosya düzeni: `4k/vm_<id>.json`, `2k/vm_<id>.json`, `1k/vm_<id>.json`. Her dosya tek başına yeterlidir: rig, nicemlenmiş geometri ve WebP dokular içine gömülüdür. Oyun, *doku kalitesi* ayarına göre klasörü seçer.
- Seviyeler: `4k` en fazla 2048 px (silah başına en fazla 25 Mpx), `2k` en fazla 1024 px (6,3 Mpx), `1k` en fazla 512 px (1,3 Mpx). Bütçe aşılırsa önce metal/pürüz, sonra normal haritaları küçültülür (en az 256 px).
- Toplam boyut: 4k 58 MB, 2k 23 MB, 1k 15 MB. Oyuncu yalnız seçtiği seviyeyi indirir.
- Rig: `W` kök (avuç noktası), `BODY`, `MAG`, `MUZZLE`, `IK_L`, `IK_R`; Nova'da `PUMP`, pompalılarda `SHELL`. El noktaları `src/data/weapons.ts` içindeki `HAND_ANCHORS` tablosundadır.

## Prosedürel varlıklar

Harita geometrisi, duvar ve zemin dokuları (normal haritalı), gökyüzü, efektler ve tüm sesler (Web Audio) kod içinde üretilir. Bu varlıkların harici dosyası yoktur.

## Satın alma menüsü görselleri — `assets/thumbs/<id>.webp`

Bir kez üretilir (`node tools/thumbs.mjs <index.html adresi> public/assets/thumbs`, ardından `python3 tools/thumbs_webp.py public/assets/thumbs`). Oyun bunları dosyadan okur; telefonda ikinci bir WebGL bağlamı açılmaz.
