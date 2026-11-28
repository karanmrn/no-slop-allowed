// Trace — the structured record of how a film was made (traces.json).
// Every reasoning call becomes a step (model + prompt + output); every tool the crew touches
// (Blender, the motion stage, FFmpeg, fal, yt-dlp, the browser) is a tool_call on the step it ran in.
// AsyncLocalStorage carries the active trace/step through the pipeline so engines need no plumbing.
import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { ROOT } from './util.js';

const als = new AsyncLocalStorage();
const clip = (v, n = 6000) => (typeof v === 'string' && v.length > n ? v.slice(0, n) + `… [+${v.length - n} chars]` : v);
/** Make values JSON-safe and readable: relative paths, long strings clipped, no binary. */
function tidy(v, depth = 0) {
  if (v == null) return v ?? null;
  if (typeof v === 'string') return clip(path.isAbsolute(v) && (v.startsWith(ROOT + path.sep) || v.startsWith(process.cwd() + path.sep)) ? path.relative(process.cwd(), v) : v, 4000);
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (depth > 5) return '[…]';
  if (Array.isArray(v)) return v.slice(0, 60).map((x) => tidy(x, depth + 1));
  if (typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) { if (typeof x === 'function') continue; o[k] = tidy(x, depth + 1); } return o; }
  return String(v);
}

export class Trace {
  constructor({ brief = null, briefText = null } = {}) {
    this.brief = brief; this.briefText = briefText; this.started_at = new Date().toISOString(); this.finished_at = null;
    this.output_video = null; this.steps = []; this.n = 0; this.meta = {};
  }
  /** Open a step. Returns the step object; call close(step, outputs). */
  open(name, { model = null, inputs = {}, prompt = null } = {}) {
    const step = { id: `step-${++this.n}`, name, model, inputs: tidy(inputs), prompt: tidy(prompt), tool_calls: [], outputs: {}, duration_ms: null, started_at: new Date().toISOString(), _t0: Date.now() };
    this.steps.push(step);
    return step;
  }
  close(step, outputs = {}, error = null) {
    step.outputs = tidy(outputs); step.duration_ms = Date.now() - step._t0; if (error) step.error = String(error.message || error).slice(0, 600);
  }
  toJSON() {
    return { brief: this.brief, output_video: this.output_video, started_at: this.started_at, finished_at: this.finished_at, ...this.meta,
      steps: this.steps.map(({ _t0, ...s }) => ({ ...s, duration_ms: s.duration_ms ?? Date.now() - _t0 })) };
  }
}

export const currentTrace = () => als.getStore()?.trace || null;
export const currentStep = () => als.getStore()?.step || null;
export function withTrace(trace, fn) { return als.run({ trace, step: null }, fn); }

/** Run fn inside a named step; tool calls made within attach to it. */
export async function step(name, opts, fn) {
  const trace = currentTrace();
  if (!trace) return fn(null);
  const s = trace.open(name, opts);
  try { const out = await als.run({ trace, step: s }, () => fn(s)); trace.close(s, out && typeof out === 'object' && out.__trace ? out.__trace : summarise(out)); return out; }
  catch (e) { trace.close(s, {}, e); throw e; }
}
function summarise(out) {
  if (out == null) return {};
  if (typeof out !== 'object') return { value: out };
  if (Array.isArray(out)) return { count: out.length };
  const o = {}; for (const [k, v] of Object.entries(out)) { if (['string', 'number', 'boolean'].includes(typeof v)) o[k] = v; } return o;
}

/** Record a tool call on the active step (or as its own step if none is open). */
export function tool(name, args, result, durationMs) {
  const trace = currentTrace(); if (!trace) return;
  const call = { tool: name, arguments: tidy(args), result: tidy(result), ...(durationMs != null ? { duration_ms: Math.round(durationMs) } : {}) };
  const s = currentStep();
  if (s) s.tool_calls.push(call);
  else { const st = trace.open(name, { inputs: args }); st.tool_calls.push(call); trace.close(st, result); if (durationMs != null) st.duration_ms = Math.round(durationMs); }
}

/** Time an async tool and record it. */
export async function timed(name, args, fn, pick = (r) => r) {
  const t0 = Date.now();
  try { const r = await fn(); tool(name, args, pick(r), Date.now() - t0); return r; }
  catch (e) { tool(name, args, { error: String(e.message || e).slice(0, 400) }, Date.now() - t0); throw e; }
}

/** Record a reasoning call as its own step (model + prompt + response). */
export function llmStep({ label, model, system, user, images, text, ms, usage }) {
  const trace = currentTrace(); if (!trace) return;
  const parent = currentStep();
  const s = trace.open(label || 'llm', { model, inputs: { images: images || 0, ...(parent ? { within: parent.name } : {}) }, prompt: { system: clip(system || '', 5000), user: clip(typeof user === 'string' ? user : JSON.stringify(user), 9000) } });
  trace.close(s, { text: clip(text || '', 9000), usage: usage || null });
  s.duration_ms = ms;
}
