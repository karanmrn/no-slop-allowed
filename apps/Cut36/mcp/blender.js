#!/usr/bin/env node
// cut36-blender — stdio MCP server exposing the Cut36 Blender render engine.
//   node mcp/blender.js
// Tools: blender_info, blender_list_templates, blender_render_template, blender_render_still, blender_run_script
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { renderBlender, renderBlenderStill, blenderInfo, BLENDER_TEMPLATES } from '../engines/blender/index.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = process.env.CUT36_OUT_DIR
  ? path.resolve(process.env.CUT36_OUT_DIR)
  : path.join(REPO, '.tools', 'tmp', 'blender', 'out');

const server = new McpServer({ name: 'cut36-blender', version: '0.1.0' });

const json = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });
const fail = (e) => ({
  isError: true,
  content: [{ type: 'text', text: JSON.stringify({ ok: false, error: e?.message || String(e), phase: e?.phase, stderrTail: e?.stderrTail || '' }, null, 2) }],
});
const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const outPath = (out, base, ext) => path.resolve(out || path.join(OUT_DIR, `${base}-${stamp()}-${Math.random().toString(36).slice(2, 6)}.${ext}`));

function progressFor(extra) {
  const token = extra?._meta?.progressToken;
  if (token === undefined || !extra?.sendNotification) return undefined;
  let last = 0;
  return (fraction, note) => {
    const now = Date.now();
    if (fraction < 1 && now - last < 400) return;
    last = now;
    extra.sendNotification({ method: 'notifications/progress', params: { progressToken: token, progress: fraction, total: 1, message: note } }).catch(() => {});
  };
}

const frameShape = {
  width: z.number().int().min(64).max(4096).optional().describe('pixels, default 720'),
  height: z.number().int().min(64).max(4096).optional().describe('pixels, default 1280 (9:16)'),
  fps: z.number().min(1).max(120).optional().describe('default 30'),
  duration: z.number().min(0.04).max(60).optional().describe('seconds, default 2.0'),
  quality: z.enum(['draft', 'final']).optional().describe("'draft' ≈ 1 s/frame at 720x1280 on an iGPU; 'final' is several times slower"),
  engine: z.enum(['BLENDER_EEVEE', 'BLENDER_WORKBENCH', 'CYCLES']).optional().describe('force a render engine (default: template preference with automatic fallback)'),
};
const ctxFrom = (a, extra) => ({
  width: a.width, height: a.height, fps: a.fps, duration: a.duration, quality: a.quality, engine: a.engine,
  alpha: a.alpha, signal: extra?.signal, onProgress: progressFor(extra),
});

const SCRIPT_HELP = `Python source that defines build(scene, props, ctx). Blender 5.x bpy API. The scene starts empty.
Conventions: Z up, camera on -Y looking +Y, time in seconds (frame 1 = t0). Helpers: \`import c36\` —
c36.palette(props, bg=, fg=, accent=), c36.add_camera(scene, ctx, location, target, lens, dof=None),
c36.view_size(cam, ctx, distance), c36.fit_distance(cam, ctx, width, height), c36.fit_scale(...),
c36.animate(target, 'location'|'rotation_euler'|'scale'|..., [(t, value), ...], ease='out_back'),
c36.animate_fn(target, path, lambda t: value), c36.animate_camera(cam, [(t, location, target), ...], ease),
c36.world(scene, ctx, bg=, glow=, env='studio'|'horizon'|None), c36.rig_studio(scene, ctx, pal),
c36.area_light(scene, name, location, target, energy, size, color), c36.material(name, color, metallic, roughness, emission, emission_strength, transmission),
c36.emission_material(name, color, strength), c36.preset_material('chrome'|'gold'|'matte'|'neon'|'glass', pal),
c36.image_material(name, path, plane_aspect), c36.text_object(scene, body, font='black', extrude, bevel, mat) + c36.stand_up(obj),
c36.rounded_box / c36.rounded_plane / c36.mesh_object, c36.bloom(scene, threshold, strength), ctx.prefer('BLENDER_WORKBENCH').
Eases: linear, in/out/in_out + sine|quad|cubic|quart|quint|expo|circ|back|bounce, out_elastic, snappy, swift, smooth, or a (x1,y1,x2,y2) bezier.
ctx has width, height, fps, duration, frames, aspect, quality, final, rng (seeded random). build() must create a camera.`;

