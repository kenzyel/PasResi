@echo off
cd /d "%~dp0"
where node >nul 2>&1
if %errorlevel%==0 (
  start "" "http://localhost:4173/"
  node start-local.mjs
  goto :done
)
where py >nul 2>&1
if %errorlevel%==0 (
  start "" "http://localhost:4173/"
  py -3 -m http.server 4173 --bind 127.0.0.1 --directory dist
  goto :done
)
echo Pasang Node.js atau Python 3 untuk menjalankan PasResi.
:done
pause
