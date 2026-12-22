import { strict as assert } from "node:assert";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Api } from "../api/client";
import { CliError, EXIT } from "../errors";
import { apiResult } from "../testing/apiResult";
import { scriptedInputs, scriptedPrompter } from "./scriptedInputs";
import {
  projectName,
  projectTarget,
  workloadName,
  workloadTarget,
} from "./targets";

/**
 * the lists the stub API answers with, by route: the organization's projects (two teams each have a "blog"), its
 * teams, and the stamp's workloads, all with random slugs
 */
const LISTS: Record<string, unknown[]> = {
  "/v1/organizations/{orgSlug}/projects": [
    { slug: "s4h8p2q", name: "Shop", team: { slug: "c0r3abc", name: "Core" } },
    { slug: "b7l1g9x", name: "blog", team: { slug: "c0r3abc", name: "Core" } },
    {
      slug: "g2b5l8w",
      name: "Blog",
      team: { slug: "gr0wth1", name: "Growth" },
    },
  ],
  "/v1/organizations/{orgSlug}/teams": [
    { slug: "c0r3abc", name: "Core" },
    { slug: "gr0wth1", name: "Growth" },
  ],
  "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads":
    [
      { slug: "k3x9a2m", name: "web", workloadType: "service" },
      { slug: "p7q1r5t", name: "Billing API", workloadType: "worker" },
    ],
};

/** an API whose list routes answer with LISTS, each in one page */
const api = {
  GET: (path: string) =>
    Promise.resolve(
      apiResult(200, { data: LISTS[path], meta: { hasMore: false } }),
    ),
} as unknown as Api;

/** the options that name where the workload is, so only the workload is left to resolve */
const WHERE = { org: "acme", project: "shop", stamp: "staging.us-east" };

/** whether a rejection is a CLI error with this exit code and exactly this message */
const cliError = (exitCode: number, message: string) => (error: unknown) => {
  assert.ok(error instanceof CliError);
  assert.equal(error.message, message);
  assert.equal(error.exitCode, exitCode);
  return true;
};

describe("projectTarget", () => {
  it("takes the project by a name one team has, in any case, and calls the API with its slug and its team's", async () => {
    const inputs = scriptedInputs({
      api,
      opts: { org: "acme", project: "SHOP" },
    });
    assert.deepEqual(await projectTarget(inputs), {
      orgSlug: "acme",
      teamSlug: "c0r3abc",
      projectSlug: "s4h8p2q",
    });
    assert.equal(await projectName(inputs), "Shop");
  });

  it("refuses a name two teams have, naming the teams and --team", async () => {
    const inputs = scriptedInputs({
      api,
      opts: { org: "acme", project: "blog" },
    });
    await assert.rejects(
      projectTarget(inputs),
      cliError(
        EXIT.usage,
        'Organization acme has 2 projects named "blog", in teams Core, Growth. Add --team <team name> to pick one.',
      ),
    );
  });

  it("picks within --team, itself a name in any case", async () => {
    const inputs = scriptedInputs({
      api,
      opts: { org: "acme", project: "blog", team: "growth" },
    });
    assert.deepEqual(await projectTarget(inputs), {
      orgSlug: "acme",
      teamSlug: "gr0wth1",
      projectSlug: "g2b5l8w",
    });
    assert.equal(await projectName(inputs), "Blog");
  });

  it("refuses a name no project has, a slug included, and lists the names", async () => {
    await assert.rejects(
      projectTarget(
        scriptedInputs({ api, opts: { org: "acme", project: "s4h8p2q" } }),
      ),
      cliError(
        EXIT.notFound,
        'Organization acme has no project named "s4h8p2q". A project is picked by its name, in any case, not by its slug: Shop, blog, Blog.',
      ),
    );
    await assert.rejects(
      projectTarget(
        scriptedInputs({
          api,
          opts: { org: "acme", project: "shop", team: "Growth" },
        }),
      ),
      cliError(
        EXIT.notFound,
        'Team Growth of organization acme has no project named "shop". A project is picked by its name, in any case, not by its slug: Blog.',
      ),
    );
  });

  it("refuses a --team the organization lacks", async () => {
    await assert.rejects(
      projectTarget(
        scriptedInputs({
          api,
          opts: { org: "acme", project: "shop", team: "Sales" },
        }),
      ),
      cliError(
        EXIT.notFound,
        'Organization acme has no team named "Sales". A team is picked by its name, in any case, not by its slug: Core, Growth.',
      ),
    );
  });
});

describe("workloadTarget", () => {
  let written: string[];
  let restore: () => void;

  beforeEach(() => {
    written = [];
    const original = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    restore = () => {
      process.stderr.write = original;
    };
  });

  afterEach(() => restore());

  it("takes the workload by name, in any case, and calls the API with its slug", async () => {
    const inputs = scriptedInputs({
      api,
      opts: WHERE,
      positionals: { workload: "billing api" },
    });
    assert.deepEqual(await workloadTarget(inputs), {
      orgSlug: "acme",
      teamSlug: "c0r3abc",
      projectSlug: "s4h8p2q",
      stampSlug: "staging.us-east",
      workloadSlug: "p7q1r5t",
    });
    assert.equal(await workloadName(inputs), "Billing API");
  });

  it("refuses a slug where the name is expected, and lists the stamp's names", async () => {
    const inputs = scriptedInputs({
      api,
      opts: WHERE,
      positionals: { workload: "k3x9a2m" },
    });
    await assert.rejects(workloadTarget(inputs), (error: unknown) => {
      assert.ok(error instanceof CliError);
      assert.equal(error.exitCode, EXIT.notFound);
      assert.equal(
        error.message,
        'There is no workload named "k3x9a2m" in staging.us-east. A workload is picked by its name, in any case, not by its slug: web, Billing API.',
      );
      return true;
    });
  });

  it("asks with the names, and prints the command with the name, quoted for a shell, as an argument or after --workload", async () => {
    for (const [positionals, expected] of [
      [{ workload: undefined }, "singlegate workloads restart 'Billing API'"],
      [{}, "singlegate workloads restart --workload 'Billing API'"],
    ] as const) {
      written = [];
      const { prompter, asked } = scriptedPrompter(["Billing API"]);
      const inputs = scriptedInputs({
        api,
        typed: ["workloads", "restart"],
        opts: WHERE,
        positionals,
        interactive: true,
        prompter,
      });
      assert.equal((await workloadTarget(inputs)).workloadSlug, "p7q1r5t");
      assert.deepEqual(asked[0].choices, ["web", "Billing API"]);
      inputs.printCommand();
      assert.equal(written.join("").trim(), `Without questions: ${expected}`);
    }
  });
});
