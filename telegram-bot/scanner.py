"""جلب قائمة أعضاء القروب كاملة عن طريق MTProto (Telethon) بنفس توكن البوت.

Bot API العادي ما يعطيك قائمة الأعضاء أبداً، فهذا الملف هو اللي يخلّي البوت
يعرف كل الأعضاء بدل ما ينتظر يشوفهم واحد واحد.
"""
import asyncio
import os
from pathlib import Path

import db

API_ID = int(os.getenv("API_ID") or 0)
API_HASH = os.getenv("API_HASH") or ""
SESSION = str(Path(__file__).with_name("scanner"))


def available() -> bool:
    return bool(API_ID and API_HASH)


async def scan(chat_id: int, bot_token: str, on_progress=None) -> int:
    """يرجّع عدد الأعضاء اللي انحفظوا. on_progress(n) تنادى كل دفعة."""
    from telethon import TelegramClient
    from telethon.tl.types import (
        ChannelParticipantAdmin, ChannelParticipantCreator, ChatParticipantAdmin,
        ChatParticipantCreator,
    )

    client = TelegramClient(SESSION, API_ID, API_HASH, receive_updates=False,
                            connection_retries=2, timeout=10)
    # لو الاتصال ما زبط خلال 25 ثانية نرجع للأعضاء المعروفين بدل ما نعلّق
    total = 0
    batch = []
    try:
        await asyncio.wait_for(client.start(bot_token=bot_token), timeout=25)
        entity = await client.get_entity(chat_id)
        async for u in client.iter_participants(entity):
            p = getattr(u, "participant", None)
            is_admin = isinstance(p, (ChannelParticipantAdmin, ChannelParticipantCreator,
                                      ChatParticipantAdmin, ChatParticipantCreator))
            joined = getattr(p, "date", None)
            name = " ".join(filter(None, [u.first_name, u.last_name])) or "Deleted Account"
            batch.append((u.id, name, int(bool(u.bot)), int(bool(u.deleted)),
                          int(is_admin), joined.timestamp() if joined else None))
            if len(batch) >= 500:
                db.bulk_upsert(chat_id, batch)
                total += len(batch)
                batch.clear()
                if on_progress:
                    await on_progress(total)
        if batch:
            db.bulk_upsert(chat_id, batch)
            total += len(batch)
    finally:
        await client.disconnect()
    return total
