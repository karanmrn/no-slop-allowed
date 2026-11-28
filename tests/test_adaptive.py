import json
import unittest
from unittest.mock import patch

from cut36 import adaptive


class AdaptiveTests(unittest.TestCase):
    brief = 'Pebble is a soil sensor. It shows when pots need water.'

    def sample(self):
        return {
            'title': 'Pebble', 'winner': 1, 'style': 'graphic', 'rationale': 'Show moisture at root level.',
            'concepts': [
                {'name': 'Dust', 'opening': 'Dry cracks fill the frame.', 'evidence': 'soil sensor'},
                {'name': 'Root line', 'opening': 'Cutaway of the root ball.', 'evidence': 'pots need water'},
            ],
            'beats': [
                {'copy': 'Look below.', 'image_prompt': 'Pebble in a ceramic pot beside the roots, with oblique window light.'},
                {'copy': 'Dry at the roots.', 'image_prompt': 'Cutaway of soil with the ceramic pot and a dry root crossing the sensor.'},
                {'copy': 'Water when it counts.', 'image_prompt': 'Water seeps through the ceramic pot in a close view. https://pebble.example'},
            ],
        }

    def invoke(self, data, decision=None):
        with patch.dict('os.environ', {'FAL_KEY': 'test-credential'}), patch.object(
            adaptive, 'queue_json', return_value=data
        ) as fetch:
            plan, receipt = adaptive.choose(self.brief, 59, decision)
        endpoint, arguments = fetch.call_args.args
        self.assertEqual(endpoint, adaptive.ENDPOINT)
        self.assertEqual(receipt['arguments'], arguments)
        self.assertNotIn('test-credential', json.dumps(receipt))
        return plan, receipt

    def test_plan_and_receipt(self):
        sample = self.sample()
        plan, receipt = self.invoke({'output': '```json\n' + json.dumps(sample) + '\n```'})
        self.assertEqual(plan['selected_concept'], 'Root line')
        self.assertEqual(plan['edit_profile'], 'The visual proof')
        self.assertIn('Dry cracks', receipt['result']['output'])
        for beat in plan['beats']:
            self.assertNotIn('pebble', beat['image_prompt'].lower())
            self.assertNotIn('https://', beat['image_prompt'])

    def test_invalid_contracts(self):
        for mutation in [
            lambda d: d.update(winner=-1), lambda d: d.update(style='undefined'),
            lambda d: d['concepts'][0].update(evidence='invented award'),
            lambda d: d['beats'][0].update(copy='A '*40),
            lambda d: d['beats'].pop(), lambda d: d.update(title='Invented'),
        ]:
            sample = self.sample()
            mutation(sample)
            with self.assertRaisesRegex(RuntimeError, 'invalid plan'):
                self.invoke({'output': json.dumps(sample)})
        for envelope in [[], {}, {'partial': True}, {'output': None}, {'output': 'not-json'}]:
            with self.assertRaisesRegex(RuntimeError, 'invalid plan'):
                self.invoke(envelope)

    def test_missing_key(self):
        with patch.dict('os.environ', {'FAL_KEY': ''}), self.assertRaisesRegex(RuntimeError, 'FAL_KEY'):
            adaptive.choose(self.brief, 0)

    def test_transport_failure(self):
        with patch.dict('os.environ', {'FAL_KEY': 'test-credential'}), patch.object(
            adaptive, 'queue_json', side_effect=RuntimeError('fal creative direction failed (HTTP 503).')
        ), self.assertRaisesRegex(RuntimeError, '503'):
            adaptive.choose(self.brief, 4)

    def test_director_receives_evidence_separately_from_product_facts(self):
        decision = {"opening": {"focus": "result"}, "reference": {"editing_note": "Show the green leaves first."}}
        _, receipt = self.invoke({"output": json.dumps(self.sample())}, decision)
        request = json.loads(receipt["arguments"]["prompt"])
        self.assertEqual(request["brief"], self.brief)
        self.assertEqual(request["editorial_evidence"]["opening_focus"], "result")
        invented = self.sample()
        invented["concepts"][0]["evidence"] = decision["reference"]["editing_note"]
        with self.assertRaisesRegex(RuntimeError, "invalid plan"):
            self.invoke({"output": json.dumps(invented)}, decision)
