# Per-weapon setup for the Sketchfab weapon pack (make_vm2.py).
#   src: folder in /home/claude/wsrc, muzzle: glTF axis the barrel points along, length: real overall length (m)
#   drop: regex on object/material names to delete (loose rounds, spare mags, lights, display props)
#   precut: faces to delete in the imported (pre-normalisation) space, e.g. a suppressor fused to the barrel
#   cut: boxes (pass-1 frame) whose faces are deleted after normalisation (bipods, carry handles)
#   magobj: regex of the inserted magazine objects; magpt: points → nearest mesh islands; fakemag: synthesise a
#           magazine body above a visible base plate (pistols whose grip has no separate magazine mesh)
#   Measured in the pass-1 frame (muzzle +Y, up +Z, metres, origin at 60 % length / 40 % height):
#     origin = palm point on the pistol grip (becomes the rig origin), g = grip axis (down the grip),
#     lp = support-hand point (under the handguard / on the fore-grip), ch = charging handle / slide,
#     port = shotgun loading port, pump = fore-end box that slides with the pump.
W = {
  'glock':    dict(src='glock', muzzle='-Z', length=0.187, kind='pistol', drop=r'Bullet', magobj=r'GL_Magazine|GL_Follower',
                   origin=(0, -0.031, 0.003), g=(0, -0.38, -0.92), ch=(0, -0.06, 0.065), times=(0.6, 2.2, 0.15, 3.6)),
  'deagle':   dict(src='deagle', muzzle='+Z', length=0.270, kind='pistol', drop=r'Bullet', magobj=r'Magazine|BaseInside',
                   origin=(0, -0.043, 0.005), g=(0, -0.23, -0.97), ch=(0, -0.06, 0.07), times=(0.7, 2.2, 0.225, 3.8)),
  'p250':     dict(src='p250', muzzle='-Z', length=0.198, kind='pistol', drop=r'^Bullet$', magobj=r'Mag_body',
                   origin=(0, -0.036, 0.003), g=(0, -0.25, -0.97), ch=(0, -0.06, 0.07), times=(0.6, 2.2, 0.15, 3.6)),
  'fiveseven':dict(src='fiveseven', muzzle='+X', length=0.208, kind='pistol', fakemag=dict(base=(-0.05, -0.055), h=0.085, w=0.017),
                   origin=(0, -0.045, 0.003), g=(0, -0.2, -0.98), ch=(0, -0.07, 0.075), times=(0.6, 2.2, 0.15, 3.6)),
  'tec9':     dict(src='tec9', muzzle='-X', length=0.317, kind='pistol', magpt=[(0, 0.035, -0.04)],
                   origin=(0, -0.075, 0.05), g=(0, -0.28, -0.96), ch=(0, -0.03, 0.135), times=(0.6, 2.5, 0.12, 3.6)),
  'mac10':    dict(src='mac10', muzzle='-Z', length=0.265, kind='smg', precut=[('y', '>', 0.042)], magobj=r'PART_04', magclip=((-1, -1, -1), (1, 1, 0.20)),
                   origin=(0, -0.016, 0.11), g=(0, -0.12, -0.99), lp=(0, 0.10, 0.163), ch=(0, 0.08, 0.225), times=(0.8, 2.6, 0.075, 3.8)),
  'ump45':    dict(src='ump45', muzzle='+X', length=0.690, kind='smg', magpt=[(0, 0.195, -0.03)],
                   origin=(0, 0.018, 0.04), g=(0, -0.39, -0.92), lp=(0, 0.27, 0.088), ch=(0, 0.28, 0.12), times=(1.0, 3.5, 0.09, 4.2)),
  'p90':      dict(src='p90', muzzle='-Z', length=0.500, kind='smg', magdir='up', magpt=[(0, 0.08, 0.05)],
                   origin=(0, 0.099, -0.035), g=(0, 0.3, -0.95), lp=(0, 0.225, -0.03), lgrip='vgrip', lg=(0, 0.1, -0.99), ch=(0.03, 0.19, 0.01), times=(1.0, 3.35, 0.07, 4.2)),
  'mp7':      dict(src='mp7', muzzle='-X', length=0.420, kind='smg', drop=r'Suppressor|Eotech|Glass_MAT|RED_MAT|Wire_MAT', magobj=r'polySurface65_',
                   origin=(0, -0.012, 0.03), g=(0, -0.05, -1), lp=(0, 0.128, 0.025), lgrip='vgrip', lg=(0, 0, -1), ch=(0, -0.135, 0.13), times=(1.0, 3.1, 0.08, 4.0)),
  'galil':    dict(src='galil', muzzle='+X', length=0.970, kind='rifle', magobj=r'galil_magazine',
                   origin=(0, -0.103, 0.015), g=(0, -0.45, -0.89), lp=(0, 0.22, 0.058), ch=(0.02, 0.095, 0.115), times=(1.0, 3.0, 0.09, 4.2)),
  'famas':    dict(src='famas', muzzle='+Z', length=0.757, kind='rifle', magpt=[(0, -0.15, -0.04)],
                   origin=(0, 0.038, -0.01), g=(0, -0.32, -0.95), lp=(0, 0.24, 0.045), ch=(0, 0.15, 0.11), times=(1.0, 3.3, 0.09, 4.2)),
  'm4a1s':    dict(src='m4a1s', muzzle='+Z', length=0.840, kind='rifle', tilt=7, drop=r'^ammo_|mag_20rnd', magobj=r'm4a1\.001_stanag_mag',
                   suppressor=dict(len=0.17, r=0.0175, back=0.035), origin=(0, -0.076, -0.03), g=(0, -0.45, -0.89), lp=(0, 0.17, 0.013), ch=(0, -0.07, 0.08), times=(1.0, 3.1, 0.1, 4.2)),
  'aug':      dict(src='aug', muzzle='+X', length=0.790, kind='rifle', magpt=[(0, -0.18, -0.03)],
                   origin=(0, 0.05, -0.03), g=(0, -0.28, -0.96), lp=(0, 0.31, -0.05), lgrip='vgrip', lg=(0, 0, -1), ch=(0, 0.10, 0.08), times=(1.0, 3.8, 0.09, 4.2)),
  'xm1014':   dict(src='xm1014', muzzle='-Z', length=1.010, kind='shotgun',
                   origin=(0, -0.083, -0.015), g=(0, -0.54, -0.84), lp=(0, 0.25, 0.035), port=(0, 0.075, 0.035), times=(1.0, 3.2, 0.35, 4.2)),
  'nova':     dict(src='nova', muzzle='+Z', length=0.980, kind='shotgun', drop=r'Bullet', pumpbox=((-0.03, 0.175, 0.02), (0.03, 0.375, 0.065)),
                   origin=(0, -0.165, 0.018), g=(0, -0.6, -0.8), lp=(0, 0.27, 0.019), port=(0, 0.0, 0.04), times=(1.0, 3.6, 0.88, 4.2)),
  'm249':     dict(src='m249', muzzle='+Z', length=1.030, kind='rifle', magpt=[(0, 0.06, 0.01)],
                   cut=[((-0.2, 0.40, -0.3), (0.2, 0.48, 0.075)), ((-0.2, 0.14, 0.175), (0.2, 0.28, 0.4)), ((-0.2, -0.20, 0.185), (0.2, 0.06, 0.4))],
                   origin=(0, -0.11, -0.01), g=(0, -0.42, -0.91), lp=(0, 0.20, 0.075), ch=(0.02, 0.10, 0.12), times=(1.2, 5.7, 0.08, 4.5)),
  'he':       dict(src='he', muzzle='nade', length=0.110, kind='nade'),
  'flash':    dict(src='flash', muzzle='nade', length=0.135, kind='nade'),
  'smoke':    dict(src='smoke', muzzle='nade', length=0.150, kind='nade', drop=r'\.00[12]'),
}
