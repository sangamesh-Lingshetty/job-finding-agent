const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const { request, withDeadline } = require("../lib/util");

test("a response that stalls mid-body rejects at the timeout instead of hanging", async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.write('{"partial":'); // never finished
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const started = Date.now();
  try {
    await assert.rejects(request(`http://127.0.0.1:${port}/`, { timeoutMs: 300 }), /Timed out|abort/i);
    assert.ok(Date.now() - started < 3000);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("withDeadline rejects a promise that never settles", async () => {
  await assert.rejects(withDeadline(new Promise(() => {}), 50, "board"), /board exceeded 50ms/);
  assert.equal(await withDeadline(Promise.resolve(7), 50, "board"), 7);
});
