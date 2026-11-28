import unittest

from cut36 import signals, trend_handoff


def reference(rank, category, match_recording):
    return {
        "key": f"instagram:ref{rank}", "url": f"https://example.org/reel/{rank}", "rank": rank,
        "creator": f"user{rank}", "title": "Loaf", "platform": "instagram", "pool": "curated",
        "published_at": "2026-11-08", "observed_at": "2026-11-28",
        "format": {"category": category, "name": "Cutaway", "mechanic": "Reveal the layers."},
        "match": {"basis": "construction fits the brief", "sound": {
            "requested": "Night Drive", "matched": match_recording,
            "audio_label": "Original audio", "basis": "title contains track words"}},
        "mechanics": {"hook": {"device": "Open on the finished product.", "seconds": 1.3}},
        "metrics": {"views": {"value": rank * 1500, "observed_at": "2026-11-28", "source": "post page"},
                    "followers": {"value": 200}, "shares": {"value": None, "source": None, "observed_at": None}},
        "evidence_ids": [f"ev:{rank}:metrics"],
    }


class TrendHandoffTest(unittest.TestCase):
    def setUp(self):
        self.envelope = {
            "schema": "cut36.signal/v1", "adapter": "div.trend-discovery", "status": "partial",
            "query": {"format": "motion_graphics", "recording": "Night Drive"},
            "relaxed": ["Only two posts in the date window."], "observed_at": "2026-11-28T12:30:00Z",
            "coverage": {"sources_unavailable": [{"source": "tiktok-search", "reason": "sign-in required"}]},
            "references": [reference(4, "motion_graphics", True), reference(1, "launch", True),
                           reference(2, "motion_graphics", False), reference(3, "motion_graphics", True)],
            "evidence": [{"id": "ev:3:metrics", "kind": "metric_snapshot"}],
        }

    def test_obeys_format_sound_then_upstream_rank_even_if_other_row_has_more_views(self):
        evidence = trend_handoff.normalize(self.envelope)
        self.assertEqual(evidence["provenance"]["coverage"], self.envelope["coverage"])
        self.assertEqual(evidence["provenance"]["evidence"], self.envelope["evidence"])
        decision = signals.choose(evidence)
        winner = decision["reference"]
        self.assertEqual(decision["matching_reference_count"], 2)
        self.assertEqual((winner["discovery_rank"], winner["creator"]), (3, "user3"))
        self.assertEqual(winner["editing_note"], "Open on the finished product.")
        self.assertEqual(winner["measurements"]["views"]["observed_at"], "2026-11-28")
        self.assertIsNone(winner["metrics"]["shares"])
        self.assertEqual(winner["evidence_ids"], ["ev:3:metrics"])

    def test_unavailable_envelope_and_unmatched_recording_cannot_become_a_signal(self):
        self.envelope.update(status="unavailable")
        evidence = trend_handoff.normalize(self.envelope)
        self.assertEqual(evidence["references"], [])
        self.assertEqual(signals.choose(evidence)["recommendation"], "story")
        self.envelope.update(status="partial", references=[reference(1, "motion_graphics", False)])
        self.assertIsNone(signals.choose(trend_handoff.normalize(self.envelope))["reference"])

    def test_unsupported_contract_is_rejected(self):
        self.envelope.update(schema="cut36.signal/v0")
        with self.assertRaisesRegex(ValueError, "Unsupported"):
            trend_handoff.normalize(self.envelope)
