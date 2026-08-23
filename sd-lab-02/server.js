"use strict";
const net = require("net");

const PORT = 4000;
const IDLE_TIMEOUT_MS = 5000;
let messageCounter = 0;

const server = net.createServer((socket) => {
  console.log(`[server pid=${process.pid}] client connected`);

  // Attach error handler FIRST. If a client RSTs during handshake, Node crashes
  // if no 'error' listener is attached before the first socket.write().
  socket.on("error", (err) =>
    console.error(
      `[server pid=${process.pid}] socket error: ${err.code || err.message}`,
    ),
  );
  socket.on("end", () => {
    clearTimeout(idleTimer);
    console.log(`[server pid=${process.pid}] client hung up`);
  });

  socket.write(
    JSON.stringify({
      type: "greeting",
      pid: process.pid,
      counter: ++messageCounter,
    }) + "\n",
  );

  let buffer = "";
  socket.setEncoding("utf8");

  let idleTimer = setTimeout(() => {
    console.log(
      `[server pid=${process.pid}] idle for ${IDLE_TIMEOUT_MS}ms, dropping the line`,
    );
    socket.end();
  }, IDLE_TIMEOUT_MS);

  socket.on("data", (chunk) => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      console.log(
        `[server pid=${process.pid}] idle for ${IDLE_TIMEOUT_MS}ms, dropping the line`,
      );
      socket.end();
    }, IDLE_TIMEOUT_MS);

    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      console.log(`[server pid=${process.pid}] received "${line}"`);
      setTimeout(() => {
        socket.write(
            JSON.stringify({
            type: "ack",
            pid: process.pid,
            counter: ++messageCounter,
            echo: line,
            }) + "\n",
        );
      }, 200);
    }
  });
});

server.listen(PORT, "127.0.0.1", () =>
  console.log(`[server pid=${process.pid}] listening on 127.0.0.1:${PORT}`),
);

process.on("SIGINT", () => server.close(() => process.exit(0)));
