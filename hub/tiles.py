"""De tegels: apps uit de lijst van glassOS, eigen links en jouw aanpassingen daarop."""
import re
import secrets
from urllib.parse import urlsplit
from . import auth, store


class Fout(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def shared():
    """Apps die glassOS klaarzet. Hub zelf hoort er niet tussen."""
    listing = store.read_json(store.glassos_dir() / "apps.json", {})
    return [a for a in listing.get("apps", []) if isinstance(a, dict) and a.get("name") and a["name"] != "hub"]


def web_address(value):
    value = str(value or "").strip()
    if not value:
        return ""
    if "://" not in value:
        value = "https://" + value
    if not re.match(r"https?://[^\s\"'<>\\]+$", value):
        raise Fout("Dit is geen geldig adres")
    try:
        parts = urlsplit(value)
        _ = parts.port  # geeft een fout bij onzin na de dubbele punt
    except ValueError:
        raise Fout("Dit is geen geldig adres") from None
    if not parts.hostname:
        raise Fout("Dit is geen geldig adres")
    return value


def local_value(value):
    """Alleen een poort, of een volledig lokaal adres."""
    value = str(value or "").strip()
    if not value or (value.isdigit() and 0 < int(value) < 65536):
        return value
    if value.isdigit():
        raise Fout("Een poort loopt van 1 tot 65535")
    if "://" not in value:
        value = "http://" + value
    return web_address(value)


def local_url(value, host):
    if value.isdigit():
        return f"http://{host}:{value}" if host else ""
    return value


def is_local(url):
    """Een link naar een thuisadres is geen domein."""
    name = urlsplit(url).hostname or ""
    return auth.private(name) or name.endswith((".local", ".lan")) or name == "localhost"


def overview(data=None):
    data = data if data is not None else store.load()
    changes = data.get("tiles", {})
    host = data.get("host", "")
    found = []

    def add(key, base, source):
        mine = changes.get(key, {})
        url = mine.get("url", base.get("url", ""))
        local = mine.get("local", base.get("local", ""))
        if url and is_local(url):
            local, url = local or url, ""
        found.append({"id": key, "source": source, "title": mine.get("title") or base.get("title", ""),
                      "url": url, "local": local, "href": local_url(local, host), "logo": mine.get("logo", 0),
                      "shared_logo": base.get("shared_logo", 0), "hidden": bool(mine.get("hidden"))})

    for app in shared():
        add("g:" + app["name"], {"title": app.get("title") or app["name"], "url": app.get("url", ""),
                                 "local": str(app.get("port") or ""), "shared_logo": app.get("logo", 0)}, "glassos")
    for key in changes:
        if key.startswith("m:"):
            add(key, {}, "eigen")
    return sorted(found, key=lambda t: t["title"].lower())


def save(key, title, url, local):
    title, url, local = str(title).strip()[:60], web_address(url), local_value(local)
    if not title:
        raise Fout("Geef een naam op")
    with store.lock:
        data = store.load()
        changes = data.setdefault("tiles", {})
        if not key:
            if not url and not local:
                raise Fout("Vul een domeinadres of een lokale poort in")
            key = "m:" + secrets.token_hex(6)
        base = next((a for a in shared() if "g:" + a["name"] == key), None)
        if key.startswith("m:"):
            changes.setdefault(key, {}).update(title=title, url=url, local=local)
        elif base:
            # Alleen bewaren wat afwijkt, zodat een wijziging in glassOS vanzelf meekomt.
            mine = changes.setdefault(key, {})
            original = {"title": base.get("title") or base["name"], "url": base.get("url", ""), "local": str(base.get("port") or "")}
            for field, value in (("title", title), ("url", url), ("local", local)):
                if value == original[field]:
                    mine.pop(field, None)
                else:
                    mine[field] = value
        else:
            raise Fout("Deze tegel bestaat niet meer", 404)
        store.save(data)
    return key


def change(key, **values):
    with store.lock:
        data = store.load()
        if key not in [t["id"] for t in overview(data)]:
            raise Fout("Deze tegel bestaat niet meer", 404)
        data.setdefault("tiles", {}).setdefault(key, {}).update(values)
        store.save(data)


def remove(key):
    """Eigen links verdwijnen, apps uit glassOS worden verborgen."""
    if key.startswith("g:"):
        return change(key, hidden=True)
    with store.lock:
        data = store.load()
        data.get("tiles", {}).pop(key, None)
        store.save(data)
