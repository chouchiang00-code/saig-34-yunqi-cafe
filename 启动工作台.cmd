@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title SAIG 34 - Voice 3.3.0
pushd "%~dp0"
if errorlevel 1 goto bad
if not exist "server.mjs" goto bad
if not exist "web\voice.mjs" goto bad
if not exist "data\cafe34.json" goto bad
if "%CAFE_NO_OPEN%"=="1" goto node
if not exist "00 双击打开.exe" goto node
".\00 双击打开.exe" %*
if not errorlevel 1 goto done
if "%~1"=="--isolated" exit /b 1
if "%~1"=="--check" exit /b 1
:node
set "NODEBIN="
if exist "%ProgramFiles%\nodejs\node.exe" set "NODEBIN=%ProgramFiles%\nodejs\node.exe"
if not defined NODEBIN for %%N in (node.exe) do set "NODEBIN=%%~$PATH:N"
if not defined NODEBIN goto missing
"%NODEBIN%" --no-warnings -e "const [major,minor]=process.versions.node.split('.').map(Number);if(process.arch!=='x64'||major<22||(major===22&&minor<13)||typeof require('node:sqlite').DatabaseSync!=='function')process.exit(1)" 2>nul
if errorlevel 1 goto missing
echo Please keep this window open. Press Ctrl+C to stop.
if "%CAFE_NO_OPEN%"=="1" (
 "%NODEBIN%" "%~dp0server.mjs"
) else (
 "%NODEBIN%" "%~dp0server.mjs" --open
)
if errorlevel 1 goto failed
:done
popd
exit /b 0
:bad
echo 请先完整解压所有文件，再打开程序。
echo Please extract the entire ZIP, then open the project folder.
goto failed
:missing
echo 请安装 Node.js 22.13 或以上 x64 版本（推荐 24 LTS），然后重试。
echo Please install Node.js 22.13 or later for x64. Node.js 24 LTS is recommended.
:failed
if not "%CAFE_NO_OPEN%"=="1" pause
exit /b 1
