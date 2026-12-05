"""كل النصوص والأزرار والتأثيرات بمكان واحد عشان تعدّلها بسهولة.

الأزرار شفافة (الشكل الافتراضي لتيليجرام بدون ألوان).
"""
from html import escape

from aiogram.types import InlineKeyboardButton as Btn
from aiogram.types import InlineKeyboardMarkup

# ---- تأثيرات الرسائل (Bot API 7.4) – تشتغل بالخاص فقط ----
FX_FIRE = "5104841245755180586"     # 🔥
FX_LIKE = "5107584321108051014"     # 👍
FX_HEART = "5159385139981059251"    # ❤️
FX_PARTY = "5046509860389126442"    # 🎉
FX_POOP = "5046589136895476101"     # 💩

# ---- ملصقات متحركة (تُجلب وقت التشغيل من مجموعات رسمية ثابتة) ----
# المفتاح: (اسم المجموعة ، الإيموجي المطلوب منها)
STK = {
    "welcome": ("HotCherry", "👋"),      # ترحيب أول ما تفتح البوت
    "broom":   ("UtyaDuckFull", "🧹"),   # بدأ التنظيف
    "party":   ("HotCherry", "🥳"),      # خلص وانشال أعضاء
    "meh":     ("HotCherry", "😐"),      # خلص بدون ما ينشال أحد
}

SPINNER = ["◐", "◓", "◑", "◒"]
LINE = "━━━━━━━━━━━━━━━━━━"

TARGETS = {
    "all":     "🌐 الجميع (بدون استثناء)",
    "newest":  "🆕 الأحدث دخولاً",
    "oldest":  "📜 الأقدم دخولاً",
    "silent":  "😶 الصامتين (ما تكلموا)",
    "deleted": "👻 الحسابات المحذوفة",
    "bots":    "🤖 البوتات",
}
PRESETS = [10, 50, 100, 250, 500, 1000, 2500, 5000]


# ---- إيموجي تيليجرام المميّزة (Premium/Custom) ----
# يعبّيها bot.py وقت التشغيل: { الإيموجي : custom_emoji_id }. اللي مو موجود يظل عادي.
CUSTOM_EMOJI: dict[str, str] = {}


def prem(text: str) -> str:
    """يحوّل الأيقونات المعروفة لإيموجي مميّزة متحركة (لو متوفرة)."""
    if not CUSTOM_EMOJI:
        return text
    for emoji, cid in CUSTOM_EMOJI.items():
        if emoji in text:
            text = text.replace(emoji, f'<tg-emoji emoji-id="{cid}">{emoji}</tg-emoji>')
    return text


def b(text, data):
    return Btn(text=text, callback_data=data)


def kb(*rows):
    return InlineKeyboardMarkup(inline_keyboard=[list(r) for r in rows if r])


def count_label(n: int) -> str:
    return "الكل 🔥" if n == 0 else f"{n:,}"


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
    frac = min(max(frac, 0), 1)
    full = int(round(frac * width))
    return "▰" * full + "▱" * (width - full)


# ================= الرئيسية =================
def home(is_owner: bool, words, st):
    text = (
        "✨ <b>منظّف القروبات</b> ✨\n"
        f"{LINE}\n"
        "<i>تكتب كلمة بالقروب… والباقي عليّ 🧹</i>\n\n"
        f"🔑 الكلمات: <b>{' · '.join(escape(w) for w in words) or '—'}</b>\n"
        f"🔢 العدد: <b>{count_label(st['count'])}</b>\n"
        f"🎯 الهدف: <b>{TARGETS[st['target']]}</b>\n"
        f"⛔ الطريقة: <b>حظر فوري</b>\n\n"
        "<blockquote expandable><b>📌 كيف أشغّله</b>\n"
        "1. ضيف البوت للقروب وارفعه <b>مشرف</b> مع صلاحية حظر المستخدمين\n"
        "2. اكتب بالقروب وحدة من كلمات التنظيف أو <code>/clean</code>\n"
        "   وتقدر تحدد العدد: <code>تنظيف 500</code> أو <code>/clean 500</code>\n"
        "3. البوت يحظرهم على طول ⚡\n\n"
        "🛡 المشرفين ما ينلمسون أبداً</blockquote>"
    )
    rows = [[b("🏘 القروبات", "groups")]]
    if is_owner:
        rows += [
            [b("👥 المسموح لهم", "users"), b("🔑 كلمات التنظيف", "words")],
            [b("⚙️ الإعدادات", "settings")],
        ]
    return prem(text), kb(*rows)


