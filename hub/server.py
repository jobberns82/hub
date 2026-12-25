"""Kleine webserver zonder extra onderdelen."""
import base64
import binascii
import json
import mimetypes
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from . import auth, icons, store, tiles
from .tiles import Fout

CODE = Path(__file__).resolve().parents[1]
WEB = CODE / "web"
COOKIE = "hub"
BODY_LIMIT = 5 * 1024 * 1024
MINIMUM = 10
CSP = ("default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
       "frame-ancestors 'none'; base-uri 'none'; form-action 'self'")


def version():
    return (CODE / "VERSIE").read_text().strip()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "Hub"
    sys_version = ""
    timeout = 30

    def log_message(self, *_args):
        pass

    def send(self, status, body=b"", kind="application/json", headers=()):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        sent = [name for name, _ in headers]
        if "Content-Security-Policy" not in sent:
            self.send_header("Content-Security-Policy", CSP)
        if "Cache-Control" not in sent:
            self.send_header("Cache-Control", "no-store")
        for name, value in headers:
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json(self, value, status=200, headers=()):
        self.send(status, json.dumps(value).encode(), headers=headers)

    def token(self):
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
        except Exception:
            return ""
        return cookie[COOKIE].value if COOKIE in cookie else ""

    def session_cookie(self, token, age=auth.DAYS * 86400):
        secure = "; Secure" if self.headers.get("X-Forwarded-Proto") == "https" else ""
        return ("Set-Cookie", f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={age}{secure}")

    def home(self):
        return auth.at_home(self.client_address[0], self.headers.get("Host", ""),
                            self.headers.get("X-Forwarded-For", ""))

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        try:
            url = urlsplit(self.path)
            if url.path == "/api/session":
                return self.session()
            if url.path.startswith("/api/"):
                if not auth.valid(self.token()):
                    raise Fout("Log opnieuw in", 401)
                if url.path == "/api/tiles":
                    return self.json({"tiles": tiles.overview(), "host": store.load().get("host", "")})
                if url.path == "/api/icon":
                    return self.icon(parse_qs(url.query).get("id", [""])[0])
                raise Fout("Niet gevonden", 404)
            return self.file(url.path)
        except Fout as error:
            self.json({"error": str(error)}, error.status)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as error:
            print(f"Fout bij {self.path}: {error!r}", flush=True)
            self.json({"error": "Er ging iets mis"}, 500)

    def file(self, path):
        name = "index.html" if path == "/" else path.lstrip("/")
        target = (WEB / name).resolve()
        if WEB.resolve() not in target.parents or not target.is_file():
            return self.send(404, b"Niet gevonden", "text/plain; charset=utf-8")
        kind = "application/manifest+json" if target.suffix == ".webmanifest" else mimetypes.guess_type(target.name)[0]
        self.send(200, target.read_bytes(), kind or "application/octet-stream", [("Cache-Control", "no-cache")])

    def session(self):
        data = store.load()
        signed = auth.valid(self.token())
        self.json({"setup": "password" not in data, "home": self.home(), "signed": signed,
                   "name": data.get("name", "") if signed else "", "version": version()})

    def icon(self, key):
        tile = next((t for t in tiles.overview() if t["id"] == key), None)
        found = icons.get(key) if tile and tile["logo"] else None
        if not found:
            raise Fout("Geen logo", 404)
        self.send(200, found, icons.kind(found) or "application/octet-stream",
                  [("Cache-Control", "private, max-age=86400"),
                   ("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")])

    def body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length < 0 or length > BODY_LIMIT:
            self.close_connection = True
            raise Fout("Te groot", 413)
        raw = self.rfile.read(length)
        # Alleen verzoeken van de eigen pagina.
        origin = self.headers.get("Origin")
        if origin and urlsplit(origin).netloc != self.headers.get("Host"):
            raise Fout("Niet toegestaan", 403)
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            raise Fout("Niet toegestaan", 415)
        try:
            value = json.loads(raw or b"{}")
        except ValueError:
            raise Fout("Ongeldig verzoek") from None
        if not isinstance(value, dict):
            raise Fout("Ongeldig verzoek")
        return value

    def do_POST(self):
        try:
            data = self.body()
            path = urlsplit(self.path).path
            if path == "/api/setup":
                return self.first_run(data)
            if path == "/api/login":
                return self.login(data)
            if not auth.valid(self.token()):
                raise Fout("Log opnieuw in", 401)
            self.signed(path, data)
        except Fout as error:
            self.json({"error": str(error)}, error.status)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as error:
            print(f"Fout bij {self.path}: {error!r}", flush=True)
            self.json({"error": "Er ging iets mis"}, 500)

    def new_password(self, value):
        value = str(value or "")
        if len(value) < MINIMUM:
            raise Fout(f"Gebruik minstens {MINIMUM} tekens")
        return auth.hash_password(value[:200])

    def first_run(self, data):
        if not self.home():
            raise Fout("Stel Hub de eerste keer in via het lokale adres", 403)
        password = self.new_password(data.get("password"))
        with store.lock:
            current = store.load()
            if "password" in current:
                raise Fout("Hub is al ingesteld", 409)
            host = self.headers.get("Host", "")
            current.update(password=password, name=str(data.get("name", "")).strip()[:40],
                           host=urlsplit("//" + host).hostname or "")
            if ":" in current["host"]:
                current["host"] = f"[{current['host']}]"
            store.save(current)
        self.json({}, headers=[self.session_cookie(auth.new_session())])

    def login(self, data):
        address = auth.client(self.client_address[0], self.headers.get("X-Forwarded-For", ""))
        wait = auth.blocked(address, self.home())
        if wait:
            raise Fout(f"Te veel pogingen. Probeer het over {wait} minuten opnieuw", 429)
        stored = store.load().get("password")
        if not stored or not auth.check(str(data.get("password", ""))[:200], stored):
            auth.failed(address)
            time.sleep(0.5)
            raise Fout("Onjuist wachtwoord", 401)
        auth.passed(address)
        self.json({}, headers=[self.session_cookie(auth.new_session())])

    def signed(self, path, data):
        key = str(data.get("id", ""))
        if path == "/api/logout":
            auth.end(self.token())
            return self.json({}, headers=[self.session_cookie("", 0)])
        if path == "/api/tile":
            logo = data.get("logo")
            raw = None
            if logo:
                try:
                    raw = base64.b64decode(str(logo).split(",", 1)[-1], validate=True)
                except (binascii.Error, ValueError):
                    raise Fout("Het logo kon niet worden gelezen") from None
                if not icons.image(raw):
                    raise Fout("Gebruik een plaatje van hooguit 3 MB als logo")
            key = tiles.save(key, data.get("title", ""), data.get("url", ""), data.get("local", ""))
            if raw:
                icons.save(key, raw)
                tiles.set_logo(key, int(time.time()))
            return self.json({"id": key})
        if path == "/api/tile/remove":
            tiles.remove(key)
            icons.remove(key)
            return self.json({})
        if path == "/api/order":
            ids = data.get("ids")
            if not isinstance(ids, list):
                raise Fout("Ongeldig verzoek")
            tiles.set_order(ids)
            return self.json({})
        if path == "/api/settings":
            return self.settings(data)
        raise Fout("Niet gevonden", 404)

    def settings(self, data):
        host = str(data.get("host", "")).strip()
        if host and not all(c.isalnum() or c in ".-:[]" for c in host):
            raise Fout("Vul alleen het IP-adres in, zonder http")
        new = data.get("password")
        with store.lock:
            current = store.load()
            if new:
                if not auth.check(str(data.get("old", ""))[:200], current["password"]):
                    raise Fout("Het huidige wachtwoord klopt niet")
                current["password"] = self.new_password(new)
                current["sessions"] = {}
            current.update(name=str(data.get("name", "")).strip()[:40], host=host)
            store.save(current)
        headers = [self.session_cookie(auth.new_session())] if new else []
        self.json({}, headers=headers)


def create(port):
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)  # noqa: S104 (in een container)
    server.daemon_threads = True
    return server
