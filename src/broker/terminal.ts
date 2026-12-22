import WebSocket from "ws";
import {
  containerTerminalPath,
  nextTerminalReconnect,
  TERMINAL_CLOSE_SERVICE_RESTART,
  TERMINAL_RECONNECTED_MESSAGE,
  TERMINAL_RECONNECTING_MESSAGE,
  terminalOutputBytes,
  type TerminalExitMessage,
  type TerminalResizeMessage,
} from "./terminalProtocol";
import { type PlatformEnvironment } from "../constants/environments";
import { websocketUrl } from "./websocketUrl";

/** the local terminal a shell runs in: process.stdin and process.stdout, or stand-ins in tests */
export interface TerminalIo {
  input: NodeJS.ReadableStream & {
    isTTY?: boolean;
    setRawMode?: (mode: boolean) => unknown;
  };
  output: NodeJS.WritableStream & {
    columns?: number;
    rows?: number;
    on(event: "resize", listener: () => void): unknown;
    off(event: "resize", listener: () => void): unknown;
  };
}

export interface TerminalOptions extends TerminalIo {
  apiUrl: string;
  /** the session's environment: only local's terminal may be unencrypted */
  environment: PlatformEnvironment;
  token: string;
  sessionId: string;
  /** when the access session expires: a cut terminal is reconnected only before then */
  expiresAt: Date;
  /** tells the person what the terminal is doing (reconnecting, reconnected), outside the shell's output */
  notify: (message: string) => void;
}

/** how the shell ended: its exit code, or why there is none */
export type TerminalResult = Omit<TerminalExitMessage, "type">;

export class TerminalRefusedError extends Error {
  constructor(readonly status: number) {
    super(`the platform refused the terminal (status ${status})`);
    this.name = "TerminalRefusedError";
  }
}

/** the byte a terminal sends for Ctrl+C (ETX): typed while a reconnect waits, it gives the reconnect up */
const INTERRUPT = 0x03;

/** why a shell ended when the person pressed Ctrl+C while its terminal was reconnecting */
const RECONNECT_CANCELLED_MESSAGE =
  "the connection was lost; reconnect cancelled";

/** the lowest HTTP status of a refused upgrade that is the platform failing, not the session being refused */
const SERVER_ERROR_STATUS = 500;

function resizeMessage(io: TerminalIo): string | undefined {
  const { columns, rows } = io.output;
  if (!columns || !rows) return undefined;
  const message: TerminalResizeMessage = {
    type: "resize",
    cols: columns,
    rows,
  };
  return JSON.stringify(message);
}

/**
 * Runs a container session's shell in the local terminal until it ends. Keystrokes go to the
 * container as they are typed (raw mode, so Ctrl+C reaches the shell rather than the CLI), its
 * output is written as it arrives, and the remote terminal follows the local one's size.
 *
 * A terminal the platform closes with TERMINAL_CLOSE_SERVICE_RESTART (its side went away, the session
 * is still open) is opened again after a back-off, into a new shell in the same container, while
 * nextTerminalReconnect allows; so is a reconnect that fails before its shell wrote anything, unless
 * the platform refused it. The local terminal stays in raw mode meanwhile, and Ctrl+C gives
 * the reconnect up.
 */
