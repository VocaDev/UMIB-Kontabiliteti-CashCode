"""Download a document from Supabase Storage (the `documents` bucket).

`kontix_worker` is a database role, and Storage is not reachable with SQL, so the worker
needs a Storage key. It is a secret that may read every bucket: it lives only in the Render
dashboard and is used here for one thing, reading the file a job points to.
"""

from __future__ import annotations

import urllib.parse
import urllib.request


class SupabaseFiles:
    def __init__(self, base_url: str, secret_key: str, max_bytes: int, timeout: float = 30.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.secret_key = secret_key
        self.max_bytes = max_bytes
        self.timeout = timeout

    def download(self, storage_path: str) -> bytes:
        """`storage_path` is "<bucket>/<object path>", as documents.storage_path holds it."""
        bucket, _, name = storage_path.partition("/")
        if not bucket or not name or ".." in storage_path.split("/"):
            raise ValueError("bad storage path")
        url = f"{self.base_url}/storage/v1/object/{urllib.parse.quote(bucket)}/{urllib.parse.quote(name)}"
        request = urllib.request.Request(
            url, headers={"apikey": self.secret_key, "Authorization": f"Bearer {self.secret_key}"}
        )
        with urllib.request.urlopen(request, timeout=self.timeout) as response:  # noqa: S310 - https URL from our own settings
            # One byte more than the limit, so an oversized file is rejected by the file checks, not silently cut.
            return response.read(self.max_bytes + 1)
