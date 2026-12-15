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

`vm_<id>.json` ve `vm_<id>_<n>.webp` dosyaları: ak47, m4a4, awp, ssg08, mp9, usps, karambit, c4. Blender rigleri şu parçaları içerir: `W` kök, `BODY`, `MAG`, `MUZZLE`, `IK_L`, `IK_R`. NLA klipleri: draw, reload, fire, inspect, plant. Glock, HE, flaş ve sis bombası kod içinde üretilen yer tutuculardır.

## Prosedürel varlıklar

Harita geometrisi, duvar ve zemin dokuları (normal haritalı), gökyüzü, efektler ve tüm sesler (Web Audio) kod içinde üretilir. Bu varlıkların harici dosyası yoktur.
