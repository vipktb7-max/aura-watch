"""بوت تنظيف أعضاء القروبات – aiogram 3 (Bot API 7.4+).

- يستخدمه مالك البوت + اللي يضيفهم المالك من الخاص (يوزر أو آيدي).
- كلمات تنظيف (افتراضياً: تنظيف ، تفليش) + /clean: أول ما تنكتب بالقروب يبدأ على طول.
"""
import asyncio
import logging
import os
import ssl
import time
from html import escape as html_escape

import aiohttp
import certifi
from dotenv import load_dotenv

load_dotenv()

from aiogram import Bot, Dispatcher, F  # noqa: E402
from aiogram.client.default import DefaultBotProperties  # noqa: E402
from aiogram.client.session.aiohttp import AiohttpSession  # noqa: E402
from aiogram.enums import ChatMemberStatus, ChatType, ParseMode  # noqa: E402
from aiogram.exceptions import (  # noqa: E402
    TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter,
)
from aiogram.filters import Command, CommandObject, CommandStart  # noqa: E402
from aiogram.types import (  # noqa: E402
    BotCommand, BotCommandScopeAllGroupChats, BotCommandScopeAllPrivateChats,
    CallbackQuery, ChatMemberUpdated, Message, User,
)

import cleaner  # noqa: E402
import db  # noqa: E402
import scanner  # noqa: E402
import ui  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("cleaner-bot")

TOKEN = os.environ["BOT_TOKEN"].strip()
_RAW_OWNERS = [x.strip() for x in os.getenv("OWNER_IDS", "").split(",") if x.strip()]
OWNER_IDS = {int(x) for x in _RAW_OWNERS if x.lstrip("-").isdigit()}
OWNER_USERNAMES = {x.lstrip("@").lower() for x in _RAW_OWNERS if not x.lstrip("-").isdigit()}
CONCURRENCY = int(os.getenv("CONCURRENCY") or 30)
GROUPS = {ChatType.GROUP, ChatType.SUPERGROUP}
DELETED_NAMES = {"deleted account", "حساب محذوف"}
SCAN_TTL = 120                       # ثواني: ما يعيد الجلب إذا جلب قبل دقيقتين
REFRESH_EVERY = 180                  # ثواني: كل كم نحدّث قوائم كل القروبات بالخلفية
MAX_ROUNDS = 60


class EnvProxySession(AiohttpSession):
    """يستخدم HTTPS_PROXY و SSL_CERT_FILE من البيئة (للأجهزة اللي وراء بروكسي)."""

    async def create_session(self):
        if self._session is None or self._session.closed:
            ctx = ssl.create_default_context(cafile=os.getenv("SSL_CERT_FILE") or certifi.where())
            self._session = aiohttp.ClientSession(
                connector=aiohttp.TCPConnector(ssl=ctx, limit=100, ttl_dns_cache=3600),
                trust_env=True,
            )
            self._should_reset_connector = False
        return self._session


bot = Bot(TOKEN, session=EnvProxySession() if os.getenv("HTTPS_PROXY") else None,
          default=DefaultBotProperties(parse_mode=ParseMode.HTML, link_preview_is_disabled=True))
dp = Dispatcher()
STATE: dict[int, tuple] = {}         # user_id -> ("add_user",) / ("add_word",) / ("set_count",) / ("custom", cid)
LAST_SCAN: dict[int, float] = {}
BOT_ID = 0


# ================= الصلاحيات =================
def is_owner(u: User) -> bool:
    """المالك = اللي آيديه (أو يوزره) مكتوب في OWNER_IDS بملف .env"""
    return u.id in OWNER_IDS or bool(u.username and u.username.lower() in OWNER_USERNAMES)


def can_use(u: User | None) -> bool:
    if not u or u.is_bot:
        return False
    return is_owner(u) or db.is_allowed(u.id, u.username)


async def bot_can_ban(chat_id: int) -> bool:
    try:
        m = await bot.get_chat_member(chat_id, BOT_ID)
    except TelegramBadRequest:
        return False
    return m.status == ChatMemberStatus.ADMINISTRATOR and bool(m.can_restrict_members)


