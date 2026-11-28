import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

from cut36 import scout


@unittest.skipUnless(shutil.which("node"), "Node is required for the discovery bridge")
class ScoutBridgeTests(unittest.TestCase):
    def test_forwards_studio_preferences_to_packaged_module(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "server").mkdir()
            (root / "package.json").write_text('{"type":"module"}')
            (root / "server/discovery.js").write_text("""
                export function discover(input) {
                    return {
                        schema: 'cut36.signal/v1', adapter: 'div.trend-discovery',
                        status: 'complete', references: [],
                        query: {format: input.format, recording: input.song, brief: input.brief,
                                footage: input.hasFootage, live: input.live, data: process.env.CUT36_DATA}
                    };
                }
            """)
            with patch.dict(os.environ, {"CUT36_SCOUT_ROOT": directory, "CUT36_SCOUT_LIVE": "0",
                                         "CUT36_DATA": ""}):
                evidence, error = scout.discover("Animate my product", {"format": "motion graphics",
                                                 "music": "Night Drive"}, footage=True)
            self.assertIsNone(error)
            query = evidence["provenance"]["query"]
            self.assertEqual(query["format"], "motion_graphics")
            self.assertEqual(query["recording"], "Night Drive")
            self.assertEqual(query["brief"], "Animate my product")
            self.assertTrue(query["footage"])
            self.assertFalse(query["live"])
            self.assertTrue(Path(query["data"]).is_absolute())
            self.assertFalse(Path(query["data"]).is_relative_to(root))
