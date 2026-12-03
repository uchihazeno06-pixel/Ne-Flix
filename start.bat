@echo off
title Ne+Flix Launcher
cd /d "%~dp0"

if not exist "node_modules" (
    echo Installing dependencies for first-time setup...
    call npm install
)

if "%TMDB_API_KEY%"=="" (
    echo Note: TMDB_API_KEY is not set. Metadata fetching will be skipped unless configured.
)

start "" /b npm start
exit