async def sync_admins(chat_id: int) -> set[int]:
    ids = set()
    try:
        for a in await bot.get_chat_administrators(chat_id):
            ids.add(a.user.id)
            db.upsert_member(chat_id, a.user.id, a.user.full_name, a.user.is_bot, is_admin=True)
    except TelegramBadRequest:
        pass
    return ids


async def refresh_titles(chats):
    """نجيب اسم القروب الحقيقي من تيليجرام بدل أي اسم قديم أو رقم."""
    async def one(cid):
        try:
            ch = await bot.get_chat(cid)
            if ch.title:
                db.add_chat(cid, ch.title)
        except Exception:  # noqa: BLE001
            pass
    await asyncio.gather(*(one(g["chat_id"]) for g in chats), return_exceptions=True)


_STK_CACHE: dict[str, dict] = {}        # set_name -> {emoji: file_id}


async def send_sticker(chat_id: int, key: str):
    """يرسل ملصق متحرك بالخاص (يُجلب مرة ويُخزّن). يتجاهل أي خطأ بصمت."""
    pair = ui.STK.get(key)
    if not pair:
        return
    set_name, emoji = pair
    try:
        if set_name not in _STK_CACHE:
            s = await bot.get_sticker_set(set_name)
            cache = {}
            for st in s.stickers:
                cache.setdefault(st.emoji, st.file_id)
            _STK_CACHE[set_name] = cache
        fid = _STK_CACHE[set_name].get(emoji)
        if fid:
            await bot.send_sticker(chat_id, fid)
    except Exception:  # noqa: BLE001
        pass


async def safe_edit(msg: Message, text, markup=None):
    try:
        await msg.edit_text(text, reply_markup=markup)
    except TelegramRetryAfter as e:
        await asyncio.sleep(e.retry_after)
    except TelegramBadRequest as e:
        if "not modified" not in e.message:
            log.warning("edit failed: %s", e.message)


# ================= تتبّع القروبات والأعضاء =================
@dp.my_chat_member()
async def on_bot_status(ev: ChatMemberUpdated):
    if ev.chat.type not in GROUPS:
        return
    st = ev.new_chat_member.status
    if st in (ChatMemberStatus.LEFT, ChatMemberStatus.KICKED):
        db.remove_chat(ev.chat.id)
        return
    db.add_chat(ev.chat.id, ev.chat.title or str(ev.chat.id))
    # أول ما يدخل أو يترفّع: يجهّز قائمة الأعضاء تلقائياً بالخلفية
    if is_present(st):
        asyncio.create_task(prescan(ev.chat.id))
    # متخفّي: ما نرسل ولا رسالة لما نُضاف أو نترفّع مشرف


@dp.chat_member()
async def on_member(ev: ChatMemberUpdated):
    u = ev.new_chat_member.user
    st = ev.new_chat_member.status
    if st in (ChatMemberStatus.LEFT, ChatMemberStatus.KICKED):
        db.remove_member(ev.chat.id, u.id)
    else:
        db.upsert_member(
            ev.chat.id, u.id, u.full_name, u.is_bot,
            is_deleted=u.full_name.lower() in DELETED_NAMES,
            is_admin=st in (ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR),
        )


def track(m: Message):
    db.add_chat(m.chat.id, m.chat.title or str(m.chat.id))
    if m.from_user and not m.sender_chat:
        u = m.from_user
        db.upsert_member(m.chat.id, u.id, u.full_name, u.is_bot, active=True)
    for nu in m.new_chat_members or []:
        db.upsert_member(m.chat.id, nu.id, nu.full_name, nu.is_bot)
    if m.left_chat_member:
        db.remove_member(m.chat.id, m.left_chat_member.id)


def parse_count(arg: str | None) -> int | None:
    """None = استخدم الافتراضي ، 0 = الكل"""
    if not arg:
        return None
    arg = arg.strip().translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))
    if arg in ("الكل", "كل", "all"):
        return 0
    return int(arg) if arg.isdigit() else None


# ================= أوامر القروب =================
@dp.message(Command("clean"), F.chat.type.in_(GROUPS))
async def group_clean_cmd(m: Message, command: CommandObject):
    track(m)
    if not can_use(m.from_user):
        return
    await trigger_group_clean(m, parse_count(command.args))


