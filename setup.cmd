@echo off
rem Sets Refract up on this computer (scripts\setup.ps1): run it once, and again whenever something is missing.
if not exist "%~dp0scripts\setup.ps1" (
  echo.
  echo   Unpack the whole ZIP first: right-click it, Extract All, then run setup in the new folder.
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup.ps1" %*
echo.
pause
