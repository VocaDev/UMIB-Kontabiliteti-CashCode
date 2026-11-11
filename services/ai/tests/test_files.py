from __future__ import annotations

import io

import pytest
from PIL import Image

from conftest import TESTSET, FakeClient, fake_response, png_with_text
from kontix_ai.config import Settings
from kontix_ai.extract import extract_document
from kontix_ai.files import DocumentRejected, detect_media_type, prepare_document


def _pdf(pages: int) -> bytes:
    imgs = [Image.new("1", (60, 80), 1) for _ in range(pages)]
    buf = io.BytesIO()
    imgs[0].save(buf, "PDF", save_all=True, append_images=imgs[1:])
    return buf.getvalue()


def _image(fmt: str, size: tuple[int, int] = (40, 30)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, (255, 255, 255)).save(buf, fmt)
    return buf.getvalue()


@pytest.mark.parametrize(
    ("fmt", "media_type"),
    [("JPEG", "image/jpeg"), ("PNG", "image/png"), ("WEBP", "image/webp")],
)
def test_accepted_image_types(fmt: str, media_type: str, settings: Settings) -> None:
    prepared = prepare_document(_image(fmt), settings)
    assert prepared.media_type == media_type
    assert prepared.content_block["type"] == "image"
    assert prepared.content_block["source"]["media_type"] == media_type


def test_pdf_becomes_a_document_block(settings: Settings) -> None:
    prepared = prepare_document(_pdf(2), settings)
    assert prepared.media_type == "application/pdf"
    assert prepared.pages == 2
    assert prepared.content_block["type"] == "document"


@pytest.mark.parametrize("data", [b"GIF89a....", b"hello world", b"MZ\x90\x00 executable", b"<html></html>"])
def test_other_types_are_rejected(data: bytes, settings: Settings) -> None:
    with pytest.raises(DocumentRejected) as exc:
        prepare_document(data, settings)
    assert exc.value.code == "unsupported_type"


def test_type_comes_from_the_bytes_not_the_name() -> None:
    assert detect_media_type(_image("PNG")) == "image/png"
    with pytest.raises(DocumentRejected):
        detect_media_type(b"just text pretending to be invoice.pdf")


def test_empty_file(settings: Settings) -> None:
    with pytest.raises(DocumentRejected) as exc:
        prepare_document(b"", settings)
    assert exc.value.code == "empty_file"


def test_file_over_10_mb_is_rejected(settings: Settings) -> None:
    data = b"%PDF-1.4\n" + b"0" * (10 * 1024 * 1024)
    assert len(data) > settings.max_file_bytes
    with pytest.raises(DocumentRejected) as exc:
        prepare_document(data, settings)
    assert exc.value.code == "file_too_large"


def test_ten_pages_pass_eleven_do_not(settings: Settings) -> None:
    assert prepare_document(_pdf(10), settings).pages == 10
    with pytest.raises(DocumentRejected) as exc:
        prepare_document(_pdf(11), settings)
    assert exc.value.code == "too_many_pages"


def test_broken_files(settings: Settings) -> None:
    with pytest.raises(DocumentRejected) as exc:
        prepare_document(b"%PDF-1.4\nthis is not a pdf", settings)
    assert exc.value.code == "pdf_unreadable"
    with pytest.raises(DocumentRejected) as exc:
        prepare_document(_image("PNG")[:40], settings)
    assert exc.value.code == "image_unreadable"


def test_large_photos_are_scaled_to_what_the_model_reads(settings: Settings) -> None:
    prepared = prepare_document(_image("PNG", (4000, 1000)), settings)
    assert prepared.resized
    assert prepared.content_block["source"]["media_type"] == "image/jpeg"


def test_rejected_file_never_reaches_the_api() -> None:
    client = FakeClient(fake_response("{}"))
    with pytest.raises(DocumentRejected):
        extract_document(_pdf(11), client=client, settings=Settings())  # type: ignore[arg-type]
    with pytest.raises(DocumentRejected):
        extract_document(b"GIF89a", client=client, settings=Settings())  # type: ignore[arg-type]
    assert client.calls == []


def test_testset_files_are_within_limits(settings: Settings) -> None:
    files = sorted(p for p in TESTSET.iterdir() if p.suffix in (".png", ".pdf"))
    assert len(files) == 50
    for path in files:
        prepare_document(path.read_bytes(), settings)


def test_png_helper_is_valid(settings: Settings) -> None:
    assert prepare_document(png_with_text(["test"]), settings).media_type == "image/png"
