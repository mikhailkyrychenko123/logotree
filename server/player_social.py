"""Server-owned conversations, presence and office control."""
import json
import re
import secrets
import time
import unicodedata

SUPPORT = "support"
RAID_KEY = "logotree.officeRaidState.v1"
HOME_KEY = "logotree.treehouseBuilt.v1"
IDENTITY_KEY = "logotree.identitySettings.homesPreview.v1"


def init(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS account_moderation (
            account_id TEXT PRIMARY KEY, blocked INTEGER NOT NULL DEFAULT 0,
            temporary_until INTEGER NOT NULL DEFAULT 0, last_seen INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS player_message (
            id INTEGER PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL,
            support_owner TEXT, body TEXT NOT NULL, sent_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS message_pair ON player_message(sender,recipient,id);
        CREATE INDEX IF NOT EXISTS support_thread ON player_message(support_owner,id);
        CREATE TABLE IF NOT EXISTS player_block (
            owner TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY(owner,target));
        CREATE TABLE IF NOT EXISTS player_message_read (
            owner TEXT NOT NULL, peer TEXT NOT NULL, last_read_id INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(owner,peer));
        CREATE TABLE IF NOT EXISTS office_capture (
            owner TEXT NOT NULL, office TEXT NOT NULL, holder TEXT NOT NULL, captured_at INTEGER NOT NULL,
            PRIMARY KEY(owner,office));
        CREATE TABLE IF NOT EXISTS office_raid_attempt (
            attacker TEXT PRIMARY KEY, last_attempt INTEGER NOT NULL);
    """)


def object_value(value):
    try:
        result = json.loads(value or "{}")
        return result if isinstance(result, dict) else {}
    except (ValueError, TypeError):
        return {}


def account_state(db, account):
    row = db.execute("SELECT state_json FROM game_progress WHERE player=?", ("account:" + account,)).fetchone()
    return object_value(row[0]) if row else {}


def touch(db, account):
    now = int(time.time())
    db.execute("""
        INSERT INTO account_moderation(account_id,last_seen) VALUES (?,?)
        ON CONFLICT(account_id) DO UPDATE SET last_seen=excluded.last_seen
        WHERE last_seen<excluded.last_seen-30
    """, (account, now))


def profile(db, account):
    row = db.execute("""
        SELECT COALESCE(m.last_seen,0) FROM account a
        LEFT JOIN account_moderation m ON m.account_id=a.id
        WHERE a.id=? AND COALESCE(m.blocked,0)=0
    """, (account,)).fetchone()
    if not row:
        return None
    state = account_state(db, account)
    identity = object_value(state.get(IDENTITY_KEY))
    home = object_value(state.get(HOME_KEY))
    name = identity.get("nickname")
    branch = home.get("number")
    return {"id":account, "name":name[:30] if isinstance(name,str) and name else "Traveler",
            "branch":branch if isinstance(branch,int) else None, "lastSeen":row[0] or None,
            "online":row[0] >= time.time()-90}


def contacts(db, owner, query=""):
    query = query.strip().casefold()[:40]
    seen = db.execute("""
        SELECT a.id FROM account a LEFT JOIN account_moderation m ON m.account_id=a.id
        LEFT JOIN game_progress g ON g.player='account:' || a.id
        WHERE a.id<>? AND COALESCE(m.blocked,0)=0
        ORDER BY COALESCE(m.last_seen,0) DESC LIMIT 200
    """, (owner,))
    people = []
    for (account,) in seen:
        item = profile(db, account)
        if item and (not query or query in item["name"].casefold() or query == account):
            last_read = db.execute("SELECT last_read_id FROM player_message_read WHERE owner=? AND peer=?", (owner, account)).fetchone()
            item["unread"] = db.execute("""SELECT COUNT(*) FROM player_message
                WHERE support_owner IS NULL AND sender=? AND recipient=? AND id>?""",
                (account,owner,last_read[0] if last_read else 0)).fetchone()[0]
            people.append(item)
            if len(people) == 80:
                break
    return people


def unread_count(db, owner, peer):
    last_read = db.execute("SELECT last_read_id FROM player_message_read WHERE owner=? AND peer=?", (owner,peer)).fetchone()
    marker = last_read[0] if last_read else 0
    if peer == "support":
        return db.execute("SELECT COUNT(*) FROM player_message WHERE support_owner=? AND sender='support' AND id>?", (owner,marker)).fetchone()[0]
    return db.execute("SELECT COUNT(*) FROM player_message WHERE support_owner IS NULL AND sender=? AND recipient=? AND id>?", (peer,owner,marker)).fetchone()[0]


def unread_total(db, owner):
    direct=db.execute("""SELECT COUNT(*) FROM player_message m
        LEFT JOIN player_message_read r ON r.owner=? AND r.peer=m.sender
        WHERE m.support_owner IS NULL AND m.recipient=? AND m.id>COALESCE(r.last_read_id,0)""",
        (owner,owner)).fetchone()[0]
    return direct+unread_count(db,owner,"support")


def message_text(value):
    if not isinstance(value, str):
        raise ValueError("Enter a message.")
    value = unicodedata.normalize("NFC", value.strip())
    if not 0 < len(value) <= 1500:
        raise ValueError("Enter between 1 and 1,500 characters.")
    for char in value:
        if char == "\n":
            continue
        if char in "\ufe0f\ufe0e\u20e3" or unicodedata.category(char)[0] not in "LNMPZ":
            raise ValueError("Messages allow text and punctuation only.")
    return value


def messages(db, owner, peer, support=False):
    if support:
        rows = db.execute("""
            SELECT id,sender,body,sent_at FROM player_message WHERE support_owner=? ORDER BY id DESC LIMIT 100
        """, (owner,))
    else:
        rows = db.execute("""
            SELECT id,sender,body,sent_at FROM player_message
            WHERE support_owner IS NULL AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))
            ORDER BY id DESC LIMIT 100
        """, (owner,peer,peer,owner))
    return [dict(zip(("id","sender","body","sentAt"), row)) for row in reversed(rows.fetchall())]


def mark_read(db, owner, peer, items):
    if items:
        db.execute("""INSERT INTO player_message_read(owner,peer,last_read_id) VALUES (?,?,?)
            ON CONFLICT(owner,peer) DO UPDATE SET last_read_id=MAX(last_read_id,excluded.last_read_id)""",
            (owner,peer,max(item["id"] for item in items)))


def send(db, sender, peer, text, support_owner=None):
    payload = message_text(text)
    if support_owner is None:
        if sender == peer or not profile(db,peer):
            raise ValueError("Traveler not found.")
        if db.execute("""
            SELECT 1 FROM player_block WHERE (owner=? AND target=?) OR (owner=? AND target=?)
        """, (sender,peer,peer,sender)).fetchone():
            raise ValueError("Messaging is blocked for this conversation.")
    db.execute("INSERT INTO player_message(sender,recipient,support_owner,body,sent_at) VALUES (?,?,?,?,?)",
               (sender,peer,support_owner,payload,int(time.time())))


def blocked(db, owner, peer):
    return bool(db.execute("SELECT 1 FROM player_block WHERE owner=? AND target=?", (owner,peer)).fetchone())


def office_list(db, owner):
    state = account_state(db,owner)
    if not object_value(state.get(HOME_KEY)):
        return []
    raid = object_value(state.get(RAID_KEY))
    homes = raid.get("homes")
    if not isinstance(homes,list) or not homes:
        homes = [{"id":"player-office","publicId":state.get("logotree.playerEstateId.v1","") or "Home"}]
    occupations = dict(db.execute("SELECT office,holder FROM office_capture WHERE owner=?", (owner,)))
    entries = []
    for home in homes[:20]:
        if not isinstance(home,dict) or not isinstance(home.get("id"),str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,85}",home["id"]):
            continue
        key = home["id"]
        entries.append({"id":key,"label":"Estate " + str(home.get("publicId") or "Home")[:30],
                        "guards":number(home.get("guards"),12),"mines":number(home.get("mine"),5),
                        "nets":number(home.get("net"),5),"captor":profile(db,occupations.get(key)) if key in occupations else None})
    return entries


def number(value, limit):
    try:
        return max(0,min(int(value),limit))
    except (ValueError,TypeError,OverflowError):
        return 0


def raid(db, attacker, owner, office):
    """Resolve account-vs-account raids on the server and serialize ownership updates."""
    if not isinstance(owner,str) or not profile(db,owner):
        raise ValueError("Traveler not found.")
    target = next((home for home in office_list(db,owner) if home["id"]==office),None)
    if not target:
        raise ValueError("Office not found.")
    captor = target["captor"]
    revenge = owner==attacker and captor is not None
    if (owner==attacker and not revenge) or (owner!=attacker and captor):
        raise ValueError("This office is unavailable for a raid.")
    if not office_list(db,attacker):
        raise ValueError("Build your own office before starting an account raid.")
    army = object_value(account_state(db,attacker).get(RAID_KEY))
    attack = number(army.get("advocates"),12)*3 + number(army.get("analysts"),12)*2
    if attack<=0:
        raise ValueError("Train an Advocate or Analyst before starting an account raid.")
    now = int(time.time())
    result = db.execute("""
        INSERT INTO office_raid_attempt VALUES (?,?)
        ON CONFLICT(attacker) DO UPDATE SET last_attempt=excluded.last_attempt
        WHERE last_attempt<=excluded.last_attempt-45
    """, (attacker,now))
    if not result.rowcount:
        raise ValueError("Wait 45 seconds between account raids.")
    if revenge:
        defenses = office_list(db,captor["id"])
        target = defenses[0] if defenses else target
    defense = 4+target["guards"]*2+target["mines"]*2+target["nets"]*2
    won = attack+secrets.randbelow(7) >= defense
    if won:
        if revenge:
            db.execute("DELETE FROM office_capture WHERE owner=? AND office=?", (owner,office))
        else:
            db.execute("INSERT INTO office_capture VALUES (?,?,?,?)", (owner,office,attacker,now))
    return {"won":won,"reclaimed":revenge and won}
