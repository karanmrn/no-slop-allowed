"""wireframe — sparse white linework on black: ONE object, even stroke weight, one geometric change per shot
(open / rotate / explode / subdivide / morph), optional glowing focal dots."""
import math
import bpy
import bmesh
from mathutils import Vector
import c36

OPENABLE = ("door", "box", "crate")
UPRIGHT = ("door", "box", "crate", "phone", "arch", "stairs", "ring")
# (width, height) of the drawn object in its own units — used to fit it into the frame
DIMS = {"door": (1.55, 2.15), "box": (1.8, 2.1), "crate": (1.8, 2.1), "phone": (1.05, 1.95), "arch": (1.7, 2.05),
        "stairs": (1.9, 1.7), "ring": (2.05, 2.05)}


# ------------------------------------------------------------------------------------------- mesh builders
def _torus(bm, R=0.78, r=0.3, seg=16, ring=8):
    rows = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rows.append([bm.verts.new(((R + r * math.cos(2 * math.pi * j / ring)) * math.cos(a),
                                   (R + r * math.cos(2 * math.pi * j / ring)) * math.sin(a),
                                   r * math.sin(2 * math.pi * j / ring))) for j in range(ring)])
    for i in range(seg):
        for j in range(ring):
            bm.faces.new((rows[i][j], rows[(i + 1) % seg][j], rows[(i + 1) % seg][(j + 1) % ring], rows[i][(j + 1) % ring]))


def _gear(bm, teeth=10, ro=1.0, rr=0.78, rh=0.36, h=0.3):
    n = teeth * 4
    layers = []
    for z in (-h / 2, h / 2):
        outer, inner = [], []
        for i in range(n):
            a = 2 * math.pi * (i + 0.5) / n
            rad = ro if (i % 4) in (0, 1) else rr
            outer.append(bm.verts.new((rad * math.cos(a), rad * math.sin(a), z)))
            inner.append(bm.verts.new((rh * math.cos(a), rh * math.sin(a), z)))
        layers.append((outer, inner))
    (o0, i0), (o1, i1) = layers
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((o0[i], i0[i], i0[j], o0[j]))
        bm.faces.new((o1[i], o1[j], i1[j], i1[i]))
        bm.faces.new((o0[i], o0[j], o1[j], o1[i]))
        bm.faces.new((i0[i], i1[i], i1[j], i0[j]))


def _strip(bm, outer, inner, y0, y1, closed=False):
    """Extruded band between two XZ polylines (outer[i] <-> inner[i]): front, back, outer wall, inner wall, end caps."""
    n = len(outer)
    V = lambda p, y: bm.verts.new((p[0], y, p[1]))
    of, inf_, ob, ib = [V(p, y0) for p in outer], [V(p, y0) for p in inner], [V(p, y1) for p in outer], [V(p, y1) for p in inner]
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        bm.faces.new((of[i], inf_[i], inf_[j], of[j]))
        bm.faces.new((ob[i], ob[j], ib[j], ib[i]))
        bm.faces.new((of[i], of[j], ob[j], ob[i]))
        bm.faces.new((inf_[i], ib[i], ib[j], inf_[j]))
    if not closed:
        bm.faces.new((of[0], ob[0], ib[0], inf_[0]))
        bm.faces.new((of[-1], inf_[-1], ib[-1], ob[-1]))


def _quad(bm, pts):
    return bm.faces.new([bm.verts.new(p) for p in pts])


def _box(bm, x0, x1, y0, y1, z0, z1, top=True, bottom=True, planks=1):
    """Axis-aligned box; `planks` splits the four walls into horizontal boards."""
    zs = [z0 + (z1 - z0) * i / planks for i in range(planks + 1)]
    for a, b in zip(zs[:-1], zs[1:]):
        _quad(bm, [(x0, y0, a), (x1, y0, a), (x1, y0, b), (x0, y0, b)])
        _quad(bm, [(x1, y1, a), (x0, y1, a), (x0, y1, b), (x1, y1, b)])
        _quad(bm, [(x0, y1, a), (x0, y0, a), (x0, y0, b), (x0, y1, b)])
        _quad(bm, [(x1, y0, a), (x1, y1, a), (x1, y1, b), (x1, y0, b)])
    if bottom:
        _quad(bm, [(x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)])
    if top:
        _quad(bm, [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])


