"""كل النصوص والأزرار والتأثيرات بمكان واحد عشان تعدّلها بسهولة."""
from html import escape

from aiogram.enums import ButtonStyle
from aiogram.types import InlineKeyboardButton as Btn
from aiogram.types import InlineKeyboardMarkup

# ---- تأثيرات الرسائل (Bot API 7.4) – تشتغل بالخاص فقط ----
FX_FIRE = "5104841245755180586"     # 🔥
FX_LIKE = "5107584321108051014"     # 👍
FX_HEART = "5159385139981059251"    # ❤️
FX_PARTY = "5046509860389126442"    # 🎉
FX_POOP = "5046589136895476101"     # 💩 (للأخطاء 😅)

# ---- رسوم التحميل ----
SPINNER = ["◐", "◓", "◑", "◒"]
PULSE = ["🟥", "🟧", "🟨", "🟩", "🟦", "🟪"]

TARGETS = {
    "newest":  "🆕 الأحدث دخولاً",
    "oldest":  "📜 الأقدم دخولاً",
    "silent":  "😶 الصامتين (ما تكلموا)",
    "deleted": "👻 الحسابات المحذوفة",
    "bots":    "🤖 البوتات",
}
MODES = {
    "kick": "👢 طرد (يقدر يرجع)",
    "ban":  "⛔ حظر نهائي",
}
PRESETS = [10, 50, 100, 250, 500, 1000, 2500, 5000]


def b(text, data, style=None):
    return Btn(text=text, callback_data=data, style=style)


def kb(*rows):
    return InlineKeyboardMarkup(inline_keyboard=[list(r) for r in rows])


def fmt_time(sec: float) -> str:
    sec = int(sec)
    if sec < 60:
        return f"{sec} ث"
    m, s = divmod(sec, 60)
    if m < 60:
        return f"{m}د {s}ث"
    h, m = divmod(m, 60)
    return f"{h}س {m}د"


def bar(frac: float, width: int = 14) -> str:
    full = int(round(frac * width))
    return "▰" * full + "▱" * (width - full)


# ================= الشاشات =================
def home(groups) -> tuple[str, InlineKeyboardMarkup]:
    text = (
        "<b>✨ منظّف القروبات</b>\n"
        "━━━━━━━━━━━━━━━\n"
        "اختر القروب اللي تبي تنظفه 👇\n\n"
        "<blockquote expandable><b>📌 الطريقة:</b>\n"
        "1. ضيف البوت مشرف بالقروب مع صلاحية <b>حظر المستخدمين</b>\n"
        "2. اكتب /scan بالقروب أو اضغط \"تحديث القائمة\"\n"
        "3. اختار العدد ونوع الأعضاء واضغط تأكيد\n"
        "والبوت يكمّل الشغل عنك 🧹</blockquote>"
    )
    rows = [[b(f"👥 {g['title']}", f"g:{g['chat_id']}", ButtonStyle.PRIMARY)] for g in groups]
    if not groups:
        text += "\n\n⚠️ <i>ما فيه قروبات بعد. ضيفني مشرف بقروبك.</i>"
    rows.append([b("🔄 تحديث", "home")])
    return text, kb(*rows)


def dashboard(chat, live_count, stats, st, scan_ok) -> tuple[str, InlineKeyboardMarkup]:
    cid = chat["chat_id"]
    text = (
        f"<b>👥 {escape(chat['title'])}</b>\n"
        "━━━━━━━━━━━━━━━\n"
        f"👤 الأعضاء بالقروب: <b>{live_count:,}</b>\n"
        f"🗂 المعروفين للبوت: <b>{stats['total']:,}</b>\n"
        f"👻 محذوفين: <b>{stats['deleted']:,}</b>   🤖 بوتات: <b>{stats['bots']:,}</b>\n"
        f"😶 ما تكلموا: <b>{stats['silent']:,}</b>\n"
        "━━━━━━━━━━━━━━━\n"
        f"🎯 الهدف: <b>{TARGETS[st['target']]}</b>\n"
        f"⚙️ الوضع: <b>{MODES[st['mode']]}</b>"
    )
    if stats["total"] < live_count * 0.9:
        text += (
            "\n\n<blockquote>💡 البوت ما يعرف كل الأعضاء. "
            + ("اضغط <b>تحديث القائمة</b> عشان يجلبهم كلهم."
               if scan_ok else
               "حط <code>API_ID</code> و <code>API_HASH</code> بملف .env عشان يقدر يجلبهم كلهم.")
            + "</blockquote>"
        )
    return text, kb(
        [b("🧹 ابدأ التنظيف", f"c:{cid}", ButtonStyle.DANGER)],
        [b("🎯 تغيير الهدف", f"T:{cid}", ButtonStyle.PRIMARY),
         b("⚙️ تغيير الوضع", f"M:{cid}", ButtonStyle.PRIMARY)],
        [b("📥 تحديث القائمة", f"s:{cid}", ButtonStyle.SUCCESS)],
        [b("⬅️ رجوع", "home")],
    )


