"""جلب قائمة أعضاء القروب كاملة عن طريق MTProto (Telethon) بنفس توكن البوت.

Bot API العادي ما يعطيك قائمة الأعضاء أبداً، فهذا الملف هو اللي يخلّي البوت
يعرف كل الأعضاء. تيليجرام يرجّع حد أقصى ~10 آلاف بالقائمة العادية، فلو القروب
أكبر نكمّل بالبحث حرف حرف عشان نوصل للباقين.
"""
import asyncio
import os
from pathlib import Path

import db

API_ID = int(os.getenv("API_ID") or 0)
API_HASH = os.getenv("API_HASH") or ""
# نفس المجلد الثابت حق db عشان جلسة Telethon ما تنعاد كل تحديث
DATA_DIR = Path(os.getenv("AURA_DATA_DIR") or (Path.home() / ".aura_watch"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
SESSION = str(DATA_DIR / "scanner")

SEARCH_CHARS = (
    list("abcdefghijklmnopqrstuvwxyz0123456789")
    + list("ابتثجحخدذرزسشصضطظعغفقكلمنهويءآأإةى")
    + ["_", ".", "-"]
)


def available() -> bool:
    return bool(API_ID and API_HASH)


async def scan(chat_id: int, bot_token: str, on_progress=None, live_count: int = 0) -> int:
    """يرجّع عدد الأعضاء اللي انحفظوا. on_progress(n) تنادى كل دفعة."""
    from telethon import TelegramClient
    from telethon.tl.types import (
        ChannelParticipantAdmin, ChannelParticipantCreator, ChatParticipantAdmin,
        ChatParticipantCreator,
    )

    client = TelegramClient(SESSION, API_ID, API_HASH, receive_updates=False,
                            connection_retries=2, timeout=10)
    seen: set[int] = set()
    batch = []

    async def flush():
        if batch:
            db.bulk_upsert(chat_id, batch)
            batch.clear()
            if on_progress:
                await on_progress(len(seen))

    async def collect(entity, search=""):
        async for u in client.iter_participants(entity, search=search):
            if u.id in seen:
                continue
            seen.add(u.id)
            p = getattr(u, "participant", None)
            is_admin = isinstance(p, (ChannelParticipantAdmin, ChannelParticipantCreator,
                                      ChatParticipantAdmin, ChatParticipantCreator))
            joined = getattr(p, "date", None)
            name = " ".join(filter(None, [u.first_name, u.last_name])) or "Deleted Account"
            batch.append((u.id, name, int(bool(u.bot)), int(bool(u.deleted)),
                          int(is_admin), joined.timestamp() if joined else None))
            if len(batch) >= 500:
                await flush()

    try:
        # لو الاتصال ما زبط خلال 25 ثانية نرجع للأعضاء المعروفين بدل ما نعلّق
        await asyncio.wait_for(client.start(bot_token=bot_token), timeout=25)
        entity = await client.get_entity(chat_id)
        await collect(entity)
        await flush()
        # القروبات الكبيرة: نكمّل بالبحث عشان نتعدى حد الـ 10 آلاف
        if len(seen) >= 9500 and (not live_count or len(seen) < live_count * 0.98):
            for ch in SEARCH_CHARS:
                await collect(entity, ch)
                await flush()
                if live_count and len(seen) >= live_count:
                    break
    finally:
        await flush()
        await client.disconnect()
    return len(seen)
