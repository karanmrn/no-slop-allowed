"""Apply optional, attributed trend and audience observations to a creative plan."""

from copy import deepcopy
from math import isfinite
import re
from urllib.parse import urlsplit

from .discovery import _formats, _song_matches
from . import trend_handoff


def _text(value, field, required=False):
    if value is None and not required:
        return ""
    if not isinstance(value, str) or not value.strip() or len(value) > 1500:
        raise ValueError(f"{field} must be a nonempty string of up to 1500 characters")
    return value.strip()


def _records(evidence, key):
    rows = evidence.get(key, [])
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise ValueError(f"{key} must be a list of objects")
    for row in rows:
        url = urlsplit(_text(row.get("source_url"), "source_url", required=True))
        if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password:
            raise ValueError("source_url must be a public HTTP(S) source link")
        yield row


def _count(row, key):
    value = row.get(key)
    if value is not None and (type(value) is not int or value < 0):
        raise ValueError(f"{key} must be a nonnegative integer or null")
    return value


def _opening_focus(reference, audience):
    if reference and reference.get("opening_focus"):
        return reference["opening_focus"]
    # Interpret the opening clause, since later clauses often describe another shot.
    text = (reference["editing_note"] if reference else audience["question"]).casefold()
    clause = re.split(r"[,.;]|\bthen\b", text, maxsplit=1)[0]
    for focus, pattern in (
        ("result", r"\b(result|finished|outcome|after|payoff|reveal)\b"),
        ("detail", r"\b(close|macro|detail|surface|texture|part|pad|strokes)\b"),
        ("context", r"\b(wide|establishing|setting|environment|person|silhouette)\b"),
    ):
        if re.search(pattern, clause):
            return focus
    return "action"


