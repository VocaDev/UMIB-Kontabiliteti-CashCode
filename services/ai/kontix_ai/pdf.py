"""A small PDF writer for the exports: A4 pages of text and lines, with no new dependency.

Helvetica, Helvetica-Bold and Courier are standard PDF fonts, so nothing is embedded. With
WinAnsiEncoding they draw every Albanian letter (ë, ç, Ë, Ç) and the euro sign. Amounts are set
in Courier, where every character is 0.6 em wide, so a column of amounts lines up on the right.
"""

from __future__ import annotations

PAGE_WIDTH, PAGE_HEIGHT = 595, 842  # A4 in points
MARGIN = 50

_FONTS = {"regular": (b"F1", b"Helvetica"), "bold": (b"F2", b"Helvetica-Bold"), "mono": (b"F3", b"Courier")}
# Characters WinAnsi doesn't have, and their nearest plain form.
_PLAIN = {"−": "-", "–": "-", "—": "-", " ": " ", " ": " ", "\r": " ", "\n": " ", "\t": " "}


def encode(text: str) -> bytes:
    """Text as a PDF string body: WinAnsi (cp1252), with \\, ( and ) escaped. Unknown letters become ?."""
    data = "".join(_PLAIN.get(ch, ch) for ch in text).encode("cp1252", errors="replace")
    return data.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")


def mono_width(text: str, size: float) -> float:
    return len(text) * 0.6 * size


class Document:
    def __init__(self, title: str, landscape: bool = False) -> None:
        self.title = title
        self.width, self.height = (PAGE_HEIGHT, PAGE_WIDTH) if landscape else (PAGE_WIDTH, PAGE_HEIGHT)
        self.pages: list[list[bytes]] = []
        self.new_page()

    def new_page(self) -> None:
        self.pages.append([])
        self.y = self.height - MARGIN

    def text(self, x: float, y: float, text: str, size: float = 9, font: str = "regular") -> None:
        name = _FONTS[font][0]
        self.pages[-1].append(b"BT /%s %.1f Tf %.2f %.2f Td (%s) Tj ET" % (name, size, x, y, encode(text)))

    def amount(self, right: float, y: float, text: str, size: float = 9) -> None:
        """Monospaced text that ends at `right`."""
        self.text(right - mono_width(text, size), y, text, size, "mono")

    def rule(self, x1: float, y1: float, x2: float, y2: float) -> None:
        self.pages[-1].append(b"0.5 w %.2f %.2f m %.2f %.2f l S" % (x1, y1, x2, y2))

    def footers(self, text: str) -> None:
        """`text` and "Faqja 2 nga 5" at the bottom of every page. Call it last, when the pages are known."""
        last = len(self.pages)
        for number, operations in enumerate(self.pages, start=1):
            self.pages.append(operations)  # text() writes on the last page
            page = f"Faqja {number} nga {last}"
            self.text(MARGIN, MARGIN - 22, text, 7.5)
            self.amount(self.width - MARGIN, MARGIN - 22, page, 7.5)
            self.pages.pop()

    def to_bytes(self) -> bytes:
        objects: list[bytes] = [b"", b""]  # 1 the catalog, 2 the page tree: filled in at the end

        def add(body: bytes) -> int:
            objects.append(body)
            return len(objects)

        fonts = b" ".join(
            b"/%s %d 0 R" % (name, add(b"<< /Type /Font /Subtype /Type1 /BaseFont /%s /Encoding /WinAnsiEncoding >>" % base))
            for name, base in _FONTS.values()
        )
        kids = []
        for operations in self.pages:
            stream = b"\n".join(operations)
            content = add(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream))
            kids.append(add(
                b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d %d] /Resources << /Font << %s >> >> /Contents %d 0 R >>"
                % (self.width, self.height, fonts, content)
            ))
        objects[0] = b"<< /Type /Catalog /Pages 2 0 R >>"
        objects[1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (b" ".join(b"%d 0 R" % k for k in kids), len(kids))
        info = add(b"<< /Title (%s) /Producer (Kontix) >>" % encode(self.title))

        out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets = []
        for number, body in enumerate(objects, start=1):
            offsets.append(len(out))
            out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
        xref = len(out)
        out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
        out += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
        out += b"trailer\n<< /Size %d /Root 1 0 R /Info %d 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, info, xref)
        return bytes(out)
