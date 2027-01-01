import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { main } from "./main";

/**
 * every command of the CLI by its full path, in the order help lists them: a group, then its own commands by name,
 * then the groups it holds by name. main() reads this tree from the folders of commands/
 */
const TREE = [
  "auth",
  "auth login",
  "auth logout",
  "auth whoami",
  "clouds",
  "clouds list",
  "db",
  "db connect",
  "db create",
  "db info",
  "db list",
  "db psql",
  "db update",
  "env",
  "env destroy-version",
  "env history",
  "env list",
  "env reveal",
  "env set",
  "env unset",
  "environments",
  "environments create",
  "environments delete",
  "environments list",
  "environments update",
  "kv",
  "kv cli",
  "kv connect",
  "kv info",
  "kv list",
  "kv update",
  "orgs",
  "orgs create",
  "orgs list",
  "orgs switch",
  "orgs update",
  "projects",
  "projects create",
  "projects link",
  "projects list",
  "projects rename",
  "projects unlink",
  "projects contributors",
  "projects contributors list",
  "projects contributors remove",
  "projects contributors set",
  "regions",
  "regions create",
  "regions delete",
  "regions list",
  "stamps",
  "stamps available",
  "stamps copy",
  "stamps create",
  "stamps delete",
  "stamps list",
  "stamps outbound-addresses",
  "stamps teams",
  "stamps clouds",
  "stamps clouds add",
  "stamps clouds remove",
  "tokens",
  "tokens create",
  "tokens list",
  "tokens revoke",
  "volumes",
  "volumes attach",
  "volumes create",
  "workloads",
  "workloads build",
  "workloads builds",
  "workloads create",
  "workloads delete",
  "workloads deploy",
  "workloads deployments",
  "workloads expose",
  "workloads info",
  "workloads list",
  "workloads logs",
  "workloads restart",
  "workloads run",
  "workloads shell",
  "workloads update",
  "workloads canary",
  "workloads canary promote",
  "workloads canary rollback",
  "workloads domains",
  "workloads domains add",
  "workloads frontend",
  "workloads frontend remove-sites",
  "workloads frontend revalidate",
  "workloads identity",
  "workloads identity add",
  "workloads identity list",
  "workloads identity remove",
  "workloads identity setup",
  "workloads identity show",
  "workloads runs",
  "workloads runs cancel",
  "workloads runs info",
  "workloads runs list",
  "workloads runs logs",
];

/** the groups that list when run with no subcommand */
const LIST_BY_DEFAULT = [
  "clouds",
  "db",
  "env",
  "environments",
  "kv",
  "orgs",
  "projects",
  "projects contributors",
  "regions",
  "stamps",
  "tokens",
  "workloads",
  "workloads identity",
  "workloads runs",
];

/** what a run of the CLI wrote and how it ended */
interface Run {
  stdout: string;
  stderr: string;
  exitCode: number;
  requests: string[];
}

/**
 * runs the CLI with the arguments, capturing what it writes. Every request to the API is recorded and refused with
 * a 401, so a command that reaches the API ends there
 */
async function run(args: string[]): Promise<Run> {
  const originals = {
    fetch: globalThis.fetch,
    stdout: process.stdout.write,
    stderr: process.stderr.write,
    argv: process.argv,
  };
  const captured: Run = { stdout: "", stderr: "", exitCode: 0, requests: [] };
  globalThis.fetch = (input) => {
    const request = new Request(input);
    captured.requests.push(
      `${request.method} ${new URL(request.url).pathname}`,
    );
    return Promise.resolve(
      new Response(JSON.stringify({ message: "refused" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    );
  };
  process.stdout.write = ((chunk: string | Uint8Array) => {
    captured.stdout += chunk.toString();
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    captured.stderr += chunk.toString();
    return true;
  }) as typeof process.stderr.write;
  process.argv = ["node", "singlegate", ...args];
  process.exitCode = undefined;
  try {
    await main();
  } finally {
    globalThis.fetch = originals.fetch;
    process.stdout.write = originals.stdout;
    process.stderr.write = originals.stderr;
    process.argv = originals.argv;
  }
  captured.exitCode = Number(process.exitCode ?? 0);
  process.exitCode = undefined;
  return captured;
}

/** the subcommands a help text lists, with each one's description, in the order listed */
function listedCommands(help: string): { name: string; description: string }[] {
  const lines = help.split("\n");
  const start = lines.indexOf("Commands:");
  if (start === -1) return [];
  const listed: { name: string; description: string }[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") break;
    // a description that wraps continues on lines indented past the names
    const entry = /^ {2}(\S+)(?: \S+)*? {2,}(\S.*)$/.exec(line);
    if (entry === null) continue;
    listed.push({ name: entry[1], description: entry[2] });
  }
  return listed.filter((command) => command.name !== "help");
}

/** the full path of every command under the path, as help lists them: a group before what it holds */
async function pathsUnder(path: readonly string[]): Promise<string[]> {
  const help = await run([...path, "--help"]);
  assert.equal(help.exitCode, 0, `${path.join(" ")} --help`);
  const paths: string[] = [];
  for (const command of listedCommands(help.stdout)) {
    const commandPath = [...path, command.name];
    assert.notEqual(command.description, "", commandPath.join(" "));
    paths.push(commandPath.join(" "), ...(await pathsUnder(commandPath)));
  }
  return paths;
}

describe("the command tree", () => {
  it("is the folders of commands/: every command at its path with a description, in help order, and no other", async () => {
    assert.deepEqual(await pathsUnder([]), TREE);
  });

  it("lists when a group with a list is run bare, and only then", async () => {
    const groups = TREE.filter((path) =>
      TREE.some((other) => other.startsWith(`${path} `)),
    );
    for (const group of groups) {
      const listsByDefault = LIST_BY_DEFAULT.includes(group);
      if (TREE.includes(`${group} list`)) {
        assert.ok(listsByDefault, `${group} lists by default`);
      }
      const bare = await run(group.split(" "));
      if (listsByDefault) {
        const listed = await run([...group.split(" "), "list"]);
        assert.deepEqual(
          {
            stderr: bare.stderr,
            exitCode: bare.exitCode,
            requests: bare.requests,
          },
          {
            stderr: listed.stderr,
            exitCode: listed.exitCode,
            requests: listed.requests,
          },
          group,
        );
        assert.doesNotMatch(bare.stdout + bare.stderr, /Usage:/, group);
      } else {
        assert.match(bare.stdout + bare.stderr, /Usage:/, group);
      }
    }
  });
});
