@echo off
setlocal enabledelayedexpansion
title Security Camera Viewer

REM Run from the folder this script lives in, no matter where it's launched from.
cd /d "%~dp0"

REM --- Check for Node.js ---------------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is not installed.
  echo.
  echo   Install it from https://nodejs.org ^(choose the LTS version^),
  echo   then double-click this file again.
  echo.
  pause
  exit /b 1
)

REM --- Install dependencies on first run ----------------------------------
if not exist "node_modules" (
  echo.
  echo   First-time setup: installing dependencies...
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo   Dependency install failed. See the messages above.
    echo.
    pause
    exit /b 1
  )
)

REM --- Warn if ffmpeg is missing ------------------------------------------
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo.
  echo   NOTE: ffmpeg was not found on your PATH. Live video will not play
  echo   until it is installed. Quick install:  winget install Gyan.FFmpeg
  echo   ^(the app will also show this reminder in the browser^).
  echo.
)

REM --- Launch the server; it opens your browser automatically -------------
echo.
echo   Starting Security Camera Viewer...
echo   A browser tab will open. Keep this window open while viewing.
echo   Close this window ^(or press Ctrl+C^) to stop.
echo.
set OPEN_BROWSER=1
node server\index.js

pause
