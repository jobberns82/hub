"""Zelf geüploade logo's, één per tegel."""
import hashlib
from . import store

LIMIT = 3 * 1024 * 1024


def kind(data):
    for start, name in ((b"\x89PNG", "image/png"), (b"\xff\xd8\xff", "image/jpeg"), (b"GIF8", "image/gif"),
                        (b"\x00\x00\x01\x00", "image/x-icon")):
        if data.startswith(start):
            return name
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    head = data[:600].lstrip().lower()
    if head.startswith((b"<svg", b"<?xml")) and b"<svg" in data[:2000].lower():
        return "image/svg+xml"
    return None


def image(data):
    return data if data and len(data) <= LIMIT and kind(data) else None


def path(key):
    return store.data_dir() / "logos" / hashlib.sha256(key.encode()).hexdigest()[:24]


def save(key, data):
    path(key).parent.mkdir(parents=True, exist_ok=True)
    path(key).write_bytes(data)


def get(key):
    return path(key).read_bytes() if path(key).is_file() else None


def remove(key):
    path(key).unlink(missing_ok=True)
