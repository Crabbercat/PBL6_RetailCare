@echo off
rem Sets KEY=value for each "KEY: value" line of a flat config.yml unless KEY is already defined.
rem Called without setlocal, so the variables land in the caller's (setlocal) scope.
rem Usage: call scripts\lib\load-config.cmd path\to\config.yml
if not exist "%~1" exit /b 0
for /f "usebackq eol=# tokens=1,* delims=: " %%A in ("%~1") do (
    if not defined %%A set "%%A=%%B"
)
exit /b 0
