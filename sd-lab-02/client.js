"use strict";
const net = require("net");

const HOST = "127.0.0.1";
const PORT = 4000;
const MESSAGES = process.argv[2]
  ? [process.argv[2]]
  : ["hello-1", "hello-2", "hello-3"];
const HARD_TIMEOUT_MS = 8000;
const IDLE_TIMEOUT_MS = 5000;

const sendTimes = new Map();
const rtts = [];
const socket = net.createConnection({ host: HOST, port: PORT }, () => {
  console.log(`[client pid=${process.pid}] connected to ${HOST}:${PORT}`);
});

let buffer = "";
socket.setEncoding("utf8");

let idleTimer = setTimeout(() => {
  console.log(`[client pid=${process.pid}] idle ${IDLE_TIMEOUT_MS}ms, ending`);
  socket.end();
}, IDLE_TIMEOUT_MS);

socket.on("data", (chunk) => {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    console.log(
      `[client pid=${process.pid}] idle ${IDLE_TIMEOUT_MS}ms, ending`,
    );
    socket.end();
  }, IDLE_TIMEOUT_MS);

  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf("\n")) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    if (msg.type === "greeting") {
      console.log(
        `[client pid=${process.pid}] heard greet from server pid=${msg.pid}`,
      );
      setTimeout(sendNext, 250);
    } else if (msg.type === "ack") {
      const sent = sendTimes.get(msg.echo);
      const rtt = sent ? Date.now() - sent : -1;
      rtts.push(rtt);
      console.log(
        `[client pid=${process.pid}] heard ack for "${msg.echo}", RTT=${rtt}ms`,
      );
    }
  }
});

let sentIdx = 0;
function sendNext() {
  if (sentIdx >= MESSAGES.length) return;
  const text = MESSAGES[sentIdx++];
  sendTimes.set(text, Date.now());
  console.log(`[client pid=${process.pid}] -> saying "${text}"`);
  socket.write(text + "\n");
  if (sentIdx < MESSAGES.length) setTimeout(sendNext, 1000); // 1s between sends; kill window is ~1 second wide after the first ack
}

const hardTimeout = setTimeout(() => {
  const msg = `[client pid=${process.pid}] hard timeout ${HARD_TIMEOUT_MS}ms, forcing exit\n`;
  try {
    require("fs").writeSync(2, msg);
  } catch (_) {}
  socket.destroy();
  process.exit(1);
}, HARD_TIMEOUT_MS);

socket.on("end", () => {
  clearTimeout(idleTimer);
  clearTimeout(hardTimeout);
  console.log(
    `[client pid=${process.pid}] line closed. RTT samples: [${rtts.join(", ")}] ms`,
  );
  process.exit(0);
});
socket.on("error", (err) => {
  clearTimeout(idleTimer);
  clearTimeout(hardTimeout);
  // Use stderr (unbuffered) and fs.writeSync (sync I/O) to make sure the
  // error message survives process.exit(). console.error to a redirected file
  // can be lost because Node's stdout/stderr are buffered.
  const msg = `[client pid=${process.pid}] socket error: ${err.code || err.message}\n`;
  try {
    require("fs").writeSync(2, msg);
  } catch (_) {}
  process.exit(1);
});
