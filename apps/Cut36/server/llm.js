// The director's brain. All LLM calls go through fal's OpenAI-compatible router,
// so a single FAL_KEY powers both reasoning and generation.
import fs from 'node:fs';
import './util.js';
import { llmStep } from './trace.js';

const BASE = process.env.CUT36_LLM_URL || 'https://fal.run/openrouter/router/openai/v1/chat/completions';

export const MODELS = {
  director: process.env.CUT36_MODEL_DIRECTOR || 'anthropic/claude-sonnet-5.5', // treatments, shot maps, authored motion code
  fast: process.env.CUT36_MODEL_FAST || 'anthropic/claude-haiku-5.5',          // intake, forms, comment reading, rationale
  vision: process.env.CUT36_MODEL_VISION || 'anthropic/claude-sonnet-5.5',     // edit analyst + critic (frames)
};

export const llmStats = { calls: 0, ms: 0, inTok: 0, outTok: 0, rateLimited: 0 };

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
  if (!hasKey()) throw new Error('FAL_KEY is not set. Add it to .env (FAL_KEY=…) or in Settings.');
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
      if (res.status === 429 && limited < 25) { limited++; llmStats.rateLimited++; attempt--; release(); await new Promise((r) => setTimeout(r, 900 + limited * 150)); await acquire(); continue; }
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
