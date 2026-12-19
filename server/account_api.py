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
from urllib.parse import parse_qs, unquote, urlencode, urlsplit
from urllib.request import Request, urlopen
import feed_admin
import profile_logo
import studio_catalog
import player_social

ORIGIN = os.getenv("ACCOUNT_ORIGIN", "https://logotree.basturma.kiev.ua")
DB = os.getenv("ACCOUNT_DB", "/var/lib/logotree-account/accounts.sqlite3")
GAME = "/game/"
RELEASE_BUILD = Path(os.getenv("RELEASE_BUILD", "/var/www/logotree/release-assets"))
OFFICE_BUILD = "flight-league-preview-20261213-homes/office-map-test/"
PAGES = {
    GAME: ("tree-flight-workbook-v6.html", "game"),
    "/logotree.html": ("tree-flight-workbook-v6.html", "tree"),
    "/free-for-your-site/": ("site-studio.html", ""),
    "/auth/community": ("community.html", ""),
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
ADMIN_PASSWORD_HASH = os.getenv("LOGOTREE_ADMIN_PASSWORD_HASH", "")
TREEHOUSE_KEY = "logotree.treehouseBuilt.v1"


def assign_home_plot(state):
    saved = state.get(TREEHOUSE_KEY)
    if not isinstance(saved, str):
        return False
    try:
        home = json.loads(saved)
    except ValueError:
        return False
    if not isinstance(home, dict):
        return False
    number = home.get("number")
    if type(number) is not int or number < 1:
        return False
    plot = f"plot-{number}"
    if home.get("plotId") == plot:
        return False
    home["plotId"] = plot
    state[TREEHOUSE_KEY] = json.dumps(home, separators=(",", ":"))
    return True


def migrate_home_plots(db):
    rows = db.execute("SELECT player,state_json FROM game_progress WHERE instr(state_json,?)>0",
                      (TREEHOUSE_KEY,)).fetchall()
    count = 0
    for player, raw_state in rows:
        state = json.loads(raw_state)
        if assign_home_plot(state):
            db.execute("UPDATE game_progress SET state_json=? WHERE player=?", (json.dumps(state), player))
            count += 1
    return count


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
        feed_admin.init(db)
        profile_logo.init(db)
        player_social.init(db)
        feed_admin.seed_demos(db, RELEASE_BUILD / "demo-feeds.json")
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
            CREATE TABLE IF NOT EXISTS site_settings (
                key TEXT PRIMARY KEY, value TEXT NOT NULL
            );
        """)
        db.execute("INSERT OR IGNORE INTO site_settings(key,value) VALUES ('skin','58')")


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
            db.execute("BEGIN IMMEDIATE")
            if not player_social.profile(db, account):
                raise PermissionError("Account unavailable.")
            db.execute("DELETE FROM session WHERE expires<=? OR token=?", (now, digest(self.read_cookie("__Host-lt_session"))))
            db.execute("INSERT INTO session VALUES (?, ?, ?)", (digest(token), account, now + SESSION_AGE))
            player_social.touch(db, account)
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
            if player.startswith("account:"):
                player_social.touch(db, player.removeprefix("account:"))
            row = db.execute("SELECT state_json FROM game_progress WHERE player=?", (player,)).fetchone()
            state = json.loads(row[0]) if row else {}
            for key, value in patch.items():
                if value is None:
                    state.pop(key, None)
                else:
                    state[key] = value
            assign_home_plot(state)
            encoded = json.dumps(state)
            if len(encoded) > 10_000_000:
                return self.reply(413, {"error": "Saved progress is too large."})
            db.execute("INSERT INTO game_progress VALUES (?,?) ON CONFLICT(player) DO UPDATE SET state_json=excluded.state_json",
                       (player, encoded))
        return self.reply(payload={"saved": True})

    def read_json(self, limit=8192):
        size = int(self.headers.get("Content-Length", 0))
        if not 0 < size <= limit:
            raise ValueError("Invalid request size.")
        data = json.loads(self.rfile.read(size))
        if not isinstance(data, dict):
            raise ValueError("Invalid request.")
        return data

    def social(self, url):
        player, _ = self.game_player()
        if not player.startswith("account:"):
            return self.reply(401, {"error": "Sign in to use offices and messages."})
        account = player.removeprefix("account:")
        action = url.path.rsplit("/", 1)[-1]
        query = parse_qs(url.query)
        is_write = self.command == "POST"
        if is_write and self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {"error": "Request origin is invalid."})
        try:
            data = self.read_json() if is_write else {}
            peer = data.get("peer") if is_write else query.get("peer", [""])[0]
            if peer is not None and (not isinstance(peer, str) or len(peer)>80):
                raise ValueError("Invalid traveler.")
            with database() as db:
                db.execute("BEGIN IMMEDIATE")
                if not player_social.profile(db, account):
                    return self.reply(403, {"error": "Account unavailable."})
                player_social.touch(db, account)
                if is_write and action == "presence":
                    result = {"ok":True}
                elif not is_write and action == "contacts":
                    result = {"me":account, "items":player_social.contacts(db,account,query.get("q",[""])[0]),
                              "supportUnread":player_social.unread_count(db,account,"support"),
                              "unreadTotal":player_social.unread_total(db,account)}
                elif not is_write and action == "messages":
                    support = peer == "support"
                    if not support and (not peer or not player_social.profile(db,peer)):
                        raise ValueError("Traveler not found.")
                    items=player_social.messages(db,account,peer,support)
                    player_social.mark_read(db,account,peer,items)
                    result = {"me":account, "items":items,
                              "blocked":False if support else player_social.blocked(db,account,peer)}
                elif not is_write and action == "offices":
                    owner = peer or account
                    profile = player_social.profile(db,owner)
                    if not profile:
                        raise ValueError("Traveler not found.")
                    result = {"me":account, "owner":profile, "items":player_social.office_list(db,owner)}
                elif is_write and action == "messages":
                    support_owner = account if peer == "support" else None
                    player_social.send(db,account,peer,data.get("text"),support_owner)
                    result = {"ok":True}
                elif is_write and action == "block":
                    if not peer or peer == account or not player_social.profile(db,peer):
                        raise ValueError("Traveler not found.")
                    if data.get("blocked") is True:
                        db.execute("INSERT OR IGNORE INTO player_block VALUES (?,?)",(account,peer))
                    else:
                        db.execute("DELETE FROM player_block WHERE owner=? AND target=?",(account,peer))
                    result = {"blocked":player_social.blocked(db,account,peer)}
                elif is_write and action == "raid":
                    result = player_social.raid(db,account,peer,data.get("office"))
                else:
                    return self.reply(404)
            return self.reply(payload=result)
        except ValueError as exc:
            return self.reply(400, {"error":str(exc)})

    def logo_access(self, action):
        player, _ = self.game_player()
        if not player.startswith("account:"):
            return self.reply(401, {"signedIn": False, "error": "Sign in to manage your logo."})
        account_id = player.removeprefix("account:")
        if self.command in ("GET", "HEAD"):
            with database() as db:
                return self.reply(payload=profile_logo.status(db, account_id))
        if self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {"error": "Request origin is invalid."})
        if action == "redeem" and self.rate_limited("logo-code:" + account_id, 12):
            return self.reply(429, {"error": "Try again in a few minutes."})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 2048:
                raise ValueError("Invalid request size.")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Invalid request.")
            with database() as db:
                db.execute("BEGIN IMMEDIATE")
                placed = None
                if action == "redeem":
                    profile_logo.redeem(db, account_id, data.get("code"), digest)
                elif action == "submission":
                    profile_logo.submission_code(db, account_id)
                elif action == "promote":
                    placed = profile_logo.promote(db, account_id)
                else:
                    return self.reply(404)
                result = profile_logo.status(db, account_id)
                if placed is not None:
                    result["placed"] = placed
            return self.reply(payload=result)
        except ValueError as exc:
            return self.reply(400, {"error": str(exc)})

    def studio_products(self):
        if self.command in ("GET", "HEAD") and urlsplit(self.path).query != "mine=1":
            try:
                return self.reply(payload={"items": studio_catalog.shared_catalog(int(time.time() // 900))})
            except (OSError, ValueError, sqlite3.Error):
                return self.reply(503, {"error": "The shared catalog is temporarily unavailable."})
        player, _ = self.game_player()
        if not player.startswith("account:"):
            return self.reply(401, {"error": "Sign in to use your own feed."})
        with database() as db:
            owner = db.execute("SELECT donation_access,feed_id FROM profile_logo WHERE account_id=?",
                               (player.removeprefix("account:"),)).fetchone()
            if not owner or not owner[0]:
                return self.reply(403, {"error": "Redeem a logo access code to use your own feed."})
            if self.command in ("GET", "HEAD"):
                items = feed_admin.candidates(db, owner[1]) if owner[1] else []
                return self.reply(payload={"items": items})
        if self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {"error": "Request origin is invalid."})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= feed_admin.MAX_FEED_BYTES:
                raise ValueError("CSV must be at most 8 MiB.")
            return self.reply(payload=studio_catalog.own_csv(self.rfile.read(size)))
        except ValueError as exc:
            return self.reply(400, {"error": str(exc)})

    def release_page(self, path, focus_logo=None):
        filename, mode = PAGES[path]
        try:
            page = (RELEASE_BUILD / filename).read_text(encoding="utf-8")
        except OSError:
            return self.reply(503, {"error": "Game pages are temporarily unavailable."})
        player, cookies = self.game_player()
        with database() as db:
            skin_row = db.execute("SELECT value FROM site_settings WHERE key='skin'").fetchone()
            site_skin = skin_row[0] if skin_row and skin_row[0] in ("58", "current") else "58"
            zoom_row = db.execute("SELECT value FROM site_settings WHERE key='logo_zoom'").fetchone()
            logo_zoom = "full" if zoom_row and zoom_row[0] == "full" else "popup"
            if player.startswith("account:"):
                player_social.touch(db, player.removeprefix("account:"))
            row = db.execute("SELECT state_json FROM game_progress WHERE player=?", (player,)).fetchone()
            leaderboard = self.league_entries(db, player) if mode or path == "/game/office/" else []
            demos = feed_admin.active_demos(db) if mode and (RELEASE_BUILD / "demo-feeds.json").is_file() else None
            mosaics = feed_admin.published_mosaics(db) if mode else {}
            tree_feeds = feed_admin.tree_feeds(db) if mode and demos is not None else None
            plot_capacity = db.execute("SELECT count FROM logo_plot_capacity WHERE id=1").fetchone()[0]
        boot = json.dumps({"state": json.loads(row[0]) if row else {}, "league": leaderboard, "profile": digest(player),
                           "signedIn": player.startswith("account:"), "mode": mode,
                           "demoFeeds": demos, "feedMosaics": mosaics, "treeFeeds": tree_feeds,
                           "plotCapacity": plot_capacity, "focusLogo": focus_logo,
                           "siteSkin": site_skin, "logoZoom": logo_zoom}).replace("<", "\\u003c")
        body = page.replace("<!-- RELEASE_BOOT -->",
                            f'<script>window.logoTreeBoot={boot}</script><script src="/release-assets/progress.js?v=5"></script>',
                            1).encode()
        body = body.replace(b"<body", f'<body data-site-skin="{site_skin}"'.encode(), 1)
        body = body.replace(b"</head>", b'<link rel="stylesheet" href="/release-assets/assets/site-skin-58.css?v=1">\n</head>', 1)
        if mode in ("tree", "game"):
            body = body.replace(b"</head>", b'<link rel="stylesheet" href="/release-assets/logo-zoom.css?v=1">\n</head>', 1)
        account_link = (b'<a class="site-account-link" href="/account/?open=login" aria-label="Account" title="Account">'
                        b'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M4.8 20c.6-4 3.1-6 7.2-6s6.6 2 7.2 6"/></svg></a>')
        if b'class="topbar"' in body:
            body = body.replace(b'</header>', account_link + b'</header>', 1)
        else:
            body = body.replace(b"</body>", account_link.replace(b'site-account-link', b'site-account-link site-account-float') + b"</body>", 1)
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

    def manage_users(self, db, url):
        action = url.path.rsplit("/",1)[-1]
        query = parse_qs(url.query)
        if self.command in ("GET","HEAD"):
            if action == "list":
                pattern = "%" + query.get("q",[""])[0].strip()[:80] + "%"
                users = []
                for row in db.execute("""
                    SELECT a.id,a.email,a.google_sub IS NOT NULL,a.password IS NOT NULL,
                           COALESCE(m.blocked,0),COALESCE(m.last_seen,0),g.state_json
                    FROM account a LEFT JOIN account_moderation m ON m.account_id=a.id
                    LEFT JOIN game_progress g ON g.player='account:' || a.id
                    WHERE a.email LIKE ? OR CASE
                        WHEN json_valid(json_extract(g.state_json,'$."logotree.identitySettings.homesPreview.v1"'))
                        THEN json_extract(json_extract(g.state_json,'$."logotree.identitySettings.homesPreview.v1"'),'$.nickname')
                        ELSE '' END LIKE ?
                    ORDER BY COALESCE(m.last_seen,0) DESC,a.email LIMIT 200
                """,(pattern,pattern)):
                    key,email,google,password,blocked,last,state = row
                    progress = player_social.object_value(state)
                    identity = player_social.object_value(progress.get(player_social.IDENTITY_KEY))
                    office = player_social.object_value(progress.get(player_social.HOME_KEY))
                    users.append({"id":key,"email":email,"name":identity.get("nickname","Traveler"),
                                  "google":bool(google),"password":bool(password),"blocked":bool(blocked),
                                  "lastSeen":last,"branch":office.get("number"),
                                  "points":progress.get("logotree.leaguePoints.v1","0")})
                return self.reply(payload={"items":users})
            if action == "support":
                owner = query.get("owner",[""])[0]
                if owner:
                    return self.reply(payload={"items":player_social.messages(db,owner,"support",True)})
                rows = db.execute("""
                    SELECT m.support_owner,a.email,MAX(m.sent_at),COUNT(*) FROM player_message m
                    JOIN account a ON a.id=m.support_owner
                    GROUP BY m.support_owner ORDER BY MAX(m.sent_at) DESC LIMIT 200
                """).fetchall()
                return self.reply(payload={"items":[dict(zip(("id","email","last","count"),row)) for row in rows]})
            return self.reply(404)
        if self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {"error":"Request origin is invalid."})
        data = self.read_json()
        key = data.get("id")
        if not isinstance(key,str) or len(key)>80:
            raise ValueError("Invalid account.")
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT email FROM account WHERE id=?",(key,)).fetchone()
        if not row:
            return self.reply(404,{"error":"Account not found."})
        result = {"ok":True}
        if action == "support":
            player_social.send(db,"support",key,data.get("text"),key)
        elif action == "block":
            lock = data.get("blocked") is True
            db.execute("""INSERT INTO account_moderation(account_id,blocked) VALUES (?,?)
                          ON CONFLICT(account_id) DO UPDATE SET blocked=excluded.blocked""",(key,lock))
            if lock:
                db.execute("DELETE FROM session WHERE account_id=?",(key,))
                db.execute("DELETE FROM office_capture WHERE holder=?",(key,))
        elif action == "reset":
            password = secrets.token_urlsafe(18)
            salt = secrets.token_hex(16)
            db.execute("UPDATE account SET password=? WHERE id=?",(salt+":"+password_hash(password,salt),key))
            db.execute("""INSERT INTO account_moderation(account_id,temporary_until) VALUES (?,?)
                          ON CONFLICT(account_id) DO UPDATE SET temporary_until=excluded.temporary_until""",
                       (key,int(time.time())+86400))
            db.execute("DELETE FROM session WHERE account_id=?",(key,))
            result["temporaryPassword"] = password
        elif action == "resources":
            state = player_social.account_state(db,key)
            snapshot_key = "logotree.previewGameSnapshot.homesPreview.v1"
            snapshot = player_social.object_value(state.get(snapshot_key))
            snapshot["resources"] = {"gold":999999,"files":999999,"influence":999999}
            state[snapshot_key] = json.dumps(snapshot)
            state["logotree.flightResources.v1"] = json.dumps({"leaf":999999,"coin":999999,"crystal":999999})
            db.execute("INSERT INTO game_progress VALUES (?,?) ON CONFLICT(player) DO UPDATE SET state_json=excluded.state_json",
                       ("account:"+key,json.dumps(state)))
            db.execute("DELETE FROM session WHERE account_id=?",(key,))
        elif action == "delete":
            if data.get("confirm") != row[0]:
                raise ValueError("Confirm deletion with the exact account email.")
            owned = db.execute("SELECT feed_id FROM profile_logo WHERE account_id=?",(key,)).fetchone()
            if owned and owned[0]:
                db.execute("UPDATE logo_feed SET enabled=0 WHERE id=?",owned)
                db.execute("DELETE FROM profile_logo_promotions WHERE feed_id=?",owned)
            for table in ("session","profile_logo","profile_logo_code","account_moderation"):
                db.execute(f"DELETE FROM {table} WHERE account_id=?",(key,))
            db.execute("DELETE FROM game_progress WHERE player=?",("account:"+key,))
            db.execute("DELETE FROM office_capture WHERE owner=? OR holder=?",(key,key))
            db.execute("DELETE FROM office_raid_attempt WHERE attacker=?",(key,))
            db.execute("DELETE FROM player_block WHERE owner=? OR target=?",(key,key))
            db.execute("DELETE FROM player_message WHERE sender=? OR recipient=? OR support_owner=?",(key,key,key))
            db.execute("DELETE FROM account WHERE id=?",(key,))
        else:
            return self.reply(404)
        db.commit()
        return self.reply(payload=result)

    def admin(self, url):
        if not re.fullmatch(r"[a-f0-9]{32}:[a-f0-9]{128}", ADMIN_PASSWORD_HASH):
            return self.reply(503, {"error": "Administrator access has not been configured."})
        auth = self.headers.get("Authorization", "")
        authorized = False
        if auth.startswith("Basic ") and len(auth) <= 1024:
            if self.rate_limited("admin", 240):
                return self.reply(429, {"error": "Try again in a few minutes."})
            try:
                user, password = base64.b64decode(auth[6:], validate=True).decode().split(":", 1)
                salt, expected = ADMIN_PASSWORD_HASH.split(":")
                authorized = user == "root" and hmac.compare_digest(password_hash(password, salt), expected)
            except ValueError:
                pass
        if not authorized:
            self.send_response(401)
            self.send_header("WWW-Authenticate", 'Basic realm="Logo Tree Administration", charset="UTF-8"')
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if self.command in ("GET", "HEAD") and url.path in ("/adm", "/adm/"):
            html = Path(__file__).with_name("feed_admin.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(html)
            return
        try:
            with database() as db:
                if self.command in ("GET", "HEAD") and url.path == "/adm/site-settings":
                    row = db.execute("SELECT value FROM site_settings WHERE key='skin'").fetchone()
                    zoom = db.execute("SELECT value FROM site_settings WHERE key='logo_zoom'").fetchone()
                    return self.reply(payload={"skin": row[0] if row else "58",
                                               "logoZoom": "full" if zoom and zoom[0] == "full" else "popup"})
                if self.command == "POST" and url.path == "/adm/site-settings":
                    if self.headers.get("Origin") != ORIGIN:
                        return self.reply(403, {"error": "Request origin is invalid."})
                    data = self.read_json()
                    skin = data.get("skin")
                    if skin not in ("58", "current"):
                        return self.reply(400, {"error": "Choose one of the available skins."})
                    logo_zoom = data.get("logoZoom")
                    if logo_zoom is not None and logo_zoom not in ("full", "popup"):
                        return self.reply(400, {"error": "Choose one of the available zoom modes."})
                    if logo_zoom is not None:
                        db.execute("INSERT INTO site_settings(key,value) VALUES ('logo_zoom',?) "
                                   "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (logo_zoom,))
                    db.execute("INSERT INTO site_settings(key,value) VALUES ('skin',?) "
                               "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (skin,))
                    return self.reply(payload={"skin": skin, "saved": True})
                if url.path.startswith("/adm/users/"):
                    return self.manage_users(db,url)
                if self.command in ("GET", "HEAD") and url.path == "/adm/feeds":
                    custom = feed_admin.decorate_demos(db, [row for row in feed_admin.list_feeds(db) if row["source"] == "custom"])
                    try:
                        rakuten = feed_admin.rakuten_feeds(db)
                    except sqlite3.Error:
                        return self.reply(payload={"feeds": custom, "warning": "Rakuten catalog unavailable."})
                    return self.reply(payload={"feeds": custom + feed_admin.decorate_demos(db, rakuten)})
                if self.command in ("GET", "HEAD") and url.path == "/adm/products":
                    query = parse_qs(url.query)
                    feed_id = query.get("feed", [""])[0]
                    offset = int(query.get("after", ["0"])[0])
                    if not 0 <= offset <= 2**63 - 1:
                        raise ValueError("Invalid page cursor.")
                    if feed_admin.DEMO_ID.fullmatch(feed_id):
                        items = feed_admin.demo_mapping(feed_id)
                        page = {"items": items[offset:offset+feed_admin.PAGE_SIZE],
                                "next": offset+feed_admin.PAGE_SIZE if offset+feed_admin.PAGE_SIZE < len(items) else None,
                                "total": len(items)}
                        return self.reply(payload=page)
                    page = (feed_admin.rakuten_products(feed_id, offset) if feed_id.startswith("rakuten:")
                            else feed_admin.products(db, feed_id, offset))
                    return self.reply(payload=page)
                if self.command in ("GET", "HEAD") and url.path == "/adm/demo-preview":
                    query = parse_qs(url.query)
                    feed_id = query.get("feed", [""])[0]
                    state = query.get("state", ["draft"])[0]
                    layer = query.get("layer", ["overview"])[0]
                    return self.demo_asset(db, feed_id, state, layer)
                if self.command in ("GET", "HEAD") and url.path == "/adm/logo":
                    feed_id = parse_qs(url.query).get("feed", [""])[0]
                    row = db.execute("SELECT content_type,content FROM logo_feed_image WHERE feed_id=?",
                                     (feed_id,)).fetchone()
                    if not row:
                        return self.reply(404, {"error": "Uploaded logo not found."})
                    self.send_response(200)
                    self.send_header("Content-Type", row[0])
                    self.send_header("Content-Length", str(len(row[1])))
                    self.send_header("Cache-Control", "private, no-store")
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.end_headers()
                    if self.command != "HEAD":
                        self.wfile.write(row[1])
                    return
                if self.command == "POST":
                    if self.headers.get("Origin") != ORIGIN:
                        return self.reply(403, {"error": "Request origin is invalid."})
                    size = int(self.headers.get("Content-Length", 0))
                    if not 0 < size <= 16 * 1024 * 1024:
                        return self.reply(413, {"error": "Feed request is too large."})
                    data = json.loads(self.rfile.read(size))
                    if url.path in ("/adm/logo-access/issue", "/adm/logo-access/attach"):
                        if url.path.endswith("/issue"):
                            code = profile_logo.issue_code(db, data["email"], digest)
                            db.commit()
                            return self.reply(201, {"code": code})
                        feed_id = data["feedId"]
                        feed = next((entry for entry in feed_admin.list_feeds(db)
                                     if entry["id"] == feed_id and entry["source"] == "custom"), None)
                        if not feed or feed_id == "legacy" or feed_admin.DEMO_ID.fullmatch(feed_id):
                            raise ValueError("Select an imported custom feed.")
                        if not feed["enabled"] or not db.execute(
                            "SELECT 1 FROM logo_demo_render WHERE feed_id=? AND state='published'", (feed_id,)
                        ).fetchone():
                            feed_admin.publish_feed(db, feed)
                        else:
                            db.execute("BEGIN IMMEDIATE")
                        profile_logo.attach_feed(db, data["code"], feed_id)
                        feed_admin.refresh_capacity(db)
                        db.commit()
                        return self.reply(payload={"ok": True})
                    if url.path in ("/adm/feeds/publish", "/adm/feeds/delete", "/adm/feeds/placement"):
                        feed_id = data["id"]
                        feeds = (feed_admin.rakuten_feeds(db) if feed_id.startswith("rakuten:")
                                 else feed_admin.list_feeds(db))
                        feed = next((entry for entry in feeds if entry["id"] == feed_id), None)
                        if not feed:
                            return self.reply(404, {"error": "Feed not found."})
                        if url.path == "/adm/feeds/delete":
                            feed_admin.delete_feed(db, feed_id)
                        elif url.path == "/adm/feeds/publish":
                            if feed_admin.DEMO_ID.fullmatch(feed_id):
                                raise ValueError("Use the demo logo editor to replace this mosaic.")
                            feed_admin.publish_feed(db, feed)
                        else:
                            placement = data["placement"]
                            if placement not in ("active", "inactive", "top", "bottom"):
                                raise ValueError("Choose a valid tree placement.")
                            if placement != "inactive" and not feed_admin.DEMO_ID.fullmatch(feed_id) and not db.execute(
                                "SELECT 1 FROM logo_demo_render WHERE feed_id=? AND state='published'", (feed_id,)
                            ).fetchone():
                                feed_admin.publish_feed(db, feed)
                            db.execute("UPDATE logo_feed SET enabled=? WHERE id=?", (placement!="inactive",feed_id))
                            db.execute("DELETE FROM profile_logo_promotions WHERE feed_id=?", (feed_id,))
                            if placement!="inactive":
                                db.execute("INSERT OR REPLACE INTO logo_feed_placement VALUES (?,?)", (feed_id,placement))
                            feed_admin.refresh_capacity(db)
                        db.commit()
                        return self.reply(payload={"ok": True})
                    if url.path in ("/adm/demo-generate", "/adm/demo-publish"):
                        feed_id = data["id"]
                        if not db.execute("SELECT 1 FROM logo_demo_order WHERE feed_id=?", (feed_id,)).fetchone():
                            return self.reply(404, {"error": "Demo feed not found."})
                        if url.path == "/adm/demo-generate":
                            result = feed_admin.generate_demo_render(feed_id, data["logoData"])
                            db.execute("INSERT OR REPLACE INTO logo_demo_render VALUES (?,'draft',?,?,?,?,?,?)",
                                       (feed_id, *result))
                        else:
                            result = db.execute("""
                                INSERT OR REPLACE INTO logo_demo_render
                                SELECT feed_id,'published',revision,original,content_type,overview,intermediate,mapping
                                FROM logo_demo_render WHERE feed_id=? AND state='draft'
                            """, (feed_id,))
                            if not result.rowcount:
                                return self.reply(409, {"error": "Generate a preview before publishing."})
                            db.execute("UPDATE logo_feed SET enabled=1 WHERE id=?", (feed_id,))
                            db.execute("DELETE FROM logo_demo_render WHERE feed_id=? AND state='draft'", (feed_id,))
                        return self.reply(payload={"ok": True})
                    if url.path == "/adm/feeds/import":
                        result = feed_admin.import_csv(db, data["name"].strip(), data["description"].strip(),
                                                       data["logoUrl"].strip(), data["csv"].encode(),
                                                       data.get("logoData", ""))
                        db.commit()
                        return self.reply(201, result)
                    if url.path == "/adm/feeds/settings":
                        feed_id = data["id"]
                        feeds = (feed_admin.rakuten_feeds(db) if feed_id.startswith("rakuten:")
                                 else feed_admin.list_feeds(db))
                        feed = next((entry for entry in feeds if entry["id"] == feed_id), None)
                        if not feed:
                            return self.reply(404, {"error": "Feed not found."})
                        name, desc, logo = (data[key].strip() for key in ("name", "description", "logoUrl"))
                        if not name or (logo and not feed_admin.valid_url(logo)):
                            raise ValueError("Enter a feed name and a valid HTTPS logo URL.")
                        db.execute("""
                            INSERT INTO logo_feed VALUES (?,?,?,?,?,?)
                            ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description,
                            logo_url=excluded.logo_url, enabled=excluded.enabled
                        """, (feed_id, feed["source"], name[:150], desc[:4000], logo[:2048], data["enabled"] is True))
                        return self.reply(payload={"ok": True})
        except (KeyError, TypeError, AttributeError, ValueError, OSError) as exc:
            return self.reply(400, {"error": str(exc) if isinstance(exc, ValueError) else "Invalid feed request."})
        except sqlite3.Error:
            return self.reply(503, {"error": "The feed database is temporarily unavailable."})
        return self.reply(404)

    def demo_asset(self, db, feed_id, state, layer, revision=None):
        if state not in ("draft", "published") or layer not in ("overview", "intermediate", "original", "mapping", "detail-v2"):
            return self.reply(404)
        if layer == "detail-v2" and (not revision or feed_id not in feed_admin.COARSE_DETAIL_FEEDS):
            return self.reply(404)
        row = db.execute("""
            SELECT revision,content_type,original,overview,intermediate,mapping
            FROM logo_demo_render WHERE feed_id=? AND state=?
        """, (feed_id, state)).fetchone()
        if not row or (revision is not None and (revision != row[0] or not db.execute(
            "SELECT enabled FROM logo_feed WHERE id=?", (feed_id,)
        ).fetchone()[0])):
            return self.reply(404)
        content_type, body = {
            "original": (row[1], row[2]), "overview": ("image/webp", row[3]),
            "intermediate": ("image/webp", row[4]), "mapping": ("application/json", row[5]),
            "detail-v2": ("application/json", row[5])
        }[layer]
        if layer == "detail-v2":
            body = feed_admin.coarse_detail_mapping(body)
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "public, max-age=86400" if revision else "private, no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path.startswith("/auth/social/"):
            return self.social(url)
        if url.path == "/auth/community":
            query=parse_qs(url.query)
            params={"profile":"1","profileTab":"messages"}
            for key in ("peer","rival"):
                value=query.get(key,[""])[0]
                if value:params[key]=value
            view=query.get("view",["offices" if params.get("rival") else "messages"])[0]
            if view in {"messages","offices","support"}:params["view"]=view
            return self.reply(303,location="/game/office/?"+urlencode(params))
        if url.path == "/feed-mosaic/studio-catalog":
            return self.studio_products()
        if url.path == "/feed-mosaic/studio-widget":
            body = (RELEASE_BUILD / "site-widget.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src https: 'self'; base-uri 'none'; form-action 'none'")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        focus_logo = re.fullmatch(r"/game/logo/([^/]+)/?", url.path)
        if focus_logo:
            feed_id = unquote(focus_logo[1])
            if re.fullmatch(r"[A-Za-z0-9:_-]{1,100}", feed_id):
                return self.release_page(GAME, feed_id)
            return self.reply(404)
        if url.path == "/feed-mosaic/catalog":
            try:
                query = parse_qs(url.query)
                feed_id = query.get("feed", [""])[0]
                after = int(query.get("after", ["0"])[0])
                if not 0 <= after < 2**63:
                    raise ValueError()
                with database() as db:
                    if not db.execute("""SELECT 1 FROM logo_feed f JOIN logo_demo_render r ON r.feed_id=f.id
                                       WHERE f.id=? AND f.enabled=1 AND r.state='published'""", (feed_id,)).fetchone():
                        return self.reply(404)
                    upstream = feed_id.startswith("rakuten:")
                    feeds = feed_admin.rakuten_feeds(db) if upstream else feed_admin.list_feeds(db)
                    feed = next((entry for entry in feeds if entry["id"] == feed_id), None)
                    if not feed:
                        return self.reply(404)
                    page = feed_admin.rakuten_products(feed_id,after) if upstream else feed_admin.products(db,feed_id,after)
                    metadata = {k: feed.get(k) for k in ("name","description","site","products")}
                    return self.reply(payload={**page,**metadata})
            except ValueError:
                return self.reply(400)
            except sqlite3.Error:
                return self.reply(503, {"error":"Catalog temporarily unavailable."})
        match = re.fullmatch(r"/feed-mosaic/([^/]+)/([a-f0-9]{32})/(overview\.webp|intermediate\.webp|mapping\.json|detail-v2\.json|original)", url.path)
        if match:
            feed_id, revision, layer = match.groups()
            with database() as db:
                return self.demo_asset(db, feed_id, "published", layer.split(".")[0], revision)
        if url.path == "/adm" or url.path.startswith("/adm/"):
            return self.admin(url)
        if url.path == "/auth/progress":
            return self.game_progress()
        if url.path == "/auth/site-skin":
            with database() as db:
                row = db.execute("SELECT value FROM site_settings WHERE key='skin'").fetchone()
            skin = row[0] if row and row[0] in ("58", "current") else "58"
            return self.reply(payload={"skin": skin})
        if url.path == "/auth/logo-access":
            return self.logo_access("")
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
                "SELECT account.id, account.password, session.expires FROM account "
                "JOIN session ON session.account_id=account.id WHERE session.token=? AND session.expires>?",
                (token, time.time()),
            ).fetchone()
        if not row or row[2] < time.time()+SESSION_AGE-1800:
            return self.reply(401, {"error": "Sign out and sign in again before setting a password."})
        try:
            new = self.read_json(4096).get("newPassword")
            if not isinstance(new,str) or not 12 <= len(new) <= 128:
                raise ValueError()
        except ValueError:
            return self.reply(400,{"error":"Choose a password with 12 to 128 characters."})
        if self.rate_limited("password-change:" + row[0], 6):
            return self.reply(429, {"error": "Try again in a few minutes."})
        salt = secrets.token_hex(16)
        encoded = salt + ":" + password_hash(new, salt)
        with database() as db:
            result = db.execute(
                "UPDATE account SET password=? WHERE id=? AND password IS ? AND EXISTS "
                "(SELECT 1 FROM session WHERE token=? AND account_id=account.id AND expires>?)",
                (encoded, row[0], row[1], token, time.time()),
            )
            if not result.rowcount:
                return self.reply(409, {"error": "Your session or password changed. Sign in again."})
            db.execute("UPDATE account_moderation SET temporary_until=0 WHERE account_id=?",(row[0],))
            db.execute("DELETE FROM session WHERE account_id=? AND token<>?", (row[0], token))
        return self.reply(200, {"ok": True})

    def do_POST(self):
        url = urlsplit(self.path)
        path = url.path
        if path == "/feed-mosaic/studio-catalog":
            return self.studio_products()
        if path.startswith("/auth/social/"):
            if path.endswith("/messages") and self.rate_limited("player-message", 45):
                return self.reply(429, {"error": "Wait before sending more messages."})
            return self.social(url)
        if path.startswith("/adm/"):
            return self.admin(url)
        if path == "/auth/progress":
            return self.game_progress()
        if path.startswith("/auth/logo-access/"):
            return self.logo_access(path.rsplit("/", 1)[-1])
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
                row = db.execute("""
                    SELECT a.id,a.password,COALESCE(m.blocked,0),COALESCE(m.temporary_until,0)
                    FROM account a LEFT JOIN account_moderation m ON m.account_id=a.id WHERE a.email=?
                """, (email,)).fetchone()
                salt, expected = row[1].split(":") if row and row[1] else ("0" * 32, "0" * 128)
                if not hmac.compare_digest(password_hash(password, salt), expected) or not row or not row[1] or row[2] or (row[3] and row[3] < time.time()):
                    return self.reply(401, {"error": "Email or password is incorrect."})
                account = row[0]
        try:
            session = self.make_session(account)
        except PermissionError:
            return self.reply(403, {"error":"Account unavailable."})
        return self.reply(200, {"ok": True}, cookies=(session,))


if __name__ == "__main__":
    os.umask(0o077)
    init()
    ThreadingHTTPServer(("127.0.0.1", 8874), Handler).serve_forever()
