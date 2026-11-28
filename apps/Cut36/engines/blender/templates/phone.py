"""phone — procedural smartphone floating in a dark studio; slow turn + push-in, soft shadow, coloured rim light."""
import math
import bpy
import bmesh
import c36


def _floor(scene, z, radius, color, bg):
    """Opaque disc whose albedo fades to black at its edge while it emits exactly the background colour,
    so it melts into the backdrop without (slow) alpha blending. Catches the contact shadow."""
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, cap_tris=True, segments=48, radius=radius)
    m = c36.material("Floor", color, roughness=1.0, specular=0.0)  # diffuse only: no grazing glare from the rim lights
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    ln = nt.nodes.new("ShaderNodeVectorMath"); ln.operation = "LENGTH"
    mr = nt.nodes.new("ShaderNodeMapRange")
    try:
        mr.interpolation_type = "SMOOTHSTEP"
    except Exception:
        pass
    mr.inputs["From Min"].default_value = radius * 0.25
    mr.inputs["From Max"].default_value = radius * 0.95
    mr.inputs["To Min"].default_value = 1.0
    mr.inputs["To Max"].default_value = 0.0
    mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"
    mx.inputs["A"].default_value = (0.0, 0.0, 0.0, 1.0)
    mx.inputs["B"].default_value = c36.rgb(color)
    nt.links.new(tc.outputs["Object"], ln.inputs[0])
    nt.links.new(ln.outputs["Value"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], mx.inputs["Factor"])
    nt.links.new(mx.outputs["Result"], b.inputs["Base Color"])
    b.inputs["Emission Color"].default_value = c36.rgb(bg)
    b.inputs["Emission Strength"].default_value = 1.0
    o = c36.mesh_object(scene, "Floor", bm=bm, mat=m)
    o.location = (0, 0, z)
    try:
        o.visible_shadow = False
    except Exception:
        pass
    return o


def build(scene, props, ctx):
    pal = c36.palette(props, bg="#07080b", fg="#f2f2f2", accent="#4f7cff")
    body_col = props.get("bodyColor", "#1b1c20")
    turn = float(props.get("turn", 34))
    D = ctx.duration
    ctx.view = "standard"
    if not ctx.final:
        ctx.samples = 6  # blended floor + shadowed top light are the expensive bits on an iGPU

    W, H, T, R = 0.74, 1.56, 0.082, 0.118
    # ---- camera: phone ends at ~60% of frame height -------------------------------------
    lens = 62
    size = max(0.4, min(0.84, float(props.get("size", 0.74))))
    d_end = H / (size * 36.0 / lens)
    d_start = d_end * 1.16
    cam = c36.add_camera(scene, ctx, location=(0, -d_start, 0.25), target=(0, 0, 0), lens=lens)
    c36.animate_camera(cam, [
        (0.0, (0.25, -d_start, 0.42), (0, 0, -0.02)),
        (D, (-0.05, -d_end, 0.16), (0, 0, 0.0)),
    ], ease="out_cubic")

    c36.world(scene, ctx, bg=pal["bg"], glow=c36.mix(pal["bg"], pal["accent"], 0.022), glow_center=(0.5, 0.66),
              glow_radius=0.36, env="studio", env_strength=0.4, env_rotation=math.radians(200))

    # ---- phone ---------------------------------------------------------------------------
    floatr = c36.empty(scene, "Float")
    rig = c36.empty(scene, "PhoneRig", parent=floatr)
    frame_mat = c36.material("Frame", body_col, metallic=0.92, roughness=0.3)
    glass_mat = c36.material("Glass", "#020203", metallic=0.0, roughness=0.4, specular=0.12)  # bezel: stays black from every angle
    black = c36.material("Black", "#000000", roughness=0.5, specular=0.05)
    pair = (c36.mix(pal["accent"], "#ffffff", 0.45), pal["accent"], c36.mix(pal["accent"], "#0a0318", 0.9))
    sw, sh = W - 0.05, H - 0.05
    screen_mat = c36.image_material("Screen", props.get("screenImage"), plane_aspect=sw / sh, emission=1.0,
                                    roughness=0.22, placeholder=pair, angle=0.9, coat=0.1)

    c36.rounded_box(scene, "Body", W, H, T, R, mat=frame_mat, seg=12, bevel=0.014, bevel_seg=3, parent=rig)
    yf = -T / 2
    c36.rounded_plane(scene, "FrontGlass", W - 0.016, H - 0.016, R - 0.008, mat=glass_mat, seg=12, y=yf - 0.0012, parent=rig)
    c36.rounded_plane(scene, "Screen", sw, sh, R - 0.025, mat=screen_mat, seg=12, y=yf - 0.0022, parent=rig)
    isl = c36.rounded_plane(scene, "Island", 0.2, 0.054, 0.027, mat=black, seg=8, y=yf - 0.0032, parent=rig)
    isl.location = (0, 0, H / 2 - 0.085)
    back = c36.rounded_plane(scene, "BackGlass", W - 0.016, H - 0.016, R - 0.008, seg=12, y=0.0, parent=rig,
                             mat=c36.material("Back", body_col, metallic=0.4, roughness=0.38, coat=0.5))
    back.rotation_euler = (0, 0, math.pi)
    back.location = (0, T / 2 + 0.0012, 0)
    for x, z, h in ((W / 2 + 0.004, 0.22, 0.2), (-W / 2 - 0.004, 0.32, 0.12), (-W / 2 - 0.004, 0.15, 0.12)):
        btn = c36.rounded_box(scene, "Btn", 0.014, h, 0.03, 0.006, mat=frame_mat, seg=3, parent=rig)
        btn.location = (x, 0, z)
    bump = c36.rounded_box(scene, "CamBump", 0.3, 0.3, 0.03, 0.08, mat=frame_mat, seg=8, bevel=0.006, parent=rig)
    bump.location = (0.17, T / 2 + 0.012, H / 2 - 0.22)

    # ---- motion: settle from a 3/4 view toward camera, gentle float ---------------------
    y0, y1 = math.radians(-turn * 0.8), math.radians(turn * 0.2)
    c36.animate(rig, "rotation_euler", [
        (0.0, (math.radians(9), math.radians(-5), y0)),
        (D, (math.radians(2.5), math.radians(1.5), y1)),
    ], ease="out_cubic")
    c36.animate_fn(floatr, "location", lambda t: (0, 0, 0.028 * math.sin(2 * math.pi * t / 3.2)))

    # ---- light: big soft key, accent rim from behind, pool of light on the floor ---------
    key = c36.area_light(scene, "Key", (-2.6, -3.4, 2.6), (0, 0, 0.1), 420, 3.2, "#fff3e4", shadow=False)
    key.data.specular_factor = 0.12  # keep the softbox off the screen glass
    c36.area_light(scene, "Rim", (2.4, 2.6, 1.6), (0, 0, 0.1), 1700, 1.6, pal["accent"], shadow=False)
    c36.area_light(scene, "RimL", (-2.6, 2.2, 0.2), (0, 0, 0.0), 800, 1.4, c36.mix(pal["accent"], "#ffffff", 0.45), shadow=False)
    top = c36.area_light(scene, "Top", (0.2, 0.1, 3.4), (0, 0, -1.0), 150, 1.6, c36.mix(pal["accent"], "#ffffff", 0.7))
    top.data.specular_factor = 0.0
    _floor(scene, -H / 2 - 0.16, 2.4, c36.mix(pal["bg"], "#30333d", 0.38), pal["bg"])
