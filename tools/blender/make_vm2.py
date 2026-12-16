# Tactical Strike — view-model pipeline for the Sketchfab weapon pack (glTF sources with full-res PBR textures).
# pass 'norm': normalised geometry only (for measuring); pass 'rig': W/BODY/MAG/MUZZLE/IK_R/IK_L + clips.
import sys, re, importlib; sys.path.insert(0, '/home/claude/blender')
from make_vm import *          # ease, islands_of, face_center, separate_faces, set_origin, Clips, rest_pose, fr, FPS
import wcfg; importlib.reload(wcfg)
OUT2 = '/home/claude/blender/out2/'
AX = {'+Z': 180, '-Z': 0, '+X': 90, '-X': -90, 'nade': 0}

def delete_faces(o, pred):
    bm = bmesh.new(); bm.from_mesh(o.data)
    kill = [f for f in bm.faces if pred(f.calc_center_median())]
    if kill: bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(o.data); bm.free(); return len(kill)

def import2(wid, c):
    bpy.ops.import_scene.gltf(filepath=f'/home/claude/wsrc/{c["src"]}/x/scene.gltf')
    bpy.context.scene.frame_set(0)
    dg = bpy.context.evaluated_depsgraph_get(); new = []; magset = set()
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        names = [o.name] + [m.name for m in o.data.materials if m]
        if c.get('drop') and any(re.search(c['drop'], n) for n in names): continue
        if c.get('keep') and not any(re.search(c['keep'], n) for n in names): continue
        ev = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world)
        n = bpy.data.objects.new(o.name + '_b', me); bpy.context.scene.collection.objects.link(n); new.append(n)
        if c.get('magobj') and any(re.search(c['magobj'], x) for x in names): magset.add(n.name)
    for o in list(bpy.context.scene.objects):
        if o not in new: bpy.data.objects.remove(o, do_unlink=True)
    for o in list(new):
        if len(o.data.materials) == 0 or all(m is None for m in o.data.materials): new.remove(o); bpy.data.objects.remove(o, do_unlink=True)
    AXI = {'x': 0, 'y': 1, 'z': 2}
    for (ax, op, val) in c.get('precut', []):
        for o in new: delete_faces(o, lambda p: (p[AXI[ax]] > val) if op == '>' else (p[AXI[ax]] < val))
    for o in list(new):
        if len(o.data.polygons) == 0: new.remove(o); bpy.data.objects.remove(o, do_unlink=True)
    R = Matrix.Rotation(math.radians(AX[c['muzzle']]), 4, 'Z')
    if c.get('tilt'): R = Matrix.Rotation(math.radians(c['tilt']), 4, 'X') @ R
    if c.get('roll'): R = Matrix.Rotation(math.radians(c['roll']), 4, 'Y') @ R
    for o in new: o.data.transform(R)
    mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
    for o in new:
        for v in o.data.vertices:
            for i in range(3): mn[i] = min(mn[i], v.co[i]); mx[i] = max(mx[i], v.co[i])
    s = c['length'] / ((mx.z - mn.z) if c['kind'] == 'nade' else (mx.y - mn.y))
    for o in new: o.data.transform(Matrix.Scale(s, 4))
    mn *= s; mx *= s
    if c['kind'] == 'nade': g = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, (mn.z + mx.z) / 2))
    else: g = Vector(((mn.x + mx.x) / 2, mx.y - 0.6 * (mx.y - mn.y), mn.z + 0.4 * (mx.z - mn.z)))
    for o in new: o.data.transform(Matrix.Translation(-g))
    mn -= g; mx -= g
    for (a, b) in c.get('cut', []):
        a, b = Vector(a), Vector(b)
        for o in new: print('CUT', o.name, delete_faces(o, lambda p: all(a[k] <= p[k] <= b[k] for k in range(3))))
    O = Vector(c['origin']) if c.get('origin') else Vector()
    for o in new: o.data.transform(Matrix.Translation(-O))
    mn -= O; mx -= O
    sh = lambda p: Vector(p) - O
    return new, [o for o in new if o.name in magset], mn, mx, sh

def stats(objs):
    return sum(len(o.data.polygons) for o in objs)

def decimate(o, target):
    n = len(o.data.polygons)
    if n <= target: return
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = target / n; m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='dec')

