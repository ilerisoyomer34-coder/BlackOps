// Character pipeline (gltf-transform):
//   body: strip baked-in props (unskinned meshes = rifle, sights, ground plane), drop source animations,
//         drop KHR_materials_transmission (forces an extra scene pass in three.js), dedup/prune,
//         textures → WebP at ORIGINAL resolution (≤ 4096), quantize geometry.
//   arms: first-person arms cut from the processed body — triangles whose vertices are dominated by
//         arm / hand / finger joints. Materials and images are shared with the body (byte-identical).
// usage: node charproc.mjs <in.gltf|glb> <outBody.gltf>   (first-person arms: Blender, make_fp_arms.py)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, textureCompress, compactPrimitive } from '@gltf-transform/functions';
import sharp from 'sharp';

const [, , inp, outBody] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inp);
const root = doc.getRoot();

let removed = 0;
for (const n of root.listNodes()) if (n.getMesh() && !n.getSkin()) { n.setMesh(null); removed++; }
for (const a of root.listAnimations()) a.dispose();
for (const m of root.listMaterials()) {
  const t = m.getExtension('KHR_materials_transmission');
  if (t) { m.setExtension('KHR_materials_transmission', null); m.setAlphaMode('BLEND'); const c = m.getBaseColorFactor(); m.setBaseColorFactor([c[0], c[1], c[2], Math.min(c[3], 0.45)]); }
}
for (const e of root.listExtensionsUsed()) if (e.extensionName === 'KHR_materials_transmission') e.dispose();
await doc.transform(prune(), dedup());
await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 90, resize: [4096, 4096] }));
await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }), prune());
await io.write(outBody, doc);
console.log('body: removed', removed, 'prop meshes; materials', root.listMaterials().length, 'textures', root.listTextures().length, 'meshes', root.listMeshes().length);

