"""text3d — hero 3D title: fills ~80% of the frame width, palette-derived contrast, per-letter rise + tilt-in
with overshoot (already in motion on frame 1), slow push-in."""
import math
import itertools
import c36

FILL_END, FILL_START = 0.83, 0.775     # share of frame width at the end / start of the push-in
MAX_BLOCK_H = 0.5                      # share of frame height
MAX_LINE_RATIO = 1.7                   # block fit: biggest line vs smallest line
INK = "#0b0b0f"


def _materials(kind, pal, dark, ctx):
    """-> (material, env, env_strength, bloom kwargs | None). Contrast is derived from the palette."""
    bg, fg, accent = pal["bg"], pal["fg"], pal["accent"]
    S, M = c36.scale_rgb, c36.mix
    if kind == "chrome":
        m = c36.material("Chrome", "#ffffff" if not dark else M("#ffffff", fg, 0.15), metallic=1.0, roughness=0.1)
        return m, ("lightcard" if dark else "darkcard"), 1.0, None
    if kind == "gold":
        m = c36.material("Gold", "#ffc45a" if dark else "#f2a51e", metallic=1.0, roughness=0.2)
        return m, "lightcard", (1.0 if dark else 0.5), None
    if kind == "matte":
        if dark:
            face = c36.pick_contrast(bg, [fg, accent], 4.5)
            side = accent if c36.contrast(accent, face) >= 1.25 and c36.contrast(accent, bg) >= 2 else S(face, 0.4)
            m = c36.zone_material("Matte", face, bevel=M(face, "#ffffff", 0.25), side=side, face_e=S(face, 0.16),
                                  bevel_e=S(face, 0.3), side_e=S(side, 0.4), roughness=0.62)
        else:
            face = c36.pick_contrast(bg, [fg, INK], 4.5)
            side = accent if c36.contrast(accent, face) >= 1.6 else M(face, "#ffffff", 0.35)
            m = c36.zone_material("Matte", face, bevel=face, side=side, side_e=S(side, 0.55), bevel_e=S(side, 0.2), roughness=0.62)
        return m, "studio", 0.35, None
    if kind == "neon":
        if dark:
            col = c36.pick_contrast(bg, [accent, fg], 3.0)
            m = c36.zone_material("Neon", "#050505", face_e=S(M(col, "#ffffff", 0.3), 1.5), bevel_e=S(col, 3.0),
                                  side_e=S(col, 1.2), roughness=0.4)
            return m, None, 0.2, dict(threshold=1.0, strength=0.75, size=0.62)
        ink = c36.pick_contrast(bg, [fg, INK], 7.0)
        m = c36.zone_material("Neon", ink, bevel=accent, side=accent, bevel_e=S(accent, 1.5), side_e=S(accent, 1.0),
                              roughness=0.35, coat=0.5)
        return m, "studio", 0.35, dict(threshold=1.1, strength=0.3, size=0.5)
    if kind == "glass":
        if dark:
            tint = c36.pick_contrast(bg, [accent, fg], 3.0)
            m = c36.zone_material("Glass", M("#ffffff", tint, 0.3), bevel="#ffffff", side=M("#ffffff", tint, 0.6),
                                  face_e=S(tint, 0.3), bevel_e=S(M(tint, "#ffffff", 0.55), 1.6), side_e=S(tint, 0.35),
                                  roughness=0.05, transmission=0.6, coat=0.8, ior=1.5)
            ctx.samples = ctx.samples or (48 if ctx.final else 14)   # refraction is stochastic: needs more AA
            return m, "lightcard", 0.5, dict(threshold=1.0, strength=0.3, size=0.5)
        ink = c36.pick_contrast(bg, [fg, INK], 7.0)
        m = c36.zone_material("Glass", M(ink, accent, 0.22), bevel=accent, side=M(ink, accent, 0.6),
                              bevel_e=S(accent, 0.6), side_e=S(accent, 0.3), roughness=0.06, transmission=0.4, coat=0.8, ior=1.5)
        return m, "darkcard", 0.9, None
    # auto
    if dark:
        face = c36.pick_contrast(bg, [accent, fg], 4.5)
        edge = M(face, "#ffffff", 0.7)
        m = c36.zone_material("Auto", face, bevel=edge, side=S(face, 0.3), face_e=S(face, 0.4), bevel_e=S(edge, 1.3),
                              side_e=S(face, 0.1), roughness=0.26, coat=0.6)
        return m, "studio", 0.35, dict(threshold=1.05, strength=0.32, size=0.5)
    face = c36.pick_contrast(bg, [fg, INK], 7.0)
    side = accent if c36.contrast(accent, face) >= 1.6 else M(face, "#ffffff", 0.35)
    m = c36.zone_material("Auto", face, bevel=M(face, side, 0.55), side=side, bevel_e=S(side, 0.45), side_e=S(side, 0.6),
                          roughness=0.3, coat=0.6)
    return m, "studio", 0.35, None


