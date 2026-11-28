# Cut36 crew playbook

Use this document when turning a brief into a reference-grounded edit. It defines the intended crew contracts for implementation. Start with the user experience and build milestones in [vision.md](vision.md).

## Using FirstMate

Use Kun Chen's FirstMate distribution as the operating reference. Launch a supported coding agent in a FirstMate home, with Cut36 as its project. The human is captain. The first mate acts as creative director and owns intake, dispatch, supervision and final delivery. Give independent scouts a question and return artifact. Give implementation workers a bounded change in their own worktree. Use the upstream session backend to observe workers and recover their reports. Keep production media in a shared run directory outside the public checkout so every worker can resolve the same asset IDs. [FirstMate upstream at the reviewed revision](https://github.com/kunchenguid/firstmate/tree/9ac0288ef437b28a361482fb214ad5d30f3c0aca)

Dispatch only the roles needed for a run. Split independent reference research or pitches across crew members. Sequence rendering after shot selection and critique after export. A worker reports the input version, result path, decisions and unresolved issues to the director. For a prototype running roles as scripts, record that orchestration mode in the run manifest.

## Crew skills and handoffs

| Skill | Action | Done when |
|---|---|---|
| Intake | Extract the brief, intended viewer, optional sound, format, assets and pinned reference. Distinguish a requested track from a mood. | The director has a brief and can explain every explicit constraint. |
| Scout | Search the labelled catalogue or a verified live source. Apply supplied track and format together. Record candidates, missing fields and fallback reason. | The shortlist contains source links and an inspectable match reason. |
| Edit analyst | Inspect the reference with sound. Use FFmpeg or PySceneDetect for candidate boundaries. Sample on both sides of each cut. Mark camera moves, typography, speech cues, audio accents and reveals inside shots. | Each important beat has a start, end, observed action and proposed reconstruction. Label inferred techniques. |
| Audience analyst | Give Jev the comment, parent reply where relevant, and a text description of the reference. Classify target beat, relevance, reaction, keyword fulfilment and uncertainty. A schema-compatible classifier can stand in during the demo. | Useful findings point to evidence. Ambiguous or sparse comments can yield an empty list. |
| Director | Request two or three independent pitches. Pick one against the brief, apply supported comment findings, map each beat to user material or a missing asset. | One versioned timeline specifies shot order, timing, assets, captions and audio. |
| Producer | Use supplied footage first. Generate missing visuals through fal, recording model, parameters and job ID. Compose precise text and diagrams as layers. | Every slot has a playable asset or an explicit fallback the director accepted. |
| Editor | Assemble the timeline in FFmpeg. Mix voice and music, burn captions and honour the selected timing mode. Use beat detection when the user requests music-led cuts. | The exported file decodes, has the planned dimensions and duration, and includes the intended audio. |
| Critic | Inspect frames and audio from the export. Compare caption holds, cut offsets, reveal and intent to the brief, reference and audience evidence. | A note names the timecode, observed flaw, evidence and smallest useful change, or records that the draft passes. |
| Revision | Reuse good assets. Revise the affected shot, caption or timing, then repeat the same check. Limit expensive regeneration to one shot in the demo. | The director can play reference, v1 and v2 and report the actual difference. |

## The handmade crew

Films that have to match a reference's art style are made by hand, in code, by a crew of agents. The recipe is [the film skill](.claude/skills/film/SKILL.md); the engine and a finished example are in [handmade](handmade/README.md). Run it with `node cut36.js "<brief>" --crew` or, inside an assistant session in this checkout, ask for the film skill.

| Role | Action | Done when |
|---|---|---|
| Scout ([film-scout](.claude/agents/film-scout.md)) | Read the owner's saved and liked reels and X bookmarks with `scripts/reach.mjs`, read-only. Download what fits, cut frame sheets, sample palettes, recover generation prompts from threads. | Notes state each chosen reference's rules, with a list of what we take and what we do not copy. |
| Director ([film-director](.claude/agents/film-director.md)) | Write the direction sheet and beat board on the tempo grid. Draw the hardest art first, block every cut, review on frames in three passes: weight, overlap, staging. | A silent render, a timing sheet for the composer and a self-critique exist in `handmade/<slug>/`. |
| Art director ([film-art-director](.claude/agents/film-art-director.md)) | Compare matched frames of reference and render. Return ranked fixes with numbers. Check picture against sound on the final mix. Never edit the film. | A round returns nothing above a nit. |
| Composer ([film-composer](.claude/agents/film-composer.md)) | Score to the timing sheet with the offline synth. Keep every sync time in one `HITS` object. Verify by measurement. | Every hit has an onset on its frame, there is a dip before the one moment, loudness is about -14 LUFS. |
| Colourist ([film-colourist](.claude/agents/film-colourist.md)) | Audit the palette by sampling pixels, check legibility and levels, set grain, make the delivery encodes and crops. | The delivery file passes `handmade/tools/check.mjs`. |

