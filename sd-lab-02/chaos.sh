#!/usr/bin/env bash
set -u
cd "$(dirname "${BASH_SOURCE[0]}")"
echo "=== chaos.sh starting ==="

# Remove stale logs from any previous run. Otherwise the grep loops below
# may match a leftover "saying" or "heard ack" from a prior chaos.sh run.
rm -f server.log client.log

node server.js > server.log 2>&1 &
SERVER_PID=$!
echo "Server started, pid=$SERVER_PID"

# Use `nc -z` instead of `echo > /dev/tcp/...`. The echo form opens a TCP
# socket and never closes it, leaking one file descriptor per retry. nc -z
# just probes the port and exits cleanly.
for i in $(seq 1 20); do
  nc -z 127.0.0.1 4000 2>/dev/null && { echo "Server is up"; break; }
  sleep 0.1
done

# Optional: pass one arg to send a single custom message, e.g. ./chaos.sh slow-payload
if [ "$#" -gt 0 ]; then
  node client.js "$1" > client.log 2>&1 &
else
  node client.js > client.log 2>&1 &
fi
CLIENT_PID=$!
echo "Client started, pid=$CLIENT_PID"

for i in $(seq 1 50); do grep -q 'saying' client.log 2>/dev/null && break; sleep 0.1; done

# Wait for hello-1's ack. With 200ms server delay + localhost, hello-1 ack
# is logged at ~450ms after connect. After this, the client sits idle for
# ~1 second before sending hello-2. Killing NOW means the server is dead
# before hello-2 fires. The fail sound depends on what the client does next:
#   - Client is idle (within 1s): server process dies, kernel sends FIN.
#     Client gets `line closed`, exit 0.
#   - Client writes hello-2 at a slow pace (5s+): that write hits the dead
#     socket before FIN, kernel sends RST. Client gets `ECONNRESET`, exit 1.
for i in $(seq 1 30); do grep -q 'heard ack for "hello-1"' client.log 2>/dev/null && break; sleep 0.1; done

# Brief pause so the server's ack has fully flushed to the client before we kill.
sleep 0.1

echo ">>> Killing server pid=$SERVER_PID with SIGKILL ..."
kill -9 "$SERVER_PID" 2>/dev/null || echo "(server already gone)"

wait "$CLIENT_PID" 2>/dev/null
CLIENT_EXIT=$?
echo "Client exited with code $CLIENT_EXIT"

echo; echo "=== server.log ==="; cat server.log
echo; echo "=== client.log ==="; cat client.log
