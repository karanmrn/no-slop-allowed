# Research: reference-driven video models, Seedance prompting, anti-slop craft, repos

Date: 2026-11-28. No paid generation was run. Model facts come from fal's model-search, pricing and OpenAPI schema endpoints queried today; prompting rules from fal's own guides; repo facts from the GitHub API. **Nothing here is a quality judgement from our own output** — every "best at" below is from schema capability, vendor description or price, and needs one A/B run to confirm. Items marked **[NV]** are not verified from a primary source (see section 5).

Legend for inputs: `I/V/A` = max reference images / videos / audio clips.

---

## 1. Recommendation

### 1.1 What fal actually has for "here is a reference, make my version"

All prices are the unit price returned by `GET /v1/models/pricing` today. Costs for a 15 s 9:16 film are my arithmetic.

| Endpoint | Refs (I/V/A) | Duration | Res, 9:16 | Structural controls in the schema | Price |
|---|---|---|---|---|---|
| `bytedance/seedance-2.5/flash/reference-to-video` (ours) | 10 / 5 / 5; videos and audio 1.8–30.2 s each, 30.2 s combined | 4–30 s or `auto` | 480p, 720p only; yes | `task`: `reference` / `editing` / `extension` / `auto`; `return_last_frame`; `bitrate_mode: high`; `seed`. No per-shot array, no start/end frame, no negative prompt field | $0.014 / 1k tokens. fal page: ~$0.30/s at 720p, ~$0.19/s with a video reference but **input + output seconds are both billed** [NV multiplier] |
| `bytedance/seedance-2.5/us/reference-to-video` | 30 / 10 / 10, 50 files total | 4–30 s | 480p–**4K**; yes | Same as flash plus `draft: true` (480p preview, then finish at 1080p/4K via `bytedance/seedance-2.5/us/draft/complete` within 14 days) | $0.0214 / 1k tokens → ~$0.46/s at 720p, ~$1.04/s at 1080p (derived from the flash token formula) [NV] |
| `kling/v4/reference-to-video` | 10 images, 5 videos (3–30 s each, 30 s combined), 7 `elements` | 3–30 s | 720p, 1080p, 4K; yes | **`multi_prompt`** (array of `{prompt ≤512 chars, duration}` per shot), **`elements`** (frontal image + 1–3 extra angles, or a 3–8 s video, optional bound `voice_id`), `start_image_url`, `end_image_url`, `middle_image_urls` (≤8), `voice_ids`, `keep_audio`, `hdr` | $0.157/s (15 s = $2.36). `kling/v4/flash/...` is 720p at $0.094/s |
| `kling/v4/video-to-video/edit` | source video 3–30 s as `@Video1`, plus images, 4 more videos, elements | 3–30 s | up to 4K | Text-instructed edit of a source video; same elements / keyframes / voices | $0.157/s |
| `fal-ai/kling-video/o3/pro/video-to-video/reference` | 1 video (3–15 s), ≤4 images + elements | 3–15 s | 9:16 yes | Described as "new shots guided by an input reference video, preserving cinematic language such as motion and camera style" | $0.14/s |
| `alibaba/wan-3.0/reference-to-video` (and `wan-3.0-prime`, same schema) | 10 / 5 (≤15 s total, ≥16 fps) / 5 (≤15 s) | integer, default 5, `null` = smart; max not in schema [NV] | 480p–1080p; yes | `enable_thinking`, **`web_url` / `file_url`** (base the video on a public web page or document). Refs addressed as "Image 1", "Video 1" | $0.05/s, input video seconds billed too (15 s + 10 s ref = $1.25) |
| `minimax/h3-max/reference-to-video` | 9 / 3 (2–15 s, ≤15 s total) / 3, 12 files total | ≤15 s | 480P, 768P native; 1080P is latent refinement of 768P; yes | `image_url` (exact first frame), `end_image_url` (exact last frame), `middle_image_url` + time, **`target_audio_url`** (pin our own soundtrack/VO), `prompt_expansion_mode` (`disabled` for exact wording) | API lists $0.05/s; fal's explainer: $0.05 / $0.08 / $0.16 per s at 480/768/1080, plus $0.02 per 1k reference tokens over 4,096 free (a 15 s 768p video ref ≈ $1.97) |
| `google/gemini-omni-flash/v1.2/reference-to-video` | 10 images, 3 videos (≤15 s each) | 3–15 s | 360p–4K; yes | none beyond refs | $0.0273/s listed [NV per-resolution] |
| `fal-ai/vidu/q4/reference-to-video` | 12 images, 3 voice clips (3–12 s); **no video ref** | 3–16 s | 540p–4K; yes | voice consistency via audio refs | $0.0035 / unit [NV unit] |
| `alibaba/happy-horse/v1.1/reference-to-video` | 1–9 images; no video ref | 3–15 s | 720p, 1080p; yes | refs as `character1…` | $0.14/s |
| `fal-ai/veo3.1/reference-to-video` | images only | 8 s | up to 4K; yes | — | $0.40/s (`/fast/`: $0.15/s) |
| `fal-ai/veo3.1/first-last-frame-to-video` | first + last frame | 4 / 6 / 8 s | up to 4K; yes | exact start and end frame | $0.40/s (`/fast/`: $0.15/s) |
| `fal-ai/ltx-2.3-quality/reference-video-to-video` | 1 structure video + first / mid / end keyframe images | ≤481 frames, ~150 frames at 720p-class | custom size | Depth/edge/pose control from the video, `video_strength`, `strength`, `negative_prompt`, own `control_video_url` | $0.0024 / megapixel (720×1280×121 frames ≈ $0.27) |
| `luma/agent/ray/v3.2/video-to-video` | source video, up to 64 keyframes | 5 s / 10 s | 540p–1080p | `edit_strength` adhere/flex/reimagine; per-signal pose, depth, normals, trajectory, face controls | $0.03/s listed [NV per-resolution] |
| `heygen/heygen-video/reference-to-video` | 9 / 3 / 3 | 5–30 s | 480p–2k; yes | `prompt_enhancement` | $0.01/s listed [NV] |

