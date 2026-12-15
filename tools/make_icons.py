# Original app icon: dark tile, gold scope reticle with a chevron strike mark.
import cairocffi as cairo, math, sys
def draw(size, path, maskable=False, bg=True):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size); c = cairo.Context(s); c.scale(size / 512, size / 512)
    if bg:
        if maskable: c.rectangle(0, 0, 512, 512)
        else:
            r = 104; c.new_sub_path(); c.arc(512 - r, r, r, -math.pi / 2, 0); c.arc(512 - r, 512 - r, r, 0, math.pi / 2); c.arc(r, 512 - r, r, math.pi / 2, math.pi); c.arc(r, r, r, math.pi, 1.5 * math.pi); c.close_path()
        g = cairo.RadialGradient(256, 200, 20, 256, 256, 380); g.add_color_stop_rgb(0, 0.12, 0.15, 0.20); g.add_color_stop_rgb(1, 0.035, 0.045, 0.06); c.set_source(g); c.fill()
    k = 0.78 if maskable else 1.0                       # keep the mark inside the maskable safe zone
    c.translate(256, 256); c.scale(k, k)
    gold = (0.949, 0.757, 0.306)
    c.set_source_rgb(*gold); c.set_line_width(26); c.arc(0, 0, 150, 0, 2 * math.pi); c.stroke()
    c.set_line_width(22); c.set_line_cap(cairo.LINE_CAP_ROUND)
    for a in range(4):
        c.save(); c.rotate(a * math.pi / 2); c.move_to(0, -205); c.line_to(0, -118); c.stroke(); c.restore()
    # chevron strike mark
    c.set_source_rgb(0.93, 0.95, 0.97); c.set_line_width(30); c.set_line_join(cairo.LINE_JOIN_ROUND)
    c.move_to(-70, -40); c.line_to(0, 30); c.line_to(70, -40); c.stroke()
    c.set_source_rgb(*gold); c.move_to(-70, 18); c.line_to(0, 88); c.line_to(70, 18); c.stroke()
    s.write_to_png(path)
out = sys.argv[1]
draw(192, f'{out}/icon-192.png'); draw(512, f'{out}/icon-512.png'); draw(512, f'{out}/maskable-512.png', maskable=True); draw(180, f'{out}/apple-touch-icon.png', maskable=True)
print('ok')
