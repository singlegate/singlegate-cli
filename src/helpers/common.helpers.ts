import type { Command } from "commander";
import { readFileSync } from "node:fs";
import { createApi, type ApiResult } from "../api/client";
import { requireSession } from "../auth/session";
import { CliError, EXIT } from "../errors";
import { CommandInputs } from "../inputs/commandInputs";
import { terminalPrompter } from "../output/prompt";
import { IDEMPOTENT_REPLAYED_HEADER } from "../constants/api";
import { isNetworkError } from "../api/isNetworkError";
import { newIdempotencyKey, sendIdempotent } from "../api/idempotentRequest";
import { info, printJson } from "../output/print";
import type {
  ApiOperation,
  ApiRequestBody,
  ApiResponseBody,
} from "../api/types";
import { requestBodySchema } from "../api/requestBodySchema";
import { NO_VARIABLE_CONSUMERS } from "../constants/variables";
import { SESSION_REASON_REQUIRED_IN } from "../constants/session";
import { defineInput } from "../inputs/input";
import { runEnvironment } from "../environment/runEnvironment";
import { INTERRUPTED_EXIT } from "../constants/inputs";

/** options every command accepts (set on the root program) */
export interface GlobalOptions {
  json?: boolean;
  /** false under --no-input: nothing is asked, a missing value is an error */
  input?: boolean;
}

/** the options that pick what a command acts on; each is resolved through the command's inputs */
export type CommandOptions = GlobalOptions & {
  org?: string;
  project?: string;
  stamp?: string;
};

/**
 * runs a command's action with its inputs. Questions are asked only at a terminal on both ends and without
 * --no-input; after a run that asked any, the command that needs no question is printed, whether the run succeeded
 * or the API refused it. `positionals` names the command's arguments, given or left out. `lateOperands` are
 * arguments typed after one that was left out (a run's id without its workload), which the printed command writes
 * after the arguments the run settled
 */
export async function runCommand<Options extends GlobalOptions>(
  command: Command,
  positionals: Record<string, string | string[] | undefined>,
  action: (inputs: CommandInputs, opts: Options) => Promise<void>,
  lateOperands: readonly string[] = [],
): Promise<void> {
  const opts = command.optsWithGlobals<Options>();
  const typed = process.argv.slice(2);
  for (const operand of lateOperands) {
    const at = typed.indexOf(operand);
    if (at !== -1) typed.splice(at, 1);
  }
  const inputs = new CommandInputs({
    opts: command.optsWithGlobals<Record<string, unknown>>(),
    positionals,
    typed,
    lateOperands,
    interactive:
      opts.input !== false &&
      Boolean(process.stdin.isTTY) &&
      Boolean(process.stdout.isTTY),
    prompter: terminalPrompter,
    signIn: () => {
      const session = requireSession();
      return { session, api: createApi(session) };
    },
  });
  try {
    await action(inputs, opts);
  } finally {
    inputs.printCommand();
  }
}

/** adds --project, and --team for a project name two of the organization's teams share */
export function withProjectNameOptions(command: Command): Command {
  return command
    .option(
      "--project <name>",
      "project, by its name (default: linked directory; else asked)",
    )
    .option(
      "--team <name>",
      "the project's team, when two teams have a project of that name",
    );
}

/** adds the --org, --project and --team options that pick the project a command acts on */
export function withProjectOptions(command: Command): Command {
  return withProjectNameOptions(
    command.option(
      "--org <slug>",
      "organization (default: linked directory, `singlegate orgs switch`, or the only one; else asked)",
    ),
  );
}

/** adds --stamp, and the options that pick its project */
export function withStampOptions(command: Command): Command {
  return withProjectOptions(command).option(
    "--stamp <slug>",
    "the stamp, one environment in one region, e.g. production.us-east (default: linked directory, or the only one; else asked)",
  );
}

/** a flag's whole-number value; 0 only where allowed (a local port of 0 picks a free one) */
export function parsePositiveInt(
  value: string,
  flag: string,
  allowZero = false,
): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < (allowZero ? 0 : 1)) {
    throw new CliError(
      `${flag} must be a whole number of at least ${allowZero ? 0 : 1}.`,
      EXIT.usage,
    );
  }
  return parsed;
}

/** a number flag's value, when it was given */
/** why an access session is opened: --reason, or asked for */
const SESSION_REASON = defineInput({
  name: "reason",
  noun: "reason",
  question: "Why do you need access? (kept in the audit log)",
  needs: [],
});

/**
 * the reason of an access session (a database, a KV store, a shell): where Singlegate requires one
 * (SESSION_REASON_REQUIRED_IN), --reason or the answer to a question, and an error naming --reason when nobody can be
 * asked; elsewhere --reason when given
 */
export async function sessionReason(
  inputs: CommandInputs,
  given: string | undefined,
): Promise<string | undefined> {
  if (!SESSION_REASON_REQUIRED_IN.includes(runEnvironment())) return given;
  const { reason } = await inputs.resolve(SESSION_REASON);
  return reason;
}

