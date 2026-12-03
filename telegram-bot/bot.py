"""بوت تنظيف أعضاء القروبات – aiogram 3 (Bot API 7.4+)."""
import asyncio
import logging
import os
import ssl
import time

import aiohttp
import certifi

from dotenv import load_dotenv

load_dotenv()

from aiogram import Bot, Dispatcher, F  # noqa: E402
from aiogram.client.default import DefaultBotProperties  # noqa: E402
from aiogram.client.session.aiohttp import AiohttpSession  # noqa: E402
from aiogram.enums import ButtonStyle, ChatMemberStatus, ChatType, ParseMode  # noqa: E402
from aiogram.exceptions import TelegramBadRequest, TelegramRetryAfter  # noqa: E402
from aiogram.filters import Command, CommandObject, CommandStart  # noqa: E402
from aiogram.types import (  # noqa: E402
    BotCommand, CallbackQuery, ChatMemberUpdated, InlineKeyboardButton,
    InlineKeyboardMarkup, Message,
)

import cleaner  # noqa: E402
import db  # noqa: E402
import scanner  # noqa: E402
import ui  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("cleaner-bot")

TOKEN = os.environ["BOT_TOKEN"]
OWNER_IDS = {int(x) for x in os.getenv("OWNER_IDS", "").replace(" ", "").split(",") if x}
CONCURRENCY = int(os.getenv("CONCURRENCY") or 8)

class EnvProxySession(AiohttpSession):
    """يستخدم HTTPS_PROXY و SSL_CERT_FILE من البيئة (للسيرفرات اللي وراء بروكسي)."""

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
          default=DefaultBotProperties(
    parse_mode=ParseMode.HTML,
    link_preview_is_disabled=True,
))
dp = Dispatcher()
WAITING_COUNT: dict[int, tuple[int, int]] = {}   # user_id -> (chat_id, panel message id)
SCANNING: set[int] = set()
LAST_SCAN: dict[int, float] = {}
SCAN_TTL = 300   # ثواني: ما يعيد الجلب إذا جلب قبل 5 دقايق

DELETED_NAMES = {"deleted account", "حساب محذوف"}


# ================= صلاحيات =================
async def is_admin(chat_id: int, user_id: int) -> bool:
    if OWNER_IDS and user_id not in OWNER_IDS:
        return False
    try:
        m = await bot.get_chat_member(chat_id, user_id)
    except TelegramBadRequest:
        return False
    if m.status == ChatMemberStatus.CREATOR:
        return True
    return m.status == ChatMemberStatus.ADMINISTRATOR and bool(m.can_restrict_members)


async def sync_admins(chat_id: int) -> set[int]:
    admins = await bot.get_chat_administrators(chat_id)
    ids = set()
    for a in admins:
        ids.add(a.user.id)
        db.upsert_member(chat_id, a.user.id, a.user.full_name, a.user.is_bot, is_admin=True)
    return ids


async def safe_edit(msg: Message, text, markup=None):
    try:
        await msg.edit_text(text, reply_markup=markup)
    except TelegramRetryAfter as e:
        await asyncio.sleep(e.retry_after)
    except TelegramBadRequest as e:
        if "not modified" not in e.message:
            raise


def private_link(chat_id: int) -> str:
    return f"https://t.me/{BOT_USERNAME}?start=g{chat_id}"


# ================= تتبّع الأعضاء =================
@dp.my_chat_member()
async def on_bot_status(ev: ChatMemberUpdated):
    if ev.chat.type not in (ChatType.GROUP, ChatType.SUPERGROUP):
        return
    st = ev.new_chat_member.status
    if st in (ChatMemberStatus.LEFT, ChatMemberStatus.KICKED):
        db.remove_chat(ev.chat.id)
        return
    db.add_chat(ev.chat.id, ev.chat.title or str(ev.chat.id))
    if st == ChatMemberStatus.ADMINISTRATOR and ev.old_chat_member.status != ChatMemberStatus.ADMINISTRATOR:
        await bot.send_message(
            ev.chat.id,
            "<b>✨ جاهز للتنظيف!</b>\nافتح لوحة التحكم من الخاص 👇",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(
                text="🧹 لوحة التحكم", url=private_link(ev.chat.id), style=ButtonStyle.SUCCESS)]]),
        )
    elif st == ChatMemberStatus.MEMBER:
        await bot.send_message(
            ev.chat.id, "⚠️ ارفعني <b>مشرف</b> مع صلاحية <b>حظر المستخدمين</b> عشان أقدر أنظف.")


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