def norm(wid):
    reset(); c = wcfg.W[wid]
    objs, mags, mn, mx, sh = import2(wid, c)
    for o in objs:
        if o in mags: o.name = 'MAGOBJ_' + o.name
    bpy.ops.export_scene.gltf(filepath=OUT2 + f'n_{wid}.glb', export_format='GLB', export_yup=True, export_image_format='JPEG', export_jpeg_quality=80)
    print('NORM', wid, 'faces', stats(objs), 'mags', [o.name for o in mags], 'bounds', [round(v, 3) for v in mn], [round(v, 3) for v in mx])

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    stage, ids = args[0], args[1:] or list(wcfg.W)
    for w in ids:
        if stage == 'norm': norm(w)

def listobjs(wid):
    reset(); c = wcfg.W[wid]
    objs, mags, mn, mx, sh = import2(wid, c)
    for o in objs:
        a, b = bounds(o); print('OBJ', o.name[:40], [m.name for m in o.data.materials if m][:2], len(o.data.polygons), [round(v * 100, 1) for v in a], [round(v * 100, 1) for v in b])
if __name__ == '__main__' and sys.argv[sys.argv.index('--') + 1] == 'list':
    for w in sys.argv[sys.argv.index('--') + 2:]: listobjs(w)

# ------------------------------------------------------------------------------------------------ rig pass
def mkmat(name, rgb, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough; return m

def cylinder(name, r, length, y0, z, mat, seg=40):
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=length, location=(0, y0 + length / 2, z), rotation=(math.radians(90), 0, 0))
    o = bpy.context.active_object; o.name = name; o.data.materials.append(mat)
    bev = o.modifiers.new('b', 'BEVEL'); bev.width = 0.002; bev.segments = 2
    bpy.ops.object.shade_smooth(); bpy.ops.object.modifier_apply(modifier='b')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); return o

def move_faces(src, pred, name):
    idx = [p.index for p in src.data.polygons if pred(p.center)]
    return separate_faces(src, idx, name) if idx else None

_ease0 = ease; KEYED = set()
def ease(o, frame, loc=None, rot=None, scale=None):
    KEYED.add(o.name); return _ease0(o, frame, loc=loc, rot=rot, scale=scale)

def b2t(v): return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]

