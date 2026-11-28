"""abstract — slow, seamlessly looping soft form with two-tone light; a plate to sit behind 2D text."""
import math
import bpy
import bmesh
import c36

MOODS = {
    "ember": dict(bg="#070302", a="#ff4a12", b="#ffb066", core="#1c0705"),
    "ocean": dict(bg="#02050a", a="#12c2d6", b="#2a5cff", core="#051522"),
    "violet": dict(bg="#05030b", a="#8a3cff", b="#ff4fa3", core="#120830"),
    "mono": dict(bg="#040404", a="#e6e6e6", b="#7d8794", core="#101012"),
}


def build(scene, props, ctx):
    mood = dict(MOODS.get(str(props.get("mood", "ember")).lower(), MOODS["ember"]))
    user = props.get("palette") or {}
    if user.get("bg"): mood["bg"] = user["bg"]
    if user.get("accent"): mood["a"] = user["accent"]
    if user.get("fg"): mood["b"] = user["fg"]
    placement = str(props.get("placement", "lower")).lower()
    k = float(props.get("intensity", 1.0))
    D = ctx.duration
    rng = ctx.rng
    two_pi = 2 * math.pi

    dist = 9.0
    cam = c36.add_camera(scene, ctx, location=(0, -dist, 0), target=(0, 0, 0), lens=50)
    vw, vh = c36.view_size(cam, ctx, dist)
    cz = {"upper": 0.34, "center": 0.0}.get(placement, -0.34) * vh
    radius = vw * 0.62

    c36.world(scene, ctx, bg=mood["bg"], glow=c36.mix(mood["bg"], mood["a"], 0.035),
              glow_center=(0.5, 0.5 + cz / vh * 0.7), glow_radius=0.8, env=None,
              ambient=c36.mix(mood["bg"], mood["core"], 0.5))

    # ---- form: smooth sphere with one low-frequency displacement -------------------------
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6 if ctx.final else 5, radius=1.0)
    mat = c36.material("Form", mood["core"], metallic=0.0, roughness=0.58, specular=0.3)
    nt = mat.node_tree
    b = nt.nodes.get("Principled BSDF")
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.42
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.25, (0, 0, 0, 1)
    els[1].position, els[1].color = 1.0, c36.rgb(mood["a"])
    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 1.1
    blob = c36.mesh_object(scene, "Form", bm=bm, mat=mat, smooth=True)
    blob.location = (rng.uniform(-0.1, 0.1) * vw, 0.0, cz)
    blob.scale = (radius,) * 3

    # displacement sampled along a circle in noise space -> perfect loop
    mover = c36.empty(scene, "NoiseMover")
    r_loop = min(0.6, 0.13 * D) * k
    ph = rng.uniform(0, two_pi)
    off = (rng.uniform(-5, 5), rng.uniform(-5, 5), rng.uniform(-5, 5))
    c36.animate_fn(mover, "location", lambda t: (off[0] + r_loop * math.cos(two_pi * t / D + ph),
                                                 off[1] + r_loop * math.sin(two_pi * t / D + ph),
                                                 off[2] + 0.5 * r_loop * math.sin(two_pi * t / D * 2 + ph)))
    tex = bpy.data.textures.new("NoiseBig", "CLOUDS")
    tex.noise_scale = 1.9
    tex.noise_depth = 0
    dm = blob.modifiers.new("Disp", "DISPLACE")
    dm.texture = tex
    dm.texture_coords = "OBJECT"
    dm.texture_coords_object = mover
    dm.strength = 0.75 * k
    dm.mid_level = 0.5
    c36.animate_fn(blob, "rotation_euler", lambda t: (0.06 * math.sin(two_pi * t / D), 0.08 * math.sin(two_pi * t / D + 1.3), 0.0))

    # ---- two-tone light, no shadows (soft, cheap) ---------------------------------------
    e = radius ** 2 / 4
    c36.area_light(scene, "A", (-radius * 2.2, -radius * 1.4, cz + radius * 2.4), (0, 0, cz), 1300 * e, radius * 2.4, mood["a"], shadow=False)
    c36.area_light(scene, "B", (radius * 2.4, -radius * 2.0, cz - radius * 0.6), (0, 0, cz), 260 * e, radius * 3.0, mood["b"], shadow=False)
    c36.area_light(scene, "Back", (radius * 0.4, radius * 2.6, cz + radius * 1.6), (0, 0, cz), 2400 * e, radius * 1.4, mood["a"], shadow=False)

    c36.bloom(scene, threshold=1.0, strength=0.7, size=0.8)
