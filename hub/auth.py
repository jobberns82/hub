"""Eén wachtwoord, sessies en een rem op gokken."""
import hashlib
import hmac
import ipaddress
import os
import secrets
import time
from . import store

DAYS = 30
TRIES, WINDOW, TOTAL = 5, 15 * 60, 30
_fails = []  # (tijd, adres)


def hash_password(password, salt=None):
    salt = salt or os.urandom(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1)
    return f"{salt.hex()}:{key.hex()}"


def check(password, stored):
    salt, _ = stored.split(":")
    return hmac.compare_digest(hash_password(password, bytes.fromhex(salt)), stored)


def private(address):
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    ip = getattr(ip, "ipv4_mapped", None) or ip
    return ip.is_private or ip.is_loopback


def at_home(peer, host, forwarded):
    """Rechtstreeks op het lokale adres, dus niet via een proxy of domein."""
    name = host.rsplit(":", 1)[0].strip("[]") if host.count(":") != 1 else host.split(":")[0]
    return not forwarded and private(peer) and (name == "localhost" or private(name))


def client(peer, forwarded):
    """Achter de proxy is het laatste adres in X-Forwarded-For de echte bezoeker."""
    if forwarded and private(peer):
        return forwarded.split(",")[-1].strip()
    return peer


def blocked(address, home):
    """Minuten wachten, of 0. Thuis op het lokale adres telt alleen het eigen adres."""
    now = time.time()
    _fails[:] = [f for f in _fails if now - f[0] < WINDOW]
    own = [t for t, a in _fails if a == address]
    if len(own) >= TRIES:
        start = own[0]
    elif not home and len(_fails) >= TOTAL:
        start = _fails[0][0]
    else:
        return 0
    return max(1, int((start + WINDOW - now) // 60) + 1)


def failed(address):
    _fails.append((time.time(), address))


def passed(address):
    _fails[:] = [f for f in _fails if f[1] != address]


def _digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def new_session():
    token = secrets.token_urlsafe(32)
    with store.lock:
        data = store.load()
        now = time.time()
        sessions = {k: v for k, v in data.get("sessions", {}).items() if v > now}
        sessions[_digest(token)] = now + DAYS * 86400
        data["sessions"] = sessions
        store.save(data)
    return token


def valid(token):
    return bool(token) and store.load().get("sessions", {}).get(_digest(token), 0) > time.time()


def end(token):
    with store.lock:
        data = store.load()
        data.get("sessions", {}).pop(_digest(token), None)
        store.save(data)
