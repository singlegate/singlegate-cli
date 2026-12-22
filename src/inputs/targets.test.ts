import { strict as assert } from "node:assert";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Api } from "../api/client";
import { CliError, EXIT } from "../errors";
import { apiResult } from "../testing/apiResult";
import { scriptedInputs, scriptedPrompter } from "./scriptedInputs";
import { workloadName, workloadTarget } from "./targets";

/** the lists the stub API answers with, by route: one project, and the stamp's workloads with their random slugs */
const LISTS: Record<string, unknown[]> = {
  "/v1/organizations/{orgSlug}/projects": [
    { slug: "shop", name: "Shop", team: { slug: "core", name: "Core" } },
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
      teamSlug: "core",
      projectSlug: "shop",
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
