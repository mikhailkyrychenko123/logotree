"""Account entry point for Logo Tree. Run behind its HTTPS reverse proxy."""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
import uuid
from contextlib import contextmanager
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

ORIGIN = os.getenv("ACCOUNT_ORIGIN", "https://logotree.basturma.kiev.ua")
DB = os.getenv("ACCOUNT_DB", "/var/lib/logotree-account/accounts.sqlite3")
GAME = "/phaser2/tree-flight-workbook-v6.html?stress=1&tree=svg&labels=1&layer3=products&productsFromZoom=1.7&mosaics=server&flight=1&mode=game"
OFFICE = "/phaser2/flight-league-preview-20261213-homes/office-map-test/"
DESTINATIONS = {
    "/tree-flight.html": GAME,
    "/tree-catalog.html": GAME.replace("flight=1&mode=game", "flight=0&mode=tree"),
    "/your-office.html": OFFICE + "index.html",
    "/office-raid.html": OFFICE + "battle/index.html",
}
SITE_KEY = os.getenv("RECAPTCHA_SITE_KEY", "")
CAPTCHA_SECRET = os.getenv("RECAPTCHA_SECRET_KEY", "")
GOOGLE_ID = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
CALLBACK = ORIGIN + "/auth/google/callback"
SESSION_AGE = 7 * 86400


