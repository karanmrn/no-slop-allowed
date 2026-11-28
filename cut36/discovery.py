"""Select a transferable editing reference from the attributed Cut36 snapshot."""

import json
from pathlib import Path
import re


CATALOGUE_URL = (
    "https://github.com/karanmrn/Cut36/blob/0057bec2294c175cbcaa4c6b4fc382e891a9032a/"
    "references/reel-data.json"
)
CATALOGUE = json.loads(Path(__file__).with_name("discovery_catalogue.json").read_text(encoding="utf-8"))
FORMAT_ALIASES = {
    "explainer": "motion graphics",
    "human": "human led",
    "motion": "motion graphics",
    "product launch": "launch",
    "talking head": "human led",
}


def _normalized(text: str) -> str:
    return " ".join(re.findall(r"[^\W_]+", text.casefold()))


def _formats(label: str) -> set[str]:
    normalized = (_normalized(part) for part in label.split("/") if part.strip())
    return {FORMAT_ALIASES.get(part, part) for part in normalized}


def _song_matches(request: str, audio: str) -> bool:
    if not audio or audio.casefold() == "original audio":
        return False
    # The catalogue's bullet separates performer and song title. Match the
    # whole credited label or the song title when the user omits the performer.
    return _normalized(request) in {_normalized(audio), _normalized(audio.rsplit("•", 1)[-1])}


def _hits(cues: list[str], text: str) -> list[str]:
    padded = f" {_normalized(text)} "
    return [cue for cue in cues if f" {_normalized(cue)} " in padded]


def discover(brief: str, plan: dict, *, music: str = "", format: str = "") -> dict:
    """Return zero or one signals-ready reference with snapshot provenance.

    Explicit preferences constrain selection. Brief cues outweigh plan cues.
    An ambiguous or unsupported choice yields no reference. Engagement counts
    are historical observations and do not enter the matching score.
    """
    preferences = {key: value.strip() for key, value in (("music", music), ("format", format)) if value.strip()}
    provenance = {"catalogue": CATALOGUE_URL, "method": "curated catalogue relevance", "match": "none"}
    evidence = {"references": [], "preferences": preferences, "provenance": provenance}

    requested_formats = _formats(preferences.get("format", ""))
    requested_song = preferences.get("music", "")
    plan_text = " ".join(plan.get(key, "") for key in ("selected_concept", "edit_profile")
                         if isinstance(plan.get(key), str))
    candidates = []
    for item in CATALOGUE:
        cues = item.get("match_cues")
        if not cues or not requested_formats.issubset(_formats(item["category"])):
            continue
        if requested_song and not _song_matches(requested_song, item["audio"]):
            continue
        brief_hits = _hits(cues, brief)
        plan_hits = _hits(cues, plan_text)
        score = (len(brief_hits), len(plan_hits))
        if any(score) or preferences:
            candidates.append((score, item, brief_hits, plan_hits))

    best = max((candidate[0] for candidate in candidates), default=None)
    matches = [candidate for candidate in candidates if candidate[0] == best]
    if len(matches) != 1:
        provenance["reason"] = "ambiguous match" if matches else "no eligible style matched"
        return evidence

    _, item, brief_hits, plan_hits = matches[0]
    reference = {key: value for key, value in item.items() if key not in {"match_cues", "source", "category"}}
    reference.update(source_url=item["source"], format=item["category"], music=item["audio"])
    evidence["references"] = [reference]
    # signals.apply checks exact field values. Preserve the user's spelling in
    # the trace and give that consumer the selected row's canonical labels.
    provenance.update(match="selected", brief_cues=brief_hits, plan_cues=plan_hits,
                      requested_preferences=preferences.copy())
    evidence["preferences"] = {key: reference[key] for key in preferences}
    return evidence
