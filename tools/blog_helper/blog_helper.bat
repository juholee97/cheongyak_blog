@echo off
rem Blog helper: one window with buttons for the Tistory / WordPress (auleezip) / Naver blog / stats launchers.
rem Buttons come from buttons.json in this folder. The original .bat launchers are only started, never changed.
rem   blog_helper.bat          open the window (no console)
rem   blog_helper.bat --check  check buttons.json: paths, urls, duplicate labels (exit 0 = ok, 1 = problem)
rem   blog_helper.bat --smoke  open the window for 4 seconds and close it (tkinter check)
setlocal
cd /d "%~dp0"
if /i "%~1"=="--check" goto check
if /i "%~1"=="--smoke" goto smoke
start "" pythonw "%~dp0blog_helper.py"
exit /b 0

:check
python -X utf8 "%~dp0blog_helper.py" --check
exit /b %ERRORLEVEL%

:smoke
python -X utf8 "%~dp0blog_helper.py" --smoke 4
exit /b %ERRORLEVEL%
