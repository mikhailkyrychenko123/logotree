"""Account-owned logo access and placements."""
import re
import secrets

RANK_POINTS = 1800
DONATION_BOOSTS = 2


def init(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS profile_logo (
            account_id TEXT PRIMARY KEY,
            feed_id TEXT UNIQUE,
            donation_access INTEGER NOT NULL DEFAULT 0,
            boosts INTEGER NOT NULL DEFAULT 0,
            rank_used INTEGER NOT NULL DEFAULT 0,
            submission_code TEXT UNIQUE
        );
        CREATE TABLE IF NOT EXISTS profile_logo_code (
            digest TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            used INTEGER NOT NULL DEFAULT 0
        );
    """)


def status(db, account_id):
    row = db.execute("""
        SELECT MAX(0,CAST(json_extract(state_json,'$."logotree.leaguePoints.v1"') AS INTEGER))
        FROM game_progress WHERE player=?
    """, ("account:" + account_id,)).fetchone()
    points = (row[0] or 0) if row else 0
    row = db.execute("""
        SELECT p.feed_id,p.donation_access,p.boosts,p.rank_used,p.submission_code,
               f.name,f.enabled AND EXISTS(SELECT 1 FROM logo_demo_render r
                   WHERE r.feed_id=f.id AND r.state='published')
        FROM profile_logo p LEFT JOIN logo_feed f ON f.id=p.feed_id WHERE p.account_id=?
    """, (account_id,)).fetchone()
    feed, donation, boosts, used, code, name, published = row or (None, 0, 0, 0, None, None, 0)
    unlocked = points >= RANK_POINTS or bool(donation)
    return {"signedIn": True, "unlocked": unlocked, "points": points,
            "requiredPoints": RANK_POINTS, "submissionCode": code if unlocked else None,
            "feed": {"id": feed, "name": name} if published else None,
            "rankBoostAvailable": points >= RANK_POINTS and not used, "donationBoosts": boosts}


def submission_code(db, account_id):
    if not status(db, account_id)["unlocked"]:
        raise ValueError("Reach the required League Points or apply your access code first.")
    db.execute("""
        INSERT INTO profile_logo(account_id,submission_code) VALUES (?,?)
        ON CONFLICT(account_id) DO UPDATE SET submission_code=COALESCE(profile_logo.submission_code,excluded.submission_code)
    """, (account_id, "LT-" + secrets.token_hex(8).upper()))


def issue_code(db, email, digest):
    if not isinstance(email, str) or not email.strip():
        raise ValueError("Enter the traveler's account email.")
    row = db.execute("SELECT id FROM account WHERE lower(email)=?", (email.strip().lower(),)).fetchone()
    if not row:
        raise ValueError("Account not found.")
    code = "LT-" + secrets.token_hex(12).upper()
    db.execute("INSERT INTO profile_logo_code(digest,account_id) VALUES (?,?)", (digest(code), row[0]))
    return code


def redeem(db, account_id, code, digest):
    if not isinstance(code, str) or not re.fullmatch(r"LT-[0-9A-F]{24}", code.strip().upper()):
        raise ValueError("This access code is invalid or has already been used.")
    result = db.execute("""
        UPDATE profile_logo_code SET used=1 WHERE digest=? AND account_id=? AND used=0
    """, (digest(code.strip().upper()), account_id))
    if not result.rowcount:
        raise ValueError("This access code is invalid or has already been used.")
    db.execute("""
        INSERT INTO profile_logo(account_id,donation_access,boosts) VALUES (?,1,?)
        ON CONFLICT(account_id) DO UPDATE SET donation_access=1,boosts=profile_logo.boosts+excluded.boosts
    """, (account_id, DONATION_BOOSTS))


def attach_feed(db, code, feed_id):
    if not isinstance(code, str) or not re.fullmatch(r"LT-[0-9A-F]{16}", code.strip().upper()):
        raise ValueError("Enter a valid feed submission code.")
    owner = db.execute("SELECT account_id,feed_id FROM profile_logo WHERE submission_code=?",
                       (code.strip().upper(),)).fetchone()
    if not owner or not status(db, owner[0])["unlocked"]:
        raise ValueError("Submission code not found or no longer eligible.")
    feed = db.execute("""
        SELECT 1 FROM logo_feed f JOIN logo_demo_render r ON r.feed_id=f.id AND r.state='published'
        WHERE f.id=? AND f.enabled=1 AND f.source='custom'
          AND NOT EXISTS(SELECT 1 FROM logo_demo_order d WHERE d.feed_id=f.id)
    """, (feed_id,)).fetchone()
    if not feed:
        raise ValueError("Select a published custom feed.")
    occupied = db.execute("SELECT 1 FROM profile_logo WHERE feed_id=? AND account_id<>?",
                          (feed_id, owner[0])).fetchone()
    if occupied:
        raise ValueError("This feed belongs to another traveler.")
    if owner[1] == feed_id:
        return
    if owner[1]:
        db.execute("UPDATE logo_feed SET enabled=0 WHERE id=?", (owner[1],))
        db.execute("DELETE FROM profile_logo_promotions WHERE feed_id=?", (owner[1],))
    db.execute("UPDATE profile_logo SET feed_id=? WHERE account_id=?", (feed_id, owner[0]))
    db.execute("INSERT OR REPLACE INTO logo_feed_placement VALUES (?,'active')", (feed_id,))


def promote(db, account_id):
    current = status(db, account_id)
    if not current["feed"]:
        raise ValueError("Publish your logo before moving it to the top.")
    if not current["rankBoostAvailable"] and not current["donationBoosts"]:
        raise ValueError("No top placements are available.")
    feed = current["feed"]["id"]
    top = db.execute("""
        SELECT p.feed_id FROM profile_logo_promotions p
        JOIN logo_feed f ON f.id=p.feed_id WHERE f.enabled=1 ORDER BY p.id DESC LIMIT 1
    """).fetchone()
    if top and top[0] == feed:
        return False
    if current["rankBoostAvailable"]:
        db.execute("UPDATE profile_logo SET rank_used=1 WHERE account_id=?", (account_id,))
    else:
        db.execute("UPDATE profile_logo SET boosts=boosts-1 WHERE account_id=?", (account_id,))
    db.execute("DELETE FROM profile_logo_promotions WHERE feed_id=?", (feed,))
    db.execute("INSERT INTO profile_logo_promotions(feed_id) VALUES (?)", (feed,))
    return True