def _layout(lines, font, block, cap, vw, vh, cache):
    """-> dict(lines, metrics, ratios, W, H, s) for one candidate set of lines (font units, size 1)."""
    def meas(t):
        if t not in cache:
            cache[t] = c36.measure_text(t, font)
        return cache[t]
    metrics = [meas(l) for l in lines]
    widths = [max(1e-3, m[1] - m[0]) for m in metrics]
    wmax = max(widths)
    ratios = [min(MAX_LINE_RATIO, wmax / w) if block else 1.0 for w in widths]
    gap = 0.3 * cap * (sum(ratios) / len(ratios))
    H = sum(cap * r for r in ratios) + gap * (len(lines) - 1)
    W = max(w * r for w, r in zip(widths, ratios))
    s = min(FILL_END * vw / W, MAX_BLOCK_H * vh / H)
    return dict(lines=lines, metrics=metrics, ratios=ratios, gap=gap, W=W, H=H, s=s)


def _best_wrap(words, font, block, cap, vw, vh, cache):
    best, best_score = None, -1.0
    n = len(words)
    for k in range(1, min(3, n) + 1):
        for cuts in itertools.combinations(range(1, n), k - 1):
            idx = (0,) + cuts + (n,)
            lines = [" ".join(words[idx[i]:idx[i + 1]]) for i in range(k)]
            lay = _layout(lines, font, block, cap, vw, vh, cache)
            score = lay["s"] * min(lay["ratios"]) * (1 - 0.06 * (k - 1)) * (1 - 0.15 * (max(lay["ratios"]) - 1))
            if score > best_score:
                best, best_score = lay, score
    return best


