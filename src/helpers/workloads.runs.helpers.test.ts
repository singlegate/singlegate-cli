import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError, EXIT } from "../errors";
import {
  RUN_COMMAND_SHOWN_LENGTH,
  RUN_END_POLL_ATTEMPTS,
  RUN_END_POLL_MS,
} from "../constants/runs";
import {
  durationText,
  endedRun,
  runCancelLine,
  runCommandLine,
  runDuration,
  runGoesOnLines,
  runInfoRows,
  runInProgress,
  refuseRunIdNamingWorkload,
  runOperands,
  runOutcome,
  runRow,
  shownCommand,
  type WorkloadRun,
} from "./workloads.runs.helpers";

const RUN_ID = "0193b7a2-4c1e-7d3a-9f55-2b6c8e0a1d47";

/** a run that succeeded after 65 seconds, with the fields given laid over it */
function run(over: Partial<WorkloadRun> = {}): WorkloadRun {
  return {
    id: RUN_ID,
    command: "node scripts/backfill.js",
    timeoutSeconds: 3600,
    reason: null,
    status: "succeeded",
    exitCode: 0,
    errorMessage: null,
    image: { id: "0193b7a2-0000-7000-8000-000000000001", tag: "build-42" },
    deploymentId: "0193b7a2-0000-7000-8000-000000000002",
    createdBy: { id: "user-1", name: "Ada Okafor" },
    cancelRequestedAt: null,
    createdAt: "2026-12-22T10:00:00.000Z",
    startedAt: "2026-12-22T10:00:05.000Z",
    completedAt: "2026-12-22T10:01:10.000Z",
    ...over,
  };
}

const NOW = new Date("2026-12-22T10:02:05.000Z");

describe("runCommandLine", () => {
  const usageError = (error: unknown) =>
    error instanceof CliError && error.exitCode === EXIT.usage;

  it("takes the workload before -- and the command after it", () => {
    assert.deepEqual(
      runCommandLine(
        ["web", "node", "scripts/backfill.js"],
        ["workloads", "run", "web", "--", "node", "scripts/backfill.js"],
      ),
      { workload: "web", command: "node scripts/backfill.js" },
    );
  });

  it("leaves the workload to be resolved when only a command is typed", () => {
    assert.deepEqual(
      runCommandLine(
        ["echo", "hi"],
        ["workloads", "run", "--timeout", "2h", "--", "echo", "hi"],
      ),
      { workload: undefined, command: "echo hi" },
    );
  });

  it("sends a single word as it is, so a quoted shell line keeps its syntax", () => {
    const line = "node a.js && node b.js > /tmp/out";
    assert.equal(
      runCommandLine(["web", line], ["workloads", "run", "web", "--", line])
        .command,
      line,
    );
  });

  it("quotes several words, so the shell that runs them reads the same words", () => {
    assert.equal(
      runCommandLine(
        ["web", "psql", "-c", "select count(*) from orders", "--tuples-only"],
        [
          "workloads",
          "run",
          "web",
          "--",
          "psql",
          "-c",
          "select count(*) from orders",
          "--tuples-only",
        ],
      ).command,
      "psql -c 'select count(*) from orders' --tuples-only",
    );
  });

  it("takes a later -- as a word of the command", () => {
    assert.equal(
      runCommandLine(
        ["web", "npm", "run", "seed", "--", "--force"],
        [
          "workloads",
          "run",
          "web",
          "--",
          "npm",
          "run",
          "seed",
          "--",
          "--force",
        ],
      ).command,
      "npm run seed -- --force",
    );
  });

  it("refuses a line with no -- or nothing after it, showing the form", () => {
    for (const [operands, typed] of [
      [["web"], ["workloads", "run", "web"]],
      [["web"], ["workloads", "run", "web", "--"]],
      [
        ["web", "node", "a.js"],
        ["workloads", "run", "web", "node", "a.js"],
      ],
    ]) {
      assert.throws(
        () => runCommandLine(operands, typed),
        (error: unknown) =>
          usageError(error) && /after --/.test((error as Error).message),
        typed.join(" "),
      );
    }
  });

  it("refuses more than the workload before --", () => {
    assert.throws(
      () =>
        runCommandLine(
          ["web", "api", "ls"],
          ["workloads", "run", "web", "api", "--", "ls"],
        ),
      (error: unknown) =>
        usageError(error) && /web api/.test((error as Error).message),
    );
  });
});

