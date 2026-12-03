@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Telegram Cleaner Bot

set PY=python
where python >nul 2>nul || set PY=py
%PY% --version >nul 2>nul || (
  echo [!] Python is not installed. Download it from https://www.python.org/downloads/
  echo     and tick "Add python.exe to PATH" during install.
  pause
  exit /b 1
)

if not exist .env (
  copy .env.example .env >nul
  echo [!] Put your BOT_TOKEN, API_ID and API_HASH in the .env file, then run start.bat again.
  notepad .env
  exit /b 1
)

if not exist venv (
  echo Setting up for the first time...
  %PY% -m venv venv
)
call venv\Scripts\activate.bat
python -m pip install -q --upgrade pip
python -m pip install -q -r requirements.txt

:loop
echo Bot is running. Close this window to stop it.
python bot.py
echo Bot stopped, restarting in 5 seconds...
timeout /t 5 >nul
goto loop
