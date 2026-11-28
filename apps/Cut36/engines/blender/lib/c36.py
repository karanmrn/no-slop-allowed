"""c36 — Cut36 helpers for Blender 5.x template / custom scripts.

Conventions
-----------
* Z is up. The camera sits on -Y and looks toward +Y. "Front-facing" things face -Y.
* Time is in seconds everywhere; frame 1 is t=0. Use ctx.frame(t) to convert.
* A script defines   build(scene, props, ctx)   and creates objects, a camera
  (c36.add_camera) and lights. The runner picks the engine and renders.

Most used
---------
  pal = c36.palette(props, bg='#0a0a0c', fg='#f4f1ea', accent='#ff5a1f')
  cam = c36.add_camera(scene, ctx, location=(0, -9, 0), target=(0, 0, 0), lens=60)
  w, h = c36.view_size(cam, ctx, distance)          # visible world size at a distance
  d = c36.fit_distance(cam, ctx, width, height)      # distance so a rect fits the 8% safe area
  c36.animate(obj, 'location', [(0.0, (0, 0, -2)), (0.8, (0, 0, 0))], ease='out_back')
  c36.animate_camera(cam, [(0, (0, -10, 0), (0, 0, 0)), (ctx.duration, (0, -8.6, 0), (0, 0, 0))], ease='out_sine')
  c36.world(scene, ctx, bg=pal['bg'], env='studio')
  c36.rig_studio(scene, ctx, pal)
  c36.bloom(scene, threshold=1.0, strength=0.5)
  ctx.prefer('BLENDER_WORKBENCH')                    # flat/graphic looks render ~6x faster
"""
import bpy
import bmesh
import math
import os
import random
from mathutils import Vector, Euler, Matrix

CTX = None  # set by the runner
SAFE_MARGIN = 0.08


# --------------------------------------------------------------------------- ctx
class Ctx:
    def __init__(self, job):
        self.width = int(job.get("width", 720))
        self.height = int(job.get("height", 1280))
        self.fps = float(job.get("fps", 30))
        self.duration = float(job.get("duration", 2.0))
        self.frames = int(job.get("frames") or round(self.duration * self.fps))
        self.quality = job.get("quality", "draft")
        self.alpha = bool(job.get("alpha", False))
        self.seed = int((job.get("props") or {}).get("seed", 7) or 0)
        self.rng = random.Random(self.seed)
        self.aspect = self.width / self.height
        self.engine_order = list(job.get("engines") or ["BLENDER_EEVEE", "BLENDER_WORKBENCH", "CYCLES"])
        self.engine = None
        self.samples = None        # override AA / path samples
        self.raytracing = None     # None = auto (final only)
        self.view = "agx"          # 'agx' | 'standard'
        self.look = None
        self.exposure = 0.0
        self.final = self.quality == "final"

    def frame(self, t):
        return 1.0 + t * self.fps

    def time(self, f):
        return (f - 1.0) / self.fps

    def prefer(self, *engines):
        """Put these engines first in the fallback order (unless the caller forced one)."""
        rest = [e for e in self.engine_order if e not in engines]
        self.engine_order = [e for e in engines] + rest


