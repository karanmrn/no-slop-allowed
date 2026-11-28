> Initial brainstorming brief. See [the current vision](../vision.md) and [desktop design](../desktop/DESIGN.md) for later decisions.

*No Slop Allowed — proposed hackathon build*

36 Labs and fal are asking us to build a system that takes a creative brief, explores ideas, chooses a direction, critiques its output, and improves it. Our idea is a short-form video editor built on FirstMate. You talk to one creative director and its crew handles research, production, and review.

*What someone could ask it to do*

“Make a launch Reel for a Dalston bakery. Make the morning queue feel like a club opening. Use my soundtrack.”

FirstMate finds a trending reference that fits the brief, or you pick one yourself. The goal is a one-to-one match of the *edit*: shot order and duration, cuts, transitions, caption placement, and the timing of the reveal. The footage and copy tell the bakery’s story. For example, a cut from a club stamp to a DJ dropping a record could become a cut from a flour-covered hand to a baker dropping a tray.

*How the crew would work*

1. A scout shortlists TikTok or Instagram references and shows why each fits. Proposed controls include platform, region, time window, ranking metric, and the option to pin a reference.
2. The crew pitches a few ways to tell our story within that edit. FirstMate chooses one, extracts the reference’s shot timings, and maps each shot to the new brief.
3. fal generates missing visuals. You can supply your own clips, product photo, logo, and background music. A timeline renderer assembles the shots. Two proposed audio settings are “follow reference timing” and “cut to my music.”
4. TypeSafe’s Jev helps interpret comments on the reference. Give it the comment, reply context, and a description of the shots. “Had to pause to read the last line” points to a caption problem. “Anyone here in 2026?” offers little editing guidance. Jev can flag uncertain cases. FirstMate makes the creative call.
5. A critic watches the rendered draft and checks whether the intended effect lands. FirstMate revises the specific shot or caption, then shows both versions alongside the reference.

*What we’d demo first*

One brief, one short vertical reference, one soundtrack, and one visible improvement. For example, keep the reference’s final cut on the beat, shorten the caption after the critic finds it hard to read, and play both endings so the room can judge. An earlier two-frame reveal idea could be our smallest test of that critique loop.

*What we’ve checked*

FirstMate already supports one lead agent dispatching a crew. TikTok Creative Center has a public trends view. PySceneDetect can extract cuts and fades, and Creatomate documents rendering from templates with replaceable elements. These are precedents for parts of the workflow. Automated access to ranked footage and comments, especially on Instagram, is still unverified. An uploaded reference and supplied comments would let us test the creative loop independently.

*Team decisions before we build*

• Is matching the timing and structure closely enough our definition of “same edit”? When music conflicts, should reference timing win by default?
• For today’s demo, can we start with an uploaded clip and prioritize TikTok for live discovery, then add Instagram discovery once access is verified?
• Should relevant comments also break ties between references, or only guide revisions after we pick one?
• Which organizer brief and reference clip should we use for the first end-to-end run?

We’re still brainstorming. The public listing gives a 9 am–6 pm event window at Ramen Space, Dalston, and $4,000 in prizes. We haven’t confirmed the submission cutoff, judging rubric, starting briefs, or rules on existing code.

*Links*
Event: https://luma.com/x0qhqiyl
FirstMate: https://github.com/kunchenguid/firstmate
Jev: https://typesafe.ai/blog/introducing-system-one-models-and-jev
TikTok trends: https://ads.tiktok.com/creative/creativeCenter/trends/video
Scene detection: https://www.scenedetect.com/
Template rendering: https://creatomate.com/docs/fundamentals/getting-started/api-automation