@contextmanager
def database():
    connection = sqlite3.connect(DB, timeout=10)
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def init():
    with database() as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS account (
                id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
                password TEXT, google_sub TEXT UNIQUE
            );
            CREATE TABLE IF NOT EXISTS session (
                token TEXT PRIMARY KEY, account_id TEXT NOT NULL, expires INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS oauth (
                state TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS limits (
                bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL
            );
        """)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=32768, r=8, p=1, maxmem=64 * 1024 * 1024).hex()


def upstream(url, fields=None, headers=None):
    data = urlencode(fields).encode() if fields is not None else None
    with urlopen(Request(url, data=data, headers=headers or {}), timeout=8) as response:
        return json.loads(response.read(65536))


class Handler(BaseHTTPRequestHandler):
    def reply(self, status=200, payload=None, location=None, cookies=()):
        data = json.dumps(payload).encode() if payload is not None else b""
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(data)))
        if location:
            self.send_header("Location", location)
        for cookie in cookies:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def log_message(self, fmt, *args):
        # OAuth codes and state are carried in the callback query string.
        super().log_message("%s %s", self.command, urlsplit(self.path).path)

    def cookie(self, name, value, max_age, path="/"):
        return f"{name}={value}; Path={path}; Max-Age={max_age}; Secure; HttpOnly; SameSite=Lax"

    def read_cookie(self, name):
        try:
            value = SimpleCookie(self.headers.get("Cookie", "")).get(name)
            return value.value if value else ""
        except ValueError:
            return ""

    def make_session(self, account):
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        with database() as db:
            db.execute("DELETE FROM session WHERE expires<=? OR token=?", (now, digest(self.read_cookie("__Host-lt_session"))))
            db.execute("INSERT INTO session VALUES (?, ?, ?)", (digest(token), account, now + SESSION_AGE))
        return self.cookie("__Host-lt_session", token, SESSION_AGE)

    def authenticated(self):
        token = self.read_cookie("__Host-lt_session")
        if not token:
            return False
        with database() as db:
            return bool(db.execute("SELECT 1 FROM session WHERE token=? AND expires>?", (digest(token), time.time())).fetchone())

    def authenticated_email(self):
        token = self.read_cookie("__Host-lt_session")
        if not token:
            return ""
        with database() as db:
            row = db.execute(
                "SELECT account.email FROM session JOIN account ON account.id=session.account_id "
                "WHERE session.token=? AND session.expires>?",
                (digest(token), time.time()),
            ).fetchone()
        return row[0] if row else ""

    def rate_limited(self, scope, limit):
        now = int(time.time())
        ip = self.headers.get("X-Real-IP", self.client_address[0])
        bucket = digest(f"{scope}:{ip}")
        with database() as db:
            db.execute("DELETE FROM limits WHERE expires<=?", (now,))
            count = db.execute(
                "INSERT INTO limits VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count",
                (bucket, now + 600),
            ).fetchone()[0]
        return count > limit

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/play" or url.path in DESTINATIONS:
            if not self.authenticated():
                return self.reply(303, location="/")
            destination = DESTINATIONS.get(url.path, GAME)
            if url.query and url.path in ("/your-office.html", "/office-raid.html"):
                destination += "?" + urlencode(parse_qs(url.query, keep_blank_values=True), doseq=True)
            return self.reply(303, location=destination)
        if url.path == "/auth/config":
            email = self.authenticated_email()
            return self.reply(payload={"captcha": SITE_KEY if CAPTCHA_SECRET else "", "google": bool(GOOGLE_ID and GOOGLE_SECRET),
                                       "signedIn": bool(email), "email": email})
        if url.path == "/auth/google" and GOOGLE_ID and GOOGLE_SECRET:
            if self.rate_limited("google", 20):
                return self.reply(429, {"error": "Try again in a few minutes."})
            state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
            now = int(time.time())
            with database() as db:
                db.execute("DELETE FROM oauth WHERE expires<=?", (now,))
                db.execute("INSERT INTO oauth VALUES (?,?,?)", (digest(state), verifier, now + 600))
            query = urlencode({"client_id": GOOGLE_ID, "redirect_uri": CALLBACK, "response_type": "code",
                               "scope": "openid email", "state": state, "code_challenge": challenge, "code_challenge_method": "S256"})
            return self.reply(303, location="https://accounts.google.com/o/oauth2/v2/auth?" + query,
                              cookies=(self.cookie("__Host-lt_oauth", state, 600),))
        if url.path == "/auth/google/callback" and GOOGLE_ID and GOOGLE_SECRET:
            return self.google_callback(parse_qs(url.query))
        return self.reply(404)

    def do_HEAD(self):
        if urlsplit(self.path).path in ("/auth/google", "/auth/google/callback"):
            return self.reply(405)
        self.do_GET()

    def google_callback(self, query):
        expiry = self.cookie("__Host-lt_oauth", "", 0)
        try:
            state = query.get("state", [""])[0]
            code = query.get("code", [""])[0]
            if not re.fullmatch(r"[A-Za-z0-9_-]{43}", state) or not code or state != self.read_cookie("__Host-lt_oauth"):
                raise ValueError("Invalid OAuth response")
            with database() as db:
                row = db.execute("DELETE FROM oauth WHERE state=? AND expires>? RETURNING verifier", (digest(state), time.time())).fetchone()
            if not row:
                raise ValueError("Expired OAuth response")
            token = upstream("https://oauth2.googleapis.com/token", {
                "client_id": GOOGLE_ID, "client_secret": GOOGLE_SECRET, "code": code,
                "code_verifier": row[0], "redirect_uri": CALLBACK, "grant_type": "authorization_code",
            })
            profile = upstream("https://openidconnect.googleapis.com/v1/userinfo", headers={"Authorization": "Bearer " + token["access_token"]})
            if profile.get("email_verified") is not True:
                raise ValueError("Email not verified")
            with database() as db:
                db.execute("BEGIN IMMEDIATE")
                account = db.execute("SELECT id FROM account WHERE google_sub=?", (profile["sub"],)).fetchone()
                if not account:
                    account = (str(uuid.uuid4()),)
                    db.execute("INSERT INTO account (id,email,google_sub) VALUES (?,?,?)",
                               (account[0], profile["email"].strip().lower(), profile["sub"]))
            return self.reply(303, location="/play", cookies=(expiry, self.make_session(account[0])))
        except (ValueError, KeyError, OSError, sqlite3.IntegrityError):
            return self.reply(303, location="/?error=google", cookies=(expiry,))

    def do_POST(self):
        path = urlsplit(self.path).path
        if self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {"error": "Request origin is invalid."})
        if path == "/auth/logout":
            with database() as db:
                db.execute("DELETE FROM session WHERE token=?", (digest(self.read_cookie("__Host-lt_session")),))
            return self.reply(200, {"ok": True}, cookies=(self.cookie("__Host-lt_session", "", 0),))
        if path not in ("/auth/login", "/auth/register"):
            return self.reply(404)
        if not SITE_KEY or not CAPTCHA_SECRET:
            return self.reply(503, {"error": "Email sign-in is being configured."})
        if self.rate_limited("password", 12):
            return self.reply(429, {"error": "Try again in a few minutes."})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 8192:
                raise ValueError("Invalid request size")
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError("Invalid request")
            email, password, captcha = (body.get(key) for key in ("email", "password", "captcha"))
            if not all(isinstance(value, str) for value in (email, password, captcha)):
                raise ValueError("Missing fields")
            email = email.strip().lower()
            register = path.endswith("/register")
            if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
                return self.reply(400, {"error": "Enter a valid email address."})
            if not (12 if register else 1) <= len(password) <= 128 or not 0 < len(captcha) <= 2048:
                return self.reply(400, {"error": "Check your password and complete the security check."})
        except (ValueError, UnicodeError):
            return self.reply(400, {"error": "Invalid request."})
        try:
            check = upstream("https://www.google.com/recaptcha/api/siteverify",
                             {"secret": CAPTCHA_SECRET, "response": captcha})
        except (OSError, ValueError):
            return self.reply(503, {"error": "The security check is temporarily unavailable."})
        if not check.get("success") or check.get("error-codes") or check.get("hostname") != urlsplit(ORIGIN).hostname:
            return self.reply(400, {"error": "Complete the security check again."})
        with database() as db:
            if register:
                account = str(uuid.uuid4())
                salt = secrets.token_hex(16)
                try:
                    db.execute("INSERT INTO account (id,email,password) VALUES (?,?,?)",
                               (account, email, salt + ":" + password_hash(password, salt)))
                except sqlite3.IntegrityError:
                    return self.reply(409, {"error": "Could not create an account. If you already have one, log in."})
            else:
                row = db.execute("SELECT id,password FROM account WHERE email=?", (email,)).fetchone()
                salt, expected = row[1].split(":") if row and row[1] else ("0" * 32, "0" * 128)
                if not hmac.compare_digest(password_hash(password, salt), expected) or not row or not row[1]:
                    return self.reply(401, {"error": "Email or password is incorrect."})
                account = row[0]
        return self.reply(200, {"ok": True}, cookies=(self.make_session(account),))


if __name__ == "__main__":
    os.umask(0o077)
    init()
    ThreadingHTTPServer(("127.0.0.1", 8874), Handler).serve_forever()
