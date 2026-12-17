@echo off
start "" "%~dp0Raspisanie-GGPK.exe" --lan
echo Connect the phone to the same Wi-Fi and open one of these addresses:
powershell -NoProfile -Command "Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | ForEach-Object { $_.IPv4Address.IPAddress | ForEach-Object { 'http://' + $_ + ':7052' } }"
pause
