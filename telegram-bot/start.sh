#!/usr/bin/env bash
# تشغيل البوت على ماك / لينكس: ./start.sh
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  cp .env.example .env
  echo "[!] حط BOT_TOKEN و API_ID و API_HASH بملف .env وشغّل start.sh مرة ثانية"
  exit 1
fi
[ -d venv ] || python3 -m venv venv
. venv/bin/activate
pip install -q -r requirements.txt
while true; do
  python bot.py
  echo "البوت وقف، يرجع يشتغل بعد 5 ثواني..."
  sleep 5
done