Motion transfer (character performs a reference video's motion): `fal-ai/kling-video/v3/pro/motion-control` ($0.168/s), `fal-ai/wan/v2.2-14b/animate/move` and `/replace` ($0.08/s, ≤720p), `fal-ai/bytedance/dreamactor/v2`. Structure-locked edit: `fal-ai/wan-vace-14b` (+`/depth`, `/pose`, `/inpainting`). Keyframe interpolation: `bytedance/seedance-2.5/flash/image-to-video` (`end_image_url`), `blackforestlabs/flux-3/first-last-frame-to-video` ($0.085/s), `blackforestlabs/flux-3/keyframes-to-video`.

**Not on fal:** a search for `runway` returned zero active models, so Runway Aleph is not available. Lucy exists only as `decart/lucy-restyle` and realtime WebRTC endpoints.

The owner's "Chinese replication models" are all here: Seedance (ByteDance), Kling (Kuaishou), Wan and Happy Horse (Alibaba), Hailuo H3 (MiniMax), Vidu. We already use one of them; the gap is how we drive it, plus the 720p ceiling of the flash tier.

### 1.2 Per film type

**Launch / spectacle**
- Keep Seedance 2.5 as the default, but the flash tier tops out at 720p. Either upscale (section 3) or A/B against **`kling/v4/reference-to-video`**, which is the only endpoint whose schema expresses what we currently write as prose: `multi_prompt` maps one-to-one onto our shot list (cut points become known, not detected), `elements` takes the product as a frontal photo plus 1–3 other angles, and `start_image_url` / `end_image_url` give a controlled first frame and a clean final plate for the Blender title. Native 1080p at $0.157/s is roughly a sixth of Seedance 2.5 `us` at 1080p (~$1.04/s derived).
- If staying on Seedance for finals: iterate with `us` + `draft: true`, finish the approved draft through `draft/complete`.
- Cheap third candidate for bulk iterations: `alibaba/wan-3.0/reference-to-video` at $0.05/s, 1080p.

**UGC with a speaking creator**
- Generate takes of 8–10 s at most. Dialogue goes in straight quotes with start/end times (section 2).
- Options to test, in order: Seedance 2.5 with `@Audio1` as the voice reference; `kling/v4/reference-to-video` with the creator as an `element` carrying a `voice_id` (same voice across shots); `fal-ai/vidu/q4/reference-to-video` (3 voice clips for voice consistency).
- If the VO is ours (human or TTS), do not rely on native lip-sync: `minimax/h3-max/reference-to-video` with `target_audio_url` pins our audio to the soundtrack, or re-sync afterwards with `fal-ai/sync-lipsync/v3` ($8/min, ~$2 for 15 s) or `veed/lipsync/v2`.
- fal's own Seedance 2.0 guide says audio is strongest on SFX and ambience and tells you to test dialogue before committing to it.

**Software motion-graphics**
- Do not ask a video model for UI or type. Render UI, captions and kinetic type deterministically (HyperFrames or Remotion, section 4) from real screenshots.
- Use generation only for texture: backgrounds, device b-roll. Two useful endpoints: `fal-ai/ltx-2.3-quality/render-to-real` (turns a 3D render into realistic footage from a first frame, which fits our Blender output) and `fal-ai/ltx-2.3-quality/reference-video-to-video` (restyles a previz while depth/edge structure stays locked, ~$0.27 per 5 s).

### 1.3 Things in our current call worth changing (`server/fal.js`, `genReferenceVideo`)
- `images.slice(0, 9)`: flash accepts 10, `us` accepts 30.
- Not set: `return_last_frame: true` (free continuation frame), `bitrate_mode: 'high'`, a fixed `seed` on attempt 1 (needed for one-change-per-pass iteration).
- Reference video seconds are billed on Seedance and Wan. Trim `@Video1` to the 6–12 s whose rhythm we want.

---

## 2. Seedance 2.5 prompting rules

Sources: fal's Seedance 2.5 prompting guide, fal's Seedance 2.0 how-to, and the endpoint schema. No official ByteDance / Volcengine / BytePlus document was retrieved [NV].

1. **Number by upload order.** `@Image1`, `@Video1`, `@Audio1` follow array order. A correct description on the wrong index still fails. Build the prompt from the same array that builds `image_urls`.
2. **One narrow job per reference, plus a "do not copy" line.** Images control look (product design, identity, environment, light). A video reference controls only motion: camera path, framing, movement and cut rhythm. Name what must not transfer (subjects, objects, setting, grade, text).
3. **Label shots.** `Shot 1:`, `Shot 2:` give the model cut points; unlabeled long prompts tend to come back as one continuous take.
4. **One primary action and one camera move per shot.** Order inside a shot: subject and action, camera, sound, transition.
5. **Budget time.** fal: 4–5 s for a single shot, 10–15 s for multi-shot; too many shots for the duration get compressed or skipped. Working rule (mine, untested): at least 2.5–3 s per shot, at most 5 shots per 15 s, and prefer two chained 12–15 s generations over one 30 s.
6. **Timed beats** when order matters inside a shot: `0-4 seconds: …`, each beat starting from the state the previous one left. End on a **settling state** with no new action (this is also our title plate).
7. **Camera language that works:** screen-space position ("product in the left third"), moves tied to visible events ("push-in starts after the lid closes"), stated start and stop, "locked camera" when nothing should move.
8. **Physics:** cause before reaction as separate steps (contact, movement, sound, reaction); say how things settle.
9. **Product lock:** repeat 3–5 identifying features as invariants ("same matte black body, single orange button, logo on the front face, one unit only"). Restate them after any occlusion. Give a clean packshot with all hardware visible; add side and back views only if the shot list needs them, since too many near-identical refs average out.
10. **Negatives:** there is no negative-prompt field. Put a constraint list in the prompt and pair it with positive invariants. fal's list: no cuts (within a shot), no slow motion, no repeated action, no duplicated props, no extra hands, no text, no logo, no music, no morphing, no teleporting or floating objects.
11. **Dialogue:** straight quotes with start/end times; name who speaks and who keeps their mouth closed; block silent actions separately.
12. **Audio:** list room tone and contact sounds explicitly. We add music in post, so always write "no music".
13. **Continuation:** set `return_last_frame`, pass that frame as `@Image1` of the next call, and say "starts from this exact frame, do not replay earlier action".
14. **Iterate one change per pass** with the same seed and unchanged reference wording.

`task` choice (from the schema; the guides do not discuss it):
- `reference`: our default. Media is guidance.
- `editing`: modifies the given video; aspect ratio and duration are forced to `auto`. Use on **our own** take (swap a prop, fix one flaw). On a third-party reference ad it would reproduce that ad's content.
- `extension`: continues a video; accepts one clip up to 120 s but only the last 30.2 s reach the model. Use for films over 30 s or to add an end shot.
- `auto`: model decides. Avoid; it removes determinism.

Known failure modes: single-take output from unlabeled shots; skipped shots; style or background bleed from the video reference; subject copy from the video reference; product drift across occlusion; reactions before causes; "averaged" subject from redundant refs; index mix-ups.

### Prompt skeleton

```
ROLES
@Image1 controls only the product design: shape, proportions, colours, materials, logo placement. Do not copy its background or lighting.
@Image2 controls only the environment and light.
@Video1 controls only editing rhythm and camera: cut timing, shot-scale progression, camera path. Do not copy its people, products, setting, colour grade, text or logos.
@Audio1 controls only <voice timbre | tempo>.

INVARIANTS
Same product in every shot: <feature 1>, <feature 2>, <feature 3>. One unit only.
Key light from <source, side>; shadows fall <direction>. <lens, e.g. 35mm, shallow depth of field>.

SHOTS (15 seconds total)
Shot 1 (0-3s): <subject + one action>. Camera: <one move, when it starts and stops>. Sound: <contact sound, room tone>.
Shot 2 (3-6s): ...
Shot 3 (6-9s): ...
Shot 4 (9-12s): ...
Shot 5 (12-15s): product settles centre frame on <surface>, locked camera, nothing else moves.

CONSTRAINTS
No on-screen text, captions, watermarks or extra logos. No extra hands, no duplicated product, no morphing, no slow motion unless stated, no music.
```

---

## 3. Anti-slop checklist (implementable)

Sourcing note: items 1–4 and 11 are backed by fal / Dreamina guidance. The grade, grain and upscale-order numbers come from a single vendor blog (invideo) and are starting values, not established practice [NV].

| # | Slop tell | What to do | Tool |
|---|---|---|---|
| 1 | Garbled generated text and fake logos | Forbid text in every prompt; all type from our renderer | Blender title, HTML/Remotion captions |
| 2 | Too many shots, floaty camera, several moves at once | One action and one move per shot; shots 2–4 s in the edit; generate 4–8 s and trim at cut points | prompt builder + existing cut detection |
| 3 | Shots that do not connect | Keyframe first: make the first (and where needed last) frame as a still, approve it, then animate. Chain with `return_last_frame` | `kling/v4/reference-to-video` (`start_image_url`/`end_image_url`), `bytedance/seedance-2.5/flash/image-to-video` (`end_image_url`), `fal-ai/veo3.1/fast/first-last-frame-to-video` |
| 4 | Product changes shape or colour | Real packshots as refs, invariants repeated, multi-angle element; VLM check per shot against the real photo | Kling `elements`; our reviewer |
| 5 | No pick among takes | Best-of-N at the cheap stage: 2–3 keyframe candidates, VLM picks; generate ~30% more shots than the edit needs and drop the worst | reviewer model; cut-point trimming |
| 6 | Soft 720p blown up to 1080×1920 | Upscale before any grain or grade | `fal-ai/seedvr/upscale/video` ($0.001/MP), `topaz/upscale/video/precision` (faithful) or `/generative` |
| 7 | Mixed looks between shots and the 3D title | One LUT over every shot **and** the Blender title, at partial strength (vendor figure: 50–70%) | ffmpeg `lut3d` + `blend` |
| 8 | Plastic, over-sharp surfaces | After upscale: very light blur, then grain (vendor figure: 8–15% opacity), same on all shots. Grain before upscale smears | ffmpeg `gblur`, `noise=alls=…:allf=t+u`; `topaz/denoise/video` if the source is noisy |
| 9 | Jerky or uneven motion | Conform everything to one frame rate; interpolate only the shots that stutter | `fal-ai/rife/video` ($0.0013/s), `topaz/interpolate/video` |
| 10 | Unmotivated flat light | Name the light source, side and shadow direction in the invariants block; name a lens | prompt builder |
| 11 | Silent or music-only picture | Layer room tone, then contact SFX, then music. Either keep Seedance native audio as the SFX bed or generate from picture | `mirelo-ai/sfx2.0/video-to-audio` ($0.01/s), `sonilo/v1.1/video-to-sound-effects`, `elevenlabs/sound-effects/v3` ($0.002/s) |
| 12 | Uncanny talking close-ups | Keep generated faces off long close-ups; lip-sync to the real VO track | `fal-ai/sync-lipsync/v3`, H3 Max `target_audio_url` |
| 13 | Copied reference content | VLM compare output frames with reference-video frames for the same people, products, logos; reject on match | reviewer model |
| 14 | Continuity drift inside a shot | Compare first / middle / last frame: hand and finger count, object scale, shadow direction, background stability; trim or drop | reviewer model + ffmpeg frame grabs |

Suggested post order: cut at real cut points, per-shot QC and drop, upscale, interpolate where needed, LUT, grain, composite title and captions, audio layers.

---

## 4. Repos and what to borrow

Stars and last push from the GitHub API today.

| Repo | Stars / last push | What it does that we do not |
|---|---|---|
| [HKUDS/ViMax](https://github.com/HKUDS/ViMax) | 13.1k / 2026-11-27, MIT | Stages key images (character and scene refs, then per-shot first frames) before any video. Generates N keyframe candidates and has a vision model pick one (`image_selection.num_candidates`). Runs compatible shots in parallel. Has a Seedance 2.0 Fast adapter. **Borrow:** candidate-and-select at the image stage; a first frame per shot. |
| [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | 91.9k / 2026-11-28, Apache-2.0 | HTML/CSS/GSAP compositions rendered frame-by-frame in headless Chrome and encoded with ffmpeg. `/reverse-any-video` skill rebuilds a reference video as an editable project and checks it frame by frame against the original. ~450 registry blocks (captions, kinetic type, shader transitions), CLI lint/inspect. **Borrow:** turn the reference ad into an explicit structural timeline and verify against it; real typography and transitions as code. Internals of the reverse skill not read [NV]. |
| [chatfire-AI/huobao-drama](https://github.com/chatfire-AI/huobao-drama) | 18.1k / 2026-11-21 | Extracts and dedupes characters, scenes and props into an asset library, gives each a reference image, and maps `@name` mentions in shot prompts to the right reference automatically. Storyboard split by pacing; per-shot generation with retry; Seedance 2.0, H3, Wan 3.0. **Borrow:** a named asset registry that generates the `@ImageN` indices, removing index mix-ups. |
| [google-marketing-solutions/dreamboard](https://github.com/google-marketing-solutions/dreamboard) | 66 / 2026-11-10, Apache-2.0 | Brief to concepts to character profiles to scene stills to Veo, with brand guidelines as an input, up to 3 product reference images, first/last frame per scene, per-scene regenerate. **Borrow:** brand-guideline injection into every image and video prompt; scene-level regenerate. No automated critic. |
| AniMaker (paper, [arXiv 2506.10540](https://arxiv.org/abs/2506.10540)) | repo location not found [NV] | MCTS-driven clip generation: several candidate clips per shot, scored by an evaluator, best path kept. **Borrow:** best-of-N with a critic at clip level. |
| [digitalsamba/claude-code-video-toolkit](https://github.com/digitalsamba/claude-code-video-toolkit), [fal-ai-community/video-starter-kit](https://github.com/fal-ai-community/video-starter-kit) | 2.8k and 2.4k, MIT, active | Existence and activity confirmed only; not read [NV]. |

Checked and less relevant: [showlab/MovieAgent](https://github.com/showlab/MovieAgent) (381, last push 2025-03), [DuNGEOnmassster/VideoGen-of-Thought](https://github.com/DuNGEOnmassster/VideoGen-of-Thought) (67), [lichao-sun/Mora](https://github.com/lichao-sun/Mora) (1.6k, last push 2024-10), [RayVentura/ShortGPT](https://github.com/RayVentura/ShortGPT) (8.2k, last push 2025-02), [harry0703/MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) (146k, active; topic-to-short automation, not reference-driven generation [NV on internals]), [alamshafil/auto-shorts](https://github.com/alamshafil/auto-shorts) (341, stale), [remotion-dev/remotion](https://github.com/remotion-dev/remotion) (76k) and [template-prompt-to-video](https://github.com/remotion-dev/template-prompt-to-video) (179). FilmAgent exists but has moved from `HITsz-TMG/FilmAgent` and targets Unity 3D spaces, not generative video.

---

## 5. Not verified

- **Output quality of any model.** No generations were run. The Kling v4 recommendation rests on its schema and price only.
- Seedance 2.5 flash "×0.614 with video inputs" and "input + output both billed": read from the fal model page through a summarising fetch, not from the pricing API. Check the first invoice.
- Seedance 2.5 `us` per-second prices: derived by applying the flash token formula (`h × w × seconds × 24 / 1024`) to the `us` unit price. Whether the video-input multiplier applies to `us` is unknown.
- Whether Kling v4 bills reference-video seconds, and whether its $0.157/s changes at 4K or with HDR (schema says HDR is billed on top).
- Wan 3.0 maximum duration (schema gives default 5, no maximum).
- Unit definitions and per-resolution pricing for Vidu Q4 ("units"), Topaz ("units"), Gemini Omni Flash, Luma Ray 3.2 and HeyGen Video (single listed unit prices look like base rates).
- SeedVR megapixel billing basis (input vs output frames).
- Official ByteDance / Volcengine / BytePlus prompt documentation: not retrieved. All Seedance rules are from fal's guides and the schema. The `task` guidance is my reading of the schema descriptions.
- The "2.5–3 s per shot, max 5 shots per 15 s" rule: my inference from fal's duration advice, untested.
- LUT, grain and blur percentages: one vendor blog (invideo). The claim that grain must follow upscaling is from the same source group.
- HyperFrames `/reverse-any-video` internals, ViMax consistency internals beyond the README, huobao-drama continuity handling (README describes none).
- Not checked at all: StoryAgent, ComfyUI ad workflows, OpenMontage and vertex-ai-creative-studio (both returned "moved"), PersonaAdGen, smartvideo (0 stars), adforge (3 stars).
- `fal-ai/ltx-2.3-quality/ingredient` and `/render-to-real`: listed by fal search; schemas not read.

## Sources

- fal model search, pricing and schema endpoints (`api.fal.ai/v1/models`, `/v1/models/pricing`, `fal.ai/api/openapi/queue/openapi.json?endpoint_id=…`), queried 2026-11-28
- https://fal.ai/learn/devs/seedance-2-5-prompting-guide
- https://fal.ai/learn/tools/how-to-use-seedance-2-0
- https://fal.ai/learn/tools/what-is-reference-to-video
- https://fal.ai/models/bytedance/seedance-2.5/flash/reference-to-video
- https://dreamina.capcut.com/ai-video/make-ai-video-look-filmed
- https://invideo.io/blog/luts-film-grain-ai-video/ and https://invideo.io/faq/why-do-you-need-to-upscale-ai-generated-video-after/ (vendor; seen as search summaries only)
- GitHub API for each repo listed in section 4; READMEs of ViMax, hyperframes, huobao-drama, dreamboard
