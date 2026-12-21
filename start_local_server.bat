@echo off
title Birdy - Lokaler Vorschau-Server
cd /d "%~dp0"
echo Starte Birdy lokal unter http://localhost:8080 ...
python tools\serve.py
pause
