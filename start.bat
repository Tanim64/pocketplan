@echo off
chcp 65001 >nul
cd /d "%~dp0"
title PocketPlan - Family Budget Planner

where python >nul 2>nul
if errorlevel 1 (
  echo.
  echo [!] Python paoa jayni / Python not found.
  echo     https://www.python.org/downloads/ theke install korun.
  echo     Install er somoy "Add python.exe to PATH" tick din.
  echo.
  pause
  exit /b 1
)

rem Server already running? Then just open the browser.
python -c "import urllib.request;urllib.request.urlopen('http://localhost:8000/api/health',timeout=2)" 2>nul
if not errorlevel 1 (
  echo.
  echo   App already running - browser e http://localhost:8000 khola holo.
  echo   Bondho korte ager kalo window te Ctrl+C chapun.
  echo.
  start "" http://localhost:8000
  ping -n 4 127.0.0.1 >nul
  exit /b 0
)

echo.
echo   PocketPlan chalu hocche...
echo   Browser nijei khule jabe. Bondho korte ei window te Ctrl+C chapun.
echo   (Address niche lekha thakbe - port 8000 busy thakle 8001 hote pare)
echo.

python app.py
if errorlevel 1 (
  echo.
  echo [!] Server chalu kora jayni. Upore error message dek hun.
  echo.
)
pause