# ================= أوامر القروب =================
@dp.message(Command("clean", "panel", "start"), F.chat.type.in_({ChatType.GROUP, ChatType.SUPERGROUP}))
async def group_panel(m: Message):
    db.add_chat(m.chat.id, m.chat.title)
    if not await is_admin(m.chat.id, m.from_user.id):
        return
    await m.reply(
        "🧹 <b>لوحة التنظيف</b> تفتح بالخاص عشان تشوف التأثيرات والحركات ✨",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(
            text="افتح اللوحة 🚀", url=private_link(m.chat.id), style=ButtonStyle.PRIMARY)]]),
    )


@dp.message(F.chat.type.in_({ChatType.GROUP, ChatType.SUPERGROUP}), F.from_user)
async def on_group_message(m: Message):
    u = m.from_user
    db.add_chat(m.chat.id, m.chat.title)
    db.upsert_member(m.chat.id, u.id, u.full_name, u.is_bot, active=True)
    for nu in m.new_chat_members or []:
        db.upsert_member(m.chat.id, nu.id, nu.full_name, nu.is_bot)
    if m.left_chat_member:
        db.remove_member(m.chat.id, m.left_chat_member.id)


# ================= الخاص =================
async def my_groups(user_id: int):
    out = []
    for g in db.chats():
        if await is_admin(g["chat_id"], user_id):
            out.append(g)
    return out


async def render_dashboard(chat_id: int):
    chat = db.chat(chat_id)
    try:
        live = await bot.get_chat_member_count(chat_id)
    except TelegramBadRequest:
        live = 0
    return ui.dashboard(chat, live, db.count_members(chat_id), db.settings(chat_id), scanner.available())


@dp.message(CommandStart(), F.chat.type == ChatType.PRIVATE)
async def start(m: Message, command: CommandObject):
    arg = command.args or ""
    if arg.startswith("g") and arg[1:].lstrip("-").isdigit():
        cid = int(arg[1:])
        if db.chat(cid) and await is_admin(cid, m.from_user.id):
            text, markup = await render_dashboard(cid)
            await m.answer(text, reply_markup=markup, message_effect_id=ui.FX_FIRE)
            return
    text, markup = ui.home(await my_groups(m.from_user.id))
    await m.answer(text, reply_markup=markup, message_effect_id=ui.FX_HEART)


@dp.message(F.chat.type == ChatType.PRIVATE, F.text.regexp(r"^\d+$"))
async def custom_count(m: Message):
    pending = WAITING_COUNT.pop(m.from_user.id, None)
    if not pending:
        return
    cid, _ = pending
    if not await is_admin(cid, m.from_user.id):
        return
    n = int(m.text)
    st = db.settings(cid)
    avail = db.count_targets(cid, st["target"])
    if n <= 0 or avail == 0:
        await m.answer("❌ ما فيه أعضاء متاحين بهذا العدد.", message_effect_id=ui.FX_POOP)
        return
    if cid in cleaner.JOBS:
        await m.answer("⏳ فيه تنظيف شغال الحين")
        return
    msg = await m.answer("🚀 <b>انطلقنا!</b>", message_effect_id=ui.FX_FIRE)
    await start_cleaning(msg, cid, min(n, avail), st)


# ================= الأزرار =================
@dp.callback_query(F.data == "home")
async def cb_home(c: CallbackQuery):
    text, markup = ui.home(await my_groups(c.from_user.id))
    await safe_edit(c.message, text, markup)
    await c.answer("🔄 تم التحديث")


