@echo off
rem Double-click this on Windows. The first run needs internet; later runs work offline.
cd /d "%~dp0"
set VENV=%USERPROFILE%\.npalert-venv
if not exist "%VENV%\Scripts\python.exe" (
  echo First run: creating a Python environment...
  py -3 -m venv "%VENV%" || python -m venv "%VENV%" || (echo NPAlert needs Python 3.9 or newer from https://www.python.org/downloads/ & pause & exit /b 1)
)
fc /b backend\requirements.txt "%VENV%\installed.txt" >nul 2>&1 || (
  echo Installing packages. This takes a minute or two, once.
  "%VENV%\Scripts\python.exe" -m pip install --quiet -r backend\requirements.txt || (pause & exit /b 1)
  copy /y backend\requirements.txt "%VENV%\installed.txt" >nul
)
echo NPAlert is starting at http://localhost:8000  Keep this window open.
start "" http://localhost:8000
cd backend
"%VENV%\Scripts\python.exe" -m uvicorn npalert.api:app --host 127.0.0.1 --port 8000 --log-level warning
