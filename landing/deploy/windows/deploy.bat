@echo off
rem Builds the marketing page and starts it (or reloads it) with PM2 on port 4514.
rem Run on the server from a clone of the repository, after git pull.
rem Set LANDING_PORT before running to use another port.
rem Apache must proxy the public address to http://127.0.0.1:4514/.
rem Set the links in .env first (see .env.example). They are built into the page.
setlocal
cd /d "%~dp0..\.."
set COREPACK_ENABLE_DOWNLOAD_PROMPT=0
if "%LANDING_PORT%"=="" set "LANDING_PORT=4514"

where pm2 >nul 2>&1 || (echo PM2 is not installed. Run: npm install -g pm2 & exit /b 1)
where corepack >nul 2>&1 || (echo Corepack not found. It ships with Node.js 16.9 and later. & exit /b 1)

echo Installing packages with Yarn 4
call corepack yarn install --immutable || (echo Install failed. & exit /b 1)

echo Building
call corepack yarn build || (echo Build failed. The running site was not changed. & exit /b 1)

echo Starting the site with PM2
call pm2 startOrReload ecosystem.config.cjs --update-env || exit /b 1
call pm2 save >nul

powershell -NoProfile -Command "Start-Sleep -Seconds 2; try { $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 'http://localhost:%LANDING_PORT%/'; Write-Host 'Marketing page is up on http://localhost:%LANDING_PORT%' } catch { Write-Host ('Check failed: ' + $_.Exception.Message); Write-Host 'See the log with: pm2 logs laconic-ai-landing'; exit 1 }"