# ================= المسموح لهم =================
def users(rows):
    text = f"<b>👥 المسموح لهم</b>\n{LINE}\n"
    if not rows:
        text += "<i>ما فيه أحد غيرك الحين.</i>\n"
    btns = []
    for r in rows:
        who = f"@{r['username']}" if r["username"] else ""
        idt = f"<code>{r['user_id']}</code>" if r["user_id"] else "<i>(الآيدي يتعرف أول ما يكتب)</i>"
        text += f"• {escape(r['name'] or '')} {escape(who)} {idt}\n"
        btns.append([b(f"❌ {r['name'] or who or r['user_id']}", f"ud:{r['id']}")])
    text += "\nاضغط ❌ عشان تشيل أحد."
    return prem(text), kb(*btns, [b("➕ إضافة", "ua")], [b("⬅️ رجوع", "home")])


ASK_USER = (
    "<b>➕ إضافة مستخدم</b>\n\n"
    "أرسل <b>اليوزر</b> مثل <code>@username</code>\n"
    "أو <b>الآيدي</b> مثل <code>123456789</code>\n"
    "أو حوّل لي أي رسالة منه.\n\n"
    "<i>وتقدر بأي وقت تكتب: <code>/add @username</code></i>"
)


# ================= الكلمات =================
def words_screen(ws):
    text = (f"<b>🔑 كلمات التنظيف</b>\n{LINE}\n"
            "إذا أنت أو أحد من المسموح لهم كتب وحدة من هالكلمات بالقروب، البوت يبدأ ينظف على طول.\n\n")
    text += "\n".join(f"• <code>{escape(w)}</code>" for w in ws) or "<i>ما فيه كلمات.</i>"
    rows = [[b(f"❌ {w}", f"wd:{w}")] for w in ws]
    return prem(text), kb(*rows, [b("➕ إضافة كلمة", "wa")], [b("⬅️ رجوع", "home")])


ASK_WORD = "<b>➕ إضافة كلمة</b>\n\nأرسل الكلمة اللي تبيها (مثلاً: <code>هلوو</code>)"


# ================= الإعدادات =================
def settings(st, end_msg=""):
    shown = (escape(end_msg[:40]) + "…") if len(end_msg) > 40 else escape(end_msg)
    text = (f"<b>⚙️ الإعدادات</b>\n{LINE}\n"
            f"🔢 العدد لما تكتب الكلمة بدون رقم: <b>{count_label(st['count'])}</b>\n"
            f"🎯 الهدف: <b>{TARGETS[st['target']]}</b>\n"
            f"📝 رسالة النهاية: <b>{shown or '— (ما يكتب شي)'}</b>")
    return prem(text), kb(
        [b("🔢 العدد", "sc"), b("🎯 الهدف", "st")],
        [b("📝 رسالة النهاية", "se")],
        [b("⬅️ رجوع", "home")],
    )


