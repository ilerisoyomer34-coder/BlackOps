# Tactical Strike — Blender view-model pipeline.
# Builds an animated rig per weapon from the supplied models:
#   W (weapon root) ─ BODY, MAG (separated magazine), MUZZLE, IK_R, IK_L
# and keyframes the clips: draw, reload, fire, inspect (+ plant for the C4).
# Exported as GLB (NLA tracks → glTF animations) and saved as .blend for editing.
import sys; sys.path.insert(0, '/home/claude/blender')
from common import *

FPS = 60
OUT = '/home/claude/blender/out/'
os.makedirs(OUT, exist_ok=True)

# per-weapon rig data (Blender space: x right, y forward/muzzle, z up; metres; grip at origin)
CFG = {
  'ak47':  dict(kind='rifle',  mag=[(-0.012, 0.101, -0.0)], left=0.33, ch=(0.034, 0.05, 0.088), draw=1.0, reload=2.5, cycle=0.1, inspect=4.2),
  'm4a4':  dict(kind='rifle',  mag=[(-0.002, 0.082, -0.013)], left=0.30, ch=(0.0, -0.13, 0.115), draw=1.0, reload=3.1, cycle=0.09, inspect=4.2),
  'awp':   dict(kind='bolt',   mag=[(-0.012, 0.06, -0.005)], left=0.42, bolt=(0.046, -0.014, 0.03), draw=1.25, reload=3.7, cycle=1.46, inspect=4.5),
  'ssg08': dict(kind='bolt',   magbox=((-0.03, 0.035, -0.09), (0.03, 0.115, -0.005)), left=0.38, bolt=(0.036, 0.045, 0.036), draw=1.0, reload=3.7, cycle=1.25, inspect=4.5),
  'mp9':   dict(kind='smg',    mag=[(-0.0, 0.024, 0.014)], left=0.22, ch=(0.0, -0.04, 0.155), draw=1.0, reload=2.1, cycle=0.07, inspect=4.0),
  'usps':  dict(kind='pistol', mag=[(0.0, -0.03, -0.0)], noexpand=True, left=-1, ch=(0.0, -0.045, 0.065), draw=0.6, reload=2.2, cycle=0.17, inspect=3.6),
  'karambit': dict(kind='knife', draw=0.6, cycle=0.5, inspect=4.0),
  'c4':    dict(kind='c4', draw=0.6, cycle=0.5, inspect=3.0, plant=3.2),
}

def fr(t): return round(t * FPS)
def ease(o, frame, loc=None, rot=None, scale=None):
    if loc is not None: o.location = loc; o.keyframe_insert('location', frame=frame)
    if rot is not None: o.rotation_euler = [math.radians(a) for a in rot]; o.keyframe_insert('rotation_euler', frame=frame)
    if scale is not None: o.scale = (scale,) * 3; o.keyframe_insert('scale', frame=frame)

def islands_of(obj):
    """Face islands computed on a welded copy so UV seams don't split parts."""
    me = obj.data.copy(); bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bm.faces.ensure_lookup_table()
    seen = [False] * len(bm.faces); out = []
    for f0 in bm.faces:
        if seen[f0.index]: continue
        stack = [f0]; seen[f0.index] = True; isl = []
        while stack:
            f = stack.pop(); isl.append(f.index)
            for v in f.verts:
                for g in v.link_faces:
                    if not seen[g.index]: seen[g.index] = True; stack.append(g)
        out.append(isl)
    bm.free(); bpy.data.meshes.remove(me); return out

def face_center(me, i):
    p = me.polygons[i]; return p.center

def separate_faces(obj, faces, name):
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    fs = set(faces)
    for p in obj.data.polygons: p.select = p.index in fs
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    new = [o for o in bpy.context.selected_objects if o != obj][0]; new.name = name; new.data.name = name; return new

def set_origin(obj, p):
    obj.data.transform(Matrix.Translation(-Vector(p))); obj.location = p

