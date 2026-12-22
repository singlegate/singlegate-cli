/*
 * The protocol of a container session's terminal socket, /v1/access-sessions/:id/terminal, as this client speaks
 * it with the API. A WebSocket is not part of the API's OpenAPI document, so the protocol is written out here. Binary frames carry the terminal's bytes:
 * keystrokes from the client as they are, and the shell's output from the API as the container's
 * exec frames, unchanged: a channel byte (TERMINAL_STDOUT_CHANNEL or TERMINAL_STDERR_CHANNEL), then
 * the bytes. Text frames carry these JSON control messages.
 *
 * How the socket closes says why: after an exit message, with 1000, the shell ended and is not opened again;
 * with TERMINAL_CLOSE_SERVICE_RESTART and no exit message, the platform's side of the terminal went away while the
 * access session stays valid, and the client opens the session's terminal socket again (nextTerminalReconnect).
 */

/** the path a client opens a container session's terminal on */
export const containerTerminalPath = (accessSessionId: string): string =>
  `/v1/access-sessions/${encodeURIComponent(accessSessionId)}/terminal`;

/** the channel byte that starts a API → client binary frame of the shell's standard output */
export const TERMINAL_STDOUT_CHANNEL = 1;

/** the channel byte that starts a API → client binary frame of the shell's standard error */
export const TERMINAL_STDERR_CHANNEL = 2;

/**
 * The WebSocket close code (RFC 6455's 1012, service restart) the API closes a terminal socket with, without an
 * exit message, when the platform API replica holding it shuts down or the shell's connection to the cloud is cut
 * without the shell reporting its end. The access session is still valid: a client reconnects to it, and
 * gets a new shell in the same container (the previous shell ended with its connection).
 */
export const TERMINAL_CLOSE_SERVICE_RESTART = 1012;

/** How long a client waits before its first attempt to reconnect a terminal; each later attempt waits twice as long. */
export const TERMINAL_RECONNECT_INITIAL_DELAY_MS = 500;

/** How many times in a row a client tries to reconnect a terminal before it ends the shell. */
export const TERMINAL_RECONNECT_MAX_ATTEMPTS = 5;

/**
 * The most a reconnect's wait is lengthened by at random, as a fraction of the wait, so the terminals a replica held
 * do not all return in the same instant.
 */
export const TERMINAL_RECONNECT_JITTER_RATIO = 0.5;

/** What a client shows while it reconnects a terminal. */
export const TERMINAL_RECONNECTING_MESSAGE = "Reconnecting…";

/** What a client shows once a reconnected terminal has its shell: a new one, since closing an exec ends its shell. */
export const TERMINAL_RECONNECTED_MESSAGE =
  "Reconnected. This is a new shell: what was running in the previous one has ended.";

/** Why a shell ended when every attempt to reconnect its terminal failed. */
export const TERMINAL_RECONNECT_FAILED_MESSAGE = `the connection was lost and could not be restored after ${TERMINAL_RECONNECT_MAX_ATTEMPTS} attempts`;

/** Why a shell ended when its terminal was cut and its access session is no longer open (expired, or not ready). */
export const TERMINAL_RECONNECT_SESSION_ENDED_MESSAGE =
  "the connection was lost and the session is no longer open";

/** What a client knows when a terminal needs reconnecting. */
export interface TerminalReconnectInput {
  /** reconnect attempts already made in a row, without a shell in between */
  attemptsMade: number;
  /** whether the access session is `ready` */
  sessionReady: boolean;
  /** when the access session expires */
  expiresAt: Date;
  now: Date;
  /** a random number in [0, 1), for the jitter */
  random: number;
}

/** Whether to reconnect a terminal: after how long, or why the shell ends instead. */
export type TerminalReconnect =
  { reconnect: true; delayMs: number } | { reconnect: false; message: string };

/**
 * What a client does when a terminal closed for a reconnect (TERMINAL_CLOSE_SERVICE_RESTART, or a reconnect attempt
 * that failed): wait and open the session's terminal socket again, while the session is ready, will still be open
 * after the wait, and fewer than TERMINAL_RECONNECT_MAX_ATTEMPTS attempts were made in a row; otherwise end the
 * shell with the message.
 */
export function nextTerminalReconnect(
  input: TerminalReconnectInput,
): TerminalReconnect {
  if (input.attemptsMade >= TERMINAL_RECONNECT_MAX_ATTEMPTS) {
    return { reconnect: false, message: TERMINAL_RECONNECT_FAILED_MESSAGE };
  }
  const delayMs = Math.round(
    TERMINAL_RECONNECT_INITIAL_DELAY_MS *
      2 ** input.attemptsMade *
      (1 + input.random * TERMINAL_RECONNECT_JITTER_RATIO),
  );
  if (
    !input.sessionReady ||
    input.now.getTime() + delayMs >= input.expiresAt.getTime()
  ) {
    return {
      reconnect: false,
      message: TERMINAL_RECONNECT_SESSION_ENDED_MESSAGE,
    };
  }
  return { reconnect: true, delayMs };
}

/**
 * The shell's output in a binary frame from the API: the bytes after its channel byte, or undefined when the
 * frame is not on an output channel. Both channels go to the one terminal, as a tty interleaves them.
 */
export function terminalOutputBytes(frame: Uint8Array): Uint8Array | undefined {
  const channel = frame[0];
  if (
    channel !== TERMINAL_STDOUT_CHANNEL &&
    channel !== TERMINAL_STDERR_CHANNEL
  ) {
    return undefined;
  }
  return frame.subarray(1);
}

/** client → API: the terminal's size changed */
export interface TerminalResizeMessage {
  type: "resize";
  cols: number;
  rows: number;
}

/**
 * API → client: the shell ended. code is its exit code when the container reported one; message
 * says why when it did not start or failed (no shell in the image, the pod went away)
 */
export interface TerminalExitMessage {
  type: "exit";
  code: number | null;
  message?: string;
}
