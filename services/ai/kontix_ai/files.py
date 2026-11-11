"""File checks that run before any API call.

The type is read from the file's first bytes, never from its name or from what
the uploader claims. Anything that is not JPEG, PNG, WebP or PDF, is larger than
10 MB, or is a PDF with more than 10 pages is rejected here and never reaches
the model.
"""

from __future__ import annotations

import base64
import hashlib
import io
import warnings
from dataclasses import dataclass
from typing import Any

from PIL import Image
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from .config import Settings

# A 10 MB photo has far fewer pixels than this; larger is treated as a decompression bomb.
MAX_IMAGE_PIXELS = 60_000_000


class DocumentRejected(Exception):
    """The file breaks a limit. `code` is stable and safe to show to the user."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class PreparedDocument:
    media_type: str
    sha256: str
    size_bytes: int
    pages: int
    content_block: dict[str, Any]
    resized: bool = False


def detect_media_type(data: bytes) -> str:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    raise DocumentRejected("unsupported_type", "Only JPEG, PNG, WebP and PDF files are accepted.")


def count_pdf_pages(data: bytes) -> int:
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise DocumentRejected("pdf_encrypted", "Password-protected PDFs are not accepted.")
        return len(reader.pages)
    except DocumentRejected:
        raise
    except (PdfReadError, ValueError, KeyError, TypeError) as exc:
        raise DocumentRejected("pdf_unreadable", "The PDF could not be read.") from exc


def _open_image(data: bytes) -> Image.Image:
    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            img = Image.open(io.BytesIO(data))
            img.load()
        return img
    except (Image.DecompressionBombWarning, Image.DecompressionBombError) as exc:
        raise DocumentRejected("image_too_large", "The image has too many pixels.") from exc
    except (OSError, SyntaxError, ValueError) as exc:
        raise DocumentRejected("image_unreadable", "The image could not be read.") from exc


def _b64(data: bytes) -> str:
    return base64.standard_b64encode(data).decode("ascii")


def prepare_document(data: bytes, settings: Settings) -> PreparedDocument:
    """Check the limits and build the content block for the Messages API."""
    if not data:
        raise DocumentRejected("empty_file", "The file is empty.")
    if len(data) > settings.max_file_bytes:
        raise DocumentRejected("file_too_large", "The file is larger than 10 MB.")

    media_type = detect_media_type(data)
    sha256 = hashlib.sha256(data).hexdigest()

    if media_type == "application/pdf":
        pages = count_pdf_pages(data)
        if pages < 1:
            raise DocumentRejected("pdf_unreadable", "The PDF has no pages.")
        if pages > settings.max_pdf_pages:
            raise DocumentRejected("too_many_pages", f"The PDF has {pages} pages; the limit is {settings.max_pdf_pages}.")
        block = {
            "type": "document",
            "source": {"type": "base64", "media_type": media_type, "data": _b64(data)},
        }
        return PreparedDocument(media_type, sha256, len(data), pages, block)

    img = _open_image(data)
    payload, payload_type, resized = data, media_type, False
    if max(img.size) > settings.max_image_edge:
        # Scale down to what the model can see. This changes the resolution
        # only, never the content.
        img = img.convert("RGB")
        img.thumbnail((settings.max_image_edge, settings.max_image_edge), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=90)
        payload, payload_type, resized = buf.getvalue(), "image/jpeg", True
    block = {
        "type": "image",
        "source": {"type": "base64", "media_type": payload_type, "data": _b64(payload)},
    }
    return PreparedDocument(media_type, sha256, len(data), 1, block, resized)
