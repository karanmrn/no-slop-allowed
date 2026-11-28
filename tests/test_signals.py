import json
import unittest
from pathlib import Path

from cut36.signals import apply


class SignalTests(unittest.TestCase):
    def setUp(self):
        self.plan = {"beats": [{"image_prompt": f"shot {i}"} for i in range(3)]}
        self.data = json.loads((Path(__file__).parents[1] / "docs/signals.example.json").read_text())

    def test_reference_and_question_change_distinct_shots(self):
        ref = self.data["references"][0]
        self.data["references"].insert(0, dict(ref, followers=100000))
        result = apply(self.plan, self.data)
        self.assertEqual(result["signals"]["reference"]["views_per_follower"], 36)
        self.assertNotIn("reposts", result["signals"]["reference"]["interaction_rates"])
        self.assertIn(ref["editing_note"], result["beats"][0]["image_prompt"])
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
