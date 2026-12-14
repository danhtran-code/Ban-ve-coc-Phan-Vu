@echo off
REM Chay web app ban ve coc (Windows). Can cai uv truoc: https://docs.astral.sh/uv/
REM   run.bat            -> http://127.0.0.1:8000
cd /d "%~dp0"
if "%HOST%"=="" set HOST=127.0.0.1
if "%PORT%"=="" set PORT=8000
set VIRTUAL_ENV=
start "" http://%HOST%:%PORT%
uv run --project . uvicorn --app-dir . app:app --host %HOST% --port %PORT%