The maker never signs off their own work: a fresh art director reviews each round, and `handmade/tools/check.mjs` measures what can be measured (frozen or black stretches, loudness, peaks, hits against onsets) before anyone spends attention on taste.

## Run records

Use a run ID and immutable draft versions. A reference record holds its canonical URL, creator, platform sound ID or audio label, publication date, format tags, intended use, observation time, views, likes, comments, shares and reposts. Use null for missing measurements. Store the catalogue source and matching method so saved examples are distinguishable from fresh results.

A shot record holds start and end frames, timeline frame rate, reference cue, replacement action, asset ID, crop, transition, caption bounds, audio cue and any comment evidence. Pin user-supplied media, generated assets and the timeline version for rerenders. Resume an existing fal job by its ID after interruption. Check the local cache before submitting another paid generation. Keep credentials in each developer's authenticated client or local secret store.

## Reference library

The team reviewed ten public Reels. The following instructions capture the editing idea to transfer to a new brief. For frame-level replication, analyse the selected source at its native timing.

| Reference | Purpose | Recreation instruction |
|---|---|---|
| [Michael Quoc Ly](https://www.instagram.com/reel/DgDVK5gB_Ul/) | Human-led tutorial and standard | Keep the presenter below the animated evidence. Let a diagram take the full frame for the detail, then cut back to the presenter on the explanation. |
| [Mala Studio](https://www.instagram.com/reel/DdXPWiAoBIK/) | Human-led design tutorial | Introduce one glyph, show its control beside the alphabet, change one parameter and finish on the specimen that proves the change propagated. |
| [Gannon Breslin](https://www.instagram.com/reel/DfcmuumNza-/) | Human-led discovery lesson | Hold the speaker's position steady while each claim gets a legible chart or source example above it. |
| [Willa’s Vlogs](https://www.instagram.com/reel/Df2136ZTtf3/) | Human-led editing standard | Show the timeline beside its visual result, return to the unobstructed face, then expose the layer that explains the next change. |
| [cuca](https://www.instagram.com/reel/Dfa0T6WpmEh/) | Motion design standard | Anchor dates and short copy to a recurring layout. Give each era a distinct atmosphere and enough reading time. |
| [Gangadhar](https://www.instagram.com/reel/DfpKmB5vGmW/) | Motion effects tutorial and standard | Lock pose, crop and subject scale. Change materials per beat and finish with a grid that makes the variants comparable. |
| [Ryan Brooks](https://www.instagram.com/reel/DgH4GAaqd91/) | Motion design standard | Build white wireframes on black, animate one geometric change per shot, and keep the stroke weight and empty space consistent. |
| [engineeredwithin](https://www.instagram.com/reel/DgNncIuxUZg/) | Educational animation standard | Show the tool in use. Ask one question per mechanism, isolate the moving part, label it, reassemble it, then replay the opening action. |
| [Tunde Alao](https://www.instagram.com/reel/DfsBbiwonsX/) | Founder-led launch standard | Open on the founder, enlarge the phone UI for the action, demonstrate the result and return to the founder for the invitation. |
| [Jishnu](https://www.instagram.com/reel/DgILVdpAk7A/) | Cinematic trailer standard | Preserve a centred silhouette through escalating settings and colour changes. Map the transformation to the soundtrack phrase. |

## Discovery calibration

In the team's 28 November 2026 snapshot, Ryan's resource offer had 4,469 comments and 1,980 likes. The drill explainer had 589 comments and 219,495 likes. The first invites a keyword reply. The second offers a repeatable question-and-cutaway format, also seen in the creator's [electric toothbrush explainer](https://www.instagram.com/engineeredwithin1/reel/DgCuODdx5Eb/). Use these as a regression case: a mechanical-explainer brief should retrieve the drill format even when another reference has more comments. The team could verify likes and comments for all ten. Shares, reposts and views were unavailable in that sample.

For live scouting, record the time window and source coverage. Calculate velocity only from repeated observations and share rate only with verified shares and a positive view count. Keep reposts separate. Consult the [Instagram media reference](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/) when implementing provider fields and [TypeSafe’s Jev introduction](https://typesafe.ai/blog/introducing-system-one-models-and-jev) for structured comment decisions.

### Editor delivery to the desktop

Use the pinned petergyang/video-short skill in `vendor/video-short/skills/video-short/SKILL.md` for edits from a raw recording. In Cut36 choose **Finish & share → Open render project**. The run folder contains `cut36-brief.json` with the brief, reference and recipe. Use this folder as the upstream tool's PROJECT. Place each completed MP4 in its `renders/` directory with a new filename. The Editor reads the newest export when opened or when Cut36 regains focus. For other renderers, **Add finished video** imports a movie into the same run. The creator can edit the suggested post caption and share the finished file.
