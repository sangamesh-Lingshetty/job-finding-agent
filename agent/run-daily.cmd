@echo off
rem Daily job agent run for Windows Task Scheduler.
rem Uses the full node path because node is not on cmd's PATH on this machine.
cd /d "%~dp0.."
if not exist agent\out mkdir agent\out
set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
echo ==== %date% %time% ==== >> agent\out\daily.log
"%NODE_EXE%" agent\run.js daily >> agent\out\daily.log 2>&1