def _ngon(bm, pts2, y):
    return bm.faces.new([bm.verts.new((x, y, z)) for x, z in pts2])


def _phone(bm):
    W, H = 0.92, 1.9
    _ngon(bm, c36.rounded_rect_points(W, H, 0.15, 5), -0.05)
    _ngon(bm, c36.rounded_rect_points(W, H, 0.15, 5), 0.05)
    _ngon(bm, c36.rounded_rect_points(W - 0.13, H - 0.13, 0.09, 4), -0.052)
    _ngon(bm, [(x, z + H / 2 - 0.16) for x, z in c36.rounded_rect_points(0.26, 0.07, 0.035, 4)], -0.054)
    _ngon(bm, [(x, z - H / 2 + 0.13) for x, z in c36.rounded_rect_points(0.3, 0.028, 0.014, 2)], -0.054)
    for sx in (-1, 1):  # short side connectors so it reads as a slab
        for z in (-0.5, 0.5):
            _quad(bm, [(sx * W / 2, -0.05, z - 0.12), (sx * W / 2, 0.05, z - 0.12), (sx * W / 2, 0.05, z + 0.12), (sx * W / 2, -0.05, z + 0.12)])


def _arch(bm, wo=0.78, wi=0.52, zb=-1.0, zs=0.22, depth=0.5, seg=10):
    def path(w):
        pts = [(-w, zb)]
        pts += [(-w * math.cos(math.pi * i / seg), zs + w * math.sin(math.pi * i / seg)) for i in range(seg + 1)]
        return pts + [(w, zb)]
    _strip(bm, path(wo), path(wi), -depth / 2, depth / 2)


def _stairs(bm, n=6, run=0.29, rise=0.25, width=1.0):
    x0, z0 = -n * run / 2, -n * rise / 2
    prof = [(x0, z0)]
    for i in range(n):
        prof.append((x0 + i * run, z0 + (i + 1) * rise))
        prof.append((x0 + (i + 1) * run, z0 + (i + 1) * rise))
    prof.append((x0 + n * run, z0))
    f = [bm.verts.new((x, -width / 2, z)) for x, z in prof]
    b = [bm.verts.new((x, width / 2, z)) for x, z in prof]
    bm.faces.new(f)
    bm.faces.new(list(reversed(b)))
    for i in range(len(prof)):
        j = (i + 1) % len(prof)
        bm.faces.new((f[i], b[i], b[j], f[j]))


def _ring(bm, r=1.0, depth=0.34, seg=28):
    f = [bm.verts.new((r * math.cos(2 * math.pi * i / seg), -depth / 2, r * math.sin(2 * math.pi * i / seg))) for i in range(seg)]
    b = [bm.verts.new((v.co.x, depth / 2, v.co.z)) for v in f]
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((f[i], f[j], b[j], b[i]))


