// The director's brain. All LLM calls go through fal's OpenAI-compatible router,
// so a single FAL_KEY powers both reasoning and generation.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import './util.js';
import { llmStep } from './trace.js';

const BASE = process.env.CUT36_LLM_URL || 'https://fal.run/openrouter/router/openai/v1/chat/completions';

export const MODELS = {
  director: process.env.CUT36_MODEL_DIRECTOR || 'anthropic/claude-sonnet-5.5', // treatments, shot maps, authored motion code
  fast: process.env.CUT36_MODEL_FAST || 'anthropic/claude-haiku-5.5',          // intake, forms, comment reading, rationale
  vision: process.env.CUT36_MODEL_VISION || 'anthropic/claude-sonnet-5.5',     // edit analyst + critic (frames)
};

export const llmStats = { calls: 0, ms: 0, inTok: 0, outTok: 0, rateLimited: 0, cli: 0 };

// ---- Reasoning backend 1: Claude Code on this machine (Fable in the director's and reviewer's chair).
// It keeps the fal key's two request slots free for generation. Set CUT36_LLM=fal to force the router.
const CLI = process.env.CUT36_CLAUDE_BIN || 'claude';
export const CLI_MODELS = { director: process.env.CUT36_CLI_DIRECTOR || 'claude-fable-5-2', vision: process.env.CUT36_CLI_VISION || 'claude-fable-5-2', fast: process.env.CUT36_CLI_FAST || 'claude-haiku-5-5' };
let cliOk = null;
export async function cliAvailable() {
  if (cliOk === null) cliOk = process.env.CUT36_LLM === 'fal' ? false : await new Promise((r) => { try { const p = spawn(CLI, ['--version'], { stdio: 'ignore' }); p.on('error', () => r(false)); p.on('close', (c) => r(c === 0)); } catch { r(false); } });
  return cliOk;
}
let cliActive = 0; const cliQueue = [];
const cliAcquire = () => (cliActive < 3 ? (cliActive++, Promise.resolve()) : new Promise((r) => cliQueue.push(r)));
const cliRelease = () => { const n = cliQueue.shift(); if (n) n(); else cliActive--; };
async function chatCli({ role, system, prompt, images, effort }) {
  const model = CLI_MODELS[role] || CLI_MODELS.director;
  const dirs = [...new Set(images.map((f) => path.dirname(path.resolve(f))))];
  const text = images.length ? `First read ${images.length > 1 ? 'these image files' : 'this image file'} with the Read tool, in this order:\n${images.map((f, i) => `${i + 1}. ${path.resolve(f)}`).join('\n')}\n\nThen do the following.\n\n${prompt}` : prompt;
  const args = ['-p', '--model', model, '--system-prompt', system || 'You are a precise assistant.', '--strict-mcp-config', '--no-session-persistence', '--setting-sources', '', '--output-format', 'json', ...(effort ? ['--effort', effort] : []),
    ...(images.length ? ['--tools', 'Read', '--allowedTools', 'Read', ...dirs.flatMap((d) => ['--add-dir', d])] : ['--tools', ''])];
  await cliAcquire();
  const t0 = Date.now();
  try {
    const out = await new Promise((resolve, reject) => {
      const p = spawn(CLI, args, { cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
      let so = '', se = ''; const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('claude cli timed out')); }, 240000);
      p.stdout.on('data', (d) => { so += d; }); p.stderr.on('data', (d) => { se += d; });
      p.on('error', (e) => { clearTimeout(timer); reject(e); });
      p.on('close', (code) => { clearTimeout(timer); if (code !== 0 && !so) return reject(new Error(`claude cli exited ${code}: ${se.slice(-300)}`)); resolve(so); });
      p.stdin.end(text);
    });
    const j = JSON.parse(out);
    if (j.is_error || typeof j.result !== 'string' || !j.result.trim()) throw new Error(`claude cli: ${String(j.result || j.subtype || 'no result').slice(0, 200)}`);
    llmStats.cli++;
    return { text: j.result, ms: Date.now() - t0, usage: { cost_usd: j.total_cost_usd, turns: j.num_turns }, model: `${model} (Claude Code)` };
  } finally { cliRelease(); }
}

