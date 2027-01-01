import {
  SINGLEGATE_ENVIRONMENT_ENV_VAR,
  TOKEN_ENV_VAR,
} from "../constants/session";
import {
  forgetRunEnvironment,
  runsFromSource,
} from "../environment/runEnvironment";
import { main } from "../main";

/** one request the CLI sent: its method and path, with its query, and its JSON body when it had one */
export interface SentRequest {
  method: string;
  path: string;
  body: unknown;
}

/** what a run of the CLI wrote, how it exited, and what it sent */
export interface CliRun {
  stdout: string;
  stderr: string;
  exitCode: number;
  requests: SentRequest[];
}

/**
 * runs the CLI with the arguments, for tests, as the CLI run from source against staging, signed in with a token,
 * with nobody to ask. `answer` is the API: it gives each request's status and JSON body
 */
export async function runAgainstApi(
  args: string[],
  answer: (request: SentRequest) => { status: number; body: unknown },
): Promise<CliRun> {
  const run: CliRun = { stdout: "", stderr: "", exitCode: 0, requests: [] };
  const originals = {
    fetch: globalThis.fetch,
    stdout: process.stdout.write,
    stderr: process.stderr.write,
    argv: process.argv,
    token: process.env[TOKEN_ENV_VAR],
  };
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const text = await request.text();
    const sent: SentRequest = {
      method: request.method,
      path: `${url.pathname}${url.search}`,
      body: text === "" ? undefined : JSON.parse(text),
    };
    run.requests.push(sent);
    const { status, body } = answer(sent);
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  process.stdout.write = ((chunk: string | Uint8Array) => {
    run.stdout += chunk.toString();
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    run.stderr += chunk.toString();
    return true;
  }) as typeof process.stderr.write;
  process.argv = ["node", "singlegate", ...args];
  process.env[TOKEN_ENV_VAR] = "test-token";
  forgetRunEnvironment();
  runsFromSource();
  process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR] = "staging";
  process.exitCode = undefined;
  try {
    await main();
  } finally {
    globalThis.fetch = originals.fetch;
    process.stdout.write = originals.stdout;
    process.stderr.write = originals.stderr;
    process.argv = originals.argv;
    if (originals.token === undefined) delete process.env[TOKEN_ENV_VAR];
    else process.env[TOKEN_ENV_VAR] = originals.token;
    delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
    forgetRunEnvironment();
  }
  run.exitCode = Number(process.exitCode ?? 0);
  process.exitCode = undefined;
  return run;
}
