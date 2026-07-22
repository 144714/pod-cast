@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
echo Starting PodCast...
start http://localhost:3789
node server/index.js
