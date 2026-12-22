import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { PassThrough, Writable } from "node:stream";
import WebSocket, { WebSocketServer } from "ws";
import {
  nextTerminalReconnect,
  TERMINAL_CLOSE_SERVICE_RESTART,
  TERMINAL_RECONNECT_FAILED_MESSAGE,
  TERMINAL_RECONNECT_INITIAL_DELAY_MS,
  TERMINAL_RECONNECT_JITTER_RATIO,
  TERMINAL_RECONNECT_MAX_ATTEMPTS,
  TERMINAL_RECONNECT_SESSION_ENDED_MESSAGE,
  TERMINAL_RECONNECTED_MESSAGE,
  TERMINAL_RECONNECTING_MESSAGE,
} from "./terminalProtocol";
import { runTerminal, TerminalRefusedError } from "./terminal";

/**
 * a stand-in for the backend's terminal socket: hands each connection to onConnection, with its number (1 for the
 * first). refuse gives the status an upgrade is refused with, by the upgrade's number, or undefined to accept it
 */
async function startBackend(
  onConnection: (ws: WebSocket, req: IncomingMessage, attempt: number) => void,
  refuse: (attempt: number) => number | undefined = () => undefined,
) {
  const http = createServer();
  const wss = new WebSocketServer({ noServer: true });
  let upgrades = 0;
  http.on("upgrade", (req, socket, head) => {
    upgrades += 1;
    const attempt = upgrades;
    const refuseWith = refuse(attempt);
    if (refuseWith) {
      socket.end(`HTTP/1.1 ${refuseWith} Refused\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) =>
      onConnection(ws, req, attempt),
    );
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const { port } = http.address() as AddressInfo;
  return {
    apiUrl: `http://127.0.0.1:${port}`,
    /** how many terminal sockets were asked for, refused ones included */
    upgrades: () => upgrades,
    close: () => {
      for (const client of wss.clients) client.terminate();
      http.close();
    },
  };
}

/** a local terminal: keystrokes written to input, the shell's output collected from output */
function localTerminal() {
  const input = new PassThrough();
  const written: string[] = [];
  const output = Object.assign(
    new Writable({
      write(chunk: Buffer, _encoding, done) {
        written.push(chunk.toString());
        done();
      },
    }),
    { columns: 100, rows: 30 },
  );
  return { input, output, written };
}

/** the session and what the person is told, for a shell on the test's backend */
function shellOptions(
  apiUrl: string,
  expiresAt = new Date(Date.now() + 60_000),
) {
  const notices: string[] = [];
  return {
    notices,
    options: {
      apiUrl,
      // the test's API is plain http on this machine, as local's is
      environment: "local" as const,
      token: "tok",
      sessionId: "019a0000-0000-7000-8000-0000000000e1",
      expiresAt,
      notify: (message: string) => notices.push(message),
    },
  };
}

/** a shell's prompt as an output frame: the stdout channel byte, then the text */
const prompt = (text: string): Buffer => Buffer.from(`\x01${text}`);

test("runs the shell: size first, keystrokes in, stdout and stderr out without their channel bytes, then its exit code", async () => {
  const received: Array<[string, boolean]> = [];
  let request: IncomingMessage | undefined;
  const backend = await startBackend((ws, req) => {
    request = req;
    ws.on("message", (data: Buffer, isBinary: boolean) => {
      received.push([data.toString(), isBinary]);
      if (isBinary) {
        // output frames carry their exec channel byte: stdout, stderr, then one on no output channel
        ws.send(Buffer.from(`\x01echo:${data.toString()}`), { binary: true });
        ws.send(Buffer.from("\x02oops"), { binary: true });
        ws.send(Buffer.from("\x03not output"), { binary: true });
        ws.send(JSON.stringify({ type: "exit", code: 3 }));
        ws.close(1000);
      }
    });
  });
  const terminal = localTerminal();
  try {
    const running = runTerminal({
      apiUrl: backend.apiUrl,
      // the test's API is plain http on this machine, as local's is
      environment: "local",
      token: "tok",
      sessionId: "019a0000-0000-7000-8000-0000000000e1",
      expiresAt: new Date(Date.now() + 60_000),
      notify: () => {},
      ...terminal,
    });
    // a keystroke once the socket is up
    setTimeout(() => terminal.input.write("ls\n"), 50);
    const result = await running;

    assert.equal(
      request?.url,
      "/v1/access-sessions/019a0000-0000-7000-8000-0000000000e1/terminal",
    );
    assert.equal(request?.headers.authorization, "Bearer tok");
    assert.deepEqual(received, [
      [JSON.stringify({ type: "resize", cols: 100, rows: 30 }), false],
      ["ls\n", true],
    ]);
    assert.deepEqual(terminal.written, ["echo:ls\n", "oops"]);
    assert.deepEqual(result, { code: 3, message: undefined });
  } finally {
    backend.close();
  }
});

test("reports a terminal the platform refuses", async () => {
  const backend = await startBackend(
    () => {},
    () => 404,
  );
  const terminal = localTerminal();
  try {
    await assert.rejects(
      runTerminal({
        apiUrl: backend.apiUrl,
        // the test's API is plain http on this machine, as local's is
        environment: "local",
        token: "tok",
        sessionId: "s1",
        expiresAt: new Date(Date.now() + 60_000),
        notify: () => {},
        ...terminal,
      }),
      (error: unknown) =>
        error instanceof TerminalRefusedError && error.status === 404,
    );
  } finally {
    backend.close();
  }
});

test("reconnects to the same session on 1012, into a new shell, and exits with that shell's code", async () => {
  const urls: Array<string | undefined> = [];
  const sizes: string[] = [];
  const backend = await startBackend((ws, req, attempt) => {
    urls.push(req.url);
    ws.on("message", (data: Buffer, isBinary: boolean) => {
      if (!isBinary) sizes.push(data.toString());
    });
    if (attempt === 1) {
      ws.send(prompt("old$ "), { binary: true });
      // the replica shuts down: no exit message
      ws.close(TERMINAL_CLOSE_SERVICE_RESTART, "replica shutting down");
      return;
    }
    ws.send(prompt("new$ "), { binary: true });
    ws.send(JSON.stringify({ type: "exit", code: 4 }));
    ws.close(1000);
  });
  const terminal = localTerminal();
  const { options, notices } = shellOptions(backend.apiUrl);
  try {
    const result = await runTerminal({ ...options, ...terminal });

    assert.deepEqual(result, { code: 4, message: undefined });
    assert.equal(backend.upgrades(), 2);
    assert.equal(urls[1], urls[0]);
    assert.deepEqual(notices, [
      TERMINAL_RECONNECTING_MESSAGE,
      TERMINAL_RECONNECTED_MESSAGE,
    ]);
    assert.deepEqual(terminal.written, ["old$ ", "new$ "]);
    // the new shell is told the terminal's size too
    assert.equal(sizes.length, 2);
  } finally {
    backend.close();
  }
});

test("does not reconnect a terminal closed with another code and no exit message", async () => {
  const backend = await startBackend((ws) => {
    ws.send(prompt("$ "), { binary: true });
    ws.close(1011, "session_revoked");
  });
  const terminal = localTerminal();
  const { options, notices } = shellOptions(backend.apiUrl);
  try {
    const result = await runTerminal({ ...options, ...terminal });
    assert.deepEqual(result, { code: null, message: "session_revoked" });
    assert.equal(backend.upgrades(), 1);
    assert.deepEqual(notices, []);
  } finally {
    backend.close();
  }
});

test("ends after the attempt limit when no reconnect gets a shell", async () => {
  // every reconnect finds the platform not answering yet
  const backend = await startBackend(
    (ws) => ws.close(TERMINAL_CLOSE_SERVICE_RESTART),
    (attempt) => (attempt === 1 ? undefined : 503),
  );
  const terminal = localTerminal();
  const { options, notices } = shellOptions(backend.apiUrl);
  // the back-off is 15 s and more on a real clock
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let result: Awaited<ReturnType<typeof runTerminal>> | undefined;
    void runTerminal({ ...options, ...terminal }).then((ended) => {
      result = ended;
    });
    while (!result) {
      await new Promise((resolve) => setImmediate(resolve));
      mock.timers.tick(TERMINAL_RECONNECT_INITIAL_DELAY_MS);
    }

    assert.deepEqual(result, {
      code: null,
      message: TERMINAL_RECONNECT_FAILED_MESSAGE,
    });
    assert.equal(backend.upgrades(), 1 + TERMINAL_RECONNECT_MAX_ATTEMPTS);
    assert.deepEqual(notices, [TERMINAL_RECONNECTING_MESSAGE]);
  } finally {
    mock.timers.reset();
    backend.close();
  }
});

test("does not reconnect once the session has expired", async () => {
  const backend = await startBackend((ws) =>
    ws.close(TERMINAL_CLOSE_SERVICE_RESTART),
  );
  const terminal = localTerminal();
  const { options, notices } = shellOptions(
    backend.apiUrl,
    new Date(Date.now() - 1),
  );
  try {
    const result = await runTerminal({ ...options, ...terminal });
    assert.deepEqual(result, {
      code: null,
      message: TERMINAL_RECONNECT_SESSION_ENDED_MESSAGE,
    });
    assert.equal(backend.upgrades(), 1);
    assert.deepEqual(notices, []);
  } finally {
    backend.close();
  }
});

test("stops reconnecting when the platform refuses the session", async () => {
  const backend = await startBackend(
    (ws) => ws.close(TERMINAL_CLOSE_SERVICE_RESTART),
    (attempt) => (attempt === 1 ? undefined : 404),
  );
  const terminal = localTerminal();
  const { options } = shellOptions(backend.apiUrl);
  try {
    await assert.rejects(
      runTerminal({ ...options, ...terminal }),
      (error: unknown) =>
        error instanceof TerminalRefusedError && error.status === 404,
    );
    assert.equal(backend.upgrades(), 2);
  } finally {
    backend.close();
  }
});

test("gives a reconnect up on Ctrl+C", async () => {
  const backend = await startBackend((ws) =>
    ws.close(TERMINAL_CLOSE_SERVICE_RESTART),
  );
  const terminal = localTerminal();
  const { options } = shellOptions(backend.apiUrl);
  try {
    const result = await runTerminal({
      ...options,
      ...terminal,
      // typed as soon as the terminal says it is reconnecting, before the first attempt
      notify: () => terminal.input.write("\x03"),
    });
    assert.equal(result.code, null);
    assert.match(result.message ?? "", /reconnect cancelled/);
    assert.equal(backend.upgrades(), 1);
  } finally {
    backend.close();
  }
});

test("nextTerminalReconnect: doubles the wait from the first delay, with jitter, up to the attempt limit", () => {
  const session = {
    sessionReady: true,
    now: new Date(0),
    expiresAt: new Date(60 * 60_000),
  };
  for (let made = 0; made < TERMINAL_RECONNECT_MAX_ATTEMPTS; made++) {
    const base = TERMINAL_RECONNECT_INITIAL_DELAY_MS * 2 ** made;
    assert.deepEqual(
      nextTerminalReconnect({ ...session, attemptsMade: made, random: 0 }),
      { reconnect: true, delayMs: base },
    );
    assert.deepEqual(
      nextTerminalReconnect({ ...session, attemptsMade: made, random: 0.5 }),
      {
        reconnect: true,
        delayMs: base * (1 + TERMINAL_RECONNECT_JITTER_RATIO / 2),
      },
    );
  }
  assert.equal(TERMINAL_RECONNECT_INITIAL_DELAY_MS, 500);
  assert.equal(TERMINAL_RECONNECT_MAX_ATTEMPTS, 5);
  assert.equal(TERMINAL_CLOSE_SERVICE_RESTART, 1012);
  assert.deepEqual(
    nextTerminalReconnect({
      ...session,
      attemptsMade: TERMINAL_RECONNECT_MAX_ATTEMPTS,
      random: 0,
    }),
    { reconnect: false, message: TERMINAL_RECONNECT_FAILED_MESSAGE },
  );
});

test("nextTerminalReconnect: none for a session that is not ready, or that expires before the wait is over", () => {
  const ended = {
    reconnect: false,
    message: TERMINAL_RECONNECT_SESSION_ENDED_MESSAGE,
  };
  const input = {
    attemptsMade: 0,
    sessionReady: true,
    now: new Date(0),
    expiresAt: new Date(60_000),
    random: 0,
  };
  assert.deepEqual(
    nextTerminalReconnect({ ...input, sessionReady: false }),
    ended,
  );
  assert.deepEqual(
    nextTerminalReconnect({
      ...input,
      expiresAt: new Date(TERMINAL_RECONNECT_INITIAL_DELAY_MS),
    }),
    ended,
  );
  assert.deepEqual(
    nextTerminalReconnect({
      ...input,
      expiresAt: new Date(TERMINAL_RECONNECT_INITIAL_DELAY_MS + 1),
    }),
    { reconnect: true, delayMs: TERMINAL_RECONNECT_INITIAL_DELAY_MS },
  );
});
