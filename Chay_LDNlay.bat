@echo off
title LDNlay - Bang Phat Am Thanh Su Kien (Local Server :8080)
cd /d "%~dp0"

echo ========================================================
echo   LDNlay - Dang khoi dong may chu cuc bo tai cong 8080...
echo   Nhan Ctrl+C hoac dong cua so nay de dung may chu.
echo ========================================================
echo.

start "" "http://localhost:8080"

where python >nul 2>nul
if %errorlevel%==0 (
    echo [Python] Dang chay http.server tren http://localhost:8080 ...
    python -m http.server 8080
    goto :eof
)

where npx >nul 2>nul
if %errorlevel%==0 (
    echo [Node] Dang chay npx serve tren http://localhost:8080 ...
    npx --yes serve -l 8080
    goto :eof
)

echo [PowerShell] Dang chay may chu HTTP cuc bo tren http://localhost:8080 ...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$root = (Get-Location).Path; $listener = New-Object System.Net.HttpListener; $listener.Prefixes.Add('http://localhost:8080/'); $listener.Start(); Write-Host 'Listening on http://localhost:8080/'; while ($listener.IsListening) { $ctx = $listener.GetContext(); $rel = $ctx.Request.Url.LocalPath.TrimStart('/'); if ([string]::IsNullOrEmpty($rel)) { $rel = 'index.html' }; $file = Join-Path $root $rel; if (Test-Path $file -PathType Leaf) { $ext = [System.IO.Path]::GetExtension($file).ToLower(); $mime = switch ($ext) { '.html' {'text/html; charset=utf-8'} '.css' {'text/css; charset=utf-8'} '.js' {'application/javascript; charset=utf-8'} '.json' {'application/json; charset=utf-8'} '.svg' {'image/svg+xml'} default {'application/octet-stream'} }; $bytes = [System.IO.File]::ReadAllBytes($file); $ctx.Response.ContentType = $mime; $ctx.Response.ContentLength64 = $bytes.Length; $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length) } else { $ctx.Response.StatusCode = 404 }; $ctx.Response.OutputStream.Close() }"

