@echo off
rem Starts Refract and opens it in the browser (scripts\start.mjs).
title Refract
if not exist "%~dp0scripts\start.mjs" (
  echo.
  echo   Unpack the whole ZIP first: right-click it, Extract All, then run setup in the new folder.
  echo.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is not installed: run setup.cmd first.
  echo.
  pause
  exit /b 1
)
node "%~dp0scripts\start.mjs" %*
if errorlevel 1 pause
