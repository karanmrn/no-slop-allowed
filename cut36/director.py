"""Choose an editorial treatment and turn a product brief into three linked shots."""

import random
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Treatment:
    name: str
    cues: tuple
    required_cue: str
    art: str
    shots: tuple


# Each sequence has a physical transition or narrative beat connecting its frames.
TREATMENTS = (
    Treatment("The sampled city", ("sampler", "microphone", "pads"), "sampler",
              "Late-night street photography, amber streetlight, charcoal shadows, tight crops.", (
                  ("The city has a beat.", "A cyclist's bell fills the left of frame as a hand holds the pocket sampler's microphone beside it."),
                  ("Catch it.", "Match cut from the bell's circle to a fingertip striking a pad on the same compact sampler."),
                  ("Play it back.", "Pull wide on the musician's hands performing a pattern on the device, the bicycle just visible behind."))),
    Treatment("A beat in three gestures", ("sampler", "sequencer", "pads"), "sampler",
              "Overhead industrial-design study. Warm white tabletop, black hardware and a single red cable.", (
                  ("One sound.", "A key hits the tabletop alongside the sampler's built-in microphone; freeze the instant of contact."),
                  ("Under your fingers.", "Extreme close-up of one finger pressing a square pad, the same key blurred beyond."),
                  ("A pattern of your own.", "Overhead wide of both hands playing different pads on the same sampler; red cable traces a loop."))),
    Treatment("Before the crowd", ("running", "footwear", "sportswear"), "running",
              "Documentary running photography on one rain-dark track before sunrise. Cobalt shadows and floodlight.", (
                  ("Before the crowd.", "At ground level a lone runner tightens one lace under a stadium light. Empty seats beyond."),
                  ("Before the clock.", "Track-level side view of the same athlete's shoe flexing at the line; shoulders just enter frame."),
                  ("There is the first step.", "Rear wide of the athlete breaking into the empty bend, with a clean strip of track below."))),
    Treatment("The extra possession", ("basketball", "athlete", "sportswear"), "basketball",
              "After-hours basketball court, fluorescent green cast, tactile hardwood, long shadows.", (
                  ("One more.", "A basketball rolls out of the lit paint toward the athlete's waiting shoe."),
                  ("Even when it's empty.", "Low side close-up of the same player planting on the hardwood to take the shot. Empty bleachers."),
                  ("Especially then.", "Long wide of ball suspended above the rim and the solitary shooter holding a follow-through."))),
    Treatment("One continuous pour", ("oat", "barista", "milk"), "oat",
              "An intimate East London café, natural window light, caramel and oat tones, soft film grain.", (
                  ("Start with a circle.", "Directly overhead, espresso crema spins in a small ceramic cup."),
                  ("Draw with oat.", "Close side detail of a barista tipping a steel pitcher and laying a white ribbon into that cup."),
                  ("Leave a signature.", "Return overhead to a finished flat white, hand withdrawing, an oat drink carton in the background."))),
    Treatment("Café opening hour", ("coffee", "cafe", "cold brew"), "cold brew",
              "Quiet street photography at café opening time, chalk white, deep coffee brown, a hint of morning blue.", (
                  ("While the street wakes.", "A café worker raises a shutter; the first stripe of morning light reaches the counter."),
                  ("Coffee is ready.", "Same stripe of light crosses a hand setting a chilled can of cold brew on that counter."),
                  ("Take the morning with you.", "Outside view of the first customer carrying the can into morning light."))),
    Treatment("The missing decision", ("meetings", "notes", "summaries"), "notes",
              "Editorial still life about meetings, soft daylight, blue pencil marks and one warm-white desk.", (
                  ("The meeting ends.", "A person's hand closes a laptop halfway, leaving a paper scrap with three hurried marks in focus."),
                  ("The thought stays.", "Match cut to the same three marks arranged into an orderly visual outline beside the laptop."),
                  ("Ask your notes.", "Over-shoulder of the person returning to a tidy meeting summary on screen; use abstract interface shapes."))),
    Treatment("Back to back", ("meeting", "transcribes", "notepad"), "notepad",
              "Analog stop-motion aesthetic on a deep plum desk, cream paper, crisp shadow edges.", (
                  ("Back to back.", "A hand lines up a procession of meeting cards stretching beyond the edge of the desk."),
                  ("A few rough notes.", "The hand pins a tiny handwritten scrap to the last card, under a hard pool of light."),
                  ("A clear summary.", "Top-down composition of those scraps resolved into one structured page beside the open device."))),
)

