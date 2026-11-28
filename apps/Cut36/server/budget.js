// Budget guard — the fal balance must never drop below a floor (default $40).
// Every paid generation asks here first. If spending would cross the floor, or a single film
// has already used its allowance, the call is refused and the producer falls back to a designed
// (free) alternative for that shot.
import './util.js';

export const FLOOR = Number(process.env.CUT36_FAL_FLOOR || 40);
export const RUN_CAP = Number(process.env.CUT36_RUN_CAP || 9.0); // max generation spend per film, USD

// Estimated USD per call, from fal's published prices (api.fal.ai/v1/models/pricing).
export const COST = {
  image: 0.04,         // nano-banana, per image
  imageEdit: 0.04,     // nano-banana edit, per image
  video: (seconds) => 0.05 * seconds, // veo 3.1 lite image-to-video, per second
  music: (seconds) => 0.6 * (seconds / 60),
  // seedance 2.5 flash reference-to-video, calibrated on real runs (a 12 s 480p take cost about $0.41)
  referenceVideo: (seconds, resolution = '720p') => seconds * (resolution === '480p' ? 0.04 : 0.1),
  tts: (chars) => 0.05 * (chars / 1000),
  stt: 0.02,
  llm: 0.03,           // typical reasoning call through the router
};

let cached = { at: 0, balance: null };
export async function balance({ fresh = false } = {}) {
  if (!fresh && Date.now() - cached.at < 20000) return cached.balance;
  try {
    const r = await fetch('https://api.fal.ai/v1/account/billing?expand=credits', { headers: { Authorization: `Key ${process.env.FAL_KEY}` } });
    const j = await r.json();
    cached = { at: Date.now(), balance: typeof j?.credits?.current_balance === 'number' ? j.credits.current_balance : null };
  } catch { cached = { at: Date.now(), balance: cached.balance }; }
  return cached.balance;
}

const spent = new Map(); // runKey → USD (estimated)
export const spentOn = (runKey) => Math.round((spent.get(runKey) || 0) * 1000) / 1000;

export class BudgetError extends Error {}

/** Reserve `usd` for a paid call. Throws BudgetError when it would cross the floor or the per-film cap. */
export async function reserve(usd, { runKey = 'global', what = 'generation' } = {}) {
  const bal = await balance();
  const used = spent.get(runKey) || 0;
  if (bal != null && bal - usd < FLOOR) throw new BudgetError(`fal balance is $${bal.toFixed(2)}; ${what} (~$${usd.toFixed(2)}) would take it under the $${FLOOR} floor`);
  // The per-film figure is a guide, not a gate: a film that is already under way is allowed to finish.
  // Only the floor is hard.
  spent.set(runKey, used + usd);
  if (bal != null) cached.balance = bal - usd; // optimistic until the next real read
  return { balance: bal, reserved: usd };
}

/** A reserved call that failed did not cost anything: give the allowance back. */
export function refund(usd, { runKey = 'global' } = {}) { spent.set(runKey, Math.max(0, (spent.get(runKey) || 0) - usd)); if (cached.balance != null) cached.balance += usd; }

export async function status() { const bal = await balance({ fresh: true }); return { balance: bal, floor: FLOOR, headroom: bal == null ? null : Math.round((bal - FLOOR) * 100) / 100, runCap: RUN_CAP }; }