SERVICE_TYPES = {
    "new_chat_members", "left_chat_member", "new_chat_title", "new_chat_photo",
    "delete_chat_photo", "pinned_message", "group_chat_created",
    "supergroup_chat_created", "channel_chat_created", "message_auto_delete_timer_changed",
    "video_chat_scheduled", "video_chat_started", "video_chat_ended",
    "video_chat_participants_invited", "boost_added",
}


@dp.message(F.chat.type.in_(GROUPS))
async def on_group_message(m: Message):
    track(m)
    # متخفّي: نحذف رسائل أحداث تيليجرام (انضم فلان / غادر فلان ...) عشان القروب يظل نظيف
    if m.content_type in SERVICE_TYPES:
        try:
            await m.delete()
        except TelegramBadRequest:
            pass
        return
    text = (m.text or "").strip()
    if not text or not can_use(m.from_user):
        return
    parts = text.split()
    if parts[0].lower() not in db.words() or len(parts) > 2:
        return
    n = parse_count(parts[1]) if len(parts) == 2 else None
    if len(parts) == 2 and n is None:
        return
    await trigger_group_clean(m, n)


async def trigger_group_clean(m: Message, n: int | None):
    cid = m.chat.id
    if cid in cleaner.JOBS:
        await m.reply("⏳ فيه تنظيف شغال الحين")
        return
    if not await bot_can_ban(cid):
        await m.reply("⚠️ ارفعني <b>مشرف</b> مع صلاحية <b>حظر المستخدمين</b> أول.")
        return
    if n is None:
        n = db.gsettings()["count"]
    try:
        await m.delete()
    except TelegramBadRequest:
        pass
    # متخفّي: نحاول نوري التقدّم بخاص اللي شغّل التنظيف، مو بالقروب
    status = None
    if m.from_user:
        try:
            await send_sticker(m.from_user.id, "broom")
            status = await bot.send_message(m.from_user.id, "⚡ <b>بدأنا التنظيف...</b>")
        except TelegramForbiddenError:
            status = None
    asyncio.create_task(run_clean(cid, n, status, end_group=cid, allow_fetch=False))


# ================= التنظيف (قلب البوت) =================
def is_present(status) -> bool:
    """البوت موجود فعلاً بالقروب (مو مطرود/طالع)."""
    return status in (ChatMemberStatus.MEMBER, ChatMemberStatus.ADMINISTRATOR,
                      ChatMemberStatus.CREATOR, ChatMemberStatus.RESTRICTED)


async def prescan(cid: int, force: bool = False):
    """جلب وتجهيز أعضاء القروب تلقائياً بالخلفية أول ما يدخله البوت."""
    if not scanner.available():
        return
    if cid in cleaner.JOBS:                       # فيه تفليش شغّال، ما نزاحمه
        return
    if not force and time.time() - LAST_SCAN.get(cid, 0) < SCAN_TTL:
        return
    try:
        live = await bot.get_chat_member_count(cid)
    except TelegramBadRequest:
        live = 0
    try:
        n = await scanner.scan(cid, TOKEN, None, live_count=live)
        LAST_SCAN[cid] = time.time()
        log.info("prescan: جهّزت %s عضو من القروب %s", n, cid)
    except Exception:  # noqa: BLE001
        log.exception("prescan failed for %s", cid)


async def fetch_members(cid: int, job: cleaner.Job, live: int, force: bool):
    if not scanner.available():
        return
    if not force and time.time() - LAST_SCAN.get(cid, 0) < SCAN_TTL:
        return

    async def prog(k):
        job.fetched = k

    try:
        await scanner.scan(cid, TOKEN, prog, live_count=live)
    except Exception as e:  # noqa: BLE001
        log.exception("member fetch failed")
        job.err(f"جلب الأعضاء: {type(e).__name__}")
    LAST_SCAN[cid] = time.time()


