import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { Command } from "commander";
import { register as registerList } from "./list";
import { register as registerUpdate } from "./update";
import {
  workloadUpdateBody,
  type WorkloadUpdateFlags,
} from "../../helpers/workloads.helpers";

/** the body `singlegate workloads <argv>` would send, read from the parsed options instead of the network */
async function bodyFor(argv: string[]): Promise<Record<string, unknown>> {
  const program = new Command().exitOverride();
  const workloads = program.command("workloads");
  registerList(workloads);
  const update = registerUpdate(workloads);
  let body: Record<string, unknown> | undefined;
  update.action((_slug: string, _opts, cmd: Command) => {
    body = workloadUpdateBody(cmd.optsWithGlobals<WorkloadUpdateFlags>(), {});
  });
  await program.parseAsync(["workloads", ...argv], { from: "user" });
  assert.ok(body, `${argv[0]} ran workloads update`);
  return body;
}

describe("workloads update", () => {
  it("sends the flags given as the update body", async () => {
    assert.deepEqual(
      await bodyFor(["update", "web", "--build-size", "medium"]),
      {
        buildSize: "medium",
      },
    );
  });

  it("sends a new name", async () => {
    assert.deepEqual(await bodyFor(["update", "web", "--name", "Web API"]), {
      name: "Web API",
    });
  });

  it("has no second name: `workloads set` no longer reaches update", async () => {
    await assert.rejects(
      bodyFor(["set", "web"]), // workloads' default command, list, refuses the words
      /too many arguments for 'list'/,
    );
  });
});
