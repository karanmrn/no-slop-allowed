from io import BytesIO
import unittest
from zipfile import ZipFile

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from cut36 import studio_documents as docs


def read(name, raw):
    items = docs.manifest([{"name": name, "size": len(raw)}])
    return docs.extend_brief("Cut brief", items, BytesIO(raw))


class DocumentTest(unittest.TestCase):
    def test_docx_keeps_runs_paragraphs_and_tables(self):
        blob = BytesIO()
        with ZipFile(blob, "w") as archive:
            archive.writestr("word/document.xml", """
                <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                <w:body><w:p><w:r><w:t>Fi</w:t></w:r><w:r><w:t>rst</w:t></w:r></w:p>
                <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Second</w:t></w:r></w:p>
                </w:tc></w:tr></w:tbl></w:body></w:document>""")
        self.assertEqual(read("notes.docx", blob.getvalue()), "Cut brief\n\nFirst\nSecond")

    def test_pdf_reads_selectable_text_and_rejects_blank_pages(self):
        writer = PdfWriter()
        page = writer.add_blank_page(width=300, height=100)
        blank = BytesIO()
        writer.write(blank)
        with self.assertRaisesRegex(ValueError, "run OCR"):
            read("scan.pdf", blank.getvalue())
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 20 40 Td (Featured product) Tj ET")
        page[NameObject("/Contents")] = writer._add_object(stream)
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({NameObject("/F1"): DictionaryObject({
                NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica")})})})
        output = BytesIO()
        writer.write(output)
        self.assertIn("Featured product", read("pitch.PDF", output.getvalue()))

    def test_limits_encoding_and_formats(self):
        with self.assertRaisesRegex(ValueError, "four"):
            docs.manifest([{}] * 5)
        with self.assertRaisesRegex(ValueError, "32,000"):
            read("too-long.txt", b"x" * (docs.MAX_TEXT + 1))
        with self.assertRaisesRegex(ValueError, "UTF-8"):
            read("notes.md", b"\xff")
        with self.assertRaisesRegex(ValueError, "Choose PDF"):
            read("old.doc", b"old")
