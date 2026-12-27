@echo off
cd /d "%~dp0"
if not exist ".output\server\index.mjs" call bun run build
pm2 start ecosystem.config.cjs
pm2 status