@echo off
setlocal
title Magazyn WMS - Lokalny Serwer
cd /d "%~dp0"
set "HOST=127.0.0.1"
if not defined PORT set "PORT=4173"
for %%F in (server.mjs scan-pipeline.mjs supplier-examples.json product-intelligence.mjs phone-bridge.mjs phone-scan.html phone-decoder.js phone-zxing.js wms-studio.js wms-studio.css vision\cut.js vision\ort.wasm.min.mjs vision\ort-wasm-simd-threaded.wasm vision\silueta.onnx stores-connectors.mjs carriers-connectors.mjs dashboard.html wms-inbound.js wms-carriers.js wms-system-ai.js wms-workspace.js wms-workspace.css wms-i18n.js logos\clean\inpost.png products\sku-1001.jpg) do (
  if not exist "%%F" (
    echo [BLAD] Brakuje %%F. Rozpakuj cala paczke ZIP razem z folderami logos, products i vision.
    goto :fail
  )
)
set "NODE_EXE="
where node.exe >nul 2>&1
if not errorlevel 1 set "NODE_EXE=node.exe"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_EXE (
  echo [BLAD] Zainstaluj Node.js ze strony https://nodejs.org i uruchom START_WMS.bat ponownie.
  goto :fail
)
powershell -NoProfile -Command "if ($env:PORT -notmatch '^[1-9][0-9]{0,4}$' -or [int]$env:PORT -gt 65535) { exit 2 }; if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains [int]$env:PORT) { exit 1 }; exit 0"
if errorlevel 2 (
  echo [BLAD] Numer portu musi byc liczba od 1 do 65535.
  goto :fail
)
if errorlevel 1 (
  echo [INFO] Port jest zajety. Nie zatrzymano innych programow.
  echo Jesli dziala poprzednia wersja WMS, zakoncz ja w jej oknie przez Ctrl+C.
  echo Nastepnie uruchom START_WMS.bat ponownie.
  goto :fail
)
echo ===============================================
echo  Magazyn WMS - Panel operacyjny PL / DE v2.14.0
echo  Adres: http://127.0.0.1:%PORT%
echo  Nie zamykaj tego okna podczas pracy.
echo ===============================================
if not "%WMS_NO_BROWSER%"=="1" start "" /b cmd /c "ping 127.0.0.1 -n 2 >nul & start http://127.0.0.1:%PORT%"
"%NODE_EXE%" "server.mjs"
set "EXIT_CODE=%ERRORLEVEL%"
echo Serwer zostal zatrzymany (kod wyjscia: %EXIT_CODE%).
if not "%WMS_NO_BROWSER%"=="1" pause
exit /b %EXIT_CODE%

:fail
if not "%WMS_NO_BROWSER%"=="1" pause
exit /b 1