def empty(name, loc, parent=None, size=0.02):
    e = bpy.data.objects.new(name, None); e.empty_display_size = size; e.empty_display_type = 'PLAIN_AXES'
    bpy.context.scene.collection.objects.link(e); e.location = loc
    if parent: e.parent = parent
    return e

class Clips:
    def __init__(self): self.objs = {}
    def begin(self, name, objs):
        self.name = name; self.list = objs
        for o in objs:
            o.animation_data_create(); act = bpy.data.actions.new(f'{name}|{o.name}'); o.animation_data.action = act
    def end(self):
        for o in self.list:
            ad = o.animation_data; act = ad.action
            if act is None: continue
            tr = ad.nla_tracks.new(); tr.name = self.name
            st = tr.strips.new(self.name, 0, act)
            try:
                if hasattr(ad, 'action_slot') and ad.action_slot is not None: st.action_slot = ad.action_slot
            except Exception: pass
            tr.mute = False
            ad.action = None

def rest_pose(objs):
    for o, (loc, rot, sc) in objs.items(): o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; o.scale = (sc,) * 3

def build(wid):
    reset(); c = CFG[wid]; kind = c['kind']
    scn = bpy.context.scene; scn.render.fps = FPS
    objs, mn, mx = import_normalized(wid)
    body = join(objs, 'BODY')
    W = empty('W', (0, 0, 0), size=0.05)
    mag = None; M0 = None
    if kind == 'c4':  # drop the mis-posed keypad caps / strap; the pad underneath stays
        bm = bmesh.new(); bm.from_mesh(body.data)
        idx = [i for i, m in enumerate(body.data.materials) if m and m.name.startswith('Material.009')]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in idx], context='FACES'); bm.to_mesh(body.data); bm.free()
    if kind in ('rifle', 'bolt', 'smg', 'pistol'):
        isl = islands_of(body); me = body.data
        if 'mag' in c:
            pick = []
            for target in c['mag']:
                best = min(isl, key=lambda fs: (sum((face_center(me, i) for i in fs), Vector()) / len(fs) - Vector(target)).length if len(fs) > 8 else 9)
                pick += best
                # add every other island that sits inside the magazine volume (inner follower, spine, base plate)
                bmn = Vector((min(face_center(me, i)[k] for i in best) for k in range(3))) - Vector((0.008,) * 3)
                bmx = Vector((max(face_center(me, i)[k] for i in best) for k in range(3))) + Vector((0.008,) * 3)
                for fs in ([] if c.get('noexpand') else isl):
                    if fs is best: continue
                    cc = sum((face_center(me, i) for i in fs), Vector()) / len(fs)
                    if all(bmn[k] <= cc[k] <= bmx[k] for k in range(3)): pick += fs
        else:
            a, b = Vector(c['magbox'][0]), Vector(c['magbox'][1])
            pick = [p.index for p in me.polygons if all(a[k] <= p.center[k] <= b[k] for k in range(3))]
        mag = separate_faces(body, pick, 'MAG')
        ma, mb = bounds(mag)
        M0 = Vector(((ma.x + mb.x) / 2, (ma.y + mb.y) / 2, mb.z))   # pivot at the top (insertion point)
        set_origin(mag, M0); mag.parent = W
    body.parent = W
    # muzzle: average of the front-most vertices
    vs = [v.co for v in body.data.vertices]; ymax = max(v.y for v in vs)
    front = [v for v in vs if v.y > ymax - 0.012]; mz = sum((v.z for v in front)) / max(1, len(front))
    MUZ = empty('MUZZLE', (0, ymax + 0.01, mz), W)
    L = mx.y - mn.y
    F = Vector((0.0, (c.get('left', 0.3) if c.get('left', 0.3) > 0 else 0.3) * 0 + (0 if c.get('left', -1) < 0 else (mx.y - c['left'] * L)), -0.03)) if kind not in ('knife', 'c4') else Vector((0, 0, 0))
    if kind not in ('knife', 'c4'):
        F = Vector((0.0, mx.y - c['left'] * L, -0.028)) if c['left'] > 0 else Vector((-0.12, -0.05, -0.28))
    R0 = (0, -0.005, -0.01)
    if kind == 'c4': R0 = (0.085, -0.05, 0.01); F = Vector((-0.085, -0.02, 0.0))
    IKR = empty('IK_R', R0, W)
    IKL = empty('IK_L', F, W)
    one = kind in ('pistol', 'knife')
    if one: IKL.scale = (0.001,) * 3
    CL = Clips()
    rest = {W: ((0, 0, 0), (0, 0, 0), 1), IKR: (R0, (0, 0, 0), 1), IKL: (tuple(F), (0, 0, 0), 0.001 if one else 1)}
    if mag: rest[mag] = (tuple(M0), (0, 0, 0), 1)
    animated = [W, IKR, IKL] + ([mag] if mag else [])

    def clip(name, dur, fn):
        rest_pose(rest); CL.begin(name, animated)
        fn(dur); CL.end(); rest_pose(rest)

    # ---------------- draw
    def draw(d):
        e = fr(d)
        ease(W, 0, loc=(0.02, -0.12, -0.22), rot=(-75, 25, -10)); ease(W, fr(d * 0.55), loc=(0, 0.004, 0.006), rot=(4, 0, 0)); ease(W, e, loc=(0, 0, 0), rot=(0, 0, 0))
        if one: ease(IKL, 0, loc=tuple(F), scale=0.001); ease(IKL, e, loc=tuple(F), scale=0.001)
        else: ease(IKL, 0, loc=(-0.12, -0.08, -0.25), scale=1); ease(IKL, fr(d * 0.5), loc=(-0.08, F.y - 0.08, -0.12), scale=1); ease(IKL, fr(d * 0.8), loc=tuple(F), scale=1); ease(IKL, e, loc=tuple(F), scale=1)
        ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, e, loc=rest[IKR][0])
        if mag: ease(mag, 0, loc=tuple(M0), rot=(0, 0, 0), scale=1); ease(mag, e, loc=tuple(M0), rot=(0, 0, 0), scale=1)
    clip('draw', c['draw'], draw)

    # ---------------- fire
    def fire(d):
        e = max(fr(d), 4)
        if kind == 'knife':
            ease(W, 0, loc=(0.06, -0.02, 0.03), rot=(10, -20, 40)); ease(W, fr(d * 0.35), loc=(-0.14, 0.06, -0.02), rot=(-10, 40, -55)); ease(W, fr(d * 0.7), loc=(-0.05, 0.02, -0.01), rot=(-5, 15, -20)); ease(W, e, loc=(0, 0, 0), rot=(0, 0, 0))
            ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, e, loc=rest[IKR][0]); ease(IKL, 0, loc=tuple(F), scale=0.001); ease(IKL, e, loc=tuple(F), scale=0.001); return
        kick = {'rifle': (0.016, 2.2), 'smg': (0.012, 1.6), 'pistol': (0.022, 6.0), 'bolt': (0.03, 7.0)}[kind]
        ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0)); ease(W, 2, loc=(0.002, -kick[0], 0.004), rot=(kick[1], 0, 0.5))
        if kind != 'bolt':
            ease(W, e, loc=(0, 0, 0), rot=(0, 0, 0)); ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, e, loc=rest[IKR][0])
        else:  # bolt cycle with the right hand
            B = Vector(c['bolt']); ease(W, fr(d * 0.18), loc=(0.0, -0.004, 0.0), rot=(1, -8, 4)); ease(W, fr(d * 0.55), loc=(-0.01, 0.0, 0.01), rot=(2, -14, 6)); ease(W, fr(d * 0.85), loc=(0, 0, 0), rot=(0, -3, 0)); ease(W, e, loc=(0, 0, 0), rot=(0, 0, 0))
            ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, fr(d * 0.2), loc=tuple(B + Vector((0.02, 0.0, 0.0)))); ease(IKR, fr(d * 0.3), loc=tuple(B + Vector((0.025, 0, 0.035))))
            ease(IKR, fr(d * 0.45), loc=tuple(B + Vector((0.025, -0.085, 0.035)))); ease(IKR, fr(d * 0.6), loc=tuple(B + Vector((0.025, 0.0, 0.035)))); ease(IKR, fr(d * 0.7), loc=tuple(B + Vector((0.02, 0, 0))))
            ease(IKR, fr(d * 0.9), loc=rest[IKR][0]); ease(IKR, e, loc=rest[IKR][0])
        ease(IKL, 0, loc=tuple(F), scale=rest[IKL][2]); ease(IKL, e, loc=tuple(F), scale=rest[IKL][2])
        if mag: ease(mag, 0, loc=tuple(M0)); ease(mag, e, loc=tuple(M0))
    if kind != 'c4': clip('fire', c['cycle'], fire)

    # ---------------- reload
    if mag:
        def reload(d):
            f = lambda u: fr(d * u)
            mh = Vector((-0.012, 0.0, -0.075 if kind == 'rifle' else -0.06))     # hand grip offset from the mag pivot
            if kind in ('pistol', 'smg'): mh = Vector((-0.01, 0.0, -(mb.z - ma.z) * 0.9))
            gone = M0 + Vector((-0.15, 0.06, -0.55))
            new0 = M0 + Vector((-0.16, -0.06, -0.38))
            roll = {'rifle': 26, 'bolt': 18, 'smg': 22, 'pistol': -24}[kind]
            ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0))
            ease(W, f(0.12), loc=(-0.025, 0.02, 0.03), rot=(9, roll, -6))
            ease(W, f(0.30), loc=(-0.03, 0.02, 0.035), rot=(11, roll + 4, -8))
            ease(W, f(0.55), loc=(-0.03, 0.02, 0.03), rot=(10, roll, -7))
            ease(W, f(0.62), loc=(-0.028, 0.024, 0.042), rot=(14, roll - 2, -7))   # insert jolt
            ease(W, f(0.66), loc=(-0.028, 0.02, 0.032), rot=(10, roll - 4, -6))
            # magazine: out, drop, hidden swap, new in
            ease(mag, 0, loc=tuple(M0), rot=(0, 0, 0), scale=1)
            ease(mag, f(0.22), loc=tuple(M0), rot=(0, 0, 0), scale=1)
            ease(mag, f(0.32), loc=tuple(M0 + Vector((-0.03, 0.02, -0.15))), rot=(-14, 0, 8), scale=1)
            ease(mag, f(0.42), loc=tuple(gone), rot=(-60, 20, 30), scale=1)
            ease(mag, f(0.42) + 1, loc=tuple(new0), rot=(-20, 0, 10), scale=0.001)
            ease(mag, f(0.45), loc=tuple(new0), rot=(-20, 0, 10), scale=0.001)
            ease(mag, f(0.45) + 1, loc=tuple(new0), rot=(-20, 0, 10), scale=1)
            ease(mag, f(0.54), loc=tuple(M0 + Vector((-0.02, 0.0, -0.07))), rot=(-8, 0, 3), scale=1)
            ease(mag, f(0.61), loc=tuple(M0), rot=(0, 0, 0), scale=1)
            ease(mag, f(1.0), loc=tuple(M0), rot=(0, 0, 0), scale=1)
            # left hand
            show = 1
            ease(IKL, 0, loc=tuple(F), scale=rest[IKL][2])
            if one: ease(IKL, f(0.08), loc=(-0.14, -0.04, -0.26), scale=show)
            ease(IKL, f(0.2), loc=tuple(M0 + mh), scale=show)
            ease(IKL, f(0.32), loc=tuple(M0 + mh + Vector((-0.03, 0.02, -0.15))), scale=show)
            ease(IKL, f(0.42), loc=tuple(new0 + mh + Vector((0, 0, -0.04))), scale=show)
            ease(IKL, f(0.45), loc=tuple(new0 + mh), scale=show)
            ease(IKL, f(0.54), loc=tuple(M0 + mh + Vector((-0.02, 0, -0.07))), scale=show)
            ease(IKL, f(0.61), loc=tuple(M0 + mh + Vector((0, 0, -0.01))), scale=show)
            if kind == 'bolt':
                ease(IKL, f(0.72), loc=tuple(F), scale=show); ease(IKL, f(1.0), loc=tuple(F), scale=show)
                B = Vector(c['bolt'])
                ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, f(0.66), loc=rest[IKR][0]); ease(IKR, f(0.72), loc=tuple(B + Vector((0.02, 0, 0))))
                ease(IKR, f(0.77), loc=tuple(B + Vector((0.025, 0, 0.035)))); ease(IKR, f(0.84), loc=tuple(B + Vector((0.025, -0.085, 0.035)))); ease(IKR, f(0.9), loc=tuple(B + Vector((0.025, 0, 0.035))))
                ease(IKR, f(0.94), loc=tuple(B + Vector((0.02, 0, 0)))); ease(IKR, f(1.0), loc=rest[IKR][0])
                ease(W, f(0.75), loc=(-0.02, 0.01, 0.02), rot=(6, roll - 20, -4)); ease(W, f(0.9), loc=(-0.01, 0.0, 0.01), rot=(4, roll - 25, -2))
            else:
                CH = Vector(c['ch']); pull = Vector((0, -0.075, 0)) if kind != 'pistol' else Vector((0, -0.05, 0))
                ease(IKL, f(0.72), loc=tuple(CH + Vector((-0.01, 0.0, 0.01))), scale=show)
                ease(IKL, f(0.78), loc=tuple(CH), scale=show)
                ease(IKL, f(0.84), loc=tuple(CH + pull), scale=show)
                ease(IKL, f(0.88), loc=tuple(CH + pull + Vector((-0.04, 0, 0.02))), scale=show)
                if one: ease(IKL, f(0.97), loc=(-0.14, -0.04, -0.26), scale=show); ease(IKL, f(0.97) + 1, loc=tuple(F), scale=0.001); ease(IKL, f(1.0), loc=tuple(F), scale=0.001)
                else: ease(IKL, f(0.97), loc=tuple(F), scale=show); ease(IKL, f(1.0), loc=tuple(F), scale=show)
                ease(W, f(0.78), loc=(-0.02, 0.01, 0.02), rot=(6, roll * 0.6, -4)); ease(W, f(0.84), loc=(-0.02, -0.012, 0.02), rot=(8, roll * 0.6, -3)); ease(W, f(0.87), loc=(-0.015, 0.004, 0.015), rot=(5, roll * 0.5, -3))
                ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, f(1.0), loc=rest[IKR][0])
            ease(W, f(1.0), loc=(0, 0, 0), rot=(0, 0, 0))
        clip('reload', c['reload'], reload)

    # ---------------- inspect
    def inspect(d):
        f = lambda u: fr(d * u)
        if kind == 'knife':
            ring = Vector((0.0, -0.05, -0.005))   # spin around the finger ring
            steps = 48
            for i in range(steps + 1):
                u = i / steps; t = u
                spin = 0
                if 0.12 <= t <= 0.5: s = (t - 0.12) / 0.38; spin = 720 * (s * s * (3 - 2 * s))
                elif t > 0.5: spin = 720
                show = math.sin(min(1, max(0, (t - 0.55) / 0.35)) * math.pi) * 70
                rot = Matrix.Rotation(math.radians(-spin), 4, 'X') @ Matrix.Rotation(math.radians(show), 4, 'Y')
                loc = ring - (rot.to_3x3() @ ring) + Vector((0, 0, 0.02 * math.sin(t * math.pi)))
                e = rot.to_euler('XYZ'); ease(W, f(u), loc=tuple(loc), rot=(math.degrees(e.x), math.degrees(e.y), math.degrees(e.z)))
            ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, f(1), loc=rest[IKR][0]); ease(IKL, 0, loc=tuple(F), scale=0.001); ease(IKL, f(1), loc=tuple(F), scale=0.001)
            return
        if kind == 'c4':
            ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0)); ease(W, f(0.3), loc=(0, 0.02, 0.05), rot=(-25, 15, 10)); ease(W, f(0.7), loc=(0, 0.02, 0.05), rot=(-25, -15, -10)); ease(W, f(1), loc=(0, 0, 0), rot=(0, 0, 0))
            ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, f(1), loc=rest[IKR][0]); ease(IKL, 0, loc=tuple(F)); ease(IKL, f(1), loc=tuple(F)); return
        ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0))
        ease(W, f(0.16), loc=(-0.06, 0.06, 0.035), rot=(12, -28, 38))
        ease(W, f(0.42), loc=(-0.065, 0.065, 0.04), rot=(14, -32, 42))
        ease(W, f(0.58), loc=(-0.02, 0.04, 0.03), rot=(4, 55, -12))
        ease(W, f(0.8), loc=(-0.02, 0.045, 0.032), rot=(6, 62, -16))
        ease(W, f(1.0), loc=(0, 0, 0), rot=(0, 0, 0))
        ease(IKR, 0, loc=rest[IKR][0]); ease(IKR, f(1), loc=rest[IKR][0])
        if one:
            ease(IKL, 0, loc=tuple(F), scale=0.001); ease(IKL, f(1), loc=tuple(F), scale=0.001)
        else:
            ease(IKL, 0, loc=tuple(F), scale=1); ease(IKL, f(0.45), loc=tuple(F), scale=1); ease(IKL, f(0.55), loc=tuple(F + Vector((0, -0.04, -0.01))), scale=1); ease(IKL, f(1), loc=tuple(F), scale=1)
        if mag: ease(mag, 0, loc=tuple(M0)); ease(mag, f(1), loc=tuple(M0))
    clip('inspect', c['inspect'], inspect)

    # ---------------- C4 plant: key in the code, then place on the ground
    if kind == 'c4':
        def plant(d):
            f = lambda u: fr(d * u)
            top = mx.z
            keys = [(0.02, -0.03), (-0.02, -0.06), (0.0, -0.045), (0.02, -0.075), (-0.02, -0.03), (0.0, -0.06), (0.02, -0.045)]
            ease(W, 0, loc=(0, 0, 0), rot=(0, 0, 0)); ease(W, f(0.1), loc=(0, 0.03, 0.03), rot=(-8, 0, 0)); ease(W, f(0.78), loc=(0, 0.03, 0.03), rot=(-8, 0, 0))
            ease(W, f(0.9), loc=(0, 0.12, -0.22), rot=(15, 0, 0)); ease(W, f(1.0), loc=(0, 0.18, -0.4), rot=(25, 0, 0))
            ease(IKL, 0, loc=tuple(F)); ease(IKL, f(1.0), loc=tuple(F))
            ease(IKR, 0, loc=rest[IKR][0])
            for i, (kx, ky) in enumerate(keys):
                t0 = 0.12 + i * 0.085
                p = Vector((kx, ky, top + 0.035)); q = Vector((kx, ky, top + 0.008))
                ease(IKR, f(t0), loc=tuple(p)); ease(IKR, f(t0 + 0.03), loc=tuple(q)); ease(IKR, f(t0 + 0.055), loc=tuple(p))
            ease(IKR, f(0.8), loc=rest[IKR][0]); ease(IKR, f(1.0), loc=rest[IKR][0])
        clip('plant', c['plant'], plant)

    # save + export
    bpy.ops.wm.save_as_mainfile(filepath=OUT + f'vm_{wid}.blend')
    bpy.ops.export_scene.gltf(filepath=OUT + f'vm_{wid}.glb', export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_yup=True, export_apply=False)
    print('BUILT', wid, 'mag' if mag else '', 'L=%.3f' % L)

if __name__ == '__main__':
    for w in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else CFG.keys()):
        build(w)
