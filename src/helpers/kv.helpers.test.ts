import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { CliError, EXIT } from "../errors";
import { kvStoreUpdateBody } from "./kv.helpers";

describe("kvStoreUpdateBody", () => {
  const base = {
    current: {
      name: "jobs",
      envPrefix: "JOBS",
      machineTier: "standard" as const,
    },
    consumers: [{ name: "api" }, { name: "worker" }],
  };

  it("sends only a new machine tier when only --machine-tier is given", () => {
    assert.deepEqual(
      kvStoreUpdateBody({ ...base, flags: { machineTier: "economy" } }),
      { machineTier: "economy" },
    );
  });

  it("sends a rename and a new machine tier together", () => {
    assert.deepEqual(
      kvStoreUpdateBody({
        ...base,
        flags: { name: "Jobs (EU)", machineTier: "economy" },
      }),
      { name: "Jobs (EU)", machineTier: "economy" },
    );
  });

  it("leaves out the tier the store already has, and still renames", () => {
    assert.deepEqual(
      kvStoreUpdateBody({
        ...base,
        flags: { name: "Jobs (EU)", machineTier: "standard" },
      }),
      { name: "Jobs (EU)" },
    );
  });

  it("refuses a tier that is none of the tiers, naming them", () => {
    assert.throws(
      () => kvStoreUpdateBody({ ...base, flags: { machineTier: "spot" } }),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === EXIT.usage &&
        error.message === "--machine-tier must be one of standard, economy.",
    );
  });

  it("a new prefix still needs --yes, with or without a new tier", () => {
    assert.throws(
      () =>
        kvStoreUpdateBody({
          ...base,
          flags: { envPrefix: "QUEUE", machineTier: "economy" },
        }),
      (error: unknown) =>
        error instanceof CliError &&
        error.message.includes("QUEUE_REDIS_URL instead of JOBS_REDIS_URL") &&
        error.message.includes("2 workload(s) are restarted: api, worker."),
    );
    assert.deepEqual(
      kvStoreUpdateBody({
        ...base,
        flags: { envPrefix: "QUEUE", yes: true, machineTier: "economy" },
      }),
      { machineTier: "economy", envPrefix: "QUEUE" },
    );
  });

  it("refuses an update that changes nothing", () => {
    for (const flags of [
      {},
      { machineTier: "standard" },
      { envPrefix: "JOBS" },
      { envPrefix: "JOBS", machineTier: "standard" },
    ]) {
      assert.throws(
        () => kvStoreUpdateBody({ ...base, flags }),
        (error: unknown) =>
          error instanceof CliError &&
          error.exitCode === EXIT.usage &&
          error.message ===
            "Nothing to change: pass --name, --env-prefix and/or --machine-tier",
      );
    }
  });
});
