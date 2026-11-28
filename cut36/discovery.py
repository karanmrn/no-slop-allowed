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


def discover(brief: str, plan: dict | None = None, *, music: str = "", format: str = "") -> dict:
    """Retrieve credited candidates before direction. Older callers may supply plan cues."""
    plan = plan or {}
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

    if not candidates:
        provenance["reason"] = "no eligible style matched"
        return evidence

    # A brief cue gives us an editorial reason to include a reel. When the user
    # only names a track or format, the preference itself is sufficient.
    with_cues = [entry for entry in candidates if any(entry[0])]
    eligible = sorted(with_cues or candidates, key=lambda entry: entry[0], reverse=True)
    for _, item, brief_hits, plan_hits in eligible:
        reference = {key: value for key, value in item.items() if key not in {"match_cues", "source", "category"}}
        reference.update(source_url=item["source"], format=item["category"], music=item["audio"],
                         brief_cues=brief_hits, plan_cues=plan_hits)
        evidence["references"].append(reference)
    provenance.update(match="candidates", requested_preferences=preferences.copy())
    if len(eligible) == 1:
        reference = evidence["references"][0]
        provenance.update(match="selected", brief_cues=reference["brief_cues"], plan_cues=reference["plan_cues"])
        evidence["preferences"] = {key: reference[key] for key in preferences}
    return evidence
