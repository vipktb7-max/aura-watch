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
    targets: list
    mode: str                      # kick = يقدر يرجع ، ban = حظر نهائي
    done: int = 0
    failed: int = 0
    skipped: int = 0
    started: float = field(default_factory=time.time)
    stopped: bool = False
    finished: bool = False
    errors: dict = field(default_factory=dict)

    @property
    def total(self):
        return len(self.targets)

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
        return (self.total - self.processed) / s if s > 0 else 0


JOBS: dict[int, Job] = {}          # chat_id -> job شغال


async def _remove_one(bot: Bot, job: Job, user_id: int, gate: asyncio.Event):
    for _ in range(5):
        await gate.wait()
        if job.stopped:
            return
        try:
            await bot.ban_chat_member(job.chat_id, user_id, revoke_messages=False)
            if job.mode == "kick":
                await bot.unban_chat_member(job.chat_id, user_id, only_if_banned=True)
            job.done += 1
            db.remove_member(job.chat_id, user_id)
            return
        except TelegramRetryAfter as e:
            # تيليجرام قال: اصبر. نوقف الكل مع بعض بدل ما ننضرب أكثر
            if gate.is_set():
                gate.clear()
                await asyncio.sleep(e.retry_after + 0.5)
                gate.set()
            else:
                await asyncio.sleep(e.retry_after)
        except TelegramBadRequest as e:
            msg = e.message.lower()
            if "participant" in msg or "user not found" in msg or "user_not_participant" in msg:
                job.skipped += 1            # أصلاً طالع من القروب
                db.remove_member(job.chat_id, user_id)
            else:
                job.failed += 1
                job.errors[e.message] = job.errors.get(e.message, 0) + 1
            return
        except TelegramForbiddenError as e:
            job.failed += 1
            job.errors[e.message] = job.errors.get(e.message, 0) + 1
            job.stopped = True              # البوت فقد صلاحية الحظر
            return
        except Exception as e:  # noqa: BLE001
            job.failed += 1
            job.errors[str(e)[:80]] = job.errors.get(str(e)[:80], 0) + 1
            return
    job.failed += 1


async def run(bot: Bot, job: Job, concurrency: int = 8):
    JOBS[job.chat_id] = job
    gate = asyncio.Event()
    gate.set()
    queue: asyncio.Queue = asyncio.Queue()
    for uid in job.targets:
        queue.put_nowait(uid)

    async def worker():
        while not job.stopped:
            try:
                uid = queue.get_nowait()
            except asyncio.QueueEmpty:
                return
            await _remove_one(bot, job, uid, gate)

    try:
        await asyncio.gather(*(worker() for _ in range(concurrency)))
    finally:
        job.finished = True
        JOBS.pop(job.chat_id, None)