def build(scene, props, ctx):
    pal = c36.palette(props, bg="#07070a", fg="#f2efe9", accent="#ff4d1a")
    kind = str(props.get("material", "auto")).lower()
    reveal = str(props.get("reveal", "letters")).lower()
    block = str(props.get("fit", "block")).lower() != "uniform"
    depth = float(props.get("depth", 0.22))
    font = c36.find_font(props.get("font", "black"))
    D = ctx.duration
    ctx.view = "standard"   # the camera sees exactly palette.bg
    dark = c36.prefers_light_text(pal["bg"])

    raw = props.get("lines") or str(props.get("text", "CUT36")).replace("\\n", "\n").split("\n")
    lines = [" ".join(str(l).split()) for l in raw if str(l).strip()][:3] or ["CUT36"]

    # ---- camera + layout (font units, size = 1) ----------------------------------------------
    lens, d_end = 70.0, 9.0
    d_start = d_end * FILL_END / FILL_START
    cam = c36.add_camera(scene, ctx, location=(0, -d_start, 0), target=(0, 0, 0), lens=lens)
    cap = c36.measure_text("H", font)[3] or 0.7
    extrude = depth * cap * 0.5
    bevel = 0.018
    cache = {}
    lay = None
    for _ in range(2):  # second pass measures the frame at the front face of the letters
        front = (extrude + bevel) * (lay["s"] * max(lay["ratios"]) if lay else 0.6)
        vw, vh = c36.view_size(cam, ctx, d_end - front)
        words = lines[0].split(" ")
        if len(lines) == 1 and len(words) > 1 and props.get("wrap", True) not in (False, "false", 0):
            lay = _best_wrap(words, font, block, cap, vw, vh, cache)
        else:
            lay = _layout(lines, font, block, cap, vw, vh, cache)
    lines, s = lay["lines"], lay["s"]
    z_center = 0.05 * vh   # block centred at ~45% from the top

    c36.animate_camera(cam, [
        (0.0, (-0.34, -d_start, 0.26), (0, 0, 0)),
        (D, (0.24, -d_end, -0.06), (0, 0, 0)),
    ], ease="out_sine")

    # ---- look -------------------------------------------------------------------------------------
    mat, env, env_strength, bloom = _materials(kind, pal, dark, ctx)
    glow = c36.mix(pal["bg"], pal["accent"], 0.008) if dark else c36.mix(pal["bg"], "#ffffff", 0.4)
    c36.world(scene, ctx, bg=pal["bg"], glow=glow, glow_center=(0.5, 0.55), glow_radius=0.62, env=env,
              env_strength=env_strength, ambient=pal["accent"] if dark else pal["bg"])
    shiny = kind in ("chrome", "gold", "glass")
    c36.rig_studio(scene, ctx, pal, target=(0, 0, z_center), radius=6.5,
                   key=(0.5 if shiny else (0.2 if dark else 0.75)) if kind != "neon" or not dark else 0.1,
                   fill=0.3, rim=1.15 if dark else 0.7)
    if bloom:
        c36.bloom(scene, **bloom)

    # ---- letters ------------------------------------------------------------------------------------
    root = c36.empty(scene, "TitleRoot", (0, 0, z_center))
    c36.stand_up(root)
    root.scale = (s, s, s)
    n_chars = sum(len(l.replace(" ", "")) for l in lines)
    per_letter = reveal == "letters" and n_chars <= 30
    res = 8 if ctx.final else 5
    bres = 3 if ctx.final else 2
    items = []
    y_top = lay["H"] / 2
    for li, line in enumerate(lines):
        r = lay["ratios"][li]
        mnx, mxx, _, _ = lay["metrics"][li]
        y_top -= cap * r
        lroot = c36.empty(scene, "Line%d" % li, (0, y_top, 0), parent=root)
        lroot.scale = (r, r, r)
        y_top -= lay["gap"]
        x0 = -(mxx - mnx) / 2 - mnx
        if per_letter:
            for j, ch in enumerate(line):
                if ch == " ":
                    continue
                if ch not in cache:
                    cache[ch] = c36.measure_text(ch, font)
                pre = line[: j + 1]
                if pre not in cache:
                    cache[pre] = c36.measure_text(pre, font)
                o = c36.text_object(scene, ch, font=font, extrude=extrude, bevel=bevel, bevel_res=bres, mat=mat,
                                    name="L%d_%d" % (li, j), parent=lroot, resolution=res)
                o.data.offset = -bevel * 0.6
                o.location = (x0 + cache[pre][1] - cache[ch][1], 0, 0)
                items.append((o, li))
        else:
            o = c36.text_object(scene, line, font=font, extrude=extrude, bevel=bevel, bevel_res=bres, mat=mat,
                                name="LineText%d" % li, parent=lroot, resolution=res)
            o.data.offset = -bevel * 0.6
            o.location = (x0, 0, 0)
            items.append((o, li))

    # ---- reveal: rise + tilt-in with overshoot, staggered; already under way at t=0 ---------------
    if reveal != "none":
        n = max(1, len(items))
        rise_t = min(0.8, max(0.42, D * 0.36))
        window = min(0.9, D * 0.3, (0.055 if per_letter else 0.16) * n)
        t_first = -0.42 * rise_t
        for order, (o, li) in enumerate(items):
            t0 = t_first + window * (order / (n - 1) if n > 1 else 0) + (0.05 * li if per_letter else 0)
            x, y, z = o.location
            c36.animate(o, "location", [(t0, (x, y - cap * 1.05, z - cap * 0.35)), (t0 + rise_t, (x, y, z))], ease="out_back")
            c36.animate(o, "rotation_euler", [(t0, (math.radians(-88), 0, math.radians(-10))), (t0 + rise_t * 1.1, (0, 0, 0))],
                        ease="out_back_soft")
            c36.animate(o, "scale", [(t0 - 1.0 / ctx.fps, (0.0001,) * 3), (t0, (0.55,) * 3), (t0 + rise_t * 0.55, (1, 1, 1))],
                        ease=["hold", "out_cubic"])
