"""De tegels: je eigen links, met een adres met domein en een lokale poort."""
import re
import secrets
from urllib.parse import urlsplit
from . import store


class Fout(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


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


def overview(data=None):
    data = data if data is not None else store.load()
    host = data.get("host", "")
    found = [{"id": key, "title": t["title"], "url": t["url"], "local": t["local"],
              "href": local_url(t["local"], host), "logo": t.get("logo", 0)}
             for key, t in data.get("tiles", {}).items()]
    # Jouw volgorde eerst; nieuwe tegels daarachter op naam.
    place = {key: i for i, key in enumerate(data.get("order", []))}
    return sorted(found, key=lambda t: (place.get(t["id"], len(place)), t["title"].lower()))


def set_order(wanted):
    with store.lock:
        data = store.load()
        known = data.get("tiles", {})
        data["order"] = [k for k in dict.fromkeys(map(str, wanted)) if k in known]
        store.save(data)


def save(key, title, url, local):
    title, url, local = str(title).strip()[:60], web_address(url), local_value(local)
    if not title:
        raise Fout("Geef een naam op")
    if not url and not local:
        raise Fout("Vul een domeinadres of een lokale poort in")
    with store.lock:
        data = store.load()
        all_tiles = data.setdefault("tiles", {})
        if key and key not in all_tiles:
            raise Fout("Deze tegel bestaat niet meer", 404)
        key = key or secrets.token_hex(6)
        all_tiles.setdefault(key, {}).update(title=title, url=url, local=local)
        store.save(data)
    return key


def set_logo(key, stamp):
    with store.lock:
        data = store.load()
        data["tiles"][key]["logo"] = stamp
        store.save(data)


def remove(key):
    with store.lock:
        data = store.load()
        data.get("tiles", {}).pop(key, None)
        store.save(data)