// fal keys carry a concurrent-request limit (2 on the hackathon tier). Going over it returns 429 and
// costs far more in retries than queueing locally does, so every call takes a slot first.
const LIMIT = Number(process.env.CUT36_LLM_CONCURRENCY || 2);
let inFlight = 0; const waiting = [];
function acquire() { if (inFlight < LIMIT) { inFlight++; return Promise.resolve(); } return new Promise((r) => waiting.push(r)); }
function release() { const next = waiting.shift(); if (next) next(); else inFlight--; }

export function hasKey() { return !!process.env.FAL_KEY; }

export function imagePart(file) {
  const ext = /\.png$/i.test(file) ? 'png' : 'jpeg';
  return { type: 'image_url', image_url: { url: `data:image/${ext};base64,${fs.readFileSync(file).toString('base64')}` } };
}

/** chat({ model, system, user | messages, images?, maxTokens, temperature }) → { text, ms, usage, model } */
export async function chat({ model = MODELS.director, system, user, messages, images = [], maxTokens = 4000, temperature = 0.7, signal, tries = 2, effort, label }) {
  // Hidden reasoning is billed against max_tokens. Left unbounded, the fast model can think past its cap and
  // return empty text; so: off for the fast model, low for the others (some endpoints make it mandatory).
  const reasoning = model === MODELS.fast ? { enabled: false } : { effort: effort || 'low' };
  // Reasoning runs on fal (the router) by default. If the key's request slots stay blocked — it is often shared —
  // and Claude Code is installed on this machine, the call falls back to it instead of stalling the run.
  // CUT36_LLM=fal forces the router only; CUT36_LLM=local prefers the local model.
  const mode = process.env.CUT36_LLM || 'auto';
  const local = async () => {
    const role = model === MODELS.fast ? 'fast' : model === MODELS.vision ? 'vision' : 'director';
    const prompt = [...(messages || []).map((m) => `${String(m.role).toUpperCase()}:\n${typeof m.content === 'string' ? m.content : '[content]'}`), user ?? ''].filter(Boolean).join('\n\n');
    const r = await chatCli({ role, system, prompt, images, effort: effort || (role === 'fast' ? 'low' : 'medium') });
    llmStats.calls++; llmStats.ms += r.ms; llmStats.usd = (llmStats.usd || 0) + (r.usage.cost_usd || 0);
    llmStep({ label: label || 'reasoning', model: r.model, system, user: prompt, images: images.length, text: r.text, ms: r.ms, usage: r.usage });
    return r;
  };
  const canLocal = mode !== 'fal' && (await cliAvailable());
  if ((mode === 'local' || !hasKey()) && canLocal) { try { return await local(); } catch (e) { if (!hasKey()) throw e; } }
  if (!hasKey()) throw new Error('FAL_KEY is not set. Add it to .env (FAL_KEY=…) or in Settings.');
  const patience = canLocal ? Number(process.env.CUT36_FAL_PATIENCE || 6) : 200; // 429 retries before falling back
  const msgs = [];
  if (system) msgs.push({ role: 'system', content: system });
  if (messages) msgs.push(...messages);
  if (user != null) msgs.push({ role: 'user', content: images.length ? [...images.map(imagePart), { type: 'text', text: user }] : user });
  let lastErr;
  for (let attempt = 0, limited = 0; attempt < tries; attempt++) {
    const t0 = Date.now();
    await acquire();
    try {
      const res = await fetch(BASE, {
        method: 'POST', signal,
        headers: { Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: msgs, max_tokens: maxTokens + (reasoning.enabled === false ? 0 : 1500), temperature, reasoning }),
      });
      const body = await res.text();
      // someone else on the key (a generation job) holds the slots: wait it out, do not burn a try
      // (the key is shared: teammates' jobs can hold both slots for minutes — wait patiently, up to ~8 minutes)
      if (res.status === 429 && limited < patience) { limited++; llmStats.rateLimited++; attempt--; release(); await new Promise((r) => setTimeout(r, Math.min(3200, 900 + limited * 120))); await acquire(); continue; }
      if (res.status === 429 && canLocal) { release(); const r = await local(); await acquire(); return r; } // fal is saturated: do not stall the run
      if (!res.ok) throw new Error(`LLM ${res.status}: ${body.slice(0, 300)}`);
      const j = JSON.parse(body);
      if (j.error) throw new Error(`LLM error: ${JSON.stringify(j.error).slice(0, 300)}`);
      const text = j.choices?.[0]?.message?.content ?? '';
      if (!String(typeof text === 'string' ? text : JSON.stringify(text)).trim()) throw new Error(`LLM returned no text (finish: ${j.choices?.[0]?.finish_reason}, ${j.usage?.completion_tokens} tokens)`);
      const ms = Date.now() - t0;
      llmStats.calls++; llmStats.ms += ms; llmStats.inTok += j.usage?.prompt_tokens || 0; llmStats.outTok += j.usage?.completion_tokens || 0; llmStats.usd = (llmStats.usd || 0) + (j.usage?.cost || 0);
      llmStep({ label: label || 'reasoning', model, system, user: user ?? (messages || []).map((m) => `${m.role}: ${typeof m.content === 'string' ? m.content : '[content]'}`).join('\n'), images: images.length, text: typeof text === 'string' ? text : JSON.stringify(text), ms, usage: j.usage ? { prompt_tokens: j.usage.prompt_tokens, completion_tokens: j.usage.completion_tokens, cost_usd: j.usage.cost } : null });
      return { text: typeof text === 'string' ? text : text.map((p) => p.text || '').join(''), ms, usage: j.usage || null, model };
    } catch (e) {
      lastErr = e;
      if (signal?.aborted) throw e;
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    } finally { release(); }
  }
  // the router failed outright (not rate-limited): one last attempt on the local model before giving up
  if (canLocal) { try { return await local(); } catch { /* report the router's error */ } }
  throw lastErr;
}