async def run_clean(cid: int, n: int, msg: Message | None, end_group: int | None = None,
                    allow_fetch: bool = True):
    """n = 0 يعني الكل. end_group مضبوط = شغّال من قروب (متخفّي).
    allow_fetch=False: يفلّش فوراً من القائمة الجاهزة بدون أي جلب (للكلمات بالقروب)."""
    st = db.gsettings()
    try:
        live = await bot.get_chat_member_count(cid)
    except TelegramBadRequest:
        live = 0
    job = cleaner.Job(chat_id=cid, mode="ban", total=n or max(live, 1))
    cleaner.JOBS[cid] = job
    title = (db.chat(cid) or {"title": str(cid)})["title"]

    async def updater():
        tick = 0
        interval = 1.2 if msg and msg.chat.type == ChatType.PRIVATE else 3.0
        while not job.finished:
            if msg:
                await safe_edit(msg, *ui.progress(job, tick, title))
            tick += 1
            await asyncio.sleep(interval)

    up = asyncio.create_task(updater())
    try:
        exclude = await sync_admins(cid) | {BOT_ID}
        if not n:
            job.total = max(live - len(exclude), 1)
        for rnd in range(MAX_ROUNDS):
            if job.stopped:
                break
            remaining = (n - job.done - job.skipped) if n else 10 ** 9
            if remaining <= 0:
                break
            # ننظّف على طول من القائمة الجاهزة (الـ prescan). نجلب بس إذا القائمة فاضية.
            targets = db.pick_targets(cid, st["target"], min(remaining, 10 ** 6), exclude=exclude)
            if not targets:
                # القائمة فاضية: نجلب بس إذا مسموح (لوحة الخاص). الكلمات بالقروب تفلّش فوري بلا جلب.
                if not allow_fetch or not scanner.available():
                    break
                job.phase = "fetch"
                await fetch_members(cid, job, live, force=True)
                if job.stopped:
                    break
                targets = db.pick_targets(cid, st["target"], min(remaining, 10 ** 6), exclude=exclude)
                if not targets:
                    break
            if not n:
                job.total = max(job.total, job.processed + len(targets))
            before = job.processed
            job.phase = "clean"
            await cleaner.run(bot, job, targets, CONCURRENCY)
            if job.stopped or job.processed == before:
                break
        if n:
            job.total = max(min(job.total, job.processed), 1)
        else:
            job.total = max(job.processed, 1)
    except Exception as e:  # noqa: BLE001
        log.exception("clean failed")
        job.err(f"{type(e).__name__}: {e}")
    finally:
        job.finished = True
        cleaner.JOBS.pop(cid, None)
        await asyncio.gather(up, return_exceptions=True)

    if end_group is not None:
        # شغّال من قروب: متخفّي. نشيل رسالة التقدّم، ونكتب بالقروب رسالة المالك إن وُجدت
        if msg:
            try:
                await msg.delete()
            except TelegramBadRequest:
                pass
            # ملخّص صغير بخاص اللي شغّله، مو بالقروب
            text, markup = ui.summary(job, title, private=True)
            await send_sticker(msg.chat.id, "meh" if job.done == 0 else "party")
            try:
                await bot.send_message(msg.chat.id, text, reply_markup=markup,
                                       message_effect_id=ui.FX_POOP if job.done == 0 else ui.FX_PARTY)
            except TelegramBadRequest:
                pass
        end_msg = db.get_kv("end_msg")
        if end_msg:
            try:
                await bot.send_message(end_group, end_msg)
            except TelegramBadRequest:
                pass
        return

    # شغّال من لوحة الخاص
    text, markup = ui.summary(job, title, private=True)
    if msg:
        try:
            await msg.delete()
        except TelegramBadRequest:
            pass
        await send_sticker(msg.chat.id, "meh" if job.done == 0 else "party")
        await bot.send_message(msg.chat.id, text, reply_markup=markup,
                               message_effect_id=ui.FX_POOP if job.done == 0 else ui.FX_PARTY)


# ================= الخاص =================
async def show_home(m: Message, u: User, edit=False, fx=None):
    text, markup = ui.home(is_owner(u), db.words(), db.gsettings())
    if edit:
        await safe_edit(m, text, markup)
    else:
        await m.answer(text, reply_markup=markup, message_effect_id=fx)


@dp.message(CommandStart(), F.chat.type == ChatType.PRIVATE)
async def start(m: Message):
    u = m.from_user
    STATE.pop(u.id, None)
    if not OWNER_IDS and not OWNER_USERNAMES:
        await m.answer(f"⚙️ البوت ما له مالك للحين.\nآيديك: <code>{u.id}</code>\n"
                       "حطه في <code>OWNER_IDS</code> بملف .env وشغّل البوت من جديد.")
        return
    if not can_use(u):
        await m.answer(f"🔒 هذا البوت خاص.\nآيديك: <code>{u.id}</code>")
        return
    await send_sticker(m.chat.id, "welcome")
    await show_home(m, u, fx=ui.FX_HEART)


