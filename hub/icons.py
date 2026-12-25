"""Logo per tegel: eigen upload, anders dat van glassOS, anders van de app zelf, anders uit dashboard-icons."""
import hashlib
import re
import time
import urllib.request
from urllib.parse import urljoin
from . import store

LIMIT = 3 * 1024 * 1024
CATALOG = "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/"
RETRY = 3600
_missing = {}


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


def fetch(url):
    """(inhoud, uiteindelijk adres) of (None, url). Aparte functie zodat tests geen netwerk nodig hebben."""
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "Hub"})
        with urllib.request.urlopen(request, timeout=4) as response:  # noqa: S310 (alleen http en https)
            return response.read(LIMIT + 1), response.geturl()
    except Exception:
        return None, url


def image(data):
    return data if data and len(data) <= LIMIT and kind(data) else None


def from_app(base):
    """Het icoon dat de app zelf meegeeft."""
    found = image(fetch(urljoin(base, "/apple-touch-icon.png"))[0])
    if found:
        return found
    page, where = fetch(base)
    links = re.findall(rb"<link\b[^>]*>", (page or b"")[:200_000], re.I)
    ranked = []
    for tag in links:
        rel = re.search(rb"""rel=["']?([^"'>]+)""", tag, re.I)
        href = re.search(rb"""href=["']?([^"' >]+)""", tag, re.I)
        if rel and href and b"icon" in rel[1].lower() and b"mask" not in rel[1].lower():
            ranked.append((0 if b"apple" in rel[1].lower() else 1, href[1].decode("utf-8", "ignore")))
    for _, href in sorted(ranked, key=lambda r: r[0])[:3]:
        address = urljoin(where, href)
        if address.startswith(("http://", "https://")):
            found = image(fetch(address)[0])
            if found:
                return found
    return None


def from_catalog(names):
    for name in names:
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        if slug:
            found = image(fetch(f"{CATALOG}{slug}.png")[0])
            if found:
                return found
    return None


def uploaded(key):
    return store.data_dir() / "logos" / hashlib.sha256(key.encode()).hexdigest()[:24]


def save(key, data):
    if not image(data):
        raise ValueError
    uploaded(key).parent.mkdir(parents=True, exist_ok=True)
    uploaded(key).write_bytes(data)


def get(tile):
    key = tile["id"]
    if tile["logo"] and uploaded(key).is_file():
        return uploaded(key).read_bytes()
    name = key[2:] if key.startswith("g:") else ""
    if tile["shared_logo"] and name:
        try:
            return (store.glassos_dir() / f"{name}-{tile['shared_logo']}.logo").read_bytes()
        except OSError:
            pass
    stamp = hashlib.sha256(f"{tile['title']}|{tile['href']}|{tile['url']}".encode()).hexdigest()[:24]
    cache = store.data_dir() / "cache" / stamp
    if cache.is_file():
        return cache.read_bytes()
    if time.time() - _missing.get(stamp, 0) < RETRY:
        return None
    address = tile["href"] or tile["url"]
    found = (from_app(address) if address else None) or from_catalog([tile["title"], name])
    if not found:
        _missing[stamp] = time.time()
        return None
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(found)
    return found
