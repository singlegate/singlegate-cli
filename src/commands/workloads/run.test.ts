import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { EXIT } from "../../errors";
import { runAgainstApi } from "../../testing/runAgainstApi";
import {
  RUN_ID,
  RUNS_PATH,
  WEB_STAMP,
  workloadRun,
  workloadRunsApi,
} from "../../testing/workloadRunsApi";

const succeeded = workloadRun({ status: "succeeded", exitCode: 0 });

describe("workloads run", () => {
  it("sends the command with the defaults route's time limit, prints its output and exits 0 when it exits 0", async () => {
    const run = await runAgainstApi(
      ["workloads", "run", "web", ...WEB_STAMP, "--", "node", "a.js", "--all"],
      workloadRunsApi(succeeded),
    );
    assert.deepEqual(
      run.requests.find((request) => request.method === "POST"),
      {
        method: "POST",
        path: RUNS_PATH,
        body: { command: "node a.js --all", timeoutSeconds: 3600 },
      },
    );
    assert.equal(run.stdout, "backfilled 12 orders\n");
    assert.match(run.stderr, new RegExp(`Run ${RUN_ID} succeeded\\.`));
    assert.equal(run.exitCode, 0);
  });

  it("sends --timeout's duration in seconds, and reads no default then", async () => {
    const run = await runAgainstApi(
      ["workloads", "run", "web", ...WEB_STAMP, "--timeout", "90m", "--", "ls"],
      workloadRunsApi(succeeded),
    );
    assert.deepEqual(
      run.requests.find((request) => request.method === "POST")?.body,
      { command: "ls", timeoutSeconds: 5400 },
    );
    assert.equal(
      run.requests.some((request) =>
        request.path.endsWith("/workload-defaults"),
      ),
      false,
    );
  });

  it("exits with the command's exit code when it fails with one", async () => {
    const run = await runAgainstApi(
      ["workloads", "run", "web", ...WEB_STAMP, "--", "false"],
      workloadRunsApi(
        workloadRun({ status: "failed", exitCode: 3, errorMessage: "exit 3" }),
      ),
    );
    assert.match(run.stderr, /the command exited with code 3/);
    assert.equal(run.exitCode, 3);
  });

  it("exits 1 when the run failed with no exit code, or was canceled", async () => {
    for (const ended of [
      workloadRun({ status: "failed", errorMessage: "Past its time limit." }),
      workloadRun({ status: "canceled" }),
    ]) {
      const run = await runAgainstApi(
        ["workloads", "run", "web", ...WEB_STAMP, "--", "sleep", "9"],
        workloadRunsApi(ended),
      );
      assert.equal(run.exitCode, EXIT.failure, ended.status);
    }
  });

  it("exits 0 with --detach once the run is started, following nothing and saying how to read and stop it", async () => {
    const run = await runAgainstApi(
      ["workloads", "run", "web", ...WEB_STAMP, "--detach", "--", "sleep", "9"],
      workloadRunsApi(succeeded),
    );
    assert.equal(run.exitCode, 0);
    assert.equal(run.stdout, "");
    assert.match(
      run.stderr,
      new RegExp(`singlegate workloads runs logs web ${RUN_ID} --follow`),
    );
    assert.match(
      run.stderr,
      new RegExp(`singlegate workloads runs cancel web ${RUN_ID}`),
    );
    assert.equal(
      run.requests.some((request) => request.path.includes(RUN_ID)),
      false,
    );
  });

  it("is a usage error with no command after --, before the API is reached", async () => {
    const run = await runAgainstApi(
      ["workloads", "run", "web", ...WEB_STAMP],
      workloadRunsApi(succeeded),
    );
    assert.equal(run.exitCode, EXIT.usage);
    assert.deepEqual(run.requests, []);
  });
});
