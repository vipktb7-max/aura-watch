"""تخزين بسيط بـ SQLite: القروبات + الأعضاء اللي البوت شافهم."""
import os
import sqlite3
import threading
import time
from pathlib import Path

# نخزّن البيانات بمجلد ثابت بالجهاز (مو جنب الكود) عشان الكلمات والقروبات
# والإعدادات ما تنمسح لما تحدّث البوت أو تفك الضغط بمجلد جديد.
DATA_DIR = Path(os.getenv("AURA_DATA_DIR") or (Path.home() / ".aura_watch"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "data.db"
_lock = threading.Lock()
_conn = sqlite3.connect(DB_PATH, check_same_thread=False)
_conn.row_factory = sqlite3.Row
_conn.executescript(
    """
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS chats (
        chat_id   INTEGER PRIMARY KEY,
        title     TEXT,
        added_at  REAL
    );
    CREATE TABLE IF NOT EXISTS members (
        chat_id     INTEGER,
        user_id     INTEGER,
        name        TEXT,
        is_bot      INTEGER DEFAULT 0,
        is_deleted  INTEGER DEFAULT 0,
        is_admin    INTEGER DEFAULT 0,
        first_seen  REAL,
        last_active REAL,
        PRIMARY KEY (chat_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS settings (
        chat_id INTEGER PRIMARY KEY,
        target  TEXT DEFAULT 'newest',
        mode    TEXT DEFAULT 'kick'
    );
    """
)


def _x(sql, args=()):
    with _lock:
        cur = _conn.execute(sql, args)
        _conn.commit()
        return cur


def _q(sql, args=()):
    with _lock:
        return _conn.execute(sql, args).fetchall()


# ---------- chats ----------
def add_chat(chat_id: int, title: str):
    _x(
        "INSERT INTO chats(chat_id,title,added_at) VALUES(?,?,?) "
        "ON CONFLICT(chat_id) DO UPDATE SET title=excluded.title",
        (chat_id, title, time.time()),
    )


def remove_chat(chat_id: int):
    _x("DELETE FROM chats WHERE chat_id=?", (chat_id,))


def chats():
    return _q("SELECT * FROM chats ORDER BY title")


def chat(chat_id: int):
    r = _q("SELECT * FROM chats WHERE chat_id=?", (chat_id,))
    return r[0] if r else None


# ---------- settings ----------
def settings(chat_id: int) -> dict:
    r = _q("SELECT target, mode FROM settings WHERE chat_id=?", (chat_id,))
    return dict(r[0]) if r else {"target": "newest", "mode": "kick"}


def set_setting(chat_id: int, key: str, value: str):
    assert key in ("target", "mode")
    s = settings(chat_id)
    s[key] = value
    _x(
        "INSERT INTO settings(chat_id,target,mode) VALUES(?,?,?) "
        "ON CONFLICT(chat_id) DO UPDATE SET target=excluded.target, mode=excluded.mode",
        (chat_id, s["target"], s["mode"]),
    )


# ---------- members ----------
def upsert_member(chat_id, user_id, name="", is_bot=False, is_deleted=False,
                  is_admin=None, joined=None, active=False):
    """is_admin=None يعني: خلّ القيمة القديمة مثل ما هي."""
    now = time.time()
    _x(
        """INSERT INTO members(chat_id,user_id,name,is_bot,is_deleted,is_admin,first_seen,last_active)
           VALUES(?,?,?,?,?,?,?,?)
           ON CONFLICT(chat_id,user_id) DO UPDATE SET
             name=excluded.name, is_bot=excluded.is_bot, is_deleted=excluded.is_deleted,
             is_admin=CASE WHEN ? THEN members.is_admin ELSE excluded.is_admin END,
             first_seen=MIN(COALESCE(members.first_seen, excluded.first_seen), excluded.first_seen),
             last_active=COALESCE(excluded.last_active, members.last_active)""",
        (chat_id, user_id, name, int(is_bot), int(is_deleted), int(bool(is_admin)),
         joined or now, now if active else None, int(is_admin is None)),
    )


def bulk_upsert(chat_id, rows):
    """rows: (user_id, name, is_bot, is_deleted, is_admin, joined_ts)"""
    with _lock:
        _conn.executemany(
            """INSERT INTO members(chat_id,user_id,name,is_bot,is_deleted,is_admin,first_seen)
               VALUES(?,?,?,?,?,?,?)
               ON CONFLICT(chat_id,user_id) DO UPDATE SET
                 name=excluded.name, is_bot=excluded.is_bot,
                 is_deleted=excluded.is_deleted, is_admin=excluded.is_admin,
                 first_seen=COALESCE(excluded.first_seen, members.first_seen)""",
            [(chat_id, *r) for r in rows],
        )
        _conn.commit()


def remove_member(chat_id, user_id):
    _x("DELETE FROM members WHERE chat_id=? AND user_id=?", (chat_id, user_id))


def count_members(chat_id) -> dict:
    r = _q(
        """SELECT COUNT(*) total,
                  SUM(is_deleted) deleted,
                  SUM(is_bot) bots,
                  SUM(CASE WHEN last_active IS NULL THEN 1 ELSE 0 END) silent
           FROM members WHERE chat_id=? AND is_admin=0""",
        (chat_id,),
    )[0]
    return {k: (r[k] or 0) for k in r.keys()}


TARGET_SQL = {
    "all":     ("1=1", "first_seen DESC"),   # الجميع بدون استثناء (غير المشرفين)
    "newest":  ("1=1", "first_seen DESC"),
    "oldest":  ("1=1", "first_seen ASC"),
    "silent":  ("1=1", "last_active IS NOT NULL, last_active ASC, first_seen ASC"),
    "deleted": ("is_deleted=1", "first_seen DESC"),
    "bots":    ("is_bot=1", "first_seen DESC"),
}


def count_targets(chat_id, target: str) -> int:
    where, _ = TARGET_SQL[target]
    # "الجميع" = بدون استثناء: ما نستثني أحد (المشرفين الحقيقيين تيليجرام يرفض حظرهم تلقائياً)
    admin_flt = "" if target == "all" else "AND is_admin=0 "
    return _q(f"SELECT COUNT(*) c FROM members WHERE chat_id=? {admin_flt}AND {where}",
              (chat_id,))[0]["c"]


def pick_targets(chat_id, target: str, limit: int, exclude=()):
    where, order = TARGET_SQL[target]
    admin_flt = "" if target == "all" else "AND is_admin=0 "
    rows = _q(
        f"SELECT user_id FROM members WHERE chat_id=? {admin_flt}AND {where} "
        f"ORDER BY {order} LIMIT ?",
        (chat_id, limit + len(exclude)),
    )
    ex = set(exclude)
    return [r["user_id"] for r in rows if r["user_id"] not in ex][:limit]


# ================= الصلاحيات والإعدادات العامة =================
_conn.executescript(
    """
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS allowed (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id  INTEGER UNIQUE,
        username TEXT UNIQUE,
        name     TEXT,
        added_at REAL
    );
    CREATE TABLE IF NOT EXISTS words (word TEXT PRIMARY KEY);
    """
)
def get_kv(key, default=None):
    r = _q("SELECT value FROM kv WHERE key=?", (key,))
    return r[0]["value"] if r else default


def set_kv(key, value):
    _x("INSERT INTO kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
       (key, str(value)))


# كلمات افتراضية أول مرة بس
if get_kv("words_init") is None:
    for w in ("تنظيف", "تفليش"):
        _x("INSERT OR IGNORE INTO words(word) VALUES(?)", (w,))
    set_kv("words_init", 1)


def gsettings() -> dict:
    return {
        "target": get_kv("target", "newest"),
        "mode": get_kv("mode", "kick"),
        "count": int(get_kv("count", 0)),        # 0 = الكل
    }


# ---- المسموح لهم ----
def allowed_list():
    return _q("SELECT * FROM allowed ORDER BY added_at")


def add_allowed(user_id=None, username=None, name=""):
    username = username.lower().lstrip("@") if username else None
    _x("INSERT OR IGNORE INTO allowed(user_id,username,name,added_at) VALUES(?,?,?,?)",
       (user_id, username, name, time.time()))


def del_allowed(row_id: int):
    _x("DELETE FROM allowed WHERE id=?", (row_id,))


def is_allowed(user_id: int, username: str | None) -> bool:
    if _q("SELECT 1 FROM allowed WHERE user_id=?", (user_id,)):
        return True
    if username:
        r = _q("SELECT id FROM allowed WHERE username=?", (username.lower(),))
        if r:   # نعرف الآيدي الحين، نحفظه
            _x("UPDATE OR IGNORE allowed SET user_id=? WHERE id=?", (user_id, r[0]["id"]))
            return True
    return False


# ---- كلمات التنظيف ----
def words():
    return [r["word"] for r in _q("SELECT word FROM words ORDER BY word")]


def add_word(w: str):
    _x("INSERT OR IGNORE INTO words(word) VALUES(?)", (w.strip().lower(),))


def del_word(w: str):
    _x("DELETE FROM words WHERE word=?", (w,))