/** Pull the first complete JSON value out of model text (tolerates code fences and stray prose). */
export function extractJson(text) {
  const t = String(text).replace(/```(?:json)?/gi, '```');
  const fenced = t.match(/```([\s\S]*?)```/);
  const candidates = [fenced?.[1], t].filter(Boolean);
  for (const c of candidates) {
    const start = c.search(/[\[{]/);
    if (start < 0) continue;
    const open = c[start], close = open === '{' ? '}' : ']';
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < c.length; i++) {
      const ch = c[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === open) depth++;
      else if (ch === close) { depth--; if (depth === 0) { try { return JSON.parse(c.slice(start, i + 1)); } catch { break; } } }
    }
  }
  throw new Error('no JSON found in model output: ' + String(text).slice(0, 160));
}

/** chat() that must return JSON. One repair round-trip if parsing fails. */
export async function chatJson(opts) {
  const sys = (opts.system ? opts.system + '\n\n' : '') + 'Respond with a single JSON value only — no prose, no markdown fences.';
  const first = await chat({ ...opts, system: sys, temperature: opts.temperature ?? 0.5 });
  try { return { data: extractJson(first.text), ms: first.ms, model: first.model }; } catch (e) {
    const second = await chat({ ...opts, system: sys, images: [], user: undefined, temperature: 0.2,
      messages: [...(opts.messages || []), ...(opts.user != null ? [{ role: 'user', content: opts.user }] : []), { role: 'assistant', content: first.text }, { role: 'user', content: `That was not valid JSON (${e.message.slice(0, 80)}). Reply again with only the corrected JSON.` }] });
    return { data: extractJson(second.text), ms: first.ms + second.ms, model: first.model };
  }
}
