@echo off
setlocal
cd /d "%~dp0"
py -3 --version >nul 2>&1
if errorlevel 1 (
    python server.py
) else (
    py -3 server.py
)
if errorlevel 1 (
    echo Server gagal dijalankan. Pastikan Python 3 terpasang dan port 8000 tersedia.
    pause
)
