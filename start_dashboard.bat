@echo off
setlocal
pushd "%~dp0" || exit /b 1

py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1
if not errorlevel 1 goto launch_py
python -c "import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1
if not errorlevel 1 goto launch_python

echo Python 3.10 or newer is required.
echo Install Python from https://www.python.org/downloads/ and try again.
set "RESULT=1"
goto finish

:launch_py
py -3 "%~dp0launch_dashboard.py"
set "RESULT=%errorlevel%"
goto finish

:launch_python
python "%~dp0launch_dashboard.py"
set "RESULT=%errorlevel%"

:finish
if not "%RESULT%"=="0" pause
popd
exit /b %RESULT%