@dp.message(Command("clean"), F.chat.type == ChatType.PRIVATE)
async def private_clean(m: Message):
    if can_use(m.from_user):
        await refresh_titles(db.chats())
        text, markup = ui.groups(db.chats())
        await m.answer(text, reply_markup=markup)


async def add_user_from(m: Message, text: str | None) -> bool:
    """يضيف مستخدم من: رسالة محوّلة ، @يوزر ، رابط t.me ، أو آيدي. يرجّع True لو نجح."""
    uid, uname, name = None, None, ""
    if m.forward_from:
        uid, uname, name = m.forward_from.id, m.forward_from.username, m.forward_from.full_name
    elif text:
        t = text.strip()
        if "t.me/" in t:
            t = t.rstrip("/").rsplit("/", 1)[-1]
        t = t.lstrip("@").strip()
        if t.lstrip("-").isdigit():
            uid = int(t)
        elif t and t.replace("_", "").isalnum() and t.isascii():
            uname = t
    if not uid and not uname:
        hidden = m.forward_origin is not None and not m.forward_from
        await m.answer(
            "❌ ما فهمت. أرسل يوزر مثل <code>@name</code> أو آيدي رقم مثل <code>123456789</code>."
            + ("\n<i>التحويل ما زبط لأن الشخص مخفي حسابه بالتحويل، أرسل يوزره أو آيديه بدال.</i>"
               if hidden else ""))
        return False
    if uid and not name:
        try:
            c = await bot.get_chat(uid)
            name, uname = c.full_name, c.username or uname
        except TelegramBadRequest:
            pass
    db.add_allowed(uid, uname, name or (f"@{uname}" if uname else str(uid)))
    await m.answer(f"✅ تمت الإضافة: <b>{name or (('@' + uname) if uname else uid)}</b>",
                   message_effect_id=ui.FX_LIKE)
    text_, markup = ui.users(db.allowed_list())
    await m.answer(text_, reply_markup=markup)
    return True


async def add_group_from(m: Message, text: str | None) -> bool:
    """يسجّل قروب من: رسالة محوّلة منه ، @يوزر القروب ، رابط t.me ، أو آيدي رقمي.
    يتأكد إن البوت عضو بالقروب فعلاً قبل ما يحفظه."""
    ref = None
    if m.forward_from_chat:                       # تحويل من قناة/سوبر قروب
        ref = m.forward_from_chat.id
    elif text:
        t = text.strip()
        if "t.me/" in t:
            t = t.rstrip("/").rsplit("/", 1)[-1]
        t = t.strip()
        if t.lstrip("-").isdigit():
            ref = int(t)
        elif t.lstrip("@").replace("_", "").isalnum() and t.lstrip("@").isascii():
            ref = "@" + t.lstrip("@")
    if ref is None:
        await m.answer(
            "❌ ما فهمت القروب. أرسل وحدة من هذي:\n"
            "• يوزر القروب: <code>@group</code>\n"
            "• رابط القروب: <code>https://t.me/group</code>\n"
            "• آيدي القروب: <code>-1001234567890</code>\n"
            "• أو حوّل أي رسالة من القروب لي\n\n"
            "<blockquote>القروب الخاص (بدون يوزر)؟ حوّل رسالة منه لـ <code>@getidsbot</code> "
            "عشان تجيب آيديه، وارسله لي.</blockquote>")
        return False
    try:
        ch = await bot.get_chat(ref)
    except (TelegramBadRequest, TelegramForbiddenError):
        await m.answer("❌ ما قدرت أوصل لهذا القروب. تأكد إني <b>عضو ومشرف</b> فيه، "
                       "وإن الآيدي/اليوزر صحيح.")
        return False
    if ch.type not in ("group", "supergroup"):
        await m.answer("❌ هذا مو قروب.")
        return False
    db.add_chat(ch.id, ch.title or str(ch.id))
    asyncio.create_task(prescan(ch.id))        # يجهّز الأعضاء تلقائياً بالخلفية
    await m.answer(f"✅ انضاف القروب: <b>{html_escape(ch.title or str(ch.id))}</b>\n"
                   "<i>أجهّز الأعضاء بالخلفية الحين...</i>",
                   message_effect_id=ui.FX_LIKE)
    await refresh_titles(db.chats())
    text_, markup = ui.groups(db.chats())
    await m.answer(text_, reply_markup=markup)
    return True


