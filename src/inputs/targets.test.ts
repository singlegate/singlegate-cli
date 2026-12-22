import { strict as assert } from "node:assert";
import { afterEach, beforeEach, describe, it } from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Api } from "../api/client";
import { writeProjectLink } from "../context/projectLink";
import { runEnvironment } from "../environment/runEnvironment";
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

describe("the printed command, for a project", () => {
  let written: string[];
  let restore: () => void;

  beforeEach(() => {
    written = [];
    const original = process.stderr.write.bind(process.stderr);
    const cwd = process.cwd();
    process.stderr.write = ((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    restore = () => {
      process.stderr.write = original;
      process.chdir(cwd);
    };
  });

  afterEach(() => restore());

  /** the command a run that asked for the workload prints, without its "Without questions:" lead */
  const printed = () =>
    written.join("").trim().replace("Without questions: ", "");

  /** moves into a new directory linked to the project with this slug, as `projects link` leaves it */
  function inDirectoryLinkedTo(project: string): void {
    const dir = mkdtempSync(join(tmpdir(), "singlegate-link-"));
    writeProjectLink(dir, runEnvironment(), { org: "acme", project });
    process.chdir(dir);
  }

  it("picks the project chosen among two of one name, and prints its team", async () => {
    const { prompter, asked } = scriptedPrompter(["Blog (team Growth)", "web"]);
    const inputs = scriptedInputs({
      api,
      typed: ["workloads", "restart"],
      opts: { org: "acme", stamp: "staging.us-east" },
      positionals: { workload: undefined },
      interactive: true,
      prompter,
    });
    const target = await workloadTarget(inputs);
    assert.equal(target.projectSlug, "g2b5l8w");
    assert.equal(target.teamSlug, "gr0wth1");
    assert.deepEqual(asked[0].choices, ["Shop", "blog", "Blog"]);
    inputs.printCommand();
    assert.equal(
      printed(),
      "singlegate workloads restart web --project Blog --team Growth",
    );
  });

  it("prints the team of a linked project whose name another team's project has", async () => {
    inDirectoryLinkedTo("b7l1g9x");
    const inputs = scriptedInputs({
      api,
      typed: ["workloads", "restart"],
      opts: { stamp: "staging.us-east" },
      positionals: { workload: undefined },
      interactive: true,
      prompter: scriptedPrompter(["web"]).prompter,
    });
    assert.equal((await workloadTarget(inputs)).projectSlug, "b7l1g9x");
    inputs.printCommand();
    assert.equal(
      printed(),
      "singlegate workloads restart web --org acme --project blog --team Core",
    );
  });

  it("prints no team for a linked project whose name is its alone", async () => {
    inDirectoryLinkedTo("s4h8p2q");
    const linked = scriptedInputs({
      api,
      typed: ["workloads", "restart"],
      opts: { stamp: "staging.us-east" },
      positionals: { workload: undefined },
      interactive: true,
      prompter: scriptedPrompter(["web"]).prompter,
    });
    await workloadTarget(linked);
    linked.printCommand();
    assert.equal(
      printed(),
      "singlegate workloads restart web --org acme --project Shop",
    );
  });

  it("prints no team for a project chosen by a name that is its alone", async () => {
    const chosen = scriptedInputs({
      api,
      typed: ["workloads", "restart"],
      opts: { org: "acme", stamp: "staging.us-east" },
      positionals: { workload: undefined },
      interactive: true,
      prompter: scriptedPrompter(["Shop (team Core)", "web"]).prompter,
    });
    await workloadTarget(chosen);
    chosen.printCommand();
    assert.equal(printed(), "singlegate workloads restart web --project Shop");
  });

  it("prints no second --team when the team was given", async () => {
    const inputs = scriptedInputs({
      api,
      typed: ["workloads", "restart", "--team", "growth"],
      opts: { org: "acme", stamp: "staging.us-east", team: "growth" },
      positionals: { workload: undefined },
      interactive: true,
      prompter: scriptedPrompter(["Blog (team Growth)", "web"]).prompter,
    });
    assert.equal((await workloadTarget(inputs)).projectSlug, "g2b5l8w");
    inputs.printCommand();
    assert.equal(
      printed(),
      "singlegate workloads restart --team growth web --project Blog",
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
