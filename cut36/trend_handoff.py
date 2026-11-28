"""Read the ranked signal contract emitted by Div's discovery engine."""

SCHEMA = "cut36.signal/v1"
METRICS = ("views", "likes", "comments", "shares", "reposts", "followers")


def _object(value, name):
    if not isinstance(value, dict):
        raise ValueError(f"{name} must be an object in {SCHEMA}")
    return value


def normalize(envelope):
    """Convert the wire format to studio evidence without repeating the scout's ranking."""
    if envelope.get("schema") != SCHEMA or envelope.get("adapter") != "div.trend-discovery":
        raise ValueError("Unsupported discovery signal schema or adapter.")
    rows = envelope.get("references")
    if not isinstance(rows, list):
        raise ValueError("Discovery references must be a list.")
    status = envelope.get("status")
    if status not in ("complete", "partial", "unavailable"):
        raise ValueError("Unrecognized discovery status.")
    query = _object(envelope.get("query", {}), "query")
    preferences = {k: query[field] for k, field in (("format", "format"), ("music", "recording"))
                   if query.get(field)}
    provenance = {key: envelope[key] for key in ("schema", "adapter", "run_id", "input_version", "mode",
                  "status", "observed_at", "query", "ranking", "coverage", "relaxed", "evidence", "error")
                  if key in envelope}
    references = []
    skipped = []
    for raw in rows if status != "unavailable" else []:
        row = _object(raw, "reference")
        fmt = _object(row.get("format"), "format")
        match = _object(row.get("match"), "match")
        sound = _object(match.get("sound", {}), "match.sound")
        mechanics = _object(row.get("mechanics", {}), "mechanics")
        hook = mechanics.get("hook") or {}
        note = hook.get("device") if isinstance(hook, dict) else hook
        note = note or fmt.get("mechanic") or mechanics.get("grammar")
        if not isinstance(note, str) or not note.strip():
            skipped.append({"key": row.get("key"), "reason": "No observed or inferred editing technique supplied."})
            continue
        rank = row.get("rank")
        if type(rank) is not int or rank < 1:
            raise ValueError("Discovery references require a positive integer rank.")
        metrics = _object(row.get("metrics"), "metrics")
        measurements = {key: _object(metrics[key], key) for key in METRICS if key in metrics}
        ref = {"source_url": row.get("url"), "editing_note": note, "format": fmt.get("category"),
               "creator": row.get("creator"), "title": row.get("title"), "observed": row.get("observed_at"),
               "music": sound.get("audio_label"), "discovery_rank": rank, "sound_match": sound,
               "published_at": row.get("published_at"), "platform": row.get("platform"),
               "evidence_ids": row.get("evidence_ids", []), "match_basis": match.get("basis"),
               "measurements": measurements, "pool": row.get("pool"), "format_name": fmt.get("name")}
        ref.update({key: measurements.get(key, {}).get("value") for key in METRICS})
        references.append(ref)
    if skipped:
        provenance["omitted_references"] = skipped
    return {"references": references, "preferences": preferences, "provenance": provenance,
            "audience": envelope.get("audience", [])}
