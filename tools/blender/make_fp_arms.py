# First-person arms (sleeves + gloves) cut out of a processed character by bone weights, then
# smoothed with one Catmull-Clark level so close-up silhouettes are round (the game-res sleeves
# are only a few hundred vertices). Materials keep their names; the packer re-links them to the
# body's textures, so the arms share the body's image files.
# usage: python3 make_fp_arms.py <body.gltf> <out.gltf> [subdiv_levels]
import sys, bpy, bmesh
src, out = sys.argv[-3], sys.argv[-2]
levels = int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
import re
base = lambda n: re.sub(r'_\d+$', '', re.sub(r'^.*?(mixamorig:?)', '', n))
KEEP = re.compile(r'^(Left|Right)(Arm|ForeArm|Hand.*)$')
kept = 0
for m in meshes:
    gi = {g.index: g.name for g in m.vertex_groups}
    bm = bmesh.new(); bm.from_mesh(m.data); dl = bm.verts.layers.deform.verify(); kill = []
    for v in bm.verts:
        w = v[dl]
        if not w: kill.append(v); continue
        tot = sum(w.values()) or 1
        armw = sum(x for g, x in w.items() if KEEP.match(base(gi.get(g, ''))))
        dom = base(gi.get(max(w.items(), key=lambda kv: kv[1])[0], ''))
        if not KEEP.match(dom) or armw < 0.6 * tot: kill.append(v)
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    bmesh.ops.join_triangles(bm, faces=bm.faces, angle_face_threshold=0.7, angle_shape_threshold=0.7, cmp_uvs=True, cmp_seam=True, cmp_materials=True)
    bm.to_mesh(m.data); bm.free()
    if len(m.data.vertices) == 0: bpy.data.objects.remove(m, do_unlink=True); continue
    for p in m.data.polygons: p.use_smooth = True
    if levels > 0:
        bpy.context.view_layer.objects.active = m
        sub = m.modifiers.new('sub', 'SUBSURF'); sub.levels = levels; sub.render_levels = levels
        sub.uv_smooth = 'PRESERVE_BOUNDARIES'; sub.boundary_smooth = 'PRESERVE_CORNERS'
        while m.modifiers[0] != sub: bpy.ops.object.modifier_move_up(modifier='sub')
        bpy.ops.object.modifier_apply(modifier='sub')
    kept += len(m.data.vertices); print('MESH', m.name, len(m.data.vertices), [s.name for s in m.data.materials])
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
if arm.animation_data: arm.animation_data_clear()
print('KEPT', kept)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLTF_SEPARATE', export_animations=False, export_yup=True, export_image_format='WEBP', export_texcoords=True, export_normals=True)
