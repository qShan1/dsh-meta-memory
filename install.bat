@echo off
setlocal
cd /d "%~dp0"
node "%~dp0scripts\install.mjs" %*
if errorlevel 1 exit /b 1
node "%~dp0scripts\doctor.mjs" %*
exit /b %errorlevel%