@dp.message(Command("add"), F.chat.type == ChatType.PRIVATE)
async def add_cmd(m: Message, command: CommandObject):
    if not is_owner(m.from_user):
        await m.answer("🔒 للمالك بس")
        return
    if not command.args and not m.reply_to_message:
        await m.answer("اكتب: <code>/add @username</code> أو <code>/add 123456789</code>")
        return
    await add_user_from(m, command.args)


@dp.message(F.chat.type == ChatType.PRIVATE)
async def private_input(m: Message):
    u = m.from_user
    if not can_use(u):
        await m.answer(f"🔒 هذا البوت خاص.\nآيديك: <code>{u.id}</code>")
        return
    state = STATE.get(u.id)
    if not state:
        t = (m.text or "").strip()
        if is_owner(u) and (m.forward_origin or t.startswith("@") or t.isdigit() or "t.me/" in t):
            await add_user_from(m, m.text)     # المالك أرسل يوزر/آيدي/تحويل مباشرة
        else:
            await show_home(m, u)
        return
    kind = state[0]

    if kind == "add_user" and is_owner(u):
        if await add_user_from(m, m.text):
            STATE.pop(u.id, None)
    elif kind == "add_group" and is_owner(u):
        if await add_group_from(m, m.text):
            STATE.pop(u.id, None)
    elif kind == "add_word" and is_owner(u) and m.text:
        w = m.text.strip()
        if len(w) > 20 or " " in w or w.startswith("/"):
            await m.answer("❌ الكلمة لازم تكون كلمة وحدة وأقل من 20 حرف.")
            return
        db.add_word(w)
        STATE.pop(u.id, None)
        await m.answer(f"✅ انضافت الكلمة: <code>{w}</code>", message_effect_id=ui.FX_LIKE)
        text, markup = ui.words_screen(db.words())
        await m.answer(text, reply_markup=markup)

    elif kind == "set_count" and is_owner(u):
        n = parse_count(m.text)
        if n is None:
            await m.answer("❌ اكتب رقم بس.")
            return
        db.set_kv("count", n)
        STATE.pop(u.id, None)
        text, markup = ui.settings(db.gsettings(), db.get_kv("end_msg", ""))
        await m.answer(text, reply_markup=markup)

    elif kind == "set_end" and is_owner(u):
        txt = (m.html_text or m.text or "").strip()
        if not txt:
            await m.answer("❌ أرسل نص.")
            return
        db.set_kv("end_msg", txt[:3000])
        STATE.pop(u.id, None)
        await m.answer("✅ انحفظت رسالة النهاية.", message_effect_id=ui.FX_LIKE)
        text, markup = ui.settings(db.gsettings(), db.get_kv("end_msg", ""))
        await m.answer(text, reply_markup=markup)

    elif kind == "custom":
        n = parse_count(m.text)
        if n is None:
            await m.answer("❌ اكتب رقم بس.")
            return
        cid = state[1]
        STATE.pop(u.id, None)
        await start_private_clean(m.chat.id, cid, n)


async def start_private_clean(user_chat: int, cid: int, n: int):
    if cid in cleaner.JOBS:
        await bot.send_message(user_chat, "⏳ فيه تنظيف شغال الحين")
        return
    if not await bot_can_ban(cid):
        await bot.send_message(user_chat, "⚠️ البوت مو مشرف بهذا القروب أو ما عنده صلاحية الحظر.")
        return
    msg = await bot.send_message(user_chat, "🚀 <b>انطلقنا!</b>", message_effect_id=ui.FX_FIRE)
    await run_clean(cid, n, msg)


# ================= الأزرار =================
KEEP_STATE = {"ua", "wa", "scu", "cu", "se", "ga"}