describe("runOperands", () => {
  it("takes the workload's name, then the run's id", () => {
    assert.deepEqual(runOperands("web", RUN_ID), {
      workload: "web",
      run: RUN_ID,
      runAlone: false,
    });
  });

  it("takes two arguments in that order whatever their shape, so a workload named like an id can be given", () => {
    const named = "0193b7a2-0000-7000-8000-00000000abcd";
    assert.deepEqual(runOperands(named, RUN_ID), {
      workload: named,
      run: RUN_ID,
      runAlone: false,
    });
    // the id first is the workload's name, as typed: the API answers for a run it does not know
    assert.deepEqual(runOperands(RUN_ID, "web"), {
      workload: RUN_ID,
      run: "web",
      runAlone: false,
    });
  });

  it("takes a lone id as the run, in any case, leaving the workload to be resolved", () => {
    for (const id of [RUN_ID, RUN_ID.toUpperCase()]) {
      assert.deepEqual(runOperands(id, undefined), {
        workload: undefined,
        run: id,
        runAlone: true,
      });
    }
  });

  it("takes any other lone argument as the workload, leaving the run to be asked", () => {
    for (const name of ["web", "0193b7a2", `${RUN_ID}-copy`, "Order sync"]) {
      assert.deepEqual(runOperands(name, undefined), {
        workload: name,
        run: undefined,
        runAlone: false,
      });
    }
  });

  it("leaves both to be resolved when nothing is typed", () => {
    assert.deepEqual(runOperands(undefined, undefined), {
      workload: undefined,
      run: undefined,
      runAlone: false,
    });
  });
});

describe("refuseRunIdNamingWorkload", () => {
  it("lets a lone id through when the workload picked has another name", () => {
    refuseRunIdNamingWorkload(RUN_ID, "web");
  });

  it("refuses to guess when the workload picked is named that id, in any case, and asks for both", () => {
    assert.throws(
      () => refuseRunIdNamingWorkload(RUN_ID, RUN_ID.toUpperCase()),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === EXIT.usage &&
        /taken as neither. Give both/.test(error.message),
    );
  });
});

describe("shownCommand", () => {
  it("keeps a short command, on one line", () => {
    assert.equal(
      shownCommand("node a.js\n  && node b.js"),
      "node a.js && node b.js",
    );
  });

  it("cuts a long one to the shown length, marking the cut", () => {
    const shown = shownCommand(`node ${"x".repeat(200)}`);
    assert.equal(shown.length, RUN_COMMAND_SHOWN_LENGTH);
    assert.ok(shown.endsWith("…"));
  });
});

describe("durationText", () => {
  it("names the hours, minutes and seconds there are", () => {
    assert.equal(durationText(0), "0s");
    assert.equal(durationText(45), "45s");
    assert.equal(durationText(125), "2m 5s");
    assert.equal(durationText(3600), "1h");
    assert.equal(durationText(5400), "1h 30m");
    assert.equal(durationText(21_600), "6h");
    assert.equal(durationText(3661.4), "1h 1m 1s");
  });
});

describe("runDuration", () => {
  it("is from the start to the end, to now while it runs, and nothing before it starts", () => {
    assert.equal(runDuration(run(), NOW), "1m 5s");
    assert.equal(
      runDuration(run({ status: "running", completedAt: null }), NOW),
      "2m",
    );
    assert.equal(
      runDuration(
        run({ status: "queued", startedAt: null, completedAt: null }),
        NOW,
      ),
      null,
    );
  });
});

describe("runInProgress", () => {
  it("is so until the run succeeded, failed or was canceled", () => {
    for (const status of ["queued", "starting", "running"] as const) {
      assert.equal(runInProgress({ status }), true, status);
    }
    for (const status of ["succeeded", "failed", "canceled"] as const) {
      assert.equal(runInProgress({ status }), false, status);
    }
  });
});

describe("runRow", () => {
  it("shows the run's id, command, status, exit code, who started it, when, and for how long", () => {
    assert.deepEqual(runRow(run(), NOW), {
      id: RUN_ID,
      command: "node scripts/backfill.js",
      status: "succeeded",
      exitCode: 0,
      who: "Ada Okafor",
      started: "2026-12-22T10:00:05.000Z",
      duration: "1m 5s",
    });
  });

  it("leaves empty what a queued run started by a removed member lacks", () => {
    const row = runRow(
      run({
        status: "queued",
        exitCode: null,
        createdBy: null,
        startedAt: null,
        completedAt: null,
      }),
      NOW,
    );
    assert.equal(row.exitCode, null);
    assert.equal(row.who, undefined);
    assert.equal(row.started, null);
    assert.equal(row.duration, null);
  });
});

