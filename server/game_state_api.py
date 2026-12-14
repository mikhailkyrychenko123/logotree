#!/usr/bin/env python3
"""Isolated, anonymous game-state store for the Logotree preview build."""
import json
import os
import re
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

DB = os.environ.get("GAME_STATE_DB", "/opt/logotree/data/flight-league-preview-test.sqlite3")
HOST = "127.0.0.1"
PORT = 8873
MAX_BODY = 1_200_000
TREE_TOP_PATH = "/state/tree-top"
SESSION_RE = re.compile(r"[a-f0-9-]{36}")
ALLOWED_FIELDS = {
    "version", "resources", "unitSpecs", "traps", "securedOffices", "identity",
    "avatar", "points", "estate", "flightResources", "treehouseBuilt", "adminRequests", "savedAt"
}


def connect():
    db = sqlite3.connect(DB, timeout=10)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE IF NOT EXISTS preview_game_state (session_id TEXT PRIMARY KEY, state_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)")
    db.execute("CREATE TABLE IF NOT EXISTS preview_tree_top (slot INTEGER PRIMARY KEY CHECK(slot=1), logo TEXT NOT NULL, label TEXT NOT NULL)")
    return db


class Handler(BaseHTTPRequestHandler):
    server_version = "LogotreePreviewState/0.1"

    def write_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def session_id(self):
        match = re.fullmatch(r"/state/([^/]+)", urlparse(self.path).path)
        if not match or not SESSION_RE.fullmatch(match.group(1)):
            return None
        return match.group(1)

    def do_GET(self):
        if urlparse(self.path).path == TREE_TOP_PATH:
            with connect() as db:
                row = db.execute("SELECT logo, label FROM preview_tree_top WHERE slot=1").fetchone()
            return self.write_json({"placement": {"logo": row[0], "label": row[1]} if row else None})
        session_id = self.session_id()
        if not session_id:
            return self.write_json({"error": "Invalid preview session"}, 400)
        with connect() as db:
            row = db.execute("SELECT state_json, updated_at FROM preview_game_state WHERE session_id=?", (session_id,)).fetchone()
        if not row:
            return self.write_json({"state": None})
        try:
            state = json.loads(row[0])
        except json.JSONDecodeError:
            return self.write_json({"error": "Stored preview state is invalid"}, 500)
        return self.write_json({"state": state, "updatedAt": row[1]})

    def do_PATCH(self):
        tree_top = urlparse(self.path).path == TREE_TOP_PATH
        session_id = self.session_id()
        if not session_id and not tree_top:
            return self.write_json({"error": "Invalid preview session"}, 400)
        origin = self.headers.get("Origin")
        if origin and urlparse(origin).hostname != "logotree.basturma.kiev.ua":
            return self.write_json({"error": "Cross-origin save is not allowed"}, 403)
        if self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
            return self.write_json({"error": "Expected application/json"}, 415)
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self.write_json({"error": "Invalid content length"}, 400)
        if length < 2 or length > MAX_BODY:
            return self.write_json({"error": "Preview state size is outside the allowed range"}, 413)
        try:
            patch = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return self.write_json({"error": "Invalid JSON"}, 400)
        if tree_top:
            return self.place_tree_logo(patch)
        if not isinstance(patch, dict) or not patch or set(patch) - ALLOWED_FIELDS:
            return self.write_json({"error": "Unsupported preview state fields"}, 400)
        if len(json.dumps(patch, ensure_ascii=False).encode("utf-8")) > MAX_BODY:
            return self.write_json({"error": "Preview state is too large"}, 413)
        with connect() as db:
            row = db.execute("SELECT state_json FROM preview_game_state WHERE session_id=?", (session_id,)).fetchone()
            current = json.loads(row[0]) if row else {}
            identity = patch.get("identity")
            candidate = identity.get("nickname") if isinstance(identity, dict) else None
            if isinstance(candidate, str) and candidate.strip():
                folded = candidate.strip().casefold()
                for other_id, other_json in db.execute("SELECT session_id,state_json FROM preview_game_state WHERE session_id<>?", (session_id,)).fetchall():
                    try:
                        other_identity = json.loads(other_json).get("identity", {})
                    except (json.JSONDecodeError, AttributeError):
                        continue
                    other_name = other_identity.get("nickname") if isinstance(other_identity, dict) else None
                    if isinstance(other_name, str) and other_name.strip().casefold() == folded:
                        return self.write_json({"error": "Nickname is already in use"}, 409)
            current.update(patch)
            encoded = json.dumps(current, ensure_ascii=False, separators=(",", ":"))
            db.execute(
                "INSERT INTO preview_game_state(session_id,state_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) "
                "ON CONFLICT(session_id) DO UPDATE SET state_json=excluded.state_json,updated_at=CURRENT_TIMESTAMP",
                (session_id, encoded),
            )
            db.commit()
        return self.write_json({"saved": True, "fields": sorted(patch)}, 200)

    def place_tree_logo(self, payload):
        session = payload.get("sessionId") if isinstance(payload, dict) else None
        if not isinstance(session, str) or not SESSION_RE.fullmatch(session):
            return self.write_json({"error": "Invalid preview session"}, 400)
        with connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT state_json FROM preview_game_state WHERE session_id=?", (session,)).fetchone()
            identity = json.loads(row[0]).get("identity") if row else None
            if not isinstance(identity, dict) or identity.get("hasCode") is not True:
                return self.write_json({"error": "Access code required"}, 403)
            logo = identity.get("logoData")
            if not isinstance(logo, str) or len(logo) > 970_000 or not re.fullmatch(r"data:image/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+", logo):
                return self.write_json({"error": "An approved logo is required"}, 422)
            label = str(identity.get("logoLabel") or identity.get("nickname") or "Traveler logo")[:64]
            db.execute("INSERT INTO preview_tree_top(slot,logo,label) VALUES(1,?,?) ON CONFLICT(slot) DO UPDATE SET logo=excluded.logo,label=excluded.label", (logo,label))
        return self.write_json({"placed": True})

    def log_message(self, fmt, *args):
        # Avoid logging browser IDs or state payloads to the service journal.
        return


if __name__ == "__main__":
    with connect() as db:
        db.execute("PRAGMA user_version=1")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