def _shape(shape, change):
    bm = bmesh.new()
    if shape == "torus":
        _torus(bm)
    elif shape == "cube":
        bmesh.ops.create_cube(bm, size=1.3)
    elif shape == "cylinder":
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=0.72, radius2=0.72, depth=1.6)
    elif shape == "cone":
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=0.9, radius2=0.0, depth=1.7)
    elif shape == "monkey":
        bmesh.ops.create_monkey(bm)
    elif shape == "gear":
        _gear(bm)
    elif shape == "grid":
        bmesh.ops.create_grid(bm, x_segments=9, y_segments=9, size=1.05)
    elif shape == "phone":
        _phone(bm)
    elif shape == "arch":
        _arch(bm)
    elif shape == "stairs":
        _stairs(bm)
    elif shape == "ring":
        _ring(bm)
    else:
        bmesh.ops.create_icosphere(bm, subdivisions=1 if change in ("subdivide", "explode") else 2, radius=1.0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _morph_target(shape, co):
    v = Vector(co)
    if shape == "grid":
        return Vector((v.x, v.y, 0.32 * math.sin(v.x * 3.2) * math.cos(v.y * 3.2)))
    if shape == "icosphere":
        m = max(abs(v.x), abs(v.y), abs(v.z)) or 1.0
        return v / m * 0.74
    if shape == "cube":
        return v.normalized() * 0.98
    if shape == "torus":
        a = v.z * 1.6  # twist
        return Vector((v.x * math.cos(a) - v.y * math.sin(a), v.x * math.sin(a) + v.y * math.cos(a), v.z * 1.9))
    if v.length < 1e-5:
        return v
    return v.lerp(v.normalized() * 0.95, 0.9)


# ------------------------------------------------------------------------------------------- build
def build(scene, props, ctx):
    pal = c36.palette(props, bg="#000000", fg="#ffffff", accent="#ffffff")
    shape = str(props.get("shape", "icosphere")).lower()
    change = str(props.get("change", "auto")).lower()
    placement = str(props.get("placement", "center")).lower()
    size = float(props.get("size", 0.62))
    stroke = float(props.get("stroke", 1.0))
    glow = bool(props.get("glow", True))
    D = ctx.duration
    rng = ctx.rng
    upright = shape in UPRIGHT
    openable = shape in OPENABLE
    if change == "auto":
        change = "open" if openable else ("rotate" if upright else "explode")
    if change == "open" and not openable:
        change = "rotate"
    if openable and change not in ("open", "rotate"):
        change = "open"

    ctx.prefer("BLENDER_WORKBENCH")
    ctx.workbench_flat = True
    ctx.view = "standard"

    dist = 14.0
    cam = c36.add_camera(scene, ctx, location=(0, -dist, 0), target=(0, 0, 0), lens=85)
    vw, vh = c36.view_size(cam, ctx, dist)
    cz = {"upper": 0.2, "lower": -0.2}.get(placement, 0.03) * vh
    w, h = DIMS.get(shape, (2.0, 2.0))
    k = min(size * vw / w, 0.46 * vh / h)          # object units -> world units
    if change == "explode":
        k *= 0.74                                   # leave room for the pieces
    thick = vw * 0.0030 * stroke
    c36.animate_camera(cam, [(0, (0, -dist, 0), (0, 0, 0)), (D, (0, -dist * 0.95, 0), (0, 0, 0))], ease="linear")
    c36.world(scene, ctx, bg=pal["bg"], env=None)

    line_mat = c36.emission_material("Line", c36.scale_rgb(pal["fg"], 0.78 if glow else 1.0), 1.0)
    dot_mat = c36.emission_material("Dot", pal["accent"], 1.0)

    def wire(bm, name, parent):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        o = c36.mesh_object(scene, name, bm=bm, mat=line_mat, parent=parent)
        add_wire(o)
        return o

    def add_wire(o):
        wf = o.modifiers.new("Wire", "WIREFRAME")
        wf.thickness = thick / k
        wf.use_replace = True
        wf.use_boundary = True
        wf.use_even_offset = False
        wf.offset = 0.0

    def dot(parent, location, r=2.8):
        if not glow:
            return None
        dbm = bmesh.new()
        bmesh.ops.create_icosphere(dbm, subdivisions=2, radius=thick * r / k)
        o = c36.mesh_object(scene, "Dot", bm=dbm, mat=dot_mat, parent=parent)
        o.location = location
        return o

    pivot = c36.empty(scene, "Pivot", (0, 0, cz))
    pivot.scale = (k,) * 3
    t_a, t_b = D * 0.18, D * 0.9

    # ---------------------------------------------------------------- hinged things: door, box, crate
    if openable:
        pivot.rotation_euler = (math.radians(9 if shape == "door" else 24), 0, 0)
        body = c36.empty(scene, "Body", parent=pivot)
        if shape == "door":   # seen from the hinge side so the leaf swings out towards the viewer, face visible
            yaw0, yaw1 = (36, 26) if change == "open" else (52, -12)
            body.location = (-0.06 if change == "open" else 0.0, 0, 0)
        else:
            yaw0, yaw1 = (-34, -24) if change == "open" else (-52, 12)
        c36.animate(body, "rotation_euler", [(0, (0, 0, math.radians(yaw0))), (D, (0, 0, math.radians(yaw1)))],
                    ease="in_out_sine" if change == "open" else "in_out_quart")
        go = change == "open"
        if shape == "door":
            wi, wo, zb, zt, t, d = 0.45, 0.54, -1.0, 0.93, 0.09, 0.14
            bm = bmesh.new()
            _strip(bm, [(-wo, zb), (-wo, zt + t), (wo, zt + t), (wo, zb)], [(-wi, zb), (-wi, zt), (wi, zt), (wi, zb)], -d / 2, d / 2)
            wire(bm, "Frame", body)
            lw, lh = 2 * wi - 0.02, zt - zb - 0.02
            bm = bmesh.new()
            _box(bm, 0.0, lw, -0.025, 0.025, 0.0, lh)
            for z0, z1 in ((0.12, lh * 0.44), (lh * 0.52, lh - 0.12)):
                _quad(bm, [(0.12, -0.027, z0), (lw - 0.12, -0.027, z0), (lw - 0.12, -0.027, z1), (0.12, -0.027, z1)])
            leaf = wire(bm, "Leaf", body)
            leaf.location = (-wi + 0.01, -d / 2 + 0.025, zb + 0.01)
            dot(leaf, (lw - 0.1, -0.06, lh * 0.48), r=3.0)
            if go:
                c36.animate(leaf, "rotation_euler", [(t_a, (0, 0, 0)), (t_b, (0, 0, math.radians(-76)))], ease="swift")
                # light spilling across the floor as the door opens
                bm = bmesh.new()
                _quad(bm, [(-wi, -d / 2, zb), (wi, -d / 2, zb), (wi + 0.1, -d / 2 - 0.72, zb), (-wi - 0.06, -d / 2 - 0.72, zb)])
                spill = wire(bm, "Spill", body)
                spill.shape_key_add(name="Basis")
                sk = spill.shape_key_add(name="Closed")
                sk.data[2].co = sk.data[1].co
                sk.data[3].co = sk.data[0].co
                c36.animate(sk, "value", [(t_a + (t_b - t_a) * 0.2, 1.0), (t_b, 0.0)], ease="out_cubic")
        else:
            bw, bd, bh = 1.3, 1.0, 0.85
            planks = 3 if shape == "crate" else 1
            bm = bmesh.new()
            _box(bm, -bw / 2, bw / 2, -bd / 2, bd / 2, -bh, 0.0, top=False, planks=planks)
            wire(bm, "Box", body)
            bm = bmesh.new()
            e = 0.035
            for i in range(planks):
                xa, xb = -bw / 2 - e + (bw + 2 * e) * i / planks, -bw / 2 - e + (bw + 2 * e) * (i + 1) / planks
                _quad(bm, [(xa, -bd - e, 0), (xb, -bd - e, 0), (xb, 0, 0), (xa, 0, 0)])
            _quad(bm, [(-bw / 2 - e, -bd - e, 0), (bw / 2 + e, -bd - e, 0), (bw / 2 + e, -bd - e, -0.1), (-bw / 2 - e, -bd - e, -0.1)])
            lid = wire(bm, "Lid", body)
            lid.location = (0, bd / 2, 0.012)
            core = dot(body, (0, 0, -bh * 0.5), r=5.0)
            if go:
                c36.animate(lid, "rotation_euler", [(t_a, (0, 0, 0)), (t_b, (math.radians(-112), 0, 0))], ease="swift")
                if core:
                    ta2 = t_a + (t_b - t_a) * 0.3
                    c36.animate(core, "location", [(ta2, (0, 0, -bh * 0.5)), (D * 0.98, (0, 0, 0.62))], ease="out_back_soft")
                    c36.animate(core, "scale", [(ta2, (0.3,) * 3), (D * 0.98, (1, 1, 1))], ease="out_cubic")
        if glow:
            c36.bloom(scene, threshold=0.86, strength=0.9, size=0.42)
        return

    # ---------------------------------------------------------------- single-mesh shapes
    if upright:
        pivot.rotation_euler = (math.radians(10), 0, 0)
    else:
        pivot.rotation_euler = (math.radians(66 if shape in ("torus", "gear", "grid") else 16), math.radians(-12), 0)

    bm = _shape(shape, change)
    if change == "explode":
        bmesh.ops.split_edges(bm, edges=bm.edges[:])
    obj = c36.mesh_object(scene, "Wire", bm=bm, mat=line_mat, parent=pivot)
    me = obj.data
    n_verts = len(me.vertices)

    # glowing focal points: vertex dots on simple solids, one purposeful dot on the recognisable shapes
    inst = None
    if glow and not upright and change != "explode" and n_verts <= 64:
        inst = bpy.data.objects.new("Dots", me)
        c36.link(scene, inst, pivot)
        inst.instance_type = "VERTS"
        inst.show_instancer_for_render = False
        inst.show_instancer_for_viewport = False
        dbm = bmesh.new()
        bmesh.ops.create_icosphere(dbm, subdivisions=2, radius=thick * 2.6 / k)
        c36.mesh_object(scene, "Dot", bm=dbm, mat=dot_mat, parent=inst)
    if glow and change == "explode":
        core = dot(pivot, (0, 0, 0), r=5.0)
        c36.animate(core, "scale", [(D * 0.2, (0.001,) * 3), (D * 0.75, (1, 1, 1))], ease="out_back")
    elif upright and change in ("rotate",):
        spot = {"phone": (0.0, -0.06, 0.79), "stairs": (0.72, 0.0, 1.02), "ring": (0.0, 0.0, 0.0), "arch": (0.0, 0.0, -0.45)}.get(shape)
        if spot:
            dot(obj, spot, r=4.0 if shape in ("ring", "arch", "stairs") else 2.4)

    targets = [obj] + ([inst] if inst else [])

    if change in ("explode", "morph"):
        obj.shape_key_add(name="Basis")
        sk = obj.shape_key_add(name="Change")
        if change == "explode":
            for poly in me.polygons:
                n, c = poly.normal.copy(), poly.center.copy()
                if c.length > 1e-4 and n.dot(c) < 0:
                    n = -n
                push = 0.42 + 0.22 * rng.random()
                for vi in poly.vertices:
                    co = me.vertices[vi].co
                    sk.data[vi].co = c + (co - c) * 0.82 + n * push
            c36.animate(sk, "value", [(t_a, 0.0), (t_b, 1.0)], ease="out_expo")
        else:
            for i, v in enumerate(me.vertices):
                sk.data[i].co = _morph_target(shape, v.co)
            c36.animate(sk, "value", [(t_a, 0.0), (t_b, 1.0)], ease="in_out_cubic")
    elif change == "subdivide":
        levels = 3 if n_verts <= 12 else 2
        for o in targets:
            if o is obj:
                sub = o.modifiers.new("Sub", "SUBSURF")
                sub.subdivision_type = "SIMPLE"
                steps = [(0.0, 0)] + [(t_a + (t_b - t_a) * (i / levels), i + 1) for i in range(levels)]
                for t, lv in steps:
                    for p in ("levels", "render_levels"):
                        if t > 0:
                            setattr(sub, p, lv - 1)
                            sub.keyframe_insert(p, frame=ctx.frame(t) - 1)
                        setattr(sub, p, lv)
                        sub.keyframe_insert(p, frame=ctx.frame(t))
            cast = o.modifiers.new("Cast", "CAST")
            cast.cast_type = "SPHERE"
            cast.use_radius_as_size = False
            cast.radius = 0.0
            cast.size = 1.0
            c36.animate(cast, "factor", [(t_a, 0.0), (t_b, 1.0)], ease="in_out_cubic")

    add_wire(obj)

    # motion: slow drift for everything; 'rotate' is one decisive eased turn
    if upright:
        if change == "rotate":
            turn, eases = [(0.0, math.radians(-54)), (D, math.radians(16))], ["in_out_quart"]
        else:
            turn, eases = [(0.0, math.radians(-34)), (D, math.radians(-20))], ["in_out_sine"]
    else:
        a0 = math.radians(rng.uniform(0, 40))
        if change == "rotate":
            turn = [(0.0, a0), (D * 0.12, a0 + math.radians(4)), (D * 0.88, a0 + math.radians(176)), (D, a0 + math.radians(180))]
            eases = ["linear", "in_out_quart", "linear"]
        else:
            turn, eases = [(0.0, a0), (D, a0 + math.radians(min(120, 26 * D)))], ["in_out_sine"]
    for o in targets:
        c36.animate(o, "rotation_euler", [(t, (0, 0, a)) for t, a in turn], ease=eases)

    if glow:
        c36.bloom(scene, threshold=0.86, strength=0.9, size=0.42)
