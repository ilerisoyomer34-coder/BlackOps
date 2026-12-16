// vm_<id>.glb (Blender rig) → public/assets/models/{4k,2k,1k}/vm_<id>.json (WebP textures embedded, one file per tier)
// Texture tiers follow the "texture quality" setting: caps 2048 / 1024 / 512 px plus a per-weapon pixel budget
// (metal-roughness maps are reduced first, then normal maps, base colour last) to bound GPU memory.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'fs';
const [id, srcDir] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(`/home/claude/blender/out2/vm_${id}.glb`);
await doc.transform(dedup(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 92, resize: [2048, 2048] }), quantize());
const lic = fs.readFileSync(`/home/claude/wsrc/${srcDir}/x/license.txt`, 'utf8');
const get = k => (lic.match(new RegExp('\\* ' + k + ':\\s*(.+)')) || [])[1]?.trim();
doc.getRoot().getAsset().extras = { title: get('title'), source: get('source'), author: get('author'), license: get('license type'), tiers: true };
// texture roles
const role = new Map();
for (const m of doc.getRoot().listMaterials()) {
  const set = (t, r) => { if (t && (!role.has(t) || r < role.get(t))) role.set(t, r); };
  set(m.getBaseColorTexture(), 2); set(m.getEmissiveTexture(), 2); set(m.getNormalTexture(), 1); set(m.getMetallicRoughnessTexture(), 0); set(m.getOcclusionTexture(), 0);
}
const texs = doc.getRoot().listTextures();
const sizes = await Promise.all(texs.map(async t => { const m = await sharp(Buffer.from(t.getImage())).metadata(); return [m.width, m.height]; }));
const TIERS = { '4k': [2048, 6 * 2048 * 2048], '2k': [1024, 6 * 1024 * 1024], '1k': [512, 5 * 512 * 512] };
const { json, resources } = await io.writeJSON(doc);
const out = '/home/claude/game/public/assets/models/';
for (const f of fs.readdirSync(out)) if (f.startsWith(`vm_${id}_`) && f.endsWith('.webp')) fs.unlinkSync(out + f);
const report = {};
const base = JSON.stringify(json);
for (const f of fs.readdirSync(out)) if (f.startsWith(`vm_${id}_`) && f.endsWith('.webp')) fs.unlinkSync(out + f);
for (const [tier, [cap, budget]] of Object.entries(TIERS)) {
  fs.mkdirSync(out + tier, { recursive: true });
  const dim = sizes.map(([w, h]) => { const s = Math.min(1, cap / Math.max(w, h)); return [Math.round(w * s), Math.round(h * s)]; });
  const px = () => dim.reduce((a, [w, h]) => a + w * h, 0);
  while (px() > budget) {
    const W = [2.0, 1.3, 1.0], key = (i) => dim[i][0] * dim[i][1] * W[role.get(texs[i]) ?? 2];
    let best = -1; for (let i = 0; i < dim.length; i++) { if (dim[i][0] <= 256) continue; if (best < 0 || key(i) > key(best)) best = i; }
    if (best < 0) break; dim[best] = [dim[best][0] >> 1, dim[best][1] >> 1];
  }
  const j = JSON.parse(base); let bytes = 0;
  for (let i = 0; i < texs.length; i++) {
    const buf = await sharp(Buffer.from(texs[i].getImage())).resize(dim[i][0], dim[i][1]).webp({ quality: tier === '4k' ? 92 : 88 }).toBuffer(); bytes += buf.length;
    const img = j.images[i]; delete img.bufferView; img.mimeType = 'image/webp'; img.uri = 'data:image/webp;base64,' + buf.toString('base64');
  }
  for (const b of j.buffers) { const data = resources[b.uri]; b.uri = 'data:application/octet-stream;base64,' + Buffer.from(data).toString('base64'); }
  fs.writeFileSync(out + `${tier}/vm_${id}.json`, JSON.stringify(j));
  report[tier] = `${(fs.statSync(out + `${tier}/vm_${id}.json`).size / 1e6).toFixed(2)}MB tex ${(bytes / 1e6).toFixed(2)}MB [${dim.map(d => d[0]).join(',')}]`;
}
console.log(id, JSON.stringify(report), 'anims', (json.animations || []).map(a => a.name).join(','));
