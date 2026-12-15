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
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

ORIGIN = os.getenv("ACCOUNT_ORIGIN", "https://logotree.basturma.kiev.ua")
DB = os.getenv("ACCOUNT_DB", "/var/lib/logotree-account/accounts.sqlite3")
GAME = "/game/"
RELEASE_BUILD = Path(os.getenv("RELEASE_BUILD", "/var/www/logotree/release-assets"))
OFFICE_BUILD = "flight-league-preview-20261213-homes/office-map-test/"
PAGES = {
    GAME: ("tree-flight-workbook-v6.html", "game"),
    "/logotree.html": ("tree-flight-workbook-v6.html", "tree"),
    "/free-for-your-site/": ("tree-flight-workbook-v6.html", "make"),
    "/game/office/": (OFFICE_BUILD + "index.html", ""),
    "/game/raid/": (OFFICE_BUILD + "battle/index.html", ""),
}
DESTINATIONS = {
    "/tree-flight.html": GAME,
    "/tree-catalog.html": "/logotree.html",
    "/your-office.html": "/game/office/",
    "/office-raid.html": "/game/raid/",
}
SITE_KEY = os.getenv("RECAPTCHA_SITE_KEY", "")
CAPTCHA_SECRET = os.getenv("RECAPTCHA_SECRET_KEY", "")
GOOGLE_ID = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
CALLBACK = ORIGIN + "/auth/google/callback"
SESSION_AGE = 7 * 86400
GUEST_AGE = 180 * 86400
GUEST_COOKIE = "__Host-lt_guest"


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
            CREATE TABLE IF NOT EXISTS game_progress (
                player TEXT PRIMARY KEY, state_json TEXT NOT NULL DEFAULT '{}'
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

    def account_details(self):
        token = self.read_cookie("__Host-lt_session")
        if not token:
            return "", False
        with database() as db:
            row = db.execute(
                "SELECT account.email, account.password IS NOT NULL FROM session JOIN account ON account.id=session.account_id "
                "WHERE session.token=? AND session.expires>?",
                (digest(token), time.time()),
            ).fetchone()
        return (row[0], bool(row[1])) if row else ("", False)

    def game_player(self):
        with database() as db:
            row = db.execute("SELECT account_id FROM session WHERE token=? AND expires>?",
                             (digest(self.read_cookie("__Host-lt_session")), time.time())).fetchone()
        if row:
            return "account:" + row[0], ()
        token = self.read_cookie(GUEST_COOKIE)
        if re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            return "guest:" + digest(token), ()
        token = secrets.token_urlsafe(32)
        return "guest:" + digest(token), (self.cookie(GUEST_COOKIE, token, GUEST_AGE),)

    def claim_guest(self, db, account_id):
        token = self.read_cookie(GUEST_COOKIE)
        if re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            guest = "guest:" + digest(token)
            db.execute("UPDATE game_progress SET player=? WHERE player=?", ("account:" + account_id, guest))

    def game_progress(self):
        player, cookies = self.game_player()
        if self.command in ("GET", "HEAD"):
            with database() as db:
                row = db.execute("SELECT state_json FROM game_progress WHERE player=?", (player,)).fetchone()
            return self.reply(payload={"state": json.loads(row[0]) if row else {}}, cookies=cookies)
        if self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {"error": "Request origin is invalid."})
        if cookies:
            return self.reply(409, {"error": "Initialize the guest session before saving."}, cookies=cookies)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 10_000_000:
                raise ValueError()
            update = json.loads(self.rfile.read(size))
            if not isinstance(update, dict) or update.get("profile") != digest(player):
                return self.reply(409, {"error": "The active game profile changed. Reload the page."})
            patch = update.get("patch")
            if not isinstance(patch, dict) or not all(
                re.fullmatch(r"logotree\.[A-Za-z0-9_.-]{1,120}", key)
                and (value is None or isinstance(value, str)) for key, value in patch.items()
            ):
                raise ValueError()
        except (ValueError, UnicodeError):
            return self.reply(400, {"error": "Invalid progress update."})
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT state_json FROM game_progress WHERE player=?", (player,)).fetchone()
            state = json.loads(row[0]) if row else {}
            for key, value in patch.items():
                if value is None:
                    state.pop(key, None)
                else:
                    state[key] = value
            encoded = json.dumps(state)
            if len(encoded) > 10_000_000:
                return self.reply(413, {"error": "Saved progress is too large."})
            db.execute("INSERT INTO game_progress VALUES (?,?) ON CONFLICT(player) DO UPDATE SET state_json=excluded.state_json",
                       (player, encoded))
        return self.reply(payload={"saved": True})

    def release_page(self, path):
        filename, mode = PAGES[path]
        try:
            page = (RELEASE_BUILD / filename).read_text(encoding="utf-8")
        except OSError:
            return self.reply(503, {"error": "Game pages are temporarily unavailable."})
        player, cookies = self.game_player()
        with database() as db:
            row = db.execute("SELECT state_json FROM game_progress WHERE player=?", (player,)).fetchone()
            leaderboard = self.league_entries(db, player) if mode or path == "/game/office/" else []
        boot = json.dumps({"state": json.loads(row[0]) if row else {}, "league": leaderboard, "profile": digest(player),
                           "signedIn": player.startswith("account:"), "mode": mode}).replace("<", "\\u003c")
        body = page.replace("<!-- RELEASE_BOOT -->",
                            f'<script>window.logoTreeBoot={boot}</script><script src="/release-assets/progress.js?v=2"></script>',
                            1).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(body)))
        for cookie in cookies:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def league_entries(self, db, player):
        rows = db.execute("""
            SELECT substr(g.player, 9),
                   json_extract(g.state_json, '$."logotree.identitySettings.homesPreview.v1"'),
                   CAST(json_extract(g.state_json, '$."logotree.leaguePoints.v1"') AS INTEGER),
                   CAST(json_extract(g.state_json, '$."logotree.travelerOfficeAvatar.v1"') AS INTEGER)
            FROM game_progress g JOIN account a ON g.player = 'account:' || a.id
            WHERE g.player <> ?
            ORDER BY 3 DESC, 1
            LIMIT 100
        """, (player,))
        entries = []
        for account_id, raw_identity, points, avatar in rows:
            try:
                identity = json.loads(raw_identity or "{}")
                name = str(identity.get("nickname") or "Traveler")[:20] if isinstance(identity, dict) else "Traveler"
            except ValueError:
                name = "Traveler"
            entries.append({"id": account_id, "nickname": name, "points": max(0, points or 0),
                            "avatar": (avatar or 0) % 30, "homes": []})
        return entries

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
        if url.path == "/auth/progress":
            return self.game_progress()
        if url.path in PAGES:
            return self.release_page(url.path)
        if url.path == "/game/office/index.html":
            return self.reply(303, location="/game/office/" + ("?" + url.query if url.query else ""))
        if url.path == "/play" or url.path in DESTINATIONS:
            destination = DESTINATIONS.get(url.path, GAME)
            if url.query and url.path in DESTINATIONS:
                destination += "?" + urlencode(parse_qs(url.query, keep_blank_values=True), doseq=True)
            return self.reply(303, location=destination)
        if url.path == "/auth/config":
            email, has_password = self.account_details()
            return self.reply(payload={"captcha": SITE_KEY if CAPTCHA_SECRET else "", "google": bool(GOOGLE_ID and GOOGLE_SECRET),
                                       "signedIn": bool(email), "email": email, "hasPassword": has_password})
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
                    self.claim_guest(db, account[0])
            return self.reply(303, location="/play", cookies=(expiry, self.make_session(account[0])))
        except (ValueError, KeyError, OSError, sqlite3.IntegrityError):
            return self.reply(303, location="/?error=google", cookies=(expiry,))

    def change_password(self):
        token = digest(self.read_cookie("__Host-lt_session"))
        with database() as db:
            row = db.execute(
                "SELECT account.id, account.password FROM account JOIN session ON session.account_id=account.id "
                "WHERE session.token=? AND session.expires>?", (token, time.time())
            ).fetchone()
        if not row:
            return self.reply(401, {"error": "Sign in again to change your password."})
        if not row[1]:
            return self.reply(400, {"error": "This account signs in with Google."})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 4096:
                raise ValueError()
            data = json.loads(self.rfile.read(size))
            current, new = data["currentPassword"], data["newPassword"]
            if not isinstance(current, str) or not isinstance(new, str):
                raise ValueError()
        except (KeyError, TypeError, ValueError):
            return self.reply(400, {"error": "Enter your current and new passwords."})
        if not 1 <= len(current) <= 128 or not 12 <= len(new) <= 128 or current == new:
            return self.reply(400, {"error": "Choose a different password with 12 to 128 characters."})
        if self.rate_limited("password-change:" + row[0], 6):
            return self.reply(429, {"error": "Try again in a few minutes."})
        salt, expected = row[1].split(":")
        if not hmac.compare_digest(password_hash(current, salt), expected):
            return self.reply(400, {"error": "Your current password is incorrect."})
        salt = secrets.token_hex(16)
        encoded = salt + ":" + password_hash(new, salt)
        with database() as db:
            result = db.execute(
                "UPDATE account SET password=? WHERE id=? AND password=? AND EXISTS "
                "(SELECT 1 FROM session WHERE token=? AND account_id=account.id AND expires>?)",
                (encoded, row[0], row[1], token, time.time()),
            )
            if not result.rowcount:
                return self.reply(409, {"error": "Your session or password changed. Sign in again."})
            db.execute("DELETE FROM session WHERE account_id=? AND token<>?", (row[0], token))
        return self.reply(200, {"ok": True})

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/auth/progress":
            return self.game_progress()
        if self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {"error": "Request origin is invalid."})
        if path == "/auth/logout":
            with database() as db:
                db.execute("DELETE FROM session WHERE token=?", (digest(self.read_cookie("__Host-lt_session")),))
            return self.reply(200, {"ok": True}, cookies=(self.cookie("__Host-lt_session", "", 0),))
        if path == "/auth/change-password":
            return self.change_password()
        if path not in ("/auth/login", "/auth/register"):
            return self.reply(404)
        if not SITE_KEY or not CAPTCHA_SECRET:
            return self.reply(503, {"error": "Email sign-in is being configured."})
        if self.rate_limited("password", 12):
            return self.reply(429, {"error": "Try again in a few minutes."})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 32768:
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
            if not (12 if register else 1) <= len(password) <= 128:
                return self.reply(400, {"error": "Use a password with 12 to 128 characters." if register else "Enter your password (up to 128 characters)."})
            if not 0 < len(captcha) <= 16384:
                return self.reply(400, {"error": "Complete the security check again."})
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
                    self.claim_guest(db, account)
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
