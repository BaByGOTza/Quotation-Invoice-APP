@echo off
setlocal
cd /d "%~dp0"

echo Building the latest Quotation ^& Invoice installer...
npm run build
if errorlevel 1 (
  echo.
  echo Build failed.
) else (
  echo.
  echo Build completed. Open desktop-app\dist to find the installer.
)

pause