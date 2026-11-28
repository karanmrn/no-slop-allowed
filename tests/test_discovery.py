import unittest

from cut36 import discovery, signals


class DiscoveryTest(unittest.TestCase):
    def setUp(self):
        self.plan = {"beats": [{"image_prompt": "Show the product in use."}]}

    def test_maps_a_cutaway_brief_to_an_attributed_reference(self):
        evidence = discovery.discover("Show a cutaway of a motor and gears.", self.plan)
        reference, = evidence["references"]
        self.assertEqual(reference["creator"], "engineeredwithin1")
        self.assertEqual(reference["likes"], 219495)
        self.assertEqual(reference["observed"], "2026-11-28")
        self.assertTrue(all(reference[metric] is None for metric in ("views", "followers", "reposts", "shares")))
        enriched = signals.apply(self.plan, evidence)
        self.assertEqual(enriched["signals"]["reference"]["source_url"], reference["source_url"])
        self.assertIsNone(enriched["signals"]["reference"]["views_per_follower"])
        self.assertIn(reference["editing_note"], enriched["beats"][0]["image_prompt"])
        self.assertEqual(self.plan["beats"][0]["image_prompt"], "Show the product in use.")

    def test_normalizes_format_to_a_real_reference_and_uses_the_plan(self):
        plan = {"selected_concept": "Wireframe reveal", "beats": self.plan["beats"]}
        evidence = discovery.discover("Reveal a pendant.", plan, format="motion graphics")
        reference, = evidence["references"]
        self.assertEqual(reference["creator"], "ryan_bro0ks")
        self.assertEqual(evidence["preferences"]["format"], reference["format"])
        self.assertEqual(signals.apply(plan, evidence)["signals"]["matching_reference_count"], 1)

    def test_matches_named_song_without_claiming_an_unknown_audio_label(self):
        evidence = discovery.discover("Introduce a product.", self.plan, music="shiv tandav stotram", format="trailer")
        reference, = evidence["references"]
        self.assertEqual(reference["creator"], "jishnuvwxyz")
        self.assertEqual(evidence["preferences"]["music"], reference["music"])
        self.assertEqual(signals.apply(self.plan, evidence)["signals"]["matching_reference_count"], 1)
        self.assertEqual(discovery.discover("Wireframe reveal", self.plan, music="Original audio")["references"], [])
        self.assertEqual(discovery.discover("Wireframe reveal", self.plan, music="My unknown track")["references"], [])

    def test_abstains_for_editing_tutorials_unknowns_and_conflicting_preferences(self):
        for brief in ("Show an editing timeline", "Build a wug", "Explain kerning using a typeface tutorial"):
            with self.subTest(brief=brief):
                evidence = discovery.discover(brief, self.plan)
                self.assertEqual(evidence["references"], [])
                self.assertEqual(evidence["provenance"]["match"], "none")
        self.assertEqual(discovery.discover("Show motor gears", self.plan, format="unknown format")["references"], [])
        self.assertEqual(discovery.discover("Show a product", self.plan, music="Shiv Tandav Stotram",
                                           format="human-led")["references"], [])
