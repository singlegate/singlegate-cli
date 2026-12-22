import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { EXIT } from "../../../errors";
import { runAgainstApi } from "../../../testing/runAgainstApi";
import {
  RUN_ID,
  RUNS_PATH,
  WEB_STAMP,
  workloadRun,
  workloadRunsApi,
} from "../../../testing/workloadRunsApi";

const api = workloadRunsApi(workloadRun({ status: "succeeded", exitCode: 0 }));

describe("workloads runs info", () => {
  it("takes the workload's name, then the run's id", async () => {
    const run = await runAgainstApi(
      ["workloads", "runs", "info", "web", RUN_ID, ...WEB_STAMP],
      api,
    );
    assert.equal(run.exitCode, 0);
    assert.equal(run.requests.at(-1)?.path, `${RUNS_PATH}/${RUN_ID}`);
    assert.match(run.stdout, new RegExp(`^Run +${RUN_ID}\\n`));
  });

  it("takes a lone id as the run, not as a workload's name: the workload is then what is missing", async () => {
    const run = await runAgainstApi(
      ["workloads", "runs", "info", RUN_ID, ...WEB_STAMP],
      api,
    );
    assert.equal(run.exitCode, EXIT.usage);
    assert.match(run.stderr, /Which workload\? Give it as the/);
    assert.doesNotMatch(run.stderr, /no workload named/);
  });

  it("takes a lone name as the workload: the run is then what is missing", async () => {
    const run = await runAgainstApi(
      ["workloads", "runs", "info", "web", ...WEB_STAMP],
      // the workload's runs, for the question nobody is there to answer
      (request) =>
        request.path.startsWith(`${RUNS_PATH}?`)
          ? {
              status: 200,
              body: {
                data: [workloadRun()],
                meta: { hasMore: false, endCursor: null },
              },
            }
          : api(request),
    );
    assert.equal(run.exitCode, EXIT.usage);
    assert.match(run.stderr, /Which run\? Give it as the/);
  });

  it("takes the id first as a workload's name when two arguments are given, as typed", async () => {
    const run = await runAgainstApi(
      ["workloads", "runs", "info", RUN_ID, "web", ...WEB_STAMP],
      api,
    );
    assert.equal(run.exitCode, EXIT.notFound);
    assert.match(run.stderr, new RegExp(`no workload named "${RUN_ID}"`));
  });
});