export const optionalInt = (value: string | undefined, flag: string) =>
  value === undefined ? undefined : parsePositiveInt(value, flag);

/** adds --workload and the options that pick its stamp */
export function withWorkloadOptions(command: Command): Command {
  return withStampOptions(command.option("--workload <name>", "the workload"));
}

/** options of a command that writes: --idempotency-key, besides the shared ones */
export interface WriteOptions extends CommandOptions {
  idempotencyKey?: string;
}

/** how to repeat a write without doing it twice */
const keyHint = (key: string) =>
  `Idempotency-Key ${key}: rerun with --idempotency-key ${key} to repeat it safely`;

/**
 * runs one write under its Idempotency-Key (given, or new for this run). Should it be interrupted, or fail in a way a
 * retry could get past (a network error or timeout, a server error), the key is printed, since an agent needs it
 * exactly then: rerunning with it replays what the platform did instead of doing it again. A refusal (a 4xx such as
 * a 409 or a validation 400) is reported as it is: rerunning would only be refused again
 */
export async function withIdempotencyKey(
  opts: WriteOptions,
  write: (key: string) => Promise<void>,
): Promise<void> {
  const key = opts.idempotencyKey ?? newIdempotencyKey();
  const onInterrupt = () => {
    info(`Interrupted. ${keyHint(key)}.`);
    process.exit(INTERRUPTED_EXIT);
  };
  process.once("SIGINT", onInterrupt);
  try {
    await write(key);
  } catch (error) {
    const retryHelps =
      isNetworkError(error) || (error instanceof CliError && error.retryable);
    if (!retryHelps) throw error;
    const message = error instanceof Error ? error.message : String(error);
    const exitCode = error instanceof CliError ? error.exitCode : EXIT.failure;
    throw new CliError(`${message} (${keyHint(key)}.)`, exitCode);
  } finally {
    process.removeListener("SIGINT", onInterrupt);
  }
}

/** sends a write under its key, retrying as sendIdempotent does, and notes a replayed answer */
export async function sendWrite<R extends ApiResult>(
  key: string,
  send: Parameters<typeof sendIdempotent<R>>[0],
): Promise<R> {
  const result = await sendIdempotent(send, { key, onRetry: info });
  if (result.response.headers.get(IDEMPOTENT_REPLAYED_HEADER) === "true") {
    info("The API replayed the answer to an earlier attempt with this key.");
  }
  return result;
}

/** prints a write's result: JSON with the key an agent can reuse, or a line for people */
export function printWriteResult(
  record: object,
  key: string,
  opts: CommandOptions,
  line: string,
): void {
  if (opts.json) {
    printJson({ ...record, idempotencyKey: key });
  } else {
    info(line);
  }
}

/** --idempotency-key, which every write takes */
export function withKeyOption(command: Command): Command {
  return command.option(
    "--idempotency-key <key>",
    "reuse a key across invocations, so a retried command is not done twice (default: a new key each run)",
  );
}