@dp.callback_query(F.data.regexp(r"^[a-zA-Z]+:-?\d+"))
async def cb_router(c: CallbackQuery):
    parts = c.data.split(":")
    action, cid = parts[0], int(parts[1])
    arg = parts[2] if len(parts) > 2 else None

    if not db.chat(cid) or not await is_admin(cid, c.from_user.id):
        await c.answer("⛔ لازم تكون مشرف بصلاحية الحظر", show_alert=True)
        return

    st = db.settings(cid)

    if action == "g":
        WAITING_COUNT.pop(c.from_user.id, None)
        await safe_edit(c.message, *await render_dashboard(cid))
        await c.answer()

    elif action == "T":
        await safe_edit(c.message, *ui.choose_target(cid, st["target"]))
        await c.answer()

    elif action == "t" and arg in ui.TARGETS:
        db.set_setting(cid, "target", arg)
        await safe_edit(c.message, *await render_dashboard(cid))
        await c.answer(f"✅ {ui.TARGETS[arg]}")

    elif action == "M":
        await safe_edit(c.message, *ui.choose_mode(cid, st["mode"]))
        await c.answer()

    elif action == "m" and arg in ui.MODES:
        db.set_setting(cid, "mode", arg)
        await safe_edit(c.message, *await render_dashboard(cid))
        await c.answer(f"✅ {ui.MODES[arg]}")

    elif action == "c":
        if cid in cleaner.JOBS:
            await c.answer("⏳ فيه تنظيف شغال الحين", show_alert=True)
            return
        await c.answer("⚡")
        await ensure_members(cid, c.message)
        await sync_admins(cid)
        avail = db.count_targets(cid, st["target"])
        if avail == 0:
            await safe_edit(c.message, "😅 ما فيه أعضاء بهذا الهدف، جرّب تغيّر الهدف.",
                            ui.kb([ui.b("⬅️ رجوع", f"g:{cid}", ButtonStyle.PRIMARY)]))
            return
        await safe_edit(c.message, *ui.choose_count(cid, avail))

    elif action == "cu":
        WAITING_COUNT[c.from_user.id] = (cid, c.message.message_id)
        await c.answer()
        await c.message.answer("✍️ اكتب العدد اللي تبيه (رقم بس):")

    elif action == "n" and arg and arg.isdigit():
        if cid in cleaner.JOBS:
            await c.answer("⏳ فيه تنظيف شغال الحين", show_alert=True)
            return
        await c.answer("🚀 انطلقنا!")
        await start_cleaning(c.message, cid, int(arg), st)

    elif action == "x":
        job = cleaner.JOBS.get(cid)
        if job:
            job.stopped = True
        await c.answer("⏹ جاري الإيقاف...")

    else:
        await c.answer()


# ================= التنظيف =================
async def start_cleaning(msg: Message, cid: int, n: int, st: dict):
    me = await bot.get_me()
    admins = await sync_admins(cid)
    targets = db.pick_targets(cid, st["target"], n, exclude=admins | {me.id})
    if not targets:
        await safe_edit(msg, "😅 ما لقيت أحد أنظفه.", ui.kb([ui.b("⬅️ رجوع", f"g:{cid}")]))
        return

    job = cleaner.Job(chat_id=cid, targets=targets, mode=st["mode"])
    task = asyncio.create_task(cleaner.run(bot, job, CONCURRENCY))

    tick = 0
    while not task.done():
        await safe_edit(msg, *ui.progress(job, tick))
        tick += 1
        await asyncio.sleep(1.2)
    await task

    title = db.chat(cid)["title"]
    text, markup = ui.summary(job, title)
    try:
        await msg.delete()
    except TelegramBadRequest:
        pass
    fx = ui.FX_POOP if job.done == 0 else ui.FX_PARTY
    await msg.answer(text, reply_markup=markup, message_effect_id=fx)


async def ensure_members(cid: int, msg: Message):
    """يجلب قائمة الأعضاء تلقائياً (بدون ما تضغط شي) لو آخر جلب قديم."""
    if not scanner.available() or cid in SCANNING:
        return
    if time.time() - LAST_SCAN.get(cid, 0) < SCAN_TTL:
        return
    SCANNING.add(cid)
    tick = 0

    async def progress(n):
        nonlocal tick
        tick += 1
        await safe_edit(msg, f"{ui.SPINNER[tick % 4]} <b>جاري التجهيز...</b>\n\n⚡ {n:,} عضو")

    try:
        await progress(0)
        await scanner.scan(cid, TOKEN, progress)
        LAST_SCAN[cid] = time.time()
    except Exception:  # noqa: BLE001
        # لو فشل الجلب نكمّل باللي نعرفهم بدل ما نوقف، وما نعيد المحاولة إلا بعد شوي
        log.exception("member fetch failed")
        LAST_SCAN[cid] = time.time()
    finally:
        SCANNING.discard(cid)


# ================= تشغيل =================
async def main():
    global BOT_USERNAME
    me = await bot.get_me()
    BOT_USERNAME = me.username
    await bot.set_my_commands([
        BotCommand(command="start", description="لوحة التحكم ✨"),
        BotCommand(command="clean", description="فتح لوحة التنظيف 🧹"),
    ])
    log.info("Running as @%s", BOT_USERNAME)
    # chat_member لازم يكون مطلوب صراحة عشان نتتبع الدخول والخروج
    await dp.start_polling(bot, allowed_updates=[
        "message", "callback_query", "my_chat_member", "chat_member",
    ])


BOT_USERNAME = ""

if __name__ == "__main__":
    asyncio.run(main())
