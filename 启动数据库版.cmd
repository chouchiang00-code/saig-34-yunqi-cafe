@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
set "NODEBIN=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODEBIN%" set "NODEBIN=node.exe"
"%NODEBIN%" --no-warnings -e "if (typeof require('node:sqlite').DatabaseSync !== 'function') process.exit(1)" 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 22.13 或更高版本。
  pause
  popd
  exit /b 1
)
echo 当前目录的本机数据库版。端口被占用时会自动切换，请使用下方显示的地址。
echo 每个端口有独立班表。请保留本窗口，按 Ctrl+C 停止本次服务。
set "OPEN=--open"
if "%CAFE_NO_OPEN%"=="1" set "OPEN=--no-open"
"%NODEBIN%" "%~dp0server.mjs" --port 9036 %OPEN%
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" pause
popd
exit /b %RESULT%