# --------------------------------------------------------------------------- colour
def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(h, alpha=1.0):
    """'#rrggbb' / '#rgb' / (r,g,b) sRGB -> linear RGBA tuple."""
    if isinstance(h, (tuple, list)):
        v = list(h) + [alpha]
        return (v[0], v[1], v[2], v[3])
    s = str(h).strip().lstrip("#")
    if len(s) == 3:
        s = "".join(ch * 2 for ch in s)
    if len(s) < 6:
        s = "ffffff"
    r, g, b = (int(s[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (_lin(r), _lin(g), _lin(b), alpha)


def mix(a, b, t):
    a = rgb(a); b = rgb(b)
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))


def scale_rgb(c, k):
    c = rgb(c)
    return (c[0] * k, c[1] * k, c[2] * k, c[3])


def luminance(c):
    c = rgb(c)
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def contrast(a, b):
    """WCAG contrast ratio (1..21) between two colours."""
    la, lb = luminance(a), luminance(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def prefers_light_text(bg):
    """True when light text contrasts better with `bg` than dark text (i.e. a dark background)."""
    return contrast("#ffffff", bg) >= contrast("#0b0b0f", bg)


def pick_contrast(bg, candidates, min_ratio=4.5):
    """First candidate with at least `min_ratio` contrast against bg; otherwise white or near-black."""
    for c in candidates:
        if c is not None and contrast(c, bg) >= min_ratio:
            return c
    return "#ffffff" if prefers_light_text(bg) else "#0b0b0f"


def palette(props, bg="#0a0a0c", fg="#f4f1ea", accent="#ff5a1f"):
    p = dict(bg=bg, fg=fg, accent=accent)
    user = (props or {}).get("palette") or {}
    if isinstance(user, dict):
        for k in ("bg", "fg", "accent"):
            if user.get(k):
                p[k] = user[k]
    return p


# --------------------------------------------------------------------------- easing
def cubic_bezier(x1, y1, x2, y2):
    def f(t):
        if t <= 0: return 0.0
        if t >= 1: return 1.0
        u = t
        for _ in range(8):  # newton
            x = 3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u * u * x2 + u ** 3 - t
            dx = 3 * (1 - u) ** 2 * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2)
            if abs(dx) < 1e-6: break
            u -= x / dx
            u = min(1.0, max(0.0, u))
        return 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u * u * y2 + u ** 3
    return f


def _out_bounce(t):
    n, d = 7.5625, 2.75
    if t < 1 / d: return n * t * t
    if t < 2 / d: t -= 1.5 / d; return n * t * t + 0.75
    if t < 2.5 / d: t -= 2.25 / d; return n * t * t + 0.9375
    t -= 2.625 / d; return n * t * t + 0.984375


def _back(s):
    return (lambda t: t * t * ((s + 1) * t - s)), (lambda t: 1 + (t - 1) ** 2 * ((s + 1) * (t - 1) + s))


_in_back, _out_back = _back(1.70158)


def _in_out(fin, fout):
    return lambda t: fin(t * 2) / 2 if t < 0.5 else 0.5 + fout(t * 2 - 1) / 2


def _out_elastic(t):
    if t <= 0: return 0.0
    if t >= 1: return 1.0
    return 2 ** (-10 * t) * math.sin((t * 10 - 0.75) * (2 * math.pi) / 3) + 1


EASES = {
    "linear": lambda t: t,
    "in_sine": lambda t: 1 - math.cos(t * math.pi / 2),
    "out_sine": lambda t: math.sin(t * math.pi / 2),
    "in_out_sine": lambda t: -(math.cos(math.pi * t) - 1) / 2,
    "in_expo": lambda t: 0.0 if t <= 0 else 2 ** (10 * t - 10),
    "out_expo": lambda t: 1.0 if t >= 1 else 1 - 2 ** (-10 * t),
    "in_circ": lambda t: 1 - math.sqrt(max(0.0, 1 - t * t)),
    "out_circ": lambda t: math.sqrt(max(0.0, 1 - (t - 1) ** 2)),
    "in_back": _in_back,
    "out_back": _out_back,
    "out_back_soft": _back(1.1)[1],
    "out_back_hard": _back(2.6)[1],
    "out_elastic": _out_elastic,
    "out_bounce": _out_bounce,
    "in_bounce": lambda t: 1 - _out_bounce(1 - t),
    # CSS-ish beziers
    "ease": cubic_bezier(0.25, 0.1, 0.25, 1.0),
    "snappy": cubic_bezier(0.2, 0.9, 0.1, 1.0),
    "swift": cubic_bezier(0.55, 0.0, 0.1, 1.0),
    "smooth": cubic_bezier(0.65, 0.0, 0.35, 1.0),
    "hold": lambda t: 0.0 if t < 1 else 1.0,
}
for _n, _p in (("quad", 2), ("cubic", 3), ("quart", 4), ("quint", 5)):
    EASES["in_" + _n] = (lambda p: lambda t: t ** p)(_p)
    EASES["out_" + _n] = (lambda p: lambda t: 1 - (1 - t) ** p)(_p)
for _n in ("quad", "cubic", "quart", "quint", "expo", "circ", "back", "bounce"):
    EASES["in_out_" + _n] = _in_out(EASES["in_" + _n], EASES["out_" + _n])


def ease(name, t):
    """Evaluate an ease. name: key of EASES, a callable, or (x1,y1,x2,y2) bezier control points."""
    t = 0.0 if t < 0 else 1.0 if t > 1 else t
    if callable(name):
        return name(t)
    if isinstance(name, (tuple, list)) and len(name) == 4:
        return cubic_bezier(*name)(t)
    return EASES.get(str(name).replace("-", "_").lower(), EASES["out_cubic"])(t)


def lerp(a, b, t):
    if isinstance(a, (int, float)):
        return a + (b - a) * t
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(len(a)))


# --------------------------------------------------------------------------- keyframes
def _set_prop(target, path, value, index=-1):
    if index >= 0:
        cur = list(getattr(target, path))
        cur[index] = value
        setattr(target, path, cur)
    else:
        setattr(target, path, value)


def key(target, path, t, value, index=-1):
    """Set a value and insert one keyframe at time t (seconds)."""
    _set_prop(target, path, value, index)
    target.keyframe_insert(path, index=index, frame=CTX.frame(t))


def animate(target, path, keys, ease="out_cubic", index=-1):
    """Animate target.path through keys = [(t_seconds, value), ...].

    One keyframe is baked per frame between the first and last key, so every ease
    (overshoot, elastic, custom bezier) is reproduced exactly. `ease` is a name from
    c36.EASES, a callable f(0..1)->0..1, a 4-tuple bezier, or a list with one ease
    per segment. Works on objects ('location', 'rotation_euler', 'scale'), modifiers,
    shape keys ('value'), node sockets ('default_value'), lights ('energy'), ...
    """
    keys = sorted(keys, key=lambda k: k[0])
    if not keys:
        return
    if len(keys) == 1:
        key(target, path, keys[0][0], keys[0][1], index)
        return
    f0 = int(math.floor(CTX.frame(keys[0][0])))
    f1 = int(math.ceil(CTX.frame(keys[-1][0])))
    f0 = max(f0, -10)
    eases = ease if isinstance(ease, list) else [ease] * (len(keys) - 1)
    is_int = isinstance(keys[0][1], int) and not isinstance(keys[0][1], bool) and path in ("levels", "render_levels")
    for f in range(f0, f1 + 1):
        t = min(max(CTX.time(f), keys[0][0]), keys[-1][0])
        seg = 0
        while seg < len(keys) - 2 and t > keys[seg + 1][0]:
            seg += 1
        ta, va = keys[seg]
        tb, vb = keys[seg + 1]
        u = 1.0 if tb <= ta else (t - ta) / (tb - ta)
        v = lerp(va, vb, globals()["ease"](eases[min(seg, len(eases) - 1)], u))
        if is_int:
            v = int(round(v))
        _set_prop(target, path, v, index)
        target.keyframe_insert(path, index=index, frame=f)


