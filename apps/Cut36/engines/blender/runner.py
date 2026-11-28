"""Cut36 Blender runner.

    blender -b --factory-startup --python runner.py -- batch.json

batch.json: { "jobs": [job, ...] }  (or a single job object). All jobs share this one Blender
process, so the EEVEE shader warm-up is paid once. Each job:
  { index, template? | scriptFile?, props, width, height, fps, duration, frames, quality, alpha,
    framesDir, engines: [...], still?: {frame, file}, resultFile, errorFile }
stdout protocol:
  C36_JOB_START <index>
  C36_PROGRESS <done>/<total> <engine> <seconds>
  C36_JOB_DONE <index>            (resultFile written)
  C36_JOB_ERROR <index> <phase>   (errorFile holds the traceback; phase = build | render)
A failing job never stops the batch.
"""
import bpy
import sys
import os
import json
import time
import traceback

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "lib"))
import c36  # noqa: E402


def log(*a):
    print(*a, flush=True)


def load_build(job):
    if job.get("scriptFile"):
        path, label = job["scriptFile"], "<custom script>"
    else:
        path = job.get("templateFile") or os.path.join(HERE, "templates", job["template"] + ".py")
        label = path
    with open(path, "r", encoding="utf-8") as fh:
        src = fh.read()
    ns = {"__name__": "c36_build", "__file__": path, "c36": c36, "bpy": bpy}
    exec(compile(src, label, "exec"), ns)
    if not callable(ns.get("build")):
        raise RuntimeError("script must define build(scene, props, ctx)")
    return ns["build"]


def set_view(scene, ctx):
    vs = scene.view_settings
    want = "Standard" if ctx.view == "standard" else "AgX"
    for name in (want, "AgX", "Filmic", "Standard"):
        try:
            vs.view_transform = name
            break
        except Exception:
            continue
    looks = [ctx.look] if ctx.look else []
    if vs.view_transform == "AgX":
        looks += ["AgX - Medium High Contrast", "Medium High Contrast"]
    for lk in looks + ["None"]:
        try:
            vs.look = lk
            break
        except Exception:
            continue
    vs.exposure = ctx.exposure


def apply_engine(scene, ctx, engine):
    scene.render.engine = engine
    final = ctx.final
    if engine == "BLENDER_EEVEE":
        ee = scene.eevee
        ee.taa_render_samples = ctx.samples or (48 if final else 6)
        rt = ctx.raytracing if ctx.raytracing is not None else final
        for k, v in (("use_raytracing", bool(rt)), ("use_shadows", True)):
            try:
                setattr(ee, k, v)
            except Exception:
                pass
        if not final:
            for k, v in (("shadow_ray_count", 1), ("shadow_step_count", 3), ("volumetric_samples", 16),
                         ("use_bokeh_jittered", False)):
                try:
                    setattr(ee, k, v)
                except Exception:
                    pass
    elif engine == "BLENDER_WORKBENCH":
        sh = scene.display.shading
        flat = getattr(ctx, "workbench_flat", False)
        try:
            sh.light = "FLAT" if flat else "STUDIO"
            sh.color_type = "MATERIAL"
            sh.background_type = "WORLD"
            sh.show_shadows = False
            sh.show_cavity = not flat
            sh.show_specular_highlight = True
            sh.show_object_outline = False
        except Exception as e:
            log("workbench setup:", e)
        try:
            scene.display.render_aa = "16" if final else "8"
        except Exception:
            pass
    elif engine == "CYCLES":
        cy = scene.cycles
        cy.device = "CPU"
        cy.samples = ctx.samples or (64 if final else 10)
        cy.use_adaptive_sampling = True
        cy.use_denoising = True
        try:
            cy.denoiser = "OPENIMAGEDENOISE"
        except Exception:
            pass
        cy.max_bounces = 6 if final else 3
        try:
            scene.render.threads_mode = "FIXED"
            scene.render.threads = max(1, (os.cpu_count() or 4) - 2)
        except Exception:
            pass


def render_frames(scene, ctx, job, engine):
    frames_dir = job["framesDir"]
    os.makedirs(frames_dir, exist_ok=True)
    still = job.get("still")
    todo = [int(still["frame"])] if still else list(range(1, ctx.frames + 1))
    times = []
    for i, f in enumerate(todo):
        scene.frame_set(f)
        out = still["file"] if still else os.path.join(frames_dir, "f_%04d.png" % f)
        scene.render.filepath = out
        t = time.time()
        bpy.ops.render.render(write_still=True)
        dt = time.time() - t
        if not (os.path.exists(out) and os.path.getsize(out) > 0):
            raise RuntimeError("engine %s produced no image for frame %d" % (engine, f))
        times.append(dt)
        log("C36_PROGRESS %d/%d %s %.2fs" % (i + 1, len(todo), engine, dt))
    return times


def write_error(job, text):
    try:
        with open(job["errorFile"], "w", encoding="utf-8") as fh:
            fh.write(text)
    except Exception:
        pass


def run_job(job, first):
    idx = job.get("index", 0)
    log("C36_JOB_START %d" % idx)
    if not first:
        # full reset between jobs (data, compositor, render + view settings); GPU shaders stay warm
        bpy.ops.wm.read_factory_settings(use_empty=True)
    ctx = c36.Ctx(job)
    c36.CTX = ctx
    scene = bpy.context.scene
    props = job.get("props") or {}
    t0 = time.time()
    try:
        c36.reset_scene(scene, ctx)
        build = load_build(job)
        build(scene, props, ctx)
        if scene.camera is None:
            raise RuntimeError("build() did not create a camera (use c36.add_camera(scene, ctx, ...))")
        set_view(scene, ctx)
    except Exception:
        tb = traceback.format_exc()
        sys.stderr.write(tb)
        sys.stderr.flush()
        write_error(job, tb)
        log("C36_JOB_ERROR %d build" % idx)
        return
    build_s = time.time() - t0
    log("C36_BUILT %.2fs order=%s" % (build_s, ",".join(ctx.engine_order)))

    errors = []
    for engine in ctx.engine_order:
        try:
            apply_engine(scene, ctx, engine)
            ctx.engine = engine
            times = render_frames(scene, ctx, job, engine)
            rest = times[1:] or times
            result = {
                "engine": engine, "frames": len(times), "buildSeconds": round(build_s, 3),
                "firstFrameSeconds": round(times[0], 3),
                "secPerFrame": round(sum(rest) / len(rest), 3),
                "renderSeconds": round(sum(times), 3),
            }
            with open(job["resultFile"], "w", encoding="utf-8") as fh:
                json.dump(result, fh)
            log("C36_JOB_DONE %d %s" % (idx, json.dumps(result)))
            return
        except Exception as e:
            tb = traceback.format_exc()
            errors.append("[%s]\n%s" % (engine, tb))
            sys.stderr.write(tb)
            sys.stderr.flush()
            log("C36_ENGINE_FAILED %s: %s" % (engine, e))
    write_error(job, "\n".join(errors))
    log("C36_JOB_ERROR %d render" % idx)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    with open(argv[0], "r", encoding="utf-8") as fh:
        spec = json.load(fh)
    jobs = spec["jobs"] if isinstance(spec, dict) and "jobs" in spec else [spec]
    for n, job in enumerate(jobs):
        try:
            run_job(job, n == 0)
        except Exception:
            tb = traceback.format_exc()
            sys.stderr.write(tb)
            write_error(job, tb)
            log("C36_JOB_ERROR %d build" % job.get("index", n))
    log("C36_BATCH_END")
    sys.stdout.flush(); sys.stderr.flush()
    os._exit(0)


main()
