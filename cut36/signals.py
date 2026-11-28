"""Apply optional, attributed trend and audience observations to a creative plan."""

from copy import deepcopy
from math import isfinite
from urllib.parse import urlsplit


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


def apply(plan: dict, evidence: dict) -> dict:
    """Return a new plan, using only reported observations. Empty evidence is valid."""
    if not isinstance(evidence, dict):
        raise ValueError("signals must be an object")
    preferences = evidence.get("preferences", {})
    if not isinstance(preferences, dict):
        raise ValueError("preferences must be an object")
    filters = {key: _text(preferences.get(key), key) for key in ("format", "music")}
    selected = deepcopy(plan)
    ranked = []
    for item in _records(evidence, "references"):
        style = {key: _text(item.get(key), key) for key in filters}
        note = _text(item.get("editing_note"), "editing_note", required=True)
        metrics = {key: _count(item, key) for key in (
            "views", "followers", "shares", "reposts", "comments", "likes"
        )}
        if any(value and value.casefold() != style[key].casefold() for key, value in filters.items()):
            continue
        # A zero denominator or an unreported count cannot support an outperformance claim.
        views, followers = metrics["views"], metrics["followers"]
        ratio = views / followers if followers and views is not None else None
        rates = {key: metrics[key] / views for key in ("reposts", "shares", "comments", "likes")
                 if views and metrics[key] is not None}
        ranked.append({
            "source_url": item["source_url"], **style, "editing_note": note,
            "metrics": metrics, "views_per_follower": ratio, "interaction_rates": rates,
        })

    reasons = []
    reference = None
    if ranked:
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
        reference = candidates[0]
        reasons.append("Used the first matching reference in input order." if len(candidates) > 1
                       else "Used the selected reference's editing note for the opening shot.")
        selected["beats"][0]["image_prompt"] += (
            " Adapt this observed editing technique to the opening composition using the brief's own subject: "
            + reference["editing_note"]
        )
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
    if audience:
        selected["beats"][1]["image_prompt"] += (
            " Show a concrete detail grounded in the product brief that helps answer this audience question: "
            + audience["question"]
        )
        reasons.append("Used the highest-confidence relevant audience question scoring at least 0.70.")
    selected["signals"] = {
        "preferences": {key: value for key, value in filters.items() if value},
        "reference": reference, "audience": audience, "reasoning": reasons,
        "matching_reference_count": len(ranked),
    }
    return selected
