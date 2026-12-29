#!/bin/bash
set -eu

[[ ${RENDER:-} == true && ${RENDER_EXTERNAL_HOSTNAME:-} == *.onrender.com ]]
[[ ${RENDER_EXTERNAL_URL:-} == "https://$RENDER_EXTERNAL_HOSTNAME" ]]

dotnet AccentSteps.Api.dll --urls http://127.0.0.1:8081 &
api=$!
env -i PORT="$PORT" RENDER_EXTERNAL_HOSTNAME="$RENDER_EXTERNAL_HOSTNAME" \
    /usr/sbin/haproxy -db -f /app/haproxy.cfg &
proxy=$!

stop() {
    kill -TERM "$api" "$proxy" 2>/dev/null || true
    wait || true
}
trap stop EXIT
trap 'exit 0' TERM INT
wait -n "$api" "$proxy"
exit 1
