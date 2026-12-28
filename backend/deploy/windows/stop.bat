@echo off
rem Stops the ctu backend and LiteLLM gateway.
rem Add "frontend" to stop the site too: stop.bat frontend
call pm2 stop laconic-ai-backend
call pm2 stop laconic-ai-litellm
if /i "%~1"=="frontend" call pm2 stop laconic-ai-frontend
