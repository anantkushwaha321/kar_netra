@echo off
title KarNetra Launcher
echo Starting KarNetra Backend (port 8000)...
start "KarNetra Backend" cmd /k "cd /d "%~dp0backend" && .venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000"
timeout /t 2 /nobreak >nul
echo Starting KarNetra Frontend (port 5173)...
start "KarNetra Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev -- --host --port 5173"
timeout /t 3 /nobreak >nul
start http://127.0.0.1:5173/