export function runTerminal(opts: TerminalOptions): Promise<TerminalResult> {
  const url = websocketUrl({
    apiUrl: opts.apiUrl,
    path: containerTerminalPath(opts.sessionId),
    environment: opts.environment,
  });

  return new Promise<TerminalResult>((resolve, reject) => {
    const rawMode = Boolean(opts.input.isTTY && opts.input.setRawMode);
    /** the terminal socket in use; a reconnect replaces it */
    let ws: WebSocket | undefined;
    /** whether the local terminal is wired to the shell: from the first socket's open until the end */
    let attached = false;
    let reconnectTimer: NodeJS.Timeout | undefined;
    /** reconnect attempts made in a row, without a shell in between */
    let reconnectAttempts = 0;

    const sendSize = (): void => {
      const message = resizeMessage(opts);
      if (message && ws?.readyState === WebSocket.OPEN) ws.send(message);
    };
    const restore = (): void => {
      clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
      opts.input.off("data", sendKeys);
      opts.output.off("resize", sendSize);
      if (rawMode) opts.input.setRawMode?.(false);
      opts.input.pause();
    };
    const finish = (result: TerminalResult): void => {
      restore();
      resolve(result);
    };
    const fail = (error: Error): void => {
      restore();
      reject(error);
    };
    /** keystrokes to the shell; while a reconnect waits or connects there is none, and Ctrl+C gives up */
    function sendKeys(data: Buffer): void {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(data, { binary: true });
        return;
      }
      if (reconnectAttempts > 0 && data.includes(INTERRUPT)) {
        ws?.terminate();
        finish({ code: null, message: RECONNECT_CANCELLED_MESSAGE });
      }
    }
    const attach = (): void => {
      if (attached) return;
      attached = true;
      if (rawMode) opts.input.setRawMode?.(true);
      opts.input.on("data", sendKeys);
      opts.input.resume();
      opts.output.on("resize", sendSize);
    };

    const connect = (reconnect: boolean): void => {
      const socket = new WebSocket(url, {
        headers: { authorization: `Bearer ${opts.token}` },
        perMessageDeflate: false,
      });
      ws = socket;
      let result: TerminalResult | undefined;
      /** whether this socket's shell has written anything: a reconnect has only then succeeded */
      let shellStarted = false;
      /** whether this socket's end was handled; ws reports a failed socket with an error, then a close */
      let ended = false;

      /** waits and connects again, or ends the shell when no further attempt is allowed */
      const reconnectOrFinish = (): void => {
        const next = nextTerminalReconnect({
          attemptsMade: reconnectAttempts,
          // the session was ready when its shell opened; one revoked since is refused on the attempt
          sessionReady: true,
          expiresAt: opts.expiresAt,
          now: new Date(),
          random: Math.random(),
        });
        if (!next.reconnect) {
          finish({ code: null, message: next.message });
          return;
        }
        const firstAttempt = reconnectAttempts === 0;
        reconnectAttempts += 1;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = undefined;
          connect(true);
        }, next.delayMs);
        // said once per cut, not once per attempt
        if (firstAttempt) opts.notify(TERMINAL_RECONNECTING_MESSAGE);
      };
      /** whether a reconnect attempt is still without its shell, so its failure is one more attempt */
      const attemptFailed = (): boolean => reconnect && !shellStarted;

      socket.on("open", () => {
        attach();
        sendSize();
      });
      socket.on("message", (data: Buffer, isBinary: boolean) => {
        if (isBinary) {
          const output = terminalOutputBytes(data);
          if (!output) return;
          if (!shellStarted) {
            shellStarted = true;
            reconnectAttempts = 0;
            if (reconnect) opts.notify(TERMINAL_RECONNECTED_MESSAGE);
          }
          opts.output.write(output);
          return;
        }
        try {
          const message = JSON.parse(
            data.toString("utf8"),
          ) as TerminalExitMessage;
          if (message.type === "exit") {
            result = { code: message.code, message: message.message };
          }
        } catch {
          // not a control message this CLI knows; ignore it
        }
      });
      socket.on("unexpected-response", (_req, res) => {
        res.resume();
        socket.terminate();
        if (ended) return;
        ended = true;
        const status = res.statusCode ?? 0;
        // the platform failing to answer a reconnect (no replica ready yet) is one more attempt; any other refusal
        // is of the session itself
        if (reconnect && status >= SERVER_ERROR_STATUS) {
          reconnectOrFinish();
          return;
        }
        fail(new TerminalRefusedError(status));
      });
      socket.on("error", (error) => {
        if (ended) return;
        ended = true;
        if (attemptFailed()) {
          reconnectOrFinish();
          return;
        }
        fail(error);
      });
      socket.on("close", (code, reason) => {
        if (ended) return;
        ended = true;
        if (result) {
          finish(result);
          return;
        }
        if (code === TERMINAL_CLOSE_SERVICE_RESTART || attemptFailed()) {
          reconnectOrFinish();
          return;
        }
        finish({
          code: null,
          message: reason.toString() || `the terminal closed (code ${code})`,
        });
      });
    };

    connect(false);
  });
}