def animate_fn(target, path, fn, t0=0.0, t1=None, index=-1):
    """Bake fn(t_seconds) -> value on every frame in [t0, t1] (default: whole shot)."""
    t1 = CTX.duration if t1 is None else t1
    for f in range(int(math.floor(CTX.frame(t0))), int(math.ceil(CTX.frame(t1))) + 1):
        _set_prop(target, path, fn(CTX.time(f)), index)
        target.keyframe_insert(path, index=index, frame=f)


# --------------------------------------------------------------------------- scene
def reset_scene(scene, ctx):
    for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.curves, bpy.data.lights,
                 bpy.data.cameras, bpy.data.materials, bpy.data.images, bpy.data.textures):
        for item in list(coll):
            try:
                coll.remove(item)
            except Exception:
                pass
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = ctx.width, ctx.height, 100
    r.fps = max(1, int(round(ctx.fps)))
    r.fps_base = r.fps / ctx.fps if ctx.fps > 0 else 1.0
    scene.frame_start, scene.frame_end = 1, max(1, ctx.frames)
    r.film_transparent = ctx.alpha
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA" if ctx.alpha else "RGB"
    try:
        r.image_settings.compression = 15
    except Exception:
        pass
    r.use_file_extension = True
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")


def link(scene, obj, parent=None):
    scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def empty(scene, name="Empty", location=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    o.location = location
    return link(scene, o, parent)


def look_at(obj, target, location=None):
    if location is not None:
        obj.location = location
    d = Vector(target) - Vector(obj.location)
    if d.length < 1e-6:
        return
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


# --------------------------------------------------------------------------- camera
def add_camera(scene, ctx, location=(0, -9, 0), target=(0, 0, 0), lens=60.0, dof=None, fstop=2.0, ortho=None):
    """Portrait-safe camera. `dof` = focus distance (None disables). `ortho` = ortho height in world units."""
    cam = bpy.data.cameras.new("Camera")
    cam.sensor_fit = "VERTICAL"
    cam.sensor_height = 36.0
    cam.lens = lens
    cam.clip_start, cam.clip_end = 0.05, 500.0
    if ortho:
        cam.type = "ORTHO"
        cam.ortho_scale = ortho if ctx.aspect <= 1 else ortho * ctx.aspect
    obj = bpy.data.objects.new("Camera", cam)
    link(scene, obj)
    look_at(obj, target, location)
    scene.camera = obj
    if dof is not None:
        cam.dof.use_dof = True
        cam.dof.focus_distance = dof
        cam.dof.aperture_fstop = fstop
    return obj


def view_size(cam, ctx, distance):
    """(width, height) of the visible frame in world units at `distance` from the camera."""
    c = cam.data
    if c.type == "ORTHO":
        h = c.ortho_scale if ctx.aspect <= 1 else c.ortho_scale / ctx.aspect
    else:
        h = distance * c.sensor_height / c.lens
    return h * ctx.aspect, h


def fit_distance(cam, ctx, width, height=0.0, margin=SAFE_MARGIN):
    """Camera distance at which a width x height rect exactly fills the safe area."""
    c = cam.data
    k = c.sensor_height / c.lens
    usable = 1.0 - 2.0 * margin
    dw = width / (k * ctx.aspect * usable)
    dh = height / (k * usable) if height else 0.0
    return max(dw, dh)


def fit_scale(cam, ctx, width, height, distance, margin=SAFE_MARGIN, max_height=None):
    """Uniform scale so a width x height rect fits the safe area at `distance`.
    max_height: optional cap as a fraction of frame height."""
    vw, vh = view_size(cam, ctx, distance)
    usable = 1.0 - 2.0 * margin
    s = vw * usable / max(width, 1e-6)
    if height:
        s = min(s, vh * (max_height if max_height else usable) / height)
    return s


def animate_camera(cam, keys, ease="in_out_sine"):
    """keys = [(t, location, target), ...]. Bakes location + look-at rotation per frame."""
    keys = sorted(keys, key=lambda k: k[0])
    eases = ease if isinstance(ease, list) else [ease] * max(1, len(keys) - 1)
    f0 = int(math.floor(CTX.frame(keys[0][0])))
    f1 = int(math.ceil(CTX.frame(keys[-1][0])))
    for f in range(f0, f1 + 1):
        t = min(max(CTX.time(f), keys[0][0]), keys[-1][0])
        seg = 0
        while seg < len(keys) - 2 and t > keys[seg + 1][0]:
            seg += 1
        a = keys[seg]
        b = keys[min(seg + 1, len(keys) - 1)]
        u = 1.0 if b[0] <= a[0] else (t - a[0]) / (b[0] - a[0])
        e = globals()["ease"](eases[min(seg, len(eases) - 1)], u)
        loc = lerp(tuple(a[1]), tuple(b[1]), e)
        tgt = lerp(tuple(a[2]), tuple(b[2]), e)
        look_at(cam, tgt, loc)
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)


