import bpy, bmesh, math, mathutils, json, sys, os
from mathutils import Vector, Matrix

WEAPONS = {
  # id: (file, rotZ deg (muzzle -> +Y), length m, grip(alongFromMuzzle, heightFromBottom))
  'ak47':    ('ak47.glb', -90, 0.88, (0.60, 0.40)),
  'm4a4':    ('m4a4.glb', 180, 0.84, (0.55, 0.40)),
  'awp':     ('awp.glb', 180, 1.24, (0.70, 0.40)),
  'ssg08':   ('ssg08.glb', 180, 1.10, (0.68, 0.40)),
  'mp9':     ('mp9.glb', 180, 0.52, (0.40, 0.32)),
  'usps':    ('usps.glb', 180, 0.31, (0.80, 0.35)),
  'karambit':('karambit.glb', 0, 0.20, (0.78, 0.50)),
  'c4':      ('bomb.glb', 0, 0.32, (0.50, 0.50)),
}
SRC = '/home/claude/assets_fixed/'

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def import_normalized(wid):
    f, rotz, length, grip = WEAPONS[wid]
    bpy.ops.import_scene.gltf(filepath=SRC + f)
    objs = list(bpy.context.scene.objects)
    root = bpy.data.objects.get('Sketchfab_model')
    if wid == 'usps' and root:
        root.matrix_basis = Matrix.Rotation(math.radians(-90), 4, 'X')
    # bomb: apply first frame of its animation then drop the armature animation
    bpy.context.scene.frame_set(0)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    # hide stray bomb strap
    if wid == 'c4':
        for o in meshes:
            if any(m and m.name.startswith('Material.009') for m in o.data.materials):
                pass
    # bake world transforms into mesh data (evaluated, includes armature deform)
    dg = bpy.context.evaluated_depsgraph_get()
    new = []
    for o in meshes:
        ev = o.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        me.transform(o.matrix_world)
        n = bpy.data.objects.new(o.name + '_b', me)
        bpy.context.scene.collection.objects.link(n)
        new.append(n)
    for o in list(bpy.context.scene.objects):
        if o not in new: bpy.data.objects.remove(o, do_unlink=True)
    # drop helper meshes without materials (e.g. bone display spheres)
    for o in list(new):
        if len(o.data.materials) == 0 or all(m is None for m in o.data.materials):
            new.remove(o); bpy.data.objects.remove(o, do_unlink=True)
    # remove the stray strap faces of the bomb (material Material.009, vertices far away)
    if wid == 'c4':
        for o in new:
            bm = bmesh.new(); bm.from_mesh(o.data)
            kill = [f for f in bm.faces if max(v.co.length for v in f.verts) > 60 or any(v.co.y < -5.0 for v in f.verts)]
            bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(o.data); bm.free()
    # orientation: rotate about Z so the muzzle points +Y
    R = Matrix.Rotation(math.radians(rotz), 4, 'Z')
    for o in new: o.data.transform(R)
    # bounds
    mn = Vector((1e9,)*3); mx = Vector((-1e9,)*3)
    for o in new:
        for v in o.data.vertices:
            for i in range(3): mn[i] = min(mn[i], v.co[i]); mx[i] = max(mx[i], v.co[i])
    s = length / (mx.y - mn.y)
    S = Matrix.Scale(s, 4)
    for o in new: o.data.transform(S)
    mn *= s; mx *= s
    gy = mx.y - grip[0] * (mx.y - mn.y); gz = mn.z + grip[1] * (mx.z - mn.z); gx = (mn.x + mx.x) / 2
    T = Matrix.Translation((-gx, -gy, -gz))
    for o in new: o.data.transform(T)
    mn -= Vector((gx, gy, gz)); mx -= Vector((gx, gy, gz))
    return new, mn, mx

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    return o

def weld(o, d=2e-5):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=d); bm.to_mesh(o.data); bm.free()

def loose_parts(o):
    weld(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
    return [x for x in bpy.context.selected_objects]

def bounds(o):
    mn = Vector((1e9,)*3); mx = Vector((-1e9,)*3)
    for v in o.data.vertices:
        for i in range(3): mn[i] = min(mn[i], v.co[i]); mx[i] = max(mx[i], v.co[i])
    return mn, mx
