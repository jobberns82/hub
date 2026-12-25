import json
import sys
import threading
import urllib.error
import urllib.request
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import auth, icons, server  # noqa: E402


@pytest.fixture
def hub(tmp_path, monkeypatch):
    (tmp_path / "glassos").mkdir()
    (tmp_path / "glassos" / "apps.json").write_text(json.dumps({"apps": [
        {"name": "files", "title": "Files", "url": "https://files.example.nl", "port": 8080, "logo": 0},
        {"name": "hub", "title": "Hub", "url": "", "port": 7575, "logo": 0}]}))
    monkeypatch.setenv("HUB_DATA", str(tmp_path / "data"))
    monkeypatch.setenv("HUB_GLASSOS", str(tmp_path / "glassos"))
    monkeypatch.setattr(icons, "fetch", lambda url: (None, url))
    auth._fails.clear()
    web = server.create(0)
    threading.Thread(target=web.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{web.server_port}"
    jar = {}

    def call(path, body=None, headers=None):
        send = {"Content-Type": "application/json", **(headers or {})}
        if jar:
            send.setdefault("Cookie", f"hub={jar['hub']}")
        request = urllib.request.Request(base + path, None if body is None else json.dumps(body).encode(), send)
        try:
            with urllib.request.urlopen(request) as response:
                cookie = response.headers.get("Set-Cookie")
                if cookie:
                    jar["hub"] = cookie.split(";")[0].split("=", 1)[1]
                return response.status, json.loads(response.read() or b"{}")
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read() or b"{}")

    call.jar = jar
    yield call
    web.shutdown()


def setup(hub):
    assert hub("/api/setup", {"name": "Test", "password": "lang-genoeg-123"})[0] == 200


def test_setup_alleen_thuis(hub):
    assert hub("/api/setup", {"password": "lang-genoeg-123"}, {"X-Forwarded-For": "8.8.8.8"})[0] == 403
    assert hub("/api/setup", {"password": "kort"})[0] == 400
    setup(hub)
    assert hub("/api/setup", {"password": "nog-een-keer-123"})[0] == 409


def test_tegels_uit_glassos_en_eigen(hub):
    assert hub("/api/tiles")[0] == 401
    setup(hub)
    tiles = hub("/api/tiles")[1]["tiles"]
    assert [(t["title"], t["url"], t["href"]) for t in tiles] == [("Files", "https://files.example.nl", "http://127.0.0.1:8080")]
    status, made = hub("/api/tile", {"title": "Router", "local": "192.168.1.1", "url": ""})
    assert status == 200
    assert hub("/api/tile", {"title": "Fout", "url": "javascript:alert(1)"})[0] == 400
    assert hub("/api/tile/remove", {"id": "g:files"})[0] == 200
    assert [(t["title"], t["hidden"]) for t in hub("/api/tiles")[1]["tiles"]] == [("Files", True), ("Router", False)]
    assert hub("/api/tile/remove", {"id": made["id"]})[0] == 200


def test_rem_op_gokken(hub):
    setup(hub)
    hub.jar.clear()
    for _ in range(auth.TRIES):
        assert hub("/api/login", {"password": "fout"})[0] == 401
    assert hub("/api/login", {"password": "lang-genoeg-123"})[0] == 429


def test_vreemde_pagina_geweigerd(hub):
    setup(hub)
    assert hub("/api/tile", {"title": "x", "local": "1"}, {"Origin": "https://kwaad.example"})[0] == 403


def test_wachtwoord_wijzigen_logt_anderen_uit(hub):
    setup(hub)
    old = hub.jar["hub"]
    assert hub("/api/settings", {"old": "lang-genoeg-123", "password": "nieuw-wachtwoord-9", "name": "T", "host": "10.0.0.2"})[0] == 200
    assert not auth.valid(old) and auth.valid(hub.jar["hub"])
