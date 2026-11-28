> Historical planning input. Scope and provider choices have since evolved. See [the current vision](../vision.md).

# No Slop Allowed: build plan and verdict

**Event:** "No Slop Allowed: A Creative Harness Hackathon by 36 Labs X fal"
**When and where:** Sat 28 Nov 2026, 09:00–18:00 London, Ramen Space, Dalston
**Prizes:** $4,000, plus fast-track interviews at 36 Labs ([Luma](https://luma.com/x0qhqiyl))

**Official brief (verbatim from Luma):**
> "Build a creative harness that turns a brief into content worth paying attention to. Build a system that explores ideas, chooses how to bring them to life, critiques its own output and makes it better. We'll provide starting briefs; you bring your approach."

---

## 1. Verdict: go, cut down

Build it. Firstmate (architecture), Product Idea Stress Test (risk) and Researchy (fact-check) reviewed the plan and agree it's doable in about 5 hours, but only as the cut-down version below.

**The change that matters most:** comments on the reference are a **direct input**, alongside the brief, footage and soundtrack. They shape the shot map *before* anything renders, so the edit is tailored to what real viewers and the user want, not to what the AI guesses. The critic still scores **our own render** (the brief says "critiques its own output"), but only against the user's brief and the comment signals, never against its own taste.

**Cut entirely:**
- Live TikTok/Instagram discovery
- Instagram, which has no API path
- Live comment scraping (comments are pasted in or uploaded with the reference instead)
- Creatomate, so there's no account or key to set up mid-event

**Keep:** one uploaded reference plus its comments (pasted), one brief, one soundtrack, one critic loop shown twice, with the score going up.

---

## 2. The product (one line)

A short-form video editor built on [FirstMate](https://github.com/kunchenguid/firstmate). You talk to one creative director, which matches the *edit* of a reference clip (shot order, durations, cuts, caption placement, reveal timing) while your footage and copy tell your story.

**Example brief:** "Make a launch Reel for a Dalston bakery. Make the morning queue feel like a club opening. Use my soundtrack."
**Example mapping:** a club stamp cutting to a DJ dropping a record becomes a flour-covered hand cutting to a baker dropping a tray.

---

## 3. Pipeline (what to build)

| Step | Component | What it does |
|---|---|---|
| a | [PySceneDetect](https://www.scenedetect.com/) | Splits the uploaded reference into a cut list (shot start/end, durations) saved as JSON |
| a2 | Comment reader (LLM, optionally [Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev)) | Turns pasted comments plus reply context into signals tied to shots, e.g. `{shot: 7, signal: "caption too fast", source: "had to pause to read the last line"}`. Noise like "anyone here in 2026?" is dropped. Unsure ones are flagged |
| b | FirstMate lead + crew | The lead gets the brief, the cut list **and the comment signals**. The crew pitches 2–3 angles. The lead picks one and writes a shot map that already applies the signals: shot *n* gets visual X and caption Y |
| c | fal | Generates only the missing shots, as short 9:16 clips. User clips, product photo and logo cover the rest |
| d | ffmpeg + librosa | Trims, joins, burns in captions (drawtext) and snaps cuts to the soundtrack's beats |
| e | Critic (vision model + rules) | Reads sampled frames from the draft and checks them against the **user's brief and the comment signals**, not its own taste. Returns `shot n / caption n / problem / which brief line or signal it breaks` |
| f | Lead revises, then re-render | Fixes that one item and re-renders. ffmpeg `hstack` puts v1, v2 and the reference side by side |

**Critic checks, all scored, each tied back to the brief or a comment signal:**
- Cut timing is more than X frames off the reference or off the beat.
- A caption isn't on screen long enough to read, at about 3 words a second.
- The reveal is late or off-beat compared with the reference.
- A comment signal wasn't applied (e.g. viewers paused on the last line, but the last caption is still too short).
- The brief's intent doesn't land (e.g. "the queue should feel like a club opening", but the reveal comes too late to build that).

**Audio modes:** "follow reference timing" is the default; "cut to my music" is optional.

---

## 4. Build order for today

1. **First 30 minutes.** Get FirstMate running end to end with a lead and one crew member. If it fights you, run the same roles as plain scripts and present FirstMate as the orchestrator layer.
2. **The edit plan.** PySceneDetect produces the cut list JSON, the comment reader turns pasted comments into shot-level signals, and the lead writes the shot map with those signals applied.
3. **First hour.** Generate every missing shot with fal and cache them. Use a slow pan over a still image (Ken Burns) as the fallback for any bad clip.
4. **Render v1** with ffmpeg and librosa.
5. **Critic pass.** Name one flaw, then revise only captions, timing or shot order, which re-render in seconds. Allow at most one fal regeneration in the demo.
6. **Demo cut.** Show v1, v2 and the reference side by side, with the critic's score for each.
7. **Stretch, only if everything above works.** A TikTok scout, or Jev in place of the plain LLM comment reader.

---

## 5. The demo (about 2 minutes)

1. Give the brief (the organisers' starting brief, or the bakery).
2. Show the reference clip, its cut list and the comment signals ("viewers paused on the last line").
3. Show the crew pitching angles and the lead picking one, with the signals already applied to the shot map.
4. Play draft v1.
5. Show the critic's flaw and what it breaks, for example "last caption on screen 0.8s, needs 1.7s, and viewers already flagged this" or "reveal lands 6 frames late, so the club-opening feel from the brief is lost".
6. Play v2, side by side with v1 and the reference, with the score going up.

---

## 6. Team decisions: answered

| Question | Answer |
|---|---|
| Is matching timing and structure enough to count as the "same edit"? | Yes: shot order, durations, cuts, caption placement and the reveal beat. |
| If the music conflicts, which wins? | Reference timing, unless the user picks "cut to my music". |
| Uploaded clip first, TikTok later, Instagram after? | Uploaded clip only today. TikTok is a stretch goal. Drop Instagram. |
| Should comments break ties between references, or guide revisions? | Neither. They're a **direct input** that shapes the shot map before rendering, so the video is tailored to the user and real viewers. The critic only checks that those signals and the brief actually landed. |
| First end-to-end run? | The organisers' starting brief if one is handed out, otherwise the Dalston bakery. |

---

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| fal is slow or inconsistent, so the loop is too slow to show live | Generate all shots in the first hour and cache them. Revisions touch only captions, timing and order. At most one regeneration. Ken Burns fallback for bad clips |
| Wiring up FirstMate takes too long | Get a hello-world round trip in the first 30 minutes, otherwise fall back to plain scripts |
| Reference timing doesn't map cleanly onto the new shots | Pick a short reference (about 6–10 shots) with clean hard cuts |
| Critique reads as borrowed | Comments are input, not critique. The critic scores our own render against the user's brief and the signals, as the brief says |
| AI tailors to its own taste, not the user | Every critic flag must cite a brief line or comment signal; flags that cite neither are dropped |
| Existing code is disallowed | Ask the organisers now (see section 8) |

---

## 8. Ask the organisers now

- What is the submission cutoff? The page only gives the 18:00 end.
- What are the judging criteria?
- Are we allowed to use existing code such as FirstMate and PySceneDetect?
- What are the starting briefs?

---

## 9. Facts checked (Researchy)

**fal vertical (9:16) video models:**
- [Veo 3 Fast](https://fal.ai/models/fal-ai/veo3/fast): 5–8s clips at 720p or 1080p, $0.15 a second.
- [Veo 3.1 Fast](https://fal.ai/models/fal-ai/veo3.1/fast): 5–8s clips.
- [Kling 2.5 Turbo Pro](https://fal.ai/models/fal-ai/kling-video/v2.5-turbo/pro/text-to-video): 5 or 10s clips.
- [Seedance v1 Pro Fast](https://fal.ai/models/fal-ai/bytedance/seedance/v1/pro/fast/text-to-video): 5s by default, $1 per 1M video tokens.
- [Wan 2.2 Turbo](https://fal.ai/models/fal-ai/wan/v2.2-a14b/text-to-video/turbo).

**Not verified:**
- How long a clip takes to generate. No model page states it, so time one live call.

**TikTok Creative Center:**
- The [trends page](https://ads.tiktok.com/creative/creativeCenter/trends/video) loads without a login, but its data loads in the browser after the page opens.
- The data endpoint returns `40101 "no permission"` without a signed-in session, and there's no public API. Plain scraping won't work.

**Precedents:**
- [Creatomate](https://creatomate.com/docs/fundamentals/getting-started/api-automation) renders from templates with replaceable elements (not used today).
- [Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev) can interpret comments (optional for the comment reader; a plain LLM works for the demo).