@dp.callback_query()
async def on_button(c: CallbackQuery):
    u = c.from_user
    if not can_use(u):
        await c.answer("🔒 هذا البوت خاص", show_alert=True)
        return
    d = c.data or ""
    msg = c.message
    owner = is_owner(u)
    parts = d.split(":")
    act = parts[0]

    # ---- إيقاف (يشتغل بالقروب والخاص) ----
    if act == "x":
        job = cleaner.JOBS.get(int(parts[1]))
        if job:
            job.stopped = True
        await c.answer("⏹ جاري الإيقاف...")
        return

    if not msg or msg.chat.type != ChatType.PRIVATE:
        await c.answer()
        return
    if act not in KEEP_STATE:
        STATE.pop(u.id, None)

    if act == "home":
        await show_home(msg, u, edit=True)
    elif act == "groups":
        await refresh_titles(db.chats())
        await safe_edit(msg, *ui.groups(db.chats()))
    elif act == "ga" and owner:
        STATE[u.id] = ("add_group",)
        await msg.answer(ui.ASK_GROUP)

    # ---- المسموح لهم (للمالك) ----
    elif act == "users" and owner:
        await safe_edit(msg, *ui.users(db.allowed_list()))
    elif act == "ua" and owner:
        STATE[u.id] = ("add_user",)
        await msg.answer(ui.ASK_USER)
    elif act == "ud" and owner:
        db.del_allowed(int(parts[1]))
        await safe_edit(msg, *ui.users(db.allowed_list()))
        await c.answer("🗑 انشال")
        return

    # ---- الكلمات (للمالك) ----
    elif act == "words" and owner:
        await safe_edit(msg, *ui.words_screen(db.words()))
    elif act == "wa" and owner:
        STATE[u.id] = ("add_word",)
        await msg.answer(ui.ASK_WORD)
    elif act == "wd" and owner:
        db.del_word(d[3:])
        await safe_edit(msg, *ui.words_screen(db.words()))
        await c.answer("🗑 انشالت")
        return

    # ---- الإعدادات (للمالك) ----
    elif act == "settings" and owner:
        await safe_edit(msg, *ui.settings(db.gsettings(), db.get_kv("end_msg", "")))
    elif act == "sc" and owner:
        await safe_edit(msg, *ui.pick_default_count(db.gsettings()["count"]))
    elif act == "scu" and owner:
        STATE[u.id] = ("set_count",)
        await msg.answer(ui.ASK_COUNT)
    elif act == "st" and owner:
        await safe_edit(msg, *ui.pick_target(db.gsettings()["target"]))
    elif act == "se" and owner:
        STATE[u.id] = ("set_end",)
        await safe_edit(msg, *ui.end_message_screen(db.get_kv("end_msg", "")))
        await msg.answer(ui.ASK_END)
    elif act == "se_clear" and owner:
        db.set_kv("end_msg", "")
        STATE.pop(u.id, None)
        await safe_edit(msg, *ui.settings(db.gsettings(), ""))
        await c.answer("🗑 تفضّت")
        return
    elif act == "set" and owner and len(parts) == 3:
        key, val = parts[1], parts[2]
        if (key == "target" and val in ui.TARGETS) or (key == "count" and val.isdigit()):
            db.set_kv(key, val)
        await safe_edit(msg, *ui.settings(db.gsettings(), db.get_kv("end_msg", "")))
        await c.answer("✅ انحفظ")
        return

    # ---- القروبات ----
    elif act == "g":
        cid = int(parts[1])
        if not db.chat(cid):
            await c.answer("القروب مو موجود", show_alert=True)
            return
        try:
            ch = await bot.get_chat(cid)
            if ch.title:
                db.add_chat(cid, ch.title)
        except Exception:  # noqa: BLE001
            pass
        try:
            live = await bot.get_chat_member_count(cid)
        except TelegramBadRequest:
            live = 0
        await safe_edit(msg, *ui.dashboard(db.chat(cid), live, db.count_members(cid),
                                           db.gsettings(), scanner.available()))
    elif act == "c":
        cid = int(parts[1])
        if cid in cleaner.JOBS:
            await c.answer("⏳ فيه تنظيف شغال الحين", show_alert=True)
            return
        await c.answer("⚡")
        job = cleaner.Job(chat_id=cid, mode="ban", total=1)
        await safe_edit(msg, *ui.progress(job, 0, db.chat(cid)["title"]))
        try:
            live = await bot.get_chat_member_count(cid)
        except TelegramBadRequest:
            live = 0
        await fetch_members(cid, job, live, force=False)
        await sync_admins(cid)
        avail = db.count_targets(cid, db.gsettings()["target"])
        if not avail:
            await safe_edit(msg, "😅 ما فيه أعضاء بهذا الهدف.", ui.kb([ui.b("⬅️ رجوع", f"g:{cid}")]))
            return
        await safe_edit(msg, *ui.pick_count(cid, avail))
        return
    elif act == "cu":
        STATE[u.id] = ("custom", int(parts[1]))
        await msg.answer(ui.ASK_COUNT)
    elif act == "n":
        await c.answer("🚀")
        try:
            await msg.delete()
        except TelegramBadRequest:
            pass
        await start_private_clean(msg.chat.id, int(parts[1]), int(parts[2]))
        return
    else:
        await c.answer("🔒 للمالك بس" if not owner else "")
        return
    await c.answer()


