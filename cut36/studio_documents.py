"""Read supporting documents into the text brief consumed by the director."""
from io import BytesIO
from pathlib import Path
import subprocess
import sys
from xml.parsers import expat
from zipfile import BadZipFile, ZipFile
from zlib import error as CompressionError

MAX_FILES = 4
MAX_BYTES = 4 * 1024**2
MAX_TEXT = 32_000
SUFFIXES = {".txt", ".md", ".markdown", ".pdf", ".docx"}


def manifest(value):
    if not isinstance(value, list) or len(value) > MAX_FILES:
        raise ValueError("Attach up to four brief documents.")
    for item in value:
        if not isinstance(item, dict):
            raise ValueError("Invalid document metadata.")
        name, size = item.get("name"), item.get("size")
        if (not isinstance(name, str) or len(name) > 200 or not name.isprintable()
                or "/" in name or "\\" in name or Path(name).suffix.lower() not in SUFFIXES):
            raise ValueError("Choose PDF, Word (.docx), Markdown or plain text files.")
        if type(size) is not int or not 0 < size <= MAX_BYTES:
            raise ValueError(f"{name} must contain data and be at most 4 MiB.")
    return value


def word_text(raw):
    with ZipFile(BytesIO(raw)) as archive:
        part = archive.getinfo("word/document.xml")
        if part.file_size > MAX_BYTES:
            raise ValueError("The Word document is too large. Attach a shorter excerpt.")
        xml = archive.read(part)
    parser = expat.ParserCreate(namespace_separator=" ")
    parts = []
    collecting = False
    namespaces = {"http://schemas.openxmlformats.org/wordprocessingml/2006/main",
                  "http://purl.oclc.org/ooxml/wordprocessingml/main"}

    def start(tag, attrs):
        nonlocal collecting
        namespace, _, local = tag.rpartition(" ")
        if namespace in namespaces:
            if local == "t":
                collecting = True
            elif local in {"tab", "br", "p"}:
                parts.append(" " if local == "tab" else "\n")

    def end(tag):
        nonlocal collecting
        if tag.rpartition(" ")[2] == "t":
            collecting = False

    def reject_doctype(*args):
        raise ValueError("Choose a standard Word (.docx) document.")

    parser.StartDoctypeDeclHandler = reject_doctype
    parser.StartElementHandler, parser.EndElementHandler = start, end
    parser.CharacterDataHandler = lambda chunk: parts.append(chunk) if collecting else None
    parser.Parse(xml, True)
    return "".join(parts)


def pdf_worker(raw):
    from pypdf import PdfReader, overwrite_configuration
    overwrite_configuration(maximum_declared_stream_length=MAX_BYTES,
                            array_based_stream_maximum_output_length=2 * MAX_BYTES,
                            zlib_maximum_output_length=2 * MAX_BYTES,
                            run_length_maximum_output_length=2 * MAX_BYTES,
                            lzw_maximum_output_length=2 * MAX_BYTES,
                            stream_decoding_work_maximum_length=4 * MAX_BYTES)
    reader = PdfReader(BytesIO(raw))
    if reader.is_encrypted:
        raise ValueError("Export an unlocked PDF.")
    if len(reader.pages) > 100:
        raise ValueError("Attach a PDF excerpt of at most 100 pages.")
    pages = []
    length = 0
    for page in reader.pages:
        text = page.extract_text() or ""
        length += len(text) + 1
        if length > MAX_TEXT:
            raise ValueError("Attach a shorter PDF excerpt.")
        pages.append(text)
    return "\n".join(pages)


def pdf_text(raw):
    try:
        result = subprocess.run([sys.executable, __file__], input=raw, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=10)
    except subprocess.TimeoutExpired:
        raise ValueError("PDF extraction timed out. Export a shorter excerpt.") from None
    message = result.stdout.decode("utf-8")
    if result.returncode:
        raise ValueError(message or "Could not read the PDF. Export it again.")
    return message


def extend_brief(brief, documents, stream):
    remaining = MAX_TEXT
    sections = [brief] if brief else []
    for item in documents:
        name, size = item["name"], item["size"]
        raw = stream.read(size)
        if len(raw) != size:
            raise ValueError("The document upload was interrupted.")
        suffix = Path(name).suffix.lower()
        try:
            if suffix == ".pdf":
                text = pdf_text(raw)
            elif suffix == ".docx":
                text = word_text(raw)
            else:
                text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ValueError(f"{name}: save the document as UTF-8 text.") from None
        except (BadZipFile, CompressionError, KeyError, RuntimeError, expat.ExpatError, OSError, EOFError):
            raise ValueError(f"{name}: could not read this Word document. Export it again.") from None
        except ValueError as error:
            raise ValueError(f"{name}: {error}") from None
        text = text.strip()
        if not text or any(ord(ch) < 32 and ch not in "\r\n\t\f" for ch in text):
            raise ValueError(f"{name}: no usable text. Export selectable text or run OCR first.")
        remaining -= len(text)
        if remaining < 0:
            raise ValueError("Documents may contain up to 32,000 characters combined. Attach an excerpt.")
        sections.append(text)
    return "\n\n".join(sections)


if __name__ == "__main__":
    try:
        if sys.platform == "linux":
            import resource
            resource.setrlimit(resource.RLIMIT_AS, (512 * 1024**2, 512 * 1024**2))
        output = pdf_worker(sys.stdin.buffer.read(MAX_BYTES))
    except ImportError:
        sys.stdout.write("Install the Studio requirements to read PDFs.")
        sys.exit(1)
    except ValueError as error:
        sys.stdout.write(str(error)[:200])
        sys.exit(1)
    except Exception:
        sys.stdout.write("Could not read this PDF. Export a text-bearing PDF.")
        sys.exit(1)
    sys.stdout.buffer.write(output.encode("utf-8"))