# --------------------------------------------------------------------------- world
def _studio_exr(name):
    try:
        base = bpy.utils.system_resource("DATAFILES")
        p = os.path.join(base, "studiolights", "world", name + ".exr")
        return p if os.path.exists(p) else None
    except Exception:
        return None


def world(scene, ctx, bg="#0a0a0c", glow=None, glow_center=(0.5, 0.5), glow_radius=0.75,
          env="studio", env_strength=1.0, env_rotation=0.0, ambient=None):
    """Background + image-based lighting.

    The camera sees a flat `bg` colour with an optional soft radial `glow` colour
    (screen-space, centre in 0..1 window coords). Lighting/reflections come from a
    bundled studio HDRI (env = 'studio'|'city'|'courtyard'|'forest'|'interior'|
    'night'|'sunrise'|'sunset') or, with env=None, from the flat `ambient` colour.
    """
    w = scene.world or bpy.data.worlds.new("World")
    scene.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    w.color = rgb(bg)[:3]
    nt = w.node_tree
    nt.nodes.clear()
    N, L = nt.nodes, nt.links
    out = N.new("ShaderNodeOutputWorld")
    mixs = N.new("ShaderNodeMixShader")
    lp = N.new("ShaderNodeLightPath")
    L.new(lp.outputs["Is Camera Ray"], mixs.inputs[0])
    L.new(mixs.outputs[0], out.inputs["Surface"])

    # lighting side
    bl = N.new("ShaderNodeBackground")
    exr = _studio_exr(env) if env else None
    if exr:
        try:
            tex = N.new("ShaderNodeTexEnvironment")
            tex.image = bpy.data.images.load(exr, check_existing=True)
            tc = N.new("ShaderNodeTexCoord")
            mp = N.new("ShaderNodeMapping")
            mp.inputs["Rotation"].default_value = (0, 0, env_rotation)
            L.new(tc.outputs["Generated"], mp.inputs["Vector"])
            L.new(mp.outputs["Vector"], tex.inputs["Vector"])
            L.new(tex.outputs["Color"], bl.inputs["Color"])
        except Exception as e:  # pragma: no cover
            print("c36.world: env failed:", e)
            bl.inputs["Color"].default_value = rgb(ambient or "#8a8a90")
    elif env in ("lightcard", "darkcard"):
        # Reflection-only studio: a big soft card in front of the subject (towards the camera) so
        # front faces of metal/glass always have something to reflect; dark floor, dim tinted back.
        #   lightcard: bright card  -> bright faces, dark lower bevels      (for dark backgrounds)
        #   darkcard:  dark card + bright top strip, light surround         (for light backgrounds)
        tc = N.new("ShaderNodeTexCoord")
        sep = N.new("ShaderNodeSeparateXYZ")
        L.new(tc.outputs["Generated"], sep.inputs[0])
        ma = N.new("ShaderNodeMath"); ma.operation = "MULTIPLY_ADD"
        ma.inputs[1].default_value = 0.5; ma.inputs[2].default_value = 0.5
        L.new(sep.outputs["Z"], ma.inputs[0])
        ramp = N.new("ShaderNodeValToRGB")
        if env == "lightcard":
            vals = [(0.0, 0.02), (0.22, 0.03), (0.34, 0.42), (0.50, 0.80), (0.72, 1.0), (0.86, 0.40), (1.0, 0.30)]
            back = scale_rgb(mix("#060606", ambient or "#808080", 0.6), 0.55)
        else:
            vals = [(0.0, 0.02), (0.40, 0.03), (0.50, 0.07), (0.62, 0.10), (0.70, 1.0), (0.80, 1.0), (0.86, 0.18), (1.0, 0.3)]
            back = scale_rgb(ambient or "#d0d0d0", 0.9)
        els = ramp.color_ramp.elements
        els[0].position, els[0].color = vals[0][0], (vals[0][1],) * 3 + (1,)
        els[1].position, els[1].color = vals[-1][0], (vals[-1][1],) * 3 + (1,)
        for pos, v in vals[1:-1]:
            e = els.new(pos); e.color = (v, v * 0.985, v * 0.96, 1)
        L.new(ma.outputs[0], ramp.inputs["Fac"])
        fm = N.new("ShaderNodeMapRange")
        fm.inputs["From Min"].default_value = 0.15; fm.inputs["From Max"].default_value = -0.45
        fm.inputs["To Min"].default_value = 0.0; fm.inputs["To Max"].default_value = 1.0
        L.new(sep.outputs["Y"], fm.inputs["Value"])
        mx = N.new("ShaderNodeMix"); mx.data_type = "RGBA"
        mx.inputs["A"].default_value = back
        L.new(fm.outputs["Result"], mx.inputs["Factor"])
        L.new(ramp.outputs["Color"], mx.inputs["B"])
        L.new(mx.outputs["Result"], bl.inputs["Color"])
    elif env == "horizon":
        # procedural chrome-friendly env: bright sky / tight horizon band / dark ground, dimmer behind the subject
        tc = N.new("ShaderNodeTexCoord")
        sep = N.new("ShaderNodeSeparateXYZ")
        L.new(tc.outputs["Generated"], sep.inputs[0])
        ma = N.new("ShaderNodeMath"); ma.operation = "MULTIPLY_ADD"
        ma.inputs[1].default_value = 0.5; ma.inputs[2].default_value = 0.5
        L.new(sep.outputs["Z"], ma.inputs[0])
        ramp = N.new("ShaderNodeValToRGB")
        els = ramp.color_ramp.elements
        stops = [(0.0, scale_rgb(ambient or "#1a1410", 0.6)), (0.455, scale_rgb(ambient or "#1a1410", 1.0)),
                 (0.492, (0.10, 0.10, 0.11, 1)), (0.512, (1.0, 0.98, 0.95, 1)), (0.60, (0.62, 0.66, 0.72, 1)),
                 (0.80, (0.30, 0.33, 0.38, 1)), (1.0, (0.9, 0.9, 0.9, 1))]
        els[0].position, els[0].color = stops[0]
        els[1].position, els[1].color = stops[-1]
        for pos, col in stops[1:-1]:
            e = els.new(pos); e.color = col
        L.new(ma.outputs[0], ramp.inputs["Fac"])
        fm = N.new("ShaderNodeMapRange")
        fm.inputs["From Min"].default_value = -0.35; fm.inputs["From Max"].default_value = 0.35
        fm.inputs["To Min"].default_value = 1.0; fm.inputs["To Max"].default_value = 0.22
        L.new(sep.outputs["Y"], fm.inputs["Value"])
        mul = N.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1.0
        L.new(ramp.outputs["Color"], mul.inputs["A"])
        L.new(fm.outputs["Result"], mul.inputs["B"])
        L.new(mul.outputs["Result"], bl.inputs["Color"])
        env_strength *= 1.6
    else:
        bl.inputs["Color"].default_value = rgb(ambient or bg)
    bl.inputs["Strength"].default_value = env_strength
    L.new(bl.outputs[0], mixs.inputs[1])

    # camera side
    bc = N.new("ShaderNodeBackground")
    bc.inputs["Strength"].default_value = 1.0
    if glow:
        tcw = N.new("ShaderNodeTexCoord")
        sub = N.new("ShaderNodeVectorMath"); sub.operation = "SUBTRACT"
        sub.inputs[1].default_value = (glow_center[0], glow_center[1], 0.0)
        scl = N.new("ShaderNodeVectorMath"); scl.operation = "MULTIPLY"
        scl.inputs[1].default_value = (ctx.aspect, 1.0, 0.0)
        ln = N.new("ShaderNodeVectorMath"); ln.operation = "LENGTH"
        mr = N.new("ShaderNodeMapRange")
        try:
            mr.interpolation_type = "SMOOTHERSTEP"
        except Exception:
            pass
        mr.inputs["From Min"].default_value = 0.0
        mr.inputs["From Max"].default_value = glow_radius
        mr.inputs["To Min"].default_value = 1.0
        mr.inputs["To Max"].default_value = 0.0
        mc = N.new("ShaderNodeMix"); mc.data_type = "RGBA"
        mc.inputs["A"].default_value = rgb(bg)
        mc.inputs["B"].default_value = rgb(glow)
        L.new(tcw.outputs["Window"], sub.inputs[0])
        L.new(sub.outputs["Vector"], scl.inputs[0])
        L.new(scl.outputs["Vector"], ln.inputs[0])
        L.new(ln.outputs["Value"], mr.inputs["Value"])
        L.new(mr.outputs["Result"], mc.inputs["Factor"])
        L.new(mc.outputs["Result"], bc.inputs["Color"])
    else:
        bc.inputs["Color"].default_value = rgb(bg)
    L.new(bc.outputs[0], mixs.inputs[2])
    return w


