#!/usr/bin/env bash

set -e

echo "[HORIZON] Starting XFCE Desktop..."

# Start VNC display :2 if not already running
if ! tigervncserver -list | awk '$1 == 2 {found=1} END {exit !found}'; then
    tigervncserver :2 \
        -geometry 1440x768 \
        -depth 16 \
        -rfbport 5902 \
        -dpi 96 \
        -localhost \
        -desktop Horizon-XFCE \
        -SecurityTypes None \
        -xstartup /usr/bin/startxfce4
fi

# Start noVNC if port 6081 is not listening
if ! ss -ltn | grep -q ':6081 '; then
    nohup /usr/local/novnc/noVNC-1.6.0/utils/novnc_proxy \
        --listen 6081 \
        --vnc localhost:5902 \
        > /tmp/novnc-xfce.log 2>&1 \
        < /dev/null &
fi

echo "[HORIZON] XFCE startup completed."