server.registerTool('blender_info', {
  description: 'Report whether Blender is available, its version/path, the render engines and output defaults.',
  inputSchema: {},
}, async () => {
  try { return json({ ...(await blenderInfo()), outDir: OUT_DIR, templates: BLENDER_TEMPLATES.map((t) => t.id) }); } catch (e) { return fail(e); }
});

server.registerTool('blender_list_templates', {
  description: 'List the 3D shot templates (id, what they are best for, and their props with defaults). Call this before blender_render_template.',
  inputSchema: {},
}, async () => json({ templates: BLENDER_TEMPLATES }));

server.registerTool('blender_render_template', {
  description: 'Render a 3D shot from a template to an H.264 mp4 (no audio). Returns the file path and render stats. Use blender_render_still first to check the look cheaply.',
  inputSchema: {
    template: z.string().describe(`template id: ${BLENDER_TEMPLATES.map((t) => t.id).join(' | ')}`),
    props: z.record(z.any()).optional().describe('template props (see blender_list_templates); all optional. Common: palette {bg,fg,accent} hex, seed'),
    ...frameShape,
    alpha: z.boolean().optional().describe('transparent background: also returns framesDir with RGBA PNGs (mp4 is a preview over black)'),
    out: z.string().optional().describe('absolute output .mp4 path (default: a new file in the server out dir)'),
  },
}, async (a, extra) => {
  try {
    const r = await renderBlender({ template: a.template, props: a.props || {} }, { ...ctxFrom(a, extra), outFile: outPath(a.out, a.template, 'mp4') });
    return json({ ok: true, ...r });
  } catch (e) { return fail(e); }
});

server.registerTool('blender_render_still', {
  description: 'Render ONE frame of a template or custom script to PNG (fast look check: framing, lighting, colour). `time` is in seconds within the shot.',
  inputSchema: {
    template: z.string().optional().describe('template id (omit when passing script)'),
    script: z.string().optional().describe('custom python defining build(scene, props, ctx) instead of a template'),
    props: z.record(z.any()).optional(),
    time: z.number().min(0).optional().describe('seconds into the shot (default: 75% of duration)'),
    ...frameShape,
    alpha: z.boolean().optional(),
    out: z.string().optional().describe('absolute output .png path'),
  },
}, async (a, extra) => {
  try {
    if (!a.template && !a.script) throw new Error('pass template or script');
    const spec = a.script ? { script: a.script, props: a.props || {} } : { template: a.template, props: a.props || {} };
    const r = await renderBlenderStill(spec, { ...ctxFrom(a, extra), time: a.time, outFile: outPath(a.out, a.template || 'script', 'png') });
    return json({ ok: true, ...r });
  } catch (e) { return fail(e); }
});

server.registerTool('blender_run_script', {
  description: `Render a custom Blender (bpy) shot to mp4. On failure the result has isError and stderrTail (python traceback) so the script can be fixed and retried.\n${SCRIPT_HELP}`,
  inputSchema: {
    script: z.string().describe('python source defining build(scene, props, ctx)'),
    props: z.record(z.any()).optional().describe('passed to build() as props'),
    ...frameShape,
    alpha: z.boolean().optional(),
    out: z.string().optional().describe('absolute output .mp4 path'),
  },
}, async (a, extra) => {
  try {
    const r = await renderBlender({ script: a.script, props: a.props || {} }, { ...ctxFrom(a, extra), outFile: outPath(a.out, 'script', 'mp4') });
    return json({ ok: true, ...r });
  } catch (e) { return fail(e); }
});

await server.connect(new StdioServerTransport());
