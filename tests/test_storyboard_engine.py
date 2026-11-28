import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from cut36 import storyboard_engine


@unittest.skipUnless(shutil.which("node"), "Node is required to exercise the storyboard CLI contract")
class StoryboardEngineTests(unittest.TestCase):
    def test_stages_crew_movie_and_preserves_its_trace(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            engine = root / "engine"
            (engine / "node_modules/@fal-ai/client").mkdir(parents=True)
            (engine / "package.json").write_text('{"type":"module"}')
            (engine / "cut36.js").write_text("""
                import fs from 'node:fs';
                import path from 'node:path';
                import {execFileSync} from 'node:child_process';
                const input = process.argv[2];
                const out = path.join(process.argv[process.argv.indexOf('--out') + 1], path.parse(input).name);
                fs.mkdirSync(out, {recursive:true});
                if (process.argv[process.argv.indexOf('--type') + 1] !== 'launch') process.exit(2);
                console.log('[00:00:00] — production');
                fs.writeFileSync(path.join(out,'traces.json'), JSON.stringify({steps:[{name:'crew fixture'}]}));
                const movie = path.join(out, 'final.mp4');
                if (fs.readFileSync(input, 'utf8').includes('invalid film')) {
                    fs.writeFileSync(movie, 'broken');
                } else {
                    execFileSync('ffmpeg', ['-v','error','-f','lavfi','-i','color=size=96x128:duration=0.5',
                        '-f','lavfi','-i','sine=duration=0.5','-c:v','libx264','-c:a','aac',movie]);
                }
            """)
            with patch.object(storyboard_engine, "ENGINE", engine), patch.dict(os.environ, FAL_KEY="fixture"):
                good = root / "brief-12345678"
                storyboard_engine.render("Launch a water bottle", good, reference_format="launch")
                self.assertTrue((good / "final.mp4").is_file())
                trace = json.loads((good / "traces.json").read_text())
                self.assertEqual(trace["status"], "complete")
                self.assertEqual(trace["steps"], [{"name": "crew fixture"}])
                broken = root / "brief-abcdef12"
                with self.assertRaises(subprocess.CalledProcessError):
                    storyboard_engine.render("invalid film", broken, reference_format="launch")
                self.assertFalse((broken / "final.mp4").exists())
                self.assertEqual(json.loads((broken / "traces.json").read_text())["status"], "failed")
