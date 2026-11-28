"""Build and validate the edit timing before submitting paid work."""
import re

DURATIONS = {
    "craft": (4, 5, 3), "archive": (4, 4, 4), "editorial": (3, 5, 4),
    "launch": (3, 5, 4), "pov": (4, 4, 4), "portrait": (5, 4, 3),
}


def plan(brief, treatment):
    title = brief.splitlines()[0].removeprefix("# ").strip() if brief.startswith("# ") else ""
    shots = []
    for purpose, duration in zip(("opening", "demonstration", "payoff"), DURATIONS[treatment]):
        shots.append({"purpose": purpose, "seconds": duration, "overlay": ""})
    shots[-1]["overlay"] = title
    changes = []
    for shot in shots:
        copy = shot["overlay"]
        available = shot["seconds"] - 0.5
        if len(copy.split()) * 0.35 > available or len(copy) > 65:
            shot["overlay"] = ""
            changes.append("Omitted a title too long to read during the final hold.")
        elif re.search(r"\b(game.changing|cutting.edge|revolutionary|next.level)\b", copy, re.I):
            shot["overlay"] = ""
            changes.append("Omitted generic promotional copy.")
    return {"shots": shots, "duration": sum(s["seconds"] for s in shots), "changes": changes}
