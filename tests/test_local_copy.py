import unittest

from cut36 import director, editor


class LocalCopyTests(unittest.TestCase):
    def test_workshop_preserves_when_and_where_instead_of_style_directions(self):
        brief = ("Create a short Instagram Reel for a free lino-print workshop in Bristol. "
                 "Saturday 12 December, 10:30–12:00 at Easton Community Centre, Bristol. "
                 "Use quick cuts. End with a warm invitation.")
        plan = director.plan(brief, seed=1)
        self.assertEqual([b["copy"] for b in plan["beats"]],
                         ["free lino-print workshop", "Saturday 12 December · 10:30–12:00",
                          "Easton Community Centre, Bristol"])

    def test_labeled_venue_and_date_survive_multiline_direction(self):
        brief = ("# Bristol Print Workshop\nVenue: St Werburghs City Farm\nDate: 8 May 2027\n"
                 "Time: 2pm\nStyle: follow a hand carving a block")
        copy = [beat["copy"] for beat in director.plan(brief, seed=1)["beats"]]
        self.assertEqual(copy, ["Bristol Print Workshop", "8 May 2027 · 2pm", "St Werburghs City Farm"])

    def test_japanese_wrap_preserves_characters_and_stays_inside_portrait_area(self):
        text = "紙とインクで一枚ずつ手刷りする版画教室。初めての方にも道具の使い方をゆっくり説明します。"
        plan = director.plan("東京版画教室\n" + text, seed=1)
        copy = [beat["copy"] for beat in plan["beats"]]
        self.assertEqual(copy, ["東京版画教室", *text.rstrip("。").split("。")])
        try:
            font = editor._title_font("sans", 38, text)
        except ValueError:
            self.skipTest("No CJK font on this test host.")
        lines = editor._wrap_title(text, font, 564)
        self.assertEqual("".join(lines), text)
        self.assertTrue(all(font.getlength(line) <= 564 for line in lines))
        self.assertNotEqual(bytes(font.getmask("紙")), bytes(font.getmask("刷")))
