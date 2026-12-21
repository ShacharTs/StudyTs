@echo off
rem StudyTs launcher for Windows.
rem   studyts          build if needed, start the app and open it in the browser
rem   studyts ^<script^> run any npm script, for example studyts stop
setlocal
cd /d "%~dp0"
if "%1"=="" goto run
if "%1"=="run" goto run
if "%1"=="start" goto run
npm --silent run %*
goto end
:run
node start.cjs
:end
exit /b %errorlevel%
