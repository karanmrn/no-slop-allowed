"""cards — 1-6 images on rounded cards that fan out / orbit / stack, with depth of field."""
import math
import colorsys
import c36


def _placeholder(accent, i, n):
    r, g, b, _ = c36.rgb(accent)
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    k = i - (n - 1) / 2
    h1 = (h + 0.028 * k) % 1.0
    a = colorsys.hsv_to_rgb(h1, min(1.0, s * (0.72 + 0.06 * (i % 3))), min(1.0, v * (0.95 - 0.08 * (i % 2))))
    b2 = colorsys.hsv_to_rgb((h1 - 0.06) % 1.0, min(1.0, s * 0.9), v * 0.1)
    return (a + (1.0,), b2 + (1.0,))


def build(scene, props, ctx):
    pal = c36.palette(props, bg="#09090c", fg="#f4f1ea", accent="#ff5a1f")
    images = [p for p in (props.get("images") or []) if p][:6]
    n = len(images) or max(1, min(6, int(props.get("count", 4))))
    layout = str(props.get("layout", "fan")).lower()
    aspect = max(0.45, min(1.8, float(props.get("cardAspect", 0.8))))
    D = ctx.duration
    ctx.view = "standard"
    rng = ctx.rng

    ch = 1.5
    cw = ch * aspect
    paper = c36.material("Paper", pal["fg"], roughness=0.6, specular=0.2)
    cards = []
    for i in range(n):
        root = c36.empty(scene, "Card%d" % i)
        c36.rounded_box(scene, "CardBody%d" % i, cw, ch, 0.022, 0.075, mat=paper, seg=8, parent=root)
        iw, ih = cw - 0.05, ch - 0.05
        mat = c36.image_material("CardImg%d" % i, images[i] if i < len(images) else None, plane_aspect=iw / ih,
                                 emission=0.9, roughness=0.5, coat=0.0, placeholder=_placeholder(pal["accent"], i, n),
                                 angle=0.4 + 0.25 * i)
        c36.rounded_plane(scene, "CardFace%d" % i, iw, ih, 0.045, mat=mat, seg=8, y=-0.0125, parent=root)
        cards.append(root)

    mid = (n - 1) / 2
    lens = 58
    cam = c36.add_camera(scene, ctx, location=(0, -8, 0), target=(0, 0, 0), lens=lens)
    stagger = min(0.09, D * 0.3 / max(1, n))
    move_t = min(0.95, max(0.5, D * 0.42))

    if layout == "orbit":
        ring_r = max(0.9, cw * n / (2 * math.pi) * 1.35)
        ring = c36.empty(scene, "Ring")
        for i, c in enumerate(cards):
            a = 2 * math.pi * i / n
            c.parent = ring
            c.location = (ring_r * math.sin(a), -ring_r * math.cos(a), 0)
            c.rotation_euler = (0, 0, a)
            c36.animate(c, "scale", [(i * stagger, (0.001,) * 3), (i * stagger + move_t, (1, 1, 1))], ease="out_back")
        sweep = math.radians(min(150, 50 * D))
        c36.animate(ring, "rotation_euler", [(0, (0, 0, -sweep * 0.65)), (D, (0, 0, sweep * 0.35))], ease="in_out_sine")
        width, height = 2 * ring_r + cw * 0.6, ch
        d = max(c36.fit_distance(cam, ctx, width, height * 1.6), ring_r + 2.5)
        c36.animate_camera(cam, [(0, (0, -d * 1.1, 1.5), (0, 0, 0)), (D, (0, -d, 1.0), (0, 0, 0))], ease="out_sine")
        focus, fstop = d - ring_r, 0.9
    elif layout == "stack":
        dx, dy, dz = 0.2, 0.62, 0.36
        for i, c in enumerate(cards):
            k = i - mid
            final = (k * dx, k * dy, k * dz)
            rot = (math.radians(4), 0, math.radians(-16))
            t0 = (n - 1 - i) * stagger
            c36.animate(c, "location", [(t0, (final[0], final[1], final[2] + 3.2)), (t0 + move_t, final)], ease="out_expo")
            c36.animate(c, "rotation_euler", [(t0, (math.radians(-35), 0, math.radians(-16 + rng.uniform(-14, 14)))),
                                              (t0 + move_t, rot)], ease="out_back_soft")
        width = cw + (n - 1) * dx + 0.3
        height = ch + (n - 1) * dz
        d = c36.fit_distance(cam, ctx, width, height, margin=0.1) + mid * dy
        c36.animate_camera(cam, [(0, (0.5, -d * 1.12, 0.5), (0, 0, 0)), (D, (0.9, -d, 0.2), (0, 0, 0))], ease="out_sine")
        focus, fstop = d - mid * dy, 0.7
    else:  # fan
        L = 1.75
        spread = math.radians(min(11.0, 44.0 / max(1, n - 1))) if n > 1 else 0.0
        pivot = (0.0, 0.0, -L - 0.1)
        group = c36.empty(scene, "Fan")
        for i, c in enumerate(cards):
            c.parent = group
            th = (i - mid) * spread
            y = -(i - mid) * 0.045
            t0 = D * 0.12 + abs(i - mid) * stagger

            def pose(a, y=y):
                return (pivot[0] + L * math.sin(a), y, pivot[2] + L * math.cos(a))
            c36.animate_fn(c, "location", (lambda t, t0=t0, th=th, pose=pose: pose(th * c36.ease("out_back", (t - t0) / move_t))))
            c36.animate_fn(c, "rotation_euler", (lambda t, t0=t0, th=th: (0, th * c36.ease("out_back", (t - t0) / move_t), 0)))
        c36.animate(group, "location", [(0, (0, 0, -0.9)), (min(D * 0.5, 0.8), (0, 0, 0))], ease="out_expo")
        c36.animate(group, "rotation_euler", [(0, (math.radians(-14), 0, math.radians(-10))), (D, (math.radians(3), 0, math.radians(7)))],
                    ease="out_cubic")
        width = 2 * L * math.sin(mid * spread) + cw * math.cos(mid * spread) + ch * math.sin(mid * spread)
        d = c36.fit_distance(cam, ctx, width, ch * 1.15, margin=0.09)
        c36.animate_camera(cam, [(0, (0, -d * 1.14, 0.1), (0, 0, 0.0)), (D, (0, -d, 0.0), (0, 0, 0.0))], ease="out_sine")
        focus, fstop = d, 1.2

    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = focus
    cam.data.dof.aperture_fstop = fstop

    c36.world(scene, ctx, bg=pal["bg"], glow=c36.mix(pal["bg"], pal["accent"], 0.022), glow_center=(0.5, 0.5),
              glow_radius=0.7, env="studio", env_strength=0.35)
    key = c36.area_light(scene, "Key", (-3.0, -5.0, 3.5), (0, 0, 0), 520, 4.0, "#fff4e8")
    key.data.specular_factor = 0.15
    c36.area_light(scene, "Rim", (3.5, 3.0, 2.5), (0, 0, 0), 1800, 2.0, pal["accent"], shadow=False)
    c36.area_light(scene, "Fill", (3.5, -4.0, -1.0), (0, 0, 0), 220, 5.0, "#dfe8ff", shadow=False)