def rig(wid):
    reset(); c = wcfg.W[wid]; kind = c['kind']
    bpy.context.scene.render.fps = FPS
    objs, mags, mn, mx, sh = import2(wid, c)
    W = empty('W', (0, 0, 0), size=0.05)
    if kind == 'nade':
        body = join(objs, 'BODY'); body.parent = W; IKR = empty('IK_R', (0, 0, 0), W)
        bpy.ops.export_scene.gltf(filepath=OUT2 + f'vm_{wid}.glb', export_format='GLB', export_yup=True, export_animations=False)
        print('BUILT', wid, 'faces', len(body.data.polygons)); return
    body = join([o for o in objs if o not in mags], 'BODY')
    for o in [body]:
        if len(o.data.polygons) > 60000: decimate(o, 60000)
    mag = join(mags, 'MAG') if mags else None
    if mag and c.get('magclip'):
        a, b = Vector(c['magclip'][0]), Vector(c['magclip'][1]); O = sh((0, 0, 0)) - Vector()  # magclip in pass-1 frame
        back = move_faces(mag, lambda p: not all(a[k] <= p[k] + (Vector(c['origin'])[k] if c.get('origin') else 0) <= b[k] for k in range(3)), 'MAGREST')
        if back: body = join([body, back], 'BODY')
    if not mag and c.get('magpt'):
        isl = islands_of(body); me = body.data; pick = []
        for t in c['magpt']:
            T = sh(t); best = min(isl, key=lambda fs: (sum((face_center(me, i) for i in fs), Vector()) / len(fs) - T).length if len(fs) > 8 else 9)
            pick += best
            bmn = Vector((min(face_center(me, i)[k] for i in best) for k in range(3))) - Vector((0.006,) * 3)
            bmx = Vector((max(face_center(me, i)[k] for i in best) for k in range(3))) + Vector((0.006,) * 3)
            for fs in isl:
                if fs is best: continue
                cc = sum((face_center(me, i) for i in fs), Vector()) / len(fs)
                if all(bmn[k] <= cc[k] <= bmx[k] for k in range(3)): pick += fs
        mag = separate_faces(body, sorted(set(pick)), 'MAG')
    if not mag and c.get('fakemag'):
        fm = c['fakemag']; base = sh((0, fm['base'][0], fm['base'][1]))
        isl = islands_of(body); me = body.data
        best = min(isl, key=lambda fs: (sum((face_center(me, i) for i in fs), Vector()) / len(fs) - base).length)
        plate = separate_faces(body, best, 'MAG'); pa, pb = bounds(plate)
        mm = mkmat('mag_steel', (0.035, 0.036, 0.04), 0.8, 0.42)
        bpy.ops.mesh.primitive_cube_add(size=1, location=((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, pb.z + fm['h'] / 2 - 0.002))
        box = bpy.context.active_object; box.scale = (fm['w'], (pb.y - pa.y) * 0.78, fm['h']); bpy.ops.object.transform_apply(scale=True); box.data.materials.append(mm)
        mag = join([plate, box], 'MAG')
    M0 = None
    if mag:
        ma, mb = bounds(mag)
        up = c.get('magdir') == 'up'
        M0 = Vector(((ma.x + mb.x) / 2, (ma.y + mb.y) / 2, ma.z if up else mb.z))
        set_origin(mag, M0); mag.parent = W
    if c.get('suppressor'):
        sp = c['suppressor']; vs = [v.co for v in body.data.vertices]; ymax = max(v.y for v in vs)
        front = [v for v in vs if v.y > ymax - 0.01]; zc = sum(v.z for v in front) / len(front)
        sm = mkmat('suppressor', (0.022, 0.023, 0.025), 0.65, 0.5)
        s1 = cylinder('SUP', sp['r'], sp['len'], ymax - sp['back'], zc, sm)
        s2 = cylinder('SUPCAP', sp['r'] * 1.04, 0.012, ymax - sp['back'] + sp['len'] - 0.006, zc, sm)
        body = join([body, s1, s2], 'BODY')
    pump = None
    if c.get('pumpbox'):
        a, b = sh(c['pumpbox'][0]), sh(c['pumpbox'][1])
        pump = move_faces(body, lambda p: all(a[k] <= p[k] <= b[k] for k in range(3)), 'PUMP')
        if pump: pump.parent = W
    body.parent = W
    vs = [v.co for v in body.data.vertices]; ymax = max(v.y for v in vs)
    front = [v for v in vs if v.y > ymax - 0.012]; mz = sum(v.z for v in front) / max(1, len(front))
    MUZ = empty('MUZZLE', (0, ymax + 0.01, mz), W)
    one = kind == 'pistol'
    F = sh(c['lp']) if c.get('lp') else Vector((-0.12, -0.05, -0.28))
    R0 = Vector((0, 0, 0))
    IKR = empty('IK_R', tuple(R0), W); IKL = empty('IK_L', tuple(F), W)
    if one: IKL.scale = (0.001,) * 3
    shell = None
    if kind == 'shotgun':
        sm = mkmat('shell', (0.55, 0.05, 0.04), 0.0, 0.55); bm_ = mkmat('brass', (0.75, 0.55, 0.25), 1.0, 0.3)
        s1 = cylinder('SH1', 0.0105, 0.055, -0.0275, 0, sm, 20); s2 = cylinder('SH2', 0.011, 0.014, -0.0275 - 0.012, 0, bm_, 20)
        shell = join([s1, s2], 'SHELL'); shell.parent = W; shell.scale = (0.001,) * 3
    CL = Clips()
    rest = {W: ((0, 0, 0), (0, 0, 0), 1), IKR: (tuple(R0), (0, 0, 0), 1), IKL: (tuple(F), (0, 0, 0), 0.001 if one else 1)}
    if mag: rest[mag] = (tuple(M0), (0, 0, 0), 1)
    if pump: rest[pump] = ((0, 0, 0), (0, 0, 0), 1)
    if shell: rest[shell] = (tuple(F), (90, 0, 0), 0.001)
    animated = [W, IKR, IKL] + [o for o in (mag, pump, shell) if o]
    def keep(o, frames):
        for f in frames:
            r = rest[o]; ease(o, f, loc=r[0], rot=r[1], scale=r[2])
    def clip(name, dur, fn):
        rest_pose(rest); CL.begin(name, animated); KEYED.clear(); fn(dur)
        e = fr(dur)
        for o in animated:
            if o.name not in KEYED: keep(o, (0, e))
        CL.end(); rest_pose(rest)
    t_draw, t_reload, t_cycle, t_inspect = c['times']
    L = mx.y - mn.y
    # ---------------- draw
    def draw(d):
        e = fr(d)
        ease(W, 0, loc=(0.02, -0.12, -0.22), rot=(-75, 25, -10)); ease(W, fr(d * 0.55), loc=(0, 0.004, 0.006), rot=(4, 0, 0)); ease(W, e, loc=(0, 0, 0), rot=(0, 0, 0))
        if one: ease(IKL, 0, loc=tuple(F), scale=0.001); ease(IKL, e, loc=tuple(F), scale=0.001)
        else: ease(IKL, 0, loc=(-0.12, -0.08, -0.25), scale=1); ease(IKL, fr(d * 0.5), loc=(-0.08, F.y - 0.08, -0.12), scale=1); ease(IKL, fr(d * 0.8), loc=tuple(F), scale=1); ease(IKL, e, loc=tuple(F), scale=1)
        keep(IKR, (0, e))
        if c.get('ch') and kind in ('rifle', 'smg'):   # chamber check pull on the charging handle
            CH = sh(c['ch']); ease(IKL, fr(d * 0.55), loc=tuple(CH + Vector((-0.02, 0, 0.01))), scale=1); ease(IKL, fr(d * 0.68), loc=tuple(CH + Vector((-0.02, -0.06, 0.01))), scale=1)
    clip('draw', t_draw, draw)
    # ---------------- fire
    def fire(d):
        e = max(fr(d), 4)
        kick = {'rifle': (0.016, 2.2), 'smg': (0.012, 1.6), 'pistol': (0.022, 6.0), 'shotgun': (0.05, 9.0)}[kind]
        if wid == 'deagle': kick = (0.035, 11.0)
        ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0)); ease(W, 2, loc=(0.002, -kick[0], 0.004 + kick[0] * 0.2), rot=(kick[1], 0, 0.5))
        if pump:
            P = Vector((0, -0.085, 0))
            ease(W, fr(d * 0.25), loc=(0.0, -0.01, 0.006), rot=(3, -4, 3)); ease(W, fr(d * 0.45), loc=(-0.005, -0.012, 0.01), rot=(4, -6, 5)); ease(W, fr(d * 0.7), loc=(0, -0.004, 0.004), rot=(1, -2, 1)); ease(W, e, loc=(0, 0, 0), rot=(0, 0, 0))
            for o, base in ((IKL, F), (pump, Vector())):
                ease(o, 0, loc=tuple(base)); ease(o, fr(d * 0.22), loc=tuple(base)); ease(o, fr(d * 0.4), loc=tuple(base + P)); ease(o, fr(d * 0.5), loc=tuple(base + P)); ease(o, fr(d * 0.68), loc=tuple(base)); ease(o, e, loc=tuple(base))
        else:
            ease(W, e, loc=(0, 0, 0), rot=(0, 0, 0)); keep(IKL, (0, e))
        keep(IKR, (0, e))
        if mag: keep(mag, (0, e))
    clip('fire', t_cycle, fire)
    # ---------------- reload
    def reload_mag(d):
        f = lambda u: fr(d * u)
        up = c.get('magdir') == 'up'
        ma, mb = bounds(mag); hgt = mb.z - ma.z
        if up:
            mh = Vector((-0.032, -0.03, hgt * 0.45)); outv = Vector((-0.015, -0.03, 0.05)); gone = M0 + Vector((-0.2, -0.06, 0.1)); new0 = M0 + Vector((-0.17, -0.1, 0.06)); nearv = Vector((-0.01, -0.02, 0.03))
        else:
            mh = Vector((-0.012, 0.0, -min(0.075, hgt * 0.85))); outv = Vector((-0.03, 0.02, -0.15)); gone = M0 + Vector((-0.15, 0.06, -0.55)); new0 = M0 + Vector((-0.16, -0.06, -0.38)); nearv = Vector((-0.02, 0.0, -0.07))
        roll = {'rifle': 26, 'smg': 22, 'pistol': -24}[kind]
        ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0))
        ease(W, f(0.12), loc=(-0.025, 0.02, 0.03), rot=(9, roll, -6)); ease(W, f(0.30), loc=(-0.03, 0.02, 0.035), rot=(11, roll + 4, -8))
        ease(W, f(0.55), loc=(-0.03, 0.02, 0.03), rot=(10, roll, -7)); ease(W, f(0.62), loc=(-0.028, 0.024, 0.042), rot=(14, roll - 2, -7)); ease(W, f(0.66), loc=(-0.028, 0.02, 0.032), rot=(10, roll - 4, -6))
        ease(mag, 0, loc=tuple(M0), rot=(0, 0, 0), scale=1); ease(mag, f(0.22), loc=tuple(M0), rot=(0, 0, 0), scale=1)
        ease(mag, f(0.32), loc=tuple(M0 + outv), rot=(-14, 0, 8), scale=1); ease(mag, f(0.42), loc=tuple(gone), rot=(-60, 20, 30), scale=1)
        ease(mag, f(0.42) + 1, loc=tuple(new0), rot=(-20, 0, 10), scale=0.001); ease(mag, f(0.45), loc=tuple(new0), rot=(-20, 0, 10), scale=0.001)
        ease(mag, f(0.45) + 1, loc=tuple(new0), rot=(-20, 0, 10), scale=1); ease(mag, f(0.54), loc=tuple(M0 + nearv), rot=(-8, 0, 3), scale=1)
        ease(mag, f(0.61), loc=tuple(M0), rot=(0, 0, 0), scale=1); ease(mag, f(1.0), loc=tuple(M0), rot=(0, 0, 0), scale=1)
        ease(IKL, 0, loc=tuple(F), scale=rest[IKL][2])
        if one: ease(IKL, f(0.08), loc=(-0.14, -0.04, -0.26), scale=1)
        ease(IKL, f(0.2), loc=tuple(M0 + mh), scale=1); ease(IKL, f(0.32), loc=tuple(M0 + mh + outv), scale=1)
        ease(IKL, f(0.42), loc=tuple(new0 + mh + Vector((0, 0, -0.04))), scale=1); ease(IKL, f(0.45), loc=tuple(new0 + mh), scale=1)
        ease(IKL, f(0.54), loc=tuple(M0 + mh + nearv), scale=1); ease(IKL, f(0.61), loc=tuple(M0 + mh + Vector((0, 0, -0.01))), scale=1)
        CH = sh(c['ch']) if c.get('ch') else F; pull = Vector((0, -0.075, 0)) if kind != 'pistol' else Vector((0, -0.05, 0))
        ease(IKL, f(0.72), loc=tuple(CH + Vector((-0.01, 0.0, 0.01))), scale=1); ease(IKL, f(0.78), loc=tuple(CH), scale=1)
        ease(IKL, f(0.84), loc=tuple(CH + pull), scale=1); ease(IKL, f(0.88), loc=tuple(CH + pull + Vector((-0.04, 0, 0.02))), scale=1)
        if one: ease(IKL, f(0.97), loc=(-0.14, -0.04, -0.26), scale=1); ease(IKL, f(0.97) + 1, loc=tuple(F), scale=0.001); ease(IKL, f(1.0), loc=tuple(F), scale=0.001)
        else: ease(IKL, f(0.97), loc=tuple(F), scale=1); ease(IKL, f(1.0), loc=tuple(F), scale=1)
        ease(W, f(0.78), loc=(-0.02, 0.01, 0.02), rot=(6, roll * 0.6, -4)); ease(W, f(0.84), loc=(-0.02, -0.012, 0.02), rot=(8, roll * 0.6, -3)); ease(W, f(0.87), loc=(-0.015, 0.004, 0.015), rot=(5, roll * 0.5, -3))
        ease(W, f(1.0), loc=(0, 0, 0), rot=(0, 0, 0)); keep(IKR, (0, f(1.0)))
        if pump: keep(pump, (0, f(1.0)))
    def reload_shells(d):
        f = lambda u: fr(d * u)
        PORT = sh(c['port']); pocket = Vector((-0.10, F.y - 0.12, -0.2)); n = 4
        ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0)); ease(W, f(0.1), loc=(-0.02, 0.03, 0.04), rot=(12, -34, -6)); ease(W, f(0.9), loc=(-0.02, 0.03, 0.04), rot=(12, -34, -6)); ease(W, f(1.0), loc=(0, 0, 0), rot=(0, 0, 0))
        ease(IKL, 0, loc=tuple(F), scale=1); ease(shell, 0, loc=tuple(F), rot=(90, 0, 0), scale=0.001)
        for i in range(n):
            t0 = 0.1 + i * 0.2; a, b, cc, dd = t0 + 0.03, t0 + 0.09, t0 + 0.14, t0 + 0.18
            ease(IKL, f(a), loc=tuple(pocket), scale=1); ease(shell, f(a), loc=tuple(pocket + Vector((0, 0.01, 0.0))), rot=(90, 0, 0), scale=0.001)
            ease(shell, f(a) + 1, loc=tuple(pocket + Vector((0, 0.01, 0.0))), rot=(90, 0, 0), scale=1)
            ease(IKL, f(b), loc=tuple(PORT + Vector((0, -0.03, -0.05))), scale=1); ease(shell, f(b), loc=tuple(PORT + Vector((0, -0.01, -0.03))), rot=(90, 0, 0), scale=1)
            ease(IKL, f(cc), loc=tuple(PORT + Vector((0, 0.035, -0.02))), scale=1); ease(shell, f(cc), loc=tuple(PORT + Vector((0, 0.045, -0.002))), rot=(90, 0, 0), scale=1)
            ease(shell, f(cc) + 1, loc=tuple(PORT + Vector((0, 0.045, -0.002))), rot=(90, 0, 0), scale=0.001)
            ease(IKL, f(dd), loc=tuple(PORT + Vector((-0.01, 0.0, -0.06))), scale=1)
        ease(IKL, f(0.92), loc=tuple(F), scale=1); ease(IKL, f(1.0), loc=tuple(F), scale=1); ease(shell, f(1.0), loc=tuple(F), rot=(90, 0, 0), scale=0.001)
        keep(IKR, (0, f(1.0)))
        if pump:
            ease(pump, 0, loc=(0, 0, 0)); ease(pump, f(0.92), loc=(0, 0, 0)); ease(pump, f(0.95), loc=(0, -0.085, 0)); ease(pump, f(0.99), loc=(0, 0, 0)); ease(pump, f(1.0), loc=(0, 0, 0))
    if mag: clip('reload', t_reload, reload_mag)
    elif kind == 'shotgun': clip('reload', t_reload, reload_shells)
    # ---------------- inspect
    def inspect(d):
        f = lambda u: fr(d * u)
        ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0)); ease(W, f(0.16), loc=(-0.06, 0.06, 0.035), rot=(12, -28, 38)); ease(W, f(0.42), loc=(-0.065, 0.065, 0.04), rot=(14, -32, 42))
        ease(W, f(0.58), loc=(-0.02, 0.04, 0.03), rot=(4, 55, -12)); ease(W, f(0.8), loc=(-0.02, 0.045, 0.032), rot=(6, 62, -16)); ease(W, f(1.0), loc=(0, 0, 0), rot=(0, 0, 0))
        keep(IKR, (0, f(1)))
        if one: ease(IKL, 0, loc=tuple(F), scale=0.001); ease(IKL, f(1), loc=tuple(F), scale=0.001)
        else: ease(IKL, 0, loc=tuple(F), scale=1); ease(IKL, f(0.45), loc=tuple(F), scale=1); ease(IKL, f(0.55), loc=tuple(F + Vector((0, -0.04, -0.01))), scale=1); ease(IKL, f(1), loc=tuple(F), scale=1)
    clip('inspect', t_inspect, inspect)
    for o in bpy.context.scene.objects:   # drop the import's leftover empties
        if o.type == 'EMPTY' and o.name not in ('W', 'MUZZLE', 'IK_R', 'IK_L'): bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT2 + f'vm_{wid}.blend')
    bpy.ops.export_scene.gltf(filepath=OUT2 + f'vm_{wid}.glb', export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_yup=True, export_apply=False)
    g = Vector(c['g']).normalized()
    anchors = {'R': {'p': [0, 0, 0], 'g': b2t(g)}}
    if kind == 'pistol': anchors['L'] = {'type': 'cup'}
    elif c.get('lgrip') == 'vgrip': anchors['L'] = {'type': 'vgrip', 'p': b2t(F), 'g': b2t(Vector(c['lg']).normalized())}
    else: anchors['L'] = {'type': 'under', 'p': b2t(F)}
    json.dump({'anchors': anchors, 'mag': bool(mag), 'faces': len(body.data.polygons), 'len': L}, open(OUT2 + f'vm_{wid}.json', 'w'))
    print('BUILT', wid, 'mag' if mag else '', 'pump' if pump else '', 'faces', len(body.data.polygons), 'L=%.3f' % L, json.dumps(anchors))

if __name__ == '__main__' and sys.argv[sys.argv.index('--') + 1] == 'rig':
    for w in sys.argv[sys.argv.index('--') + 2:] or list(wcfg.W): rig(w)