def choose_target(cid, current):
    rows = [[b(("✅ " if k == current else "") + v, f"t:{cid}:{k}",
               ButtonStyle.SUCCESS if k == current else None)] for k, v in TARGETS.items()]
    rows.append([b("⬅️ رجوع", f"g:{cid}")])
    return "<b>🎯 مين تبي تشيل؟</b>", kb(*rows)


def choose_mode(cid, current):
    rows = [[b(("✅ " if k == current else "") + v, f"m:{cid}:{k}",
               ButtonStyle.SUCCESS if k == current else None)] for k, v in MODES.items()]
    rows.append([b("⬅️ رجوع", f"g:{cid}")])
    return (
        "<b>⚙️ طريقة الإزالة</b>\n\n"
        "👢 <b>طرد</b>: يطلع من القروب ويقدر يرجع برابط\n"
        "⛔ <b>حظر</b>: ما يقدر يرجع أبداً إلا لو فكيت الحظر",
        kb(*rows),
    )


def choose_count(cid, available):
    nums = [n for n in PRESETS if n < available] + [available]
    rows, row = [], []
    for n in nums:
        label = f"🔥 الكل ({n:,})" if n == available else f"{n:,}"
        row.append(b(label, f"n:{cid}:{n}", ButtonStyle.DANGER if n == available else None))
        if len(row) == 3:
            rows.append(row)
            row = []
    if row:
        rows.append(row)
    rows.append([b("✍️ عدد مخصص", f"cu:{cid}", ButtonStyle.PRIMARY)])
    rows.append([b("⬅️ رجوع", f"g:{cid}")])
    return (
        f"<b>🔢 كم عضو تبي تنظف؟</b>\n\nالمتاح حسب الهدف: <b>{available:,}</b>",
        kb(*rows),
    )


def confirm(chat, n, st):
    cid = chat["chat_id"]
    return (
        "<b>⚠️ تأكيد التنظيف</b>\n"
        "━━━━━━━━━━━━━━━\n"
        f"👥 القروب: <b>{escape(chat['title'])}</b>\n"
        f"🔢 العدد: <b>{n:,}</b>\n"
        f"🎯 الهدف: <b>{TARGETS[st['target']]}</b>\n"
        f"⚙️ الوضع: <b>{MODES[st['mode']]}</b>\n\n"
        "<i>المشرفين ما ينلمسون أبداً 🛡</i>",
        kb(
            [b("✅ أكّد وابدأ", f"ok:{cid}:{n}", ButtonStyle.DANGER)],
            [b("❌ إلغاء", f"g:{cid}", ButtonStyle.SUCCESS)],
        ),
    )


def progress(job, tick: int):
    frac = job.processed / job.total if job.total else 1
    spin = SPINNER[tick % len(SPINNER)]
    glow = PULSE[tick % len(PULSE)]
    text = (
        f"<b>{spin} جاري التنظيف...</b>\n"
        "━━━━━━━━━━━━━━━\n"
        f"{glow} <code>{bar(frac)}</code> <b>{frac * 100:.0f}%</b>\n\n"
        f"✅ تمت إزالة: <b>{job.done:,}</b>\n"
        f"⏭ طالعين أصلاً: <b>{job.skipped:,}</b>\n"
        f"❌ فشل: <b>{job.failed:,}</b>\n"
        f"📊 <b>{job.processed:,}</b> / {job.total:,}\n\n"
        f"⚡ السرعة: <b>{job.speed:.1f}</b> عضو/ث\n"
        f"⏳ الباقي: <b>{fmt_time(job.eta)}</b>"
    )
    return text, kb([b("⏹ إيقاف", f"x:{job.chat_id}", ButtonStyle.DANGER)])


def summary(job, title):
    took = fmt_time(job.processed / job.speed if job.speed else 0)
    head = "⏹ <b>توقف التنظيف</b>" if job.stopped else "🎉 <b>خلص التنظيف!</b>"
    text = (
        f"{head}\n"
        "━━━━━━━━━━━━━━━\n"
        f"👥 <b>{escape(title)}</b>\n"
        f"✅ انشال: <b>{job.done:,}</b>\n"
        f"⏭ طالعين أصلاً: <b>{job.skipped:,}</b>\n"
        f"❌ فشل: <b>{job.failed:,}</b>\n"
        f"⏱ المدة: <b>{took}</b>  ⚡ <b>{job.speed:.1f}</b>/ث"
    )
    if job.errors:
        lines = "\n".join(f"• {escape(k)} × {v}" for k, v in list(job.errors.items())[:8])
        text += f"\n\n<blockquote expandable><b>تفاصيل الأخطاء</b>\n{lines}</blockquote>"
    return text, kb(
        [b("🔁 تنظيف مرة ثانية", f"c:{job.chat_id}", ButtonStyle.DANGER)],
        [b("🏠 الرئيسية", f"g:{job.chat_id}", ButtonStyle.PRIMARY)],
    )
