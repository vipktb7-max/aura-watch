"""محرك الطرد السريع: طرد متوازي مع احترام حدود تيليجرام (flood wait)."""
import asyncio
import time
from dataclasses import dataclass, field

from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter

import db


@dataclass
class Job:
    chat_id: int
    mode: str                      # kick = يقدر يرجع ، ban = حظر نهائي
    total: int                     # العدد المطلوب (أو تقدير عدد الأعضاء لو "الكل")
    done: int = 0
    failed: int = 0
    skipped: int = 0
    rounds: int = 0
    phase: str = "prepare"         # prepare | fetch | clean
    fetched: int = 0
    started: float = field(default_factory=time.time)
    stopped: bool = False
    finished: bool = False
    errors: dict = field(default_factory=dict)

    @property
    def processed(self):
        return self.done + self.failed + self.skipped

    @property
    def speed(self):
        dt = max(time.time() - self.started, 0.001)
        return self.processed / dt

    @property
    def eta(self):
        s = self.speed
        return max(self.total - self.processed, 0) / s if s > 0 else 0

    def err(self, msg: str):
        msg = msg[:90]
        self.errors[msg] = self.errors.get(msg, 0) + 1


JOBS: dict[int, Job] = {}          # chat_id -> job شغال


async def _pause_gate(gate: asyncio.Event, secs: float):
    """flood wait: نوقف الكل مع بعض بدل ما ننضرب أكثر."""
    if gate.is_set():
        gate.clear()
        await asyncio.sleep(secs + 0.5)
        gate.set()
    else:
        await asyncio.sleep(secs)


async def _ban_one(bot: Bot, job: Job, user_id: int, gate: asyncio.Event) -> bool:
    """يحظر العضو (يطلع من القروب فوراً). يرجّع True إذا انحظر ويبي فك حظر لاحقاً."""
    for _ in range(5):
        await gate.wait()
        if job.stopped:
            return False
        try:
            await bot.ban_chat_member(job.chat_id, user_id, revoke_messages=False)
            job.done += 1
            db.remove_member(job.chat_id, user_id)
            return True
        except TelegramRetryAfter as e:
            await _pause_gate(gate, e.retry_after)
        except TelegramBadRequest as e:
            msg = e.message.lower()
            if "participant" in msg or "user not found" in msg or "not a member" in msg:
                job.skipped += 1            # أصلاً طالع من القروب
                db.remove_member(job.chat_id, user_id)
            elif "administrator" in msg or "owner" in msg:
                job.skipped += 1            # مشرف – ما نلمسه
                db.upsert_member(job.chat_id, user_id, is_admin=True)
            else:
                job.failed += 1
                job.err(e.message)
            return False
        except TelegramForbiddenError as e:
            job.failed += 1
            job.err(e.message)
            job.stopped = True              # البوت فقد صلاحية الحظر
            return False
        except Exception as e:  # noqa: BLE001
            job.failed += 1
            job.err(str(e))
            return False
    job.failed += 1
    return False


async def _unban_one(bot: Bot, job: Job, user_id: int, gate: asyncio.Event):
    """فك الحظر (وضع الطرد) عشان العضو يقدر يرجع. ما يأثّر على عدّاد الطرد."""
    for _ in range(3):
        await gate.wait()
        try:
            await bot.unban_chat_member(job.chat_id, user_id, only_if_banned=True)
            return
        except TelegramRetryAfter as e:
            await _pause_gate(gate, e.retry_after)
        except Exception:  # noqa: BLE001
            return


async def _drain(coro_factory, items, concurrency, stop_flag):
    queue: asyncio.Queue = asyncio.Queue()
    for it in items:
        queue.put_nowait(it)

    async def worker():
        while not stop_flag():
            try:
                it = queue.get_nowait()
            except asyncio.QueueEmpty:
                return
            await coro_factory(it)

    await asyncio.gather(*(worker() for _ in range(concurrency)))


async def run(bot: Bot, job: Job, targets: list, concurrency: int = 20):
    """ينظف قائمة targets (دفعة وحدة). ممكن تنادى أكثر من مرة لنفس الـ job.
    مرحلة 1: حظر الكل بأقصى سرعة (هم يطلعون فوراً).
    مرحلة 2 (وضع الطرد فقط): فك الحظر عنهم عشان يقدرون يرجعون — بعد ما طلعوا."""
    job.rounds += 1
    job.phase = "clean"
    gate = asyncio.Event()
    gate.set()
    banned: list[int] = []

    async def ban(uid):
        if await _ban_one(bot, job, uid, gate):
            banned.append(uid)

    await _drain(ban, targets, concurrency, lambda: job.stopped)

    if job.mode == "kick" and banned and not job.stopped:
        async def unban(uid):
            await _unban_one(bot, job, uid, gate)
        await _drain(unban, banned, concurrency, lambda: False)