# ================= تشغيل =================
async def load_custom_emoji():
    """يجهّز الإيموجي المميّزة من مجموعة رسمية ويعبّي ui.CUSTOM_EMOJI."""
    want = ["✨", "🧹", "🔑", "🔢", "🎯", "⚙️", "👥", "🥳", "🎉", "⛔", "🛡", "⚡",
            "👻", "🤖", "📝", "🔄", "➕", "❌", "⏹", "✅", "🏘", "🔒", "🌐", "🆕",
            "📜", "😶", "👤", "🗂", "⏱", "⏳", "📊", "⏭", "📥", "💡", "🗑", "🏠",
            "✍️", "👋", "🔁", "📌", "🚀"]
    try:
        s = await bot.get_sticker_set("RestrictedEmoji")
        def norm(e):
            return (e or "").replace("️", "")
        by_norm = {}
        for st in s.stickers:
            by_norm.setdefault(norm(st.emoji), st.custom_emoji_id)
        mp = {}
        for e in want:
            cid = by_norm.get(norm(e))
            if cid:
                mp[e] = cid                 # المفتاح بنفس شكل النص بالواجهة
        ui.CUSTOM_EMOJI = mp
        log.info("custom emoji: جهّزت %s إيموجي مميّزة", len(mp))
    except Exception:  # noqa: BLE001
        log.warning("ما قدرت أجهّز الإيموجي المميّزة، بستعمل العادية")


async def main():
    global BOT_ID
    me = await bot.get_me()
    BOT_ID = me.id
    await load_custom_emoji()
    await bot.set_my_commands([BotCommand(command="start", description="لوحة التحكم ✨"),
                               BotCommand(command="clean", description="القروبات 🧹"),
                               BotCommand(command="add", description="إضافة مستخدم ➕")],
                              scope=BotCommandScopeAllPrivateChats())
    await bot.set_my_commands([BotCommand(command="clean", description="تنظيف على طول 🧹")],
                              scope=BotCommandScopeAllGroupChats())
    log.info("Running as @%s | owners=%s | full member list=%s",
             me.username, (OWNER_IDS | OWNER_USERNAMES) or "NOT SET", scanner.available())
    if not me.can_read_all_group_messages:
        log.warning("=" * 60)
        log.warning("تنبيه: وضع الخصوصية مفعّل! البوت ما يشوف كلمات التنظيف بالقروب.")
        log.warning("الحل: @BotFather -> /setprivacy -> اختر البوت -> Disable")
        log.warning("وبعدها اطرد البوت من القروب وضيفه من جديد.")
        log.warning("(أمر /clean يشتغل على كل حال)")
        log.warning("=" * 60)
    # نجهّز أعضاء كل القروبات بالخلفية ونحدّثها باستمرار، بدون ما أحد يطلب،
    # عشان القائمة تضل جاهزة وأي تفليش يشتغل فوري.
    async def prescan_loop():
        await asyncio.sleep(2)
        first = True
        while True:
            for g in db.chats():
                await prescan(g["chat_id"], force=not first)
                await asyncio.sleep(1)
            first = False
            await asyncio.sleep(REFRESH_EVERY)
    if scanner.available():
        asyncio.create_task(prescan_loop())
    await dp.start_polling(bot, allowed_updates=[
        "message", "callback_query", "my_chat_member", "chat_member",
    ])


if __name__ == "__main__":
    asyncio.run(main())