def choose(evidence: dict) -> dict:
    """Choose attributed editorial evidence independently of asset generation."""
    if not isinstance(evidence, dict):
        raise ValueError("signals must be an object")
    preferences = evidence.get("preferences", {})
    if not isinstance(preferences, dict):
        raise ValueError("preferences must be an object")
    filters = {key: _text(preferences.get(key), key) for key in ("format", "music")}
    provenance = evidence.get("provenance")
    from_scout = isinstance(provenance, dict) and provenance.get("schema") == trend_handoff.SCHEMA
    ranked = []
    requested_formats = _formats(filters["format"])
    for item in _records(evidence, "references"):
        style = {key: _text(item.get(key), key) for key in filters}
        note = _text(item.get("editing_note"), "editing_note", required=True)
        metrics = {key: _count(item, key) for key in (
            "views", "followers", "shares", "reposts", "comments", "likes"
        )}
        formats = _formats(style["format"])
        if from_scout:
            formats.update(_formats(item.get("format_name") or ""))
        if requested_formats and not requested_formats.issubset(formats):
            continue
        if filters["music"]:
            sound = item.get("sound_match", {}) if from_scout else {}
            if sound.get("requested") and sound["requested"].casefold() == filters["music"].casefold():
                if sound.get("matched") is not True:
                    continue
            elif (filters["music"].casefold() != style["music"].casefold()
                  and not _song_matches(filters["music"], style["music"])):
                continue
        # A zero denominator or an unreported count cannot support an outperformance claim.
        views, followers = metrics["views"], metrics["followers"]
        ratio = views / followers if followers and views is not None else None
        rates = {key: metrics[key] / views for key in ("reposts", "shares", "comments", "likes")
                 if views and metrics[key] is not None}
        focus = item.get("opening_focus")
        if focus is not None and focus not in ("detail", "action", "result", "context"):
            raise ValueError("opening_focus must be detail, action, result or context")
        ranked.append({
            "source_url": item["source_url"], **style, "editing_note": note,
            **{key: _text(item[key], key) for key in ("creator", "observed", "title") if item.get(key)},
            **({key: item.get(key) for key in ("discovery_rank", "sound_match", "published_at",
                "platform", "evidence_ids", "match_basis", "measurements", "pool", "format_name")} if from_scout else {}),
            "opening_focus": focus, "metrics": metrics, "views_per_follower": ratio, "interaction_rates": rates,
        })

    reasons = []
    reference = None
    if ranked and from_scout:
        best_rank = min(row["discovery_rank"] for row in ranked)
        best = [row for row in ranked if row["discovery_rank"] == best_rank]
        if len(best) == 1:
            reference = best[0]
            reasons.append(f"Discovery ranked this reference #{best_rank} among its candidates.")
            if reference["match_basis"]:
                reasons.append(reference["match_basis"])
        else:
            reasons.append("Discovery assigned the same rank to multiple matching references.")
    elif ranked:
        # Interactions are a tie breaker only when all remaining candidates report
        # the same metric. Never rank an unavailable share count as a zero.
        ratios = [r["views_per_follower"] for r in ranked if r["views_per_follower"] is not None]
        candidates = [r for r in ranked if r["views_per_follower"] == max(ratios)] if ratios else ranked
        if ratios:
            reasons.append(f"Highest measured views per follower among matching references: {max(ratios):.2f}.")
        for metric in ("reposts", "shares", "comments", "likes"):
            if len(candidates) > 1 and all(metric in r["interaction_rates"] for r in candidates):
                best = max(r["interaction_rates"][metric] for r in candidates)
                candidates = [r for r in candidates if r["interaction_rates"][metric] == best]
                reasons.append(f"Compared reported {metric} per view among tied references.")
        if len(candidates) == 1:
            reference = candidates[0]
            reasons.append("Used the selected reference's editing note for the opening shot.")
        else:
            reasons.append("Matching references are tied on the comparable evidence, so no reference was selected.")
    elif evidence.get("references"):
        reasons.append("No supplied reference matched the requested format and music.")

    questions = []
    for item in _records(evidence, "audience"):
        confidence = item.get("confidence")
        if type(confidence) not in (int, float) or not isfinite(confidence) or not 0 <= confidence <= 1:
            raise ValueError("confidence must be a finite number between zero and one")
        if type(item.get("relevant")) is not bool:
            raise ValueError("relevant must be true or false")
        question = _text(item.get("question"), "question", required=True)
        if item["relevant"] and confidence >= 0.7:
            questions.append({"source_url": item["source_url"], "question": question, "confidence": confidence})
    audience = max(questions, key=lambda row: row["confidence"], default=None)
    opening = None
    if reference or audience:
        observation = reference or audience
        focus = _opening_focus(reference, audience)
        opening = {"focus": focus, "source_beat": {"context": 0, "action": 1, "detail": 1, "result": 2}[focus],
                   "reason": reference["editing_note"] if reference else audience["question"],
                   "source_url": observation["source_url"]}
    if audience:
        reasons.append("Used the highest-confidence relevant audience question scoring at least 0.70.")
    return {
        "preferences": {key: value for key, value in filters.items() if value},
        "reference": reference, "audience": audience, "reasoning": reasons,
        "matching_reference_count": len(ranked), "opening": opening,
        "recommendation": "signal" if opening else "story",
    }


def apply_decision(plan: dict, decision: dict) -> dict:
    """Attach the previously chosen evidence to the plan and its shot prompts."""
    selected = deepcopy(plan)
    beats = selected["beats"]
    anchor = min((decision["opening"] or {}).get("source_beat", 0), len(beats) - 1)
    if reference := decision["reference"]:
        beats[anchor]["image_prompt"] += (
            " Adapt this observed editing technique to the opening composition using the brief's own subject: "
            + reference["editing_note"]
        )
    if audience := decision["audience"]:
        audience_beat = min(1, len(beats) - 1) if reference else anchor
        beats[audience_beat]["image_prompt"] += (
            " Show a concrete detail grounded in the product brief that helps answer this audience question: "
            + audience["question"]
        )
    selected["signals"] = decision
    return selected


def apply(plan: dict, evidence: dict) -> dict:
    return apply_decision(plan, choose(evidence))