GENERAL = (
    ("The working detail", "Macro product editorial, natural raking light, deliberate focus shifts.", (
        "Show one specific object, material or interface element central to this product at extreme close range.",
        "Pull back enough to show a person actually using that element to perform the described task.",
        "Show the observable result of that action in context, with the product still recognizable.")),
    ("A moment in use", "Candid observational photography, one consistent setting and subject, available light.", (
        "Open on the real situation in which the intended user needs the product; show a concrete object in their hands.",
        "Show the action the product makes possible in that exact setting, with clear cause and effect.",
        "Frame the immediate result from the user's viewpoint, leaving breathing room around the subject.")),
    ("The visual proof", "Graphic match-cut film, controlled studio light, one dominant shape and an uncluttered background.", (
        "Isolate the defining shape, object or action of the product in a bold composition.",
        "Match that silhouette to a close detail showing the product's described function in use.",
        "Widen to reveal the benefit through a concrete visual consequence of that function.")),
)


def _brief_parts(brief):
    clean = re.sub(r'https?://\S+', '', brief)
    rows = [re.sub(r'^\s*(?:#{1,6}|[-*])\s*', '', row).strip()
            for row in clean.splitlines() if row.strip()]
    rows = [row for row in rows if row and row.lower() != 'url:']
    if not rows:
        raise ValueError("The brief needs a product name or description.")
    title = re.sub(r'^(?:brand|product|title)\s*:\s*', '', rows[0], flags=re.I)
    if len(rows) == 1 or len(title) > 70:
        title = re.split(r'\s+(?:is|makes|offers|helps|lets)\s+|[.!?](?:\s|$)', title, maxsplit=1, flags=re.I)[0]
    title = ' '.join(title.split()[:8]).strip(' ,:;') or 'First cut'
    description = ' '.join(rows[1:]) if len(rows) > 1 else rows[0]
    return title, description


def _evidence_lines(description, title):
    clauses = [part.strip(' ,:;.-') for part in re.split(r'[.!?;:\n]|,\s+(?:and\s+)?|\s+then\s+', description)]
    clauses = [part for part in clauses if part and part.casefold() != title.casefold()]
    # Use source phrases for unfamiliar products, without inventing a slogan or a claim.
    lines = []
    for part in clauses:
        words = part.split()
        if words:
            lines.append(' '.join(words[:7]).rstrip(',;:'))
    return [title, lines[0] if lines else title, lines[-1] if len(lines) > 1 else title]


def plan(brief: str, seed: int) -> dict:
    """Return JSON-ready creative decisions; replaying a seed reproduces the same edit."""
    title, description = _brief_parts(brief)
    normalized = re.sub(r'[^a-z0-9]+', ' ', brief.casefold())
    choices = []
    for treatment in TREATMENTS:
        evidence = [cue for cue in treatment.cues
                    if re.search(r'\b' + re.escape(cue) + r's?\b', normalized)]
        if treatment.required_cue in evidence and len(evidence) >= 2:
            choices.append((treatment, evidence))

    rng = random.Random(seed)
    subject = ""
    if choices:
        # A weaker but well-grounded alternative can yield a fresh cut on a later run.
        selected, cues = rng.choices(choices, weights=[len(hits) ** 2 for _, hits in choices])[0]
        name, art, shots = selected.name, selected.art, selected.shots
        concepts = [item.name for item, _ in choices]
        reason = f"Chose {name} from the brief's cues: {', '.join(cues)}."
    else:
        name, art, directions = rng.choice(GENERAL)
        shots = zip(_evidence_lines(description, title), directions)
        # The supplied description grounds unfamiliar products; brand lettering is composited later.
        subject = re.sub(re.escape(title), 'the product', description, flags=re.I)
        concepts = [item[0] for item in GENERAL]
        reason = f"Chose {name} to demonstrate {title} using the supplied product description."

    beats = []
    for copy, direction in shots:
        beats.append({
            'copy': copy,
            'image_prompt': (
                f"{direction} {art} {subject} "
                "Vertical 9:16 cinematography, full-bleed single photographic frame. "
                "Unlettered props, plain surfaces, natural shadows from edge to edge. "
                "Keep the lower quarter simple and the frame edges clean."
            ),
        })
    return {'title': title, 'concepts': concepts, 'selected_concept': name,
            'rationale': reason, 'beats': beats}
