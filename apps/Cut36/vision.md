# Cut36

Give a creator one prompt and return an edited short film. If they supply a song, find reference videos that use that recording. If they specify a format, find edits that use it. If they supply both, look for the intersection. The creator talks to one director throughout.

## The first screen

A brief and **Generate** are enough. “Add music or format” reveals removable selections. The same composer accepts footage, product images, logos and a pinned reference. Infer obvious choices from the brief. Offer platform, region and time window when someone wants to refine discovery. Keep crew activity and edit decisions available behind the result.

Example: “Launch my Dalston bakery like a club opening.” A scout finds an edit with a quiet exterior, four quick inserts and a reveal. A wrist stamp becomes a flour-covered hand and a record hitting a turntable becomes a tray hitting the counter. With a song attached, the director first looks for examples using that recording and studies where the reveal falls in the phrase.

## Three kinds of film

| Format | Source material | Fidelity check |
|---|---|---|
| Human-led | Real takes, transcript, demonstrations and B-roll | A punch-in lands on the corresponding word. The evidence on screen supports the speaker's claim. |
| Motion graphics | Designed layers, type, diagrams, animation and sound cues | Compare the order of information, easing, holds, alignment and transitions within a continuous shot. |
| Launch | Product assets, UI capture, founder footage or cinematic imagery | Preserve what is withheld, the first recognisable product frame, the proof and the end card. |

A launch can use motion graphics or a presenter. Record primary purpose and secondary techniques. Record separately whether an example teaches a technique, sets an output standard, or serves both purposes. The crew's public reference index and individual recreation instructions are in [skills.md](skills.md#reference-library).

## Discovery

Retrieve by brief, track identity and format mechanics before ranking engagement. Match sound IDs or verified recording and version where available. For an original upload with no known matches, keep the song, disclose the missing match and use a format-matched reference. Let the creator pin another. Default to reference timing. An optional beat-sync choice retimes eligible cuts to the supplied track.

Record each source, observation time and available metrics. Compare like-aged posts within a platform and format. Repeated observations support growth estimates. Missing values stay unknown. A saved reference set gives the demo a reproducible discovery pool. Label it as a curated library. Live Instagram and TikTok trend search requires a verified data source with coverage for the selected filters.

Comments on the reference inform the first shot map. Jev can classify reactions to the hook, caption, reveal or music, retaining uncertainty and a pointer to the evidence. Keyword replies to a resource offer indicate demand for that resource. A negative comment about an unreadable caption can justify an edit.

## What the team builds first

1. **Director and scout.** Run a FirstMate lead and one scout against the local catalogue. Submit the bakery brief with and without a format. Return a reference, source and selection reason for each. Try a known song and a track with no match.
2. **Reference to timeline.** Pick one short reference with clear beats. Extract cut candidates and inspect frames, speech, motion and sound. Produce a timecoded shot map with the original and replacement action for each beat. Integrate relevant comments before rendering.
3. **First playable export.** Prefer uploaded assets. Use fal for missing shots, deterministic animation for precise graphics and FFmpeg for assembly, captions and audio. Cache generated assets. Verify a vertical MP4 with working audio and a readable ending.
4. **Critique and revision.** Inspect the actual export. Cite the brief, reference beat or audience evidence behind a timecoded issue. Change one item, render again and compare. Keep the stronger version if the change fails.
5. **Demo.** Give the organiser's brief, play the reference, show two pitches and the choice, then play the draft and revision at the same timecode. Explain what changed in one sentence. Cache the media so the demonstration survives a generation delay.

The hackathon target is one reproducible film and one visible improvement. Broader discovery, more renderers and coverage of every format follow that first complete run. Before submission, confirm the organiser's deadline, rubric and conditions for using existing code. [Event brief](https://luma.com/x0qhqiyl)

## Acceptance

A teammate can start with only a prompt, see which source guided the edit, and export a film. Optional guidance changes reference selection. The director can explain how the selected edit serves the brief, identify which comment influenced a shot, and show the result of a revision. Where a comparison is possible, report the actual cut offset in frames, caption duration and reveal timing. One engagement snapshot supports a popularity observation only. Keep measured quantities separate from creative judgments.
