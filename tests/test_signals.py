import json
import unittest
from pathlib import Path

from cut36.signals import apply


class SignalTests(unittest.TestCase):
    def setUp(self):
        self.plan = {"beats": [{"image_prompt": f"shot {i}"} for i in range(3)]}
        self.data = json.loads((Path(__file__).parents[1] / "docs/signals.example.json").read_text())

    def test_reference_and_question_guide_the_signal_opening(self):
        ref = self.data["references"][0]
        self.data["references"].insert(0, dict(ref, followers=100000))
        result = apply(self.plan, self.data)
        self.assertEqual(result["signals"]["reference"]["views_per_follower"], 36)
        self.assertNotIn("reposts", result["signals"]["reference"]["interaction_rates"])
        self.assertEqual(result["signals"]["opening"]["source_beat"], 1)
        self.assertIn(ref["editing_note"], result["beats"][1]["image_prompt"])
        self.assertIn(self.data["audience"][0]["question"], result["beats"][1]["image_prompt"])
        self.assertEqual(self.plan["beats"][0]["image_prompt"], "shot 0")

    def test_no_match_and_irrelevant(self):
        self.data["preferences"]["music"] = "different track"
        self.data["audience"][0]["relevant"] = False
        result = apply(self.plan, self.data)
        self.assertEqual(result["beats"], self.plan["beats"])

    def test_missing_followers_and_invalid_evidence(self):
        self.data["references"][0]["followers"] = None
        self.assertIsNone(apply(self.plan, self.data)["signals"]["reference"]["views_per_follower"])
        self.data["references"][0]["shares"] = -1
        with self.assertRaises(ValueError):
            apply(self.plan, self.data)

    def test_performance_swap_changes_the_opening_and_keeps_its_source(self):
        first = dict(self.data["references"][0], creator="baker", observed="2026-11-28", opening_focus="detail")
        second = dict(first, creator="barista", opening_focus="result", followers=1000,
                      source_url="https://example.org/reveal", editing_note="Show the finished drink first.")
        self.data["references"] = [first, second]
        decision = apply(self.plan, self.data)["signals"]
        self.assertEqual((decision["opening"]["focus"], decision["reference"]["creator"]), ("detail", "baker"))
        first["followers"], second["followers"] = second["followers"], first["followers"]
        decision = apply(self.plan, self.data)["signals"]
        self.assertEqual((decision["opening"]["focus"], decision["opening"]["source_url"]), ("result", second["source_url"]))
        self.assertEqual(decision["recommendation"], "signal")
        self.assertEqual(decision["opening"]["source_beat"], 2)
        self.assertIn(second["editing_note"], apply(self.plan, self.data)["beats"][2]["image_prompt"])
        self.assertIsNone(decision["reference"]["metrics"]["reposts"])

    def test_no_defensible_tiebreak_keeps_story_cut(self):
        ref = dict(self.data["references"][0], views=None, followers=None)
        self.data.update(references=[ref, dict(ref, source_url="https://example.org/other")], audience=[])
        decision = apply(self.plan, self.data)["signals"]
        self.assertEqual(decision["matching_reference_count"], 2)
        self.assertEqual(decision["recommendation"], "story")
        self.assertIsNone(decision["opening"])
