// Animation donor: keep skeleton nodes + clips only (no meshes, skins, materials, textures).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, resample } from '@gltf-transform/functions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]); const root = doc.getRoot();
const KEEP = new Set(['idle simple', 'simple walk', 'run', 'crouch idle', 'walk crouch', 'jump', 'simple death', 'crouch death', 'reload idle', 'reload walk', 'reload run', 'reload crouch', 'simple shoot', 'crouch shoot']);
for (const a of root.listAnimations()) if (!KEEP.has(a.getName())) a.dispose();
for (const n of root.listNodes()) { n.setMesh(null); n.setSkin(null); }
for (const m of root.listMeshes()) m.dispose(); for (const s of root.listSkins()) s.dispose();
for (const m of root.listMaterials()) m.dispose(); for (const t of root.listTextures()) t.dispose();
await doc.transform(resample(), prune({ keepLeaves: true }));
await io.write(process.argv[3], doc);
console.log('anims', root.listAnimations().map(a => a.getName()).join(', '));