# --------------------------------------------------------------------------- materials
def _set(node, name, value):
    s = node.inputs.get(name)
    if s is None:
        return False
    try:
        s.default_value = value
        return True
    except Exception:
        return False


def _new_mat(name):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    return m


def material(name="Mat", color="#cccccc", metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0,
             transmission=0.0, ior=1.45, alpha=1.0, coat=0.0, coat_roughness=0.05, specular=0.5):
    """Principled BSDF material. Returns the material (nodes: m.node_tree.nodes['Principled BSDF'])."""
    m = _new_mat(name)
    b = m.node_tree.nodes.get("Principled BSDF")
    c = rgb(color)
    _set(b, "Base Color", c)
    _set(b, "Metallic", metallic)
    _set(b, "Roughness", roughness)
    _set(b, "IOR", ior)
    _set(b, "Specular IOR Level", specular)
    _set(b, "Transmission Weight", transmission)
    _set(b, "Coat Weight", coat)
    _set(b, "Coat Roughness", coat_roughness)
    _set(b, "Alpha", alpha)
    if emission is not None:
        _set(b, "Emission Color", rgb(emission))
        _set(b, "Emission Strength", emission_strength)
    if transmission > 0:
        try:
            m.use_raytrace_refraction = True
        except Exception:
            pass
    if alpha < 1.0:
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
    # viewport/workbench fallback
    e = rgb(emission) if emission is not None and emission_strength > 0.5 else c
    m.diffuse_color = (e[0], e[1], e[2], 1.0)
    m.metallic = metallic
    m.roughness = roughness
    return m


