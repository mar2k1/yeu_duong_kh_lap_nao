@echo off
chcp 65001 >nul
cd /d "%~dp0"
where gh >nul 2>nul || (echo Install GitHub CLI from https://cli.github.com/ & pause & exit /b 1)
gh auth status --hostname github.com
if errorlevel 1 gh auth login --hostname github.com --web --git-protocol https
if errorlevel 1 (pause & exit /b 1)
where py >nul 2>nul
if errorlevel 1 (python server.py) else (py -3 server.py)
pause