describe("runInfoRows", () => {
  it("shows the whole command, the image, the time limit and why it failed", () => {
    const command = `node ${"x".repeat(200)}`;
    const rows = new Map(
      runInfoRows(
        run({
          command,
          status: "failed",
          exitCode: null,
          errorMessage: "It passed its time limit of 3600 seconds.",
          reason: "backfill orders",
        }),
        NOW,
      ),
    );
    assert.equal(rows.get("Command"), command);
    assert.equal(rows.get("Image"), "build-42");
    assert.equal(rows.get("Time limit"), "1h");
    assert.equal(rows.get("Exit code"), null);
    assert.equal(
      rows.get("Error"),
      "It passed its time limit of 3600 seconds.",
    );
    assert.equal(rows.get("Reason"), "backfill orders");
    assert.equal(rows.get("Started by"), "Ada Okafor");
  });
});

describe("runGoesOnLines", () => {
  it("gives the commands that read the run's output and stop it, with the workload's name quoted", () => {
    assert.equal(
      runGoesOnLines("Order sync", RUN_ID),
      `Its output: singlegate workloads runs logs 'Order sync' ${RUN_ID} --follow\n` +
        `Stop it:    singlegate workloads runs cancel 'Order sync' ${RUN_ID}`,
    );
  });
});

describe("runOutcome", () => {
  it("exits 0 for a command that exited 0", () => {
    assert.deepEqual(runOutcome(run()), {
      line: `Run ${RUN_ID} succeeded.`,
      exitCode: 0,
    });
  });

  it("exits with the command's own exit code when it failed with one", () => {
    assert.deepEqual(
      runOutcome(
        run({ status: "failed", exitCode: 3, errorMessage: "exited 3" }),
      ),
      {
        line: `Run ${RUN_ID} failed: the command exited with code 3.`,
        exitCode: 3,
      },
    );
  });

  it("exits 1 with the API's reason when the run failed with no exit code (its time limit, no start)", () => {
    assert.deepEqual(
      runOutcome(
        run({
          status: "failed",
          exitCode: null,
          errorMessage: "It passed its time limit of 3600 seconds.",
        }),
      ),
      {
        line: `Run ${RUN_ID} failed: It passed its time limit of 3600 seconds.`,
        exitCode: EXIT.failure,
      },
    );
  });

  it("exits 1 for a canceled run", () => {
    assert.deepEqual(runOutcome(run({ status: "canceled", exitCode: null })), {
      line: `Run ${RUN_ID} was canceled.`,
      exitCode: EXIT.failure,
    });
  });

  it("refuses a run that has not ended", () => {
    assert.throws(() => runOutcome(run({ status: "running" })), CliError);
  });
});

describe("runCancelLine", () => {
  it("says a run not started yet is canceled, and a started one was asked to stop", () => {
    assert.equal(
      runCancelLine({ id: RUN_ID, status: "canceled" }, "web"),
      `Run ${RUN_ID} is canceled.`,
    );
    assert.match(
      runCancelLine({ id: RUN_ID, status: "running" }, "web"),
      new RegExp(`^Asked run ${RUN_ID} to stop.*runs info web ${RUN_ID}`),
    );
  });
});

describe("endedRun", () => {
  /** reads that answer the given runs in turn, with the waits between them */
  function reads(runs: WorkloadRun[]) {
    const waits: number[] = [];
    let count = 0;
    const result = endedRun(
      () => {
        const next = runs[Math.min(count, runs.length - 1)];
        count += 1;
        return Promise.resolve(next);
      },
      "web",
      (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    );
    return { result, waits, count: () => count };
  }

  it("returns a run that has ended at once", async () => {
    const r = reads([run()]);
    assert.equal((await r.result).status, "succeeded");
    assert.deepEqual(r.waits, []);
  });

  it("reads again until the run's result is recorded", async () => {
    const running = run({ status: "running", completedAt: null });
    const r = reads([running, running, run({ status: "failed", exitCode: 2 })]);
    assert.equal((await r.result).exitCode, 2);
    assert.deepEqual(r.waits, [RUN_END_POLL_MS, RUN_END_POLL_MS]);
  });

  it("gives up on a run that stays in progress, saying how to check it", async () => {
    const r = reads([run({ status: "running", completedAt: null })]);
    await assert.rejects(
      r.result,
      (error: unknown) =>
        error instanceof CliError &&
        error.message.includes(`still running`) &&
        error.message.includes(`singlegate workloads runs info web ${RUN_ID}`),
    );
    assert.equal(r.count(), RUN_END_POLL_ATTEMPTS);
  });
});
