@echo off
REM ============================================================
REM  PocketPlan -> GitHub upload shortcut (Windows)
REM  Double-click this file AFTER you create an empty repository
REM  on github.com. It pushes the project code to it.
REM ============================================================
setlocal
cd /d "%~dp0"

echo.
echo ================================================
echo   PocketPlan - GitHub-e code tola
echo ================================================
echo.

where git >nul 2>nul
if errorlevel 1 (
  echo [X] Git install kora nei. https://git-scm.com/download/win theke install koro.
  pause
  exit /b 1
)

set "REPO=%~1"
if "%REPO%"=="" (
  echo GitHub repo-er URL ta paste koro.
  echo Udahoron: https://github.com/tomarnam/pocketplan.git
  echo.
  set /p REPO="URL: "
)

if "%REPO%"=="" (
  echo [X] URL dei ni.
  pause
  exit /b 1
)

echo.
echo [1/4] Local repository thik korchi...
if not exist ".git" (
  git init -b main
  git config user.name "PocketPlan Team"
  git config user.email "team@pocketplan.local"
)
git checkout -B main >nul 2>nul

echo [2/4] Demo database bad dicchi (server-e notun data toiri hobe)...
if exist "data" rmdir /s /q "data"
if exist "data_test" rmdir /s /q "data_test"
if exist "__pycache__" rmdir /s /q "__pycache__"

echo [3/4] File gulo add + commit korchi...
git add -A
git commit -m "PocketPlan: family budget planner with secure login" >nul 2>nul

echo [4/4] GitHub-e push korchi...
git remote remove origin >nul 2>nul
git remote add origin "%REPO%"
git push -u origin main
if errorlevel 1 (
  echo.
  echo [X] Push fail holo. Duita karon hote pare:
  echo     1^) GitHub-e repo-ta khali toiri koro ni
  echo     2^) Login prompt-e Cancel/Deny chapechho - abar try koro, browser-e Approve koro
  echo.
  pause
  exit /b 1
)

echo.
echo ================================================
echo   HOYE GECHE! Ekhon render.com e giye deploy koro.
echo   Details: DEPLOY.md
echo ================================================
echo.
pause