def end_message_screen(end_msg=""):
    cur = escape(end_msg) if end_msg else "<i>فاضية — البوت ما يكتب شي بالقروب لما يخلص.</i>"
    text = (f"<b>📝 رسالة النهاية</b>\n{LINE}\n"
            "هذي الرسالة البوت يكتبها بالقروب أول ما يخلص التنظيف.\n"
            "إذا خليتها فاضية، ما يكتب ولا شي (تخفّي كامل).\n\n"
            f"الحالية:\n{cur}\n\n"
            "أرسل لي النص اللي تبيه، أو اضغط 🗑 عشان تفضّيها.")
    rows = [[b("🗑 تفضية", "se_clear")], [b("⬅️ رجوع", "settings")]]
    return prem(text), kb(*rows)


ASK_END = "✍️ أرسل نص رسالة النهاية:"


def pick_target(current):
    rows = [[b(("✅ " if k == current else "") + v, f"set:target:{k}")] for k, v in TARGETS.items()]
    return prem("<b>🎯 مين تبي تشيل؟</b>"), kb(*rows, [b("⬅️ رجوع", "settings")])


def pick_default_count(current):
    nums = [0] + PRESETS
    rows, row = [], []
    for n in nums:
        row.append(b(("✅ " if n == current else "") + count_label(n), f"set:count:{n}"))
        if len(row) == 3:
            rows.append(row)
            row = []
    rows.append(row)
    return (prem("<b>🔢 العدد الافتراضي</b>\n\nهذا العدد يستخدم لما تكتب الكلمة بدون رقم."),
            kb(*rows, [b("✍️ عدد مخصص", "scu")], [b("⬅️ رجوع", "settings")]))


ASK_COUNT = "✍️ اكتب العدد اللي تبيه (رقم بس):"


# ================= القروبات =================
def groups(gs):
    text = f"<b>🏘 القروبات</b>\n{LINE}\n"
    if not gs:
        text += (
            "<i>ما فيه قروبات بعد.</i>\n\n"
            "عشان يظهر القروب هنا لازم أول:\n"
            "1️⃣ من <b>@BotFather</b> ← <code>/setprivacy</code> ← اختر بوتك ← <b>Disable</b>\n"
            "2️⃣ اطردني من القروب وأضفني من جديد <b>مشرف</b> مع صلاحية الحظر\n\n"
            "<blockquote>بدون هالخطوة ما أشوف الرسائل ولا كلمات التنظيف. "
            "أو اكتب <code>/clean</code> بالقروب مباشرة وبيشتغل.</blockquote>"
        )
    rows = [[b(f"👥 {escape(g['title'] or 'قروب')}", f"g:{g['chat_id']}")] for g in gs]
    return prem(text), kb(*rows, [b("➕ أضف قروب", "ga")], [b("🔄 تحديث", "groups")],
                    [b("⬅️ رجوع", "home")])


ASK_GROUP = (
    "<b>➕ إضافة قروب</b>\n\n"
    "أرسل لي وحدة من هذي عشان أسجّل القروب (لازم أكون عضو ومشرف فيه):\n"
    "• يوزر القروب: <code>@group</code>\n"
    "• رابط القروب: <code>https://t.me/group</code>\n"
    "• آيدي القروب: <code>-1001234567890</code>\n"
    "• أو حوّل لي أي رسالة من القروب\n\n"
    "<blockquote>قروب خاص بدون يوزر؟ حوّل رسالة منه لـ <code>@getidsbot</code> "
    "يعطيك الآيدي، وارسله لي.</blockquote>")


def dashboard(chat, live_count, stats, st, scan_ok):
    cid = chat["chat_id"]
    text = (
        f"<b>👥 {escape(chat['title'])}</b>\n{LINE}\n"
        f"👤 الأعضاء بالقروب: <b>{live_count:,}</b>\n"
        f"🗂 جاهزين للتنظيف: <b>{stats['total']:,}</b>\n"
        f"👻 محذوفين: <b>{stats['deleted']:,}</b>   🤖 بوتات: <b>{stats['bots']:,}</b>\n"
        f"{LINE}\n"
        f"🎯 {TARGETS[st['target']]}   ⛔ حظر"
    )
    if not scan_ok:
        text += ("\n\n<blockquote>💡 حط <code>API_ID</code> و <code>API_HASH</code> بملف .env "
                 "عشان البوت يوصل لكل الأعضاء.</blockquote>")
    return prem(text), kb(
        [b("🧹 ابدأ التنظيف", f"c:{cid}")],
        [b("⬅️ رجوع", "groups")],
    )