def zone_material(name, face, bevel=None, side=None, face_e=None, bevel_e=None, side_e=None,
                  roughness=0.3, metallic=0.0, coat=0.0, transmission=0.0, ior=1.45, specular=0.5):
    """Three-zone material for extruded text / slabs whose front faces +Z in OBJECT space:
    front face, bevel and extrusion side each get their own base colour and emission colour
    (emission colours are linear RGBA, already multiplied by their strength; None = no emission).
    Gives two-tone type and glowing edges without extra geometry."""
    m = material(name, face, metallic=metallic, roughness=roughness, coat=coat, transmission=transmission,
                 ior=ior, specular=specular)
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    b = N.get("Principled BSDF")
    black = (0.0, 0.0, 0.0, 1.0)
    tc = N.new("ShaderNodeTexCoord")
    sep = N.new("ShaderNodeSeparateXYZ")
    L.new(tc.outputs["Normal"], sep.inputs[0])
    ab = N.new("ShaderNodeMath"); ab.operation = "ABSOLUTE"
    L.new(sep.outputs["Z"], ab.inputs[0])

    def band(lo, hi):
        mr = N.new("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value = lo
        mr.inputs["From Max"].default_value = hi
        L.new(ab.outputs[0], mr.inputs["Value"])
        return mr.outputs["Result"]

    m_side, m_face = band(0.08, 0.24), band(0.90, 0.975)

    def blend(c_side, c_bevel, c_face, socket):
        m1 = N.new("ShaderNodeMix"); m1.data_type = "RGBA"
        m1.inputs["A"].default_value = c_side; m1.inputs["B"].default_value = c_bevel
        L.new(m_side, m1.inputs["Factor"])
        m2 = N.new("ShaderNodeMix"); m2.data_type = "RGBA"
        m2.inputs["B"].default_value = c_face
        L.new(m1.outputs["Result"], m2.inputs["A"])
        L.new(m_face, m2.inputs["Factor"])
        L.new(m2.outputs["Result"], socket)

    f = rgb(face)
    bv = rgb(bevel) if bevel is not None else f
    sd = rgb(side) if side is not None else f
    blend(sd, bv, f, b.inputs["Base Color"])
    if face_e is not None or bevel_e is not None or side_e is not None:
        blend(side_e or black, bevel_e or black, face_e or black, b.inputs["Emission Color"])
        _set(b, "Emission Strength", 1.0)
    m.diffuse_color = (f[0], f[1], f[2], 1.0)
    return m


def emission_material(name="Emit", color="#ffffff", strength=1.0):
    """Unlit flat colour (also what Workbench shows)."""
    m = _new_mat(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = rgb(color)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    c = rgb(color)
    k = min(1.0, strength)
    m.diffuse_color = (c[0] * k, c[1] * k, c[2] * k, 1.0)
    return m


def preset_material(kind, pal, name=None):
    """'chrome' | 'gold' | 'matte' | 'neon' | 'glass' using the palette."""
    kind = str(kind or "chrome").lower()
    fg, accent = pal.get("fg", "#f4f1ea"), pal.get("accent", "#ff5a1f")
    name = name or ("C36_" + kind)
    if kind == "gold":
        return material(name, "#ffc55c", metallic=1.0, roughness=0.2)
    if kind == "matte":
        return material(name, fg, metallic=0.0, roughness=0.42, coat=0.25, coat_roughness=0.2)
    if kind == "neon":
        return material(name, "#050505", roughness=0.4, emission=accent, emission_strength=3.2)
    if kind == "glass":
        m = material(name, mix("#ffffff", accent, 0.22), roughness=0.04, transmission=1.0, ior=1.5, coat=0.6)
        return m
    return material(name, mix("#ffffff", fg, 0.35), metallic=1.0, roughness=0.09)


def _uv_cover_nodes(nt, img_aspect, plane_aspect):
    """UV -> Mapping so an image covers a plane (centre crop)."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    sx = sy = 1.0
    if img_aspect > plane_aspect:
        sx = plane_aspect / img_aspect
    else:
        sy = img_aspect / plane_aspect
    mp.inputs["Scale"].default_value = (sx, sy, 1.0)
    mp.inputs["Location"].default_value = ((1 - sx) / 2, (1 - sy) / 2, 0.0)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
    return mp


def load_image(path):
    try:
        if path and os.path.exists(path):
            return bpy.data.images.load(path, check_existing=True)
    except Exception as e:
        print("c36.load_image failed:", path, e)
    return None


def image_material(name, path=None, plane_aspect=1.0, emission=1.0, roughness=0.18,
                   placeholder=("#ff5a1f", "#3b1d8f"), angle=0.35, coat=0.4):
    """Self-lit image (screens, cards). Falls back to a two-colour diagonal gradient."""
    m = _new_mat(name)
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    _set(b, "Roughness", roughness)
    _set(b, "Base Color", (0.0, 0.0, 0.0, 1.0))
    _set(b, "Coat Weight", coat)
    _set(b, "Specular IOR Level", 0.3)
    img = load_image(path)
    if img is not None and img.size[0] > 0 and img.size[1] > 0:
        mp = _uv_cover_nodes(nt, img.size[0] / img.size[1], plane_aspect)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.extension = "EXTEND"
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        src = tex.outputs["Color"]
        m.diffuse_color = (0.5, 0.5, 0.5, 1.0)
    else:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0, 0, math.pi / 2 - angle)
        mp.inputs["Location"].default_value = (0.5 * math.sin(angle) + 0.05, 0.0, 0.0)
        gr = nt.nodes.new("ShaderNodeTexGradient")
        gr.gradient_type = "EASING"
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        cols = [rgb(c) for c in placeholder]
        els = ramp.color_ramp.elements
        els[0].position, els[0].color = 0.0, cols[0]
        els[1].position, els[1].color = 1.0, cols[-1]
        if len(cols) == 3:
            mid = els.new(0.5)
            mid.color = cols[1]
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], gr.inputs["Vector"])
        nt.links.new(gr.outputs["Fac"], ramp.inputs["Fac"])
        src = ramp.outputs["Color"]
        c = mix(placeholder[0], placeholder[-1], 0.5)
        m.diffuse_color = (c[0], c[1], c[2], 1.0)
    nt.links.new(src, b.inputs["Emission Color"])
    _set(b, "Emission Strength", emission)
    return m


# --------------------------------------------------------------------------- lights
def area_light(scene, name="Area", location=(0, -4, 4), target=(0, 0, 0), energy=600.0, size=3.0,
               color="#ffffff", size_y=None, shadow=True):
    l = bpy.data.lights.new(name, "AREA")
    l.energy = energy
    l.color = rgb(color)[:3]
    l.size = size
    if size_y:
        l.shape = "RECTANGLE"
        l.size_y = size_y
    l.use_shadow = shadow
    o = bpy.data.objects.new(name, l)
    link(scene, o)
    look_at(o, target, location)
    return o


def point_light(scene, name="Point", location=(0, 0, 3), energy=200.0, color="#ffffff", radius=0.3, shadow=True):
    l = bpy.data.lights.new(name, "POINT")
    l.energy = energy
    l.color = rgb(color)[:3]
    l.shadow_soft_size = radius
    l.use_shadow = shadow
    o = bpy.data.objects.new(name, l)
    o.location = location
    return link(scene, o)


def rig_studio(scene, ctx, pal, target=(0, 0, 0), radius=6.0, key=1.0, fill=0.35, rim=1.0, rim_color=None):
    """Soft key (front-left-up), dim fill (front-right), accent rim (back-right-up) + cool kicker.
    Energies scale with radius^2 so the look survives resizing. Returns dict of light objects."""
    t = Vector(target)
    k = (radius / 6.0) ** 2
    accent = rim_color or pal.get("accent", "#ff5a1f")
    lights = {
        "key": area_light(scene, "Key", t + Vector((-0.55, -0.75, 0.55)) * radius, t, 1400 * key * k, radius * 0.7, "#fff4e6"),
        "fill": area_light(scene, "Fill", t + Vector((0.8, -0.6, -0.1)) * radius, t, 380 * fill / 0.35 * k, radius * 1.0, "#dfe8ff", shadow=False),
        "rim": area_light(scene, "Rim", t + Vector((0.7, 0.65, 0.5)) * radius, t, 2600 * rim * k, radius * 0.45, accent),
        "kick": area_light(scene, "Kick", t + Vector((-0.8, 0.5, -0.25)) * radius, t, 900 * rim * k, radius * 0.4, mix(accent, "#ffffff", 0.5), shadow=False),
    }
    return lights


# --------------------------------------------------------------------------- compositor
def bloom(scene, threshold=1.0, strength=0.6, size=0.55, saturation=1.0, quality=None):
    """Glow on anything brighter than `threshold` (scene-linear) via the compositor Glare/Bloom node."""
    try:
        ng = bpy.data.node_groups.new("C36Comp", "CompositorNodeTree")
        ng.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        rl = ng.nodes.new("CompositorNodeRLayers")
        gl = ng.nodes.new("CompositorNodeGlare")
        go = ng.nodes.new("NodeGroupOutput")
        for nm, val in (("Type", "Bloom"), ("Quality", quality or ("High" if CTX and CTX.final else "Medium")),
                        ("Threshold", threshold), ("Strength", strength), ("Size", size),
                        ("Saturation", saturation), ("Smoothness", 0.4)):
            try:
                gl.inputs[nm].default_value = val
            except Exception as e:
                print("c36.bloom: could not set", nm, e)
        ng.links.new(rl.outputs["Image"], gl.inputs["Image"])
        ng.links.new(gl.outputs["Image"], go.inputs[0])
        scene.compositing_node_group = ng
        scene.render.use_compositing = True
        return gl
    except Exception as e:
        print("c36.bloom unavailable:", e)
        return None


# --------------------------------------------------------------------------- meshes
def mesh_object(scene, name, bm=None, verts=None, faces=None, edges=None, mat=None, smooth=False, parent=None):
    me = bpy.data.meshes.new(name)
    if bm is not None:
        bm.to_mesh(me)
        bm.free()
    else:
        me.from_pydata(verts or [], edges or [], faces or [])
    me.update()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    if mat is not None:
        me.materials.append(mat)
    return link(scene, o, parent)


def rounded_rect_points(w, h, r, seg=8):
    """CCW outline (x, z) of a rounded rectangle centred on the origin."""
    r = max(1e-4, min(r, w / 2 - 1e-4, h / 2 - 1e-4))
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def rounded_plane(scene, name, w, h, r, mat=None, seg=8, y=0.0, parent=None):
    """Rounded rectangle facing -Y (towards the default camera) with 0..1 UVs."""
    pts = rounded_rect_points(w, h, r, seg)
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, z)) for x, z in pts]
    f = bm.faces.new(vs)
    uv = bm.loops.layers.uv.new("UVMap")
    for loop in f.loops:
        loop[uv].uv = (loop.vert.co.x / w + 0.5, loop.vert.co.z / h + 0.5)
    bm.normal_update()
    if f.normal.y > 0:
        f.normal_flip()
    return mesh_object(scene, name, bm=bm, mat=mat, parent=parent)


def rounded_box(scene, name, w, h, d, r, mat=None, seg=8, bevel=0.0, bevel_seg=3, parent=None):
    """Rounded-corner slab: width X, height Z, thickness d along Y (front face at y=-d/2)."""
    pts = rounded_rect_points(w, h, r, seg)
    bm = bmesh.new()
    front = [bm.verts.new((x, -d / 2, z)) for x, z in pts]
    back = [bm.verts.new((x, d / 2, z)) for x, z in pts]
    n = len(pts)
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[j], front[i], back[i], back[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = mesh_object(scene, name, bm=bm, mat=mat, smooth=True, parent=parent)
    try:
        o.data.set_sharp_from_angle(angle=math.radians(50))
    except Exception:
        pass
    if bevel > 0:
        mod = o.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = bevel_seg
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(50)
        try:
            mod.harden_normals = True
        except Exception:
            pass
    return o


def shade_smooth(obj, angle=None):
    for p in obj.data.polygons:
        p.use_smooth = True
    if angle is not None:
        try:
            obj.data.set_sharp_from_angle(angle=math.radians(angle))
        except Exception:
            pass


# --------------------------------------------------------------------------- text
_FONT_CANDIDATES = {
    "black": ["/usr/share/fonts/TTF/Roboto-Black.ttf", "/usr/share/fonts/noto/NotoSans-Black.ttf",
              "/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-Black.ttf",
              "/usr/share/fonts/truetype/noto/NotoSans-Black.ttf",
              "/System/Library/Fonts/Supplemental/Arial Black.ttf", "C:/Windows/Fonts/ariblk.ttf"],
    "bold": ["/usr/share/fonts/TTF/Roboto-Bold.ttf", "/usr/share/fonts/noto/NotoSans-Bold.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
             "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
             "/System/Library/Fonts/Supplemental/Arial Bold.ttf", "C:/Windows/Fonts/arialbd.ttf"],
    "regular": ["/usr/share/fonts/TTF/Roboto-Regular.ttf", "/usr/share/fonts/noto/NotoSans-Regular.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"],
    "mono": ["/usr/share/fonts/TTF/RobotoMono-Bold.ttf", "/usr/share/fonts/noto/NotoSansMono-Bold.ttf"],
    "serif": ["/usr/share/fonts/noto/NotoSerif-Black.ttf", "/usr/share/fonts/noto/NotoSerif-Bold.ttf"],
}


def find_font(font=None):
    """font: absolute .ttf/.otf path or one of 'black'|'bold'|'regular'|'mono'|'serif'. Returns a VectorFont or None (built-in)."""
    paths = []
    if font and os.path.isabs(str(font)):
        paths.append(str(font))
    key_ = str(font or "black").lower()
    for k in (key_, "black", "bold"):
        paths += _FONT_CANDIDATES.get(k, [])
    for p in paths:
        if os.path.exists(p):
            try:
                return bpy.data.fonts.load(p, check_existing=True)
            except Exception:
                continue
    return None


def text_object(scene, body, font=None, size=1.0, extrude=0.0, bevel=0.0, bevel_res=2, mat=None,
                align="LEFT", name="Text", parent=None, spacing=1.0, resolution=6):
    """Text curve lying in its local XY plane (baseline along +X, up = +Y, front = +Z).
    Parent it to an empty rotated (90deg, 0, 0) to stand it up facing the camera (see stand_up)."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    f = font if (font is None or hasattr(font, "filepath")) else find_font(font)
    if f is not None:
        cu.font = f
    cu.size = size
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = bevel_res
    cu.resolution_u = resolution
    cu.align_x = align
    cu.space_character = spacing
    try:
        cu.fill_mode = "BOTH"
    except Exception:
        pass
    o = bpy.data.objects.new(name, cu)
    if mat is not None:
        cu.materials.append(mat)
    return link(scene, o, parent)


def stand_up(obj):
    """Rotate a local-XY thing (text) so it stands in world XZ facing -Y."""
    obj.rotation_euler = (math.radians(90), 0, 0)
    return obj


def bounds(obj):
    """Evaluated local-space bounding box -> (min Vector, max Vector)."""
    bpy.context.view_layer.update()
    bb = [Vector(c) for c in obj.bound_box]
    mn = Vector((min(c.x for c in bb), min(c.y for c in bb), min(c.z for c in bb)))
    mx = Vector((max(c.x for c in bb), max(c.y for c in bb), max(c.z for c in bb)))
    return mn, mx


def measure_text(body, font=None, size=1.0, spacing=1.0):
    """(min_x, max_x, min_y, max_y) of a flat text line."""
    cu = bpy.data.curves.new("_measure", "FONT")
    cu.body = body
    if font is not None:
        cu.font = font
    cu.size = size
    cu.space_character = spacing
    o = bpy.data.objects.new("_measure", cu)
    bpy.context.scene.collection.objects.link(o)
    mn, mx = bounds(o)
    bpy.data.objects.remove(o)
    bpy.data.curves.remove(cu)
    return mn.x, mx.x, mn.y, mx.y
