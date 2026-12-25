"""Alles wat Hub zelf bewaart staat in één bestand in de datamap."""
import json
import os
import tempfile
import threading
from pathlib import Path

lock = threading.RLock()


def data_dir():
    return Path(os.environ.get("HUB_DATA", "/data"))


def glassos_dir():
    return Path(os.environ.get("HUB_GLASSOS", "/glassos"))


def read_json(path, default):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return default


def load():
    path = data_dir() / "hub.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text())  # beschadigd: liever een fout dan opnieuw "eerste keer instellen"


def save(value):
    data_dir().mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=data_dir(), prefix=".tmp-")
    with os.fdopen(fd, "w") as handle:
        json.dump(value, handle, indent=2, ensure_ascii=False)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp, data_dir() / "hub.json")