def pick_count(cid, available):
    nums = [n for n in PRESETS if n < available]
    rows, row = [], []
    for n in nums:
        row.append(b(f"{n:,}", f"n:{cid}:{n}"))
        if len(row) == 3:
            rows.append(row)
            row = []
    rows.append(row)
    rows.append([b(f"🔥 الكل ({available:,})", f"n:{cid}:0")])
    rows.append([b("✍️ عدد مخصص", f"cu:{cid}")])
    return (
        prem(f"<b>🔢 كم عضو تبي تنظف؟</b>\n\nالمتاح: <b>{available:,}</b>\n"
             "<i>اضغط العدد ويبدأ على طول ⚡</i>"),
        kb(*rows, [b("⬅️ رجوع", f"g:{cid}")]),
    )


# ================= التقدم والنتيجة =================
def progress(job, tick: int, title: str):
    spin = SPINNER[tick % len(SPINNER)]
    if job.phase != "clean" and job.processed == 0:
        return (
            prem(f"<b>{spin} جاري التجهيز...</b>\n{LINE}\n"
                 f"👥 {escape(title)}\n"
                 f"📥 جلب الأعضاء: <b>{job.fetched:,}</b>"),
            kb([b("⏹ إيقاف", f"x:{job.chat_id}")]),
        )
    frac = job.processed / job.total if job.total else 1
    text = (
        f"<b>{spin} جاري التنظيف...</b>\n{LINE}\n"
        f"👥 {escape(title)}\n"
        f"<code>{bar(frac)}</code> <b>{min(frac, 1) * 100:.0f}%</b>\n\n"
        f"✅ انحظر: <b>{job.done:,}</b>\n"
        f"⏭ تخطّي: <b>{job.skipped:,}</b>   ❌ فشل: <b>{job.failed:,}</b>\n"
        f"📊 <b>{job.processed:,}</b> / {job.total:,}\n\n"
        f"⚡ <b>{job.speed:.1f}</b> عضو/ث   ⏳ <b>{fmt_time(job.eta)}</b>"
    )
    if job.phase == "fetch":
        text += f"\n\n{spin} <i>جاري جلب الدفعة الجاية...</i>"
    return prem(text), kb([b("⏹ إيقاف", f"x:{job.chat_id}")])


def summary(job, title, private=True):
    import time
    took = fmt_time(time.time() - job.started)
    head = "⏹ <b>توقّف التنظيف</b>" if job.stopped else "🎉 <b>خلص التنظيف!</b>"
    rate = f"{job.done / max(time.time() - job.started, 0.001):.1f}"
    text = (
        f"{head}\n{LINE}\n"
        f"👥 <b>{escape(title)}</b>\n\n"
        f"✅ انحظر: <b>{job.done:,}</b>\n"
        f"⏭ تخطّي: <b>{job.skipped:,}</b>   ❌ فشل: <b>{job.failed:,}</b>\n"
        f"{LINE}\n"
        f"⏱ المدة: <b>{took}</b>   ⚡ <b>{rate}</b> عضو/ث"
    )
    if job.errors:
        lines = "\n".join(f"• {escape(k)} × {v}" for k, v in list(job.errors.items())[:8])
        text += f"\n\n<blockquote expandable><b>تفاصيل الأخطاء</b>\n{lines}</blockquote>"
    if not private:
        return text, None
    return prem(text), kb([b("🔁 تنظيف مرة ثانية", f"c:{job.chat_id}")], [b("🏠 الرئيسية", "home")])