/** a JSON object read from a file, or from stdin for "-" */
export function readJsonBody(path: string): Record<string, unknown> {
  let text: string;
  try {
    text = readFileSync(path === "-" ? 0 : path, "utf8");
  } catch (error) {
    throw new CliError(
      `Could not read ${path === "-" ? "stdin" : path}: ${(error as Error).message}`,
      EXIT.usage,
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new CliError(
      `${path === "-" ? "stdin" : path} is not JSON: ${(error as Error).message}`,
      EXIT.usage,
    );
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new CliError(
      `${path === "-" ? "stdin" : path} must hold a JSON object.`,
      EXIT.usage,
    );
  }
  return value as Record<string, unknown>;
}

/** the body from --file (if given) with the flags that were set laid over it */
export function mergeBody(
  file: string | undefined,
  flags: Record<string, unknown>,
): Record<string, unknown> {
  const base = file === undefined ? {} : readJsonBody(file);
  const set = Object.entries(flags).filter(([, value]) => value !== undefined);
  return { ...base, ...Object.fromEntries(set) };
}

/**
 * a body put together from flags and --file, as the body its route takes. Nothing is checked here: flags and files
 * hold what a person typed, and the API checks every body against its own schema (`--print-schema` prints it) and
 * names each field it refuses, which the CLI prints. This is the one place such a body is given its route's type
 */
export function apiBody<Operation extends ApiOperation>(
  body: Record<string, unknown>,
): ApiRequestBody<Operation> {
  return body as ApiRequestBody<Operation>;
}

/** what a command that sends the API's body takes: --file and --print-schema, with the write options */
export interface BodyOptions extends WriteOptions {
  file?: string;
  printSchema?: boolean;
}

/** --file and --print-schema, which every create that takes the API's body accepts */
export function withBodyOptions(command: Command): Command {
  return command
    .option(
      "--file <path>",
      "the request body as JSON, or - for stdin (flags override its fields)",
    )
    .option(
      "--print-schema",
      "print the body's JSON Schema, read from the API, and exit",
    );
}

/** prints the JSON Schema of a route's body when asked; whether it did, so the command stops */
export async function printedSchema(
  opts: BodyOptions,
  operation: ApiOperation,
): Promise<boolean> {
  if (!opts.printSchema) return false;
  printJson(await requestBodySchema(operation));
  return true;
}

/**
 * collects a repeated option (`--path /a --path /b`) into a list, in the order given. It starts a new list when the
 * option has none yet: an option left without a default stays undefined when not given (so `workloads update` keeps
 * the stored value), and `--no-<option>` before it leaves false
 */
export function collect(
  value: string,
  previous: string[] | false | undefined,
): string[] {
  return [...(Array.isArray(previous) ? previous : []), value];
}

/**
 * marks the inputs a --file body already holds as known, so they are not asked for; a flag still wins, since
 * flags are laid over the file
 */
export function provideFromFile(
  inputs: CommandInputs,
  opts: Record<string, unknown>,
  file: Record<string, unknown>,
  fields: readonly {
    input: Parameters<CommandInputs["provide"]>[0];
    bodyField: string;
  }[],
): void {
  for (const { input, bodyField } of fields) {
    const held = file[bodyField];
    if (opts[input.flag ?? input.name] === undefined && held !== undefined) {
      inputs.provide(input, typeof held === "number" ? String(held) : held);
    }
  }
}

/** the flags of `db update` and `kv update` */
export type IdentityUpdateFlags = {
  name?: string;
  envPrefix?: string;
  yes?: boolean;
};

/** a database's or KV store's name and variable prefix */
type Identity = { name: string; envPrefix: string };

/**
 * the PATCH body of `db update` or `kv update`: only the fields given. A new variable prefix renames the variables
 * every consumer receives, so it needs --yes; without it the command explains the change and changes nothing
 */
export function identityUpdateBody(opts: {
  kind: "database" | "KV store";
  flags: IdentityUpdateFlags;
  current: Identity;
  /** the variable that names the connection under a prefix, such as DATABASE_URL for none or OVEN_DATABASE_URL */
  urlVariable: (envPrefix: string) => string;
  /** the workloads a new prefix restarts */
  consumers: { name: string }[];
}): Partial<Identity> {
  const { kind, flags, current, urlVariable, consumers } = opts;
  const body: Partial<Identity> = {};
  if (flags.name !== undefined) {
    body.name = flags.name;
  }
  if (flags.envPrefix !== undefined && flags.envPrefix !== current.envPrefix) {
    body.envPrefix = flags.envPrefix;
  }
  if (Object.keys(body).length === 0) {
    throw new CliError(
      "Nothing to change: pass --name and/or --env-prefix",
      EXIT.usage,
    );
  }
  if (body.envPrefix !== undefined && !flags.yes) {
    const names = consumers.map((consumer) => consumer.name).join(", ");
    const restarted = consumers.length
      ? `${consumers.length} workload(s) are restarted: ${names}.`
      : "No workload receives them yet.";
    throw new CliError(
      `The workloads in this stamp will receive ${urlVariable(body.envPrefix)} instead of ${urlVariable(current.envPrefix)} (and the other variables of this ${kind}) after their next restart; the old names are no longer provided. ${restarted} Update your code first, then run again with --yes.`,
      EXIT.usage,
    );
  }
  return body;
}

/** the label of a database's or store's `info` row that says its variables could not be given to the workloads */
const CONNECTION_VARIABLES_LABEL = "Variables";

/**
 * the `info` row saying why Singlegate could not read a database's or store's password, so the workloads of its
 * stamp that receive its variables fail to start (`connectionVariablesError`); no row while it last could
 */
export function connectionVariablesErrorRows(resource: {
  connectionVariablesError: string | null;
}): [string, string][] {
  if (resource.connectionVariablesError === null) return [];
  return [
    [
      CONNECTION_VARIABLES_LABEL,
      `not given, so the stamp's workloads that receive them fail to start: ${resource.connectionVariablesError}`,
    ],
  ];
}

/**
 * which workloads receive a database's or KV store's variables, for its `info`: the stamp's workloads by
 * name (its services, workers, scheduled jobs and server-rendered frontends), or that none does
 */
export function variableConsumersText(
  workloads: readonly { name: string }[],
): string {
  if (workloads.length === 0) return NO_VARIABLE_CONSUMERS;
  return workloads.map((workload) => workload.name).join(", ");
}

/** the names of the private clouds that serve a stamp, the first it was created on first */
export function stampCloudNames(stamp: {
  clusters: { name: string }[];
}): string {
  return stamp.clusters.map((cloud) => cloud.name).join(", ");
}

/** statuses after which a deployment or build has failed, which the command reports with exit code 1 */
const FAILED_STATUSES: readonly string[] = [
  "failed",
  "canceled",
] satisfies ApiResponseBody<"getWorkloadDeployment", 200>["status"][];

/** prints a deployment's or build's result, and fails the command when it failed */
export function report(
  record: { status: string },
  key: string,
  opts: CommandOptions,
  line: string,
): void {
  printWriteResult(record, key, opts, line);
  if (FAILED_STATUSES.includes(record.status)) {
    throw new CliError(`It ended ${record.status}.`, EXIT.failure);
  }
}
