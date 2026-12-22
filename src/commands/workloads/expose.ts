import type { Command } from "commander";
import { shellQuote } from "../../inputs/shellQuote";
import { WORKLOAD_EXPOSURES } from "../../constants/apiValues";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { fixedChoices } from "../../inputs/fixedChoices";
import { defineInput } from "../../inputs/input";
import { workloadName, workloadTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
  apiBody,
} from "../../helpers/common.helpers";

/** what `singlegate workloads expose` makes a service: public or internal */
const EXPOSURE = defineInput({
  name: "exposure",
  noun: "exposure",
  question:
    "Public (reachable from the internet) or internal (only the project's other workloads)?",
  needs: [],
  choices: fixedChoices(WORKLOAD_EXPOSURES),
});

/**
 * makes a service public or internal; with a running release, the API deploys it again to add or remove the public
 * route
 */
async function expose(
  inputs: CommandInputs,
  opts: WriteOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  const { exposure } = await inputs.resolve(EXPOSURE);
  const body = apiBody<"updateServiceExposure">({
    exposure,
  });

  await withIdempotencyKey(opts, async (key) => {
    const workload = expectStatus(
      await sendWrite(key, (request) =>
        api.PUT(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/exposure",
          { params: { path: params }, body, ...request },
        ),
      ),
      200,
    );
    printWriteResult(
      workload,
      key,
      opts,
      `${name} is ${body.exposure}; a running release is deployed again to apply it (\`singlegate workloads deployments ${shellQuote(name)}\`).`,
    );
  });
}

/** adds `expose` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("expose [workload] [exposure]")
        .description(
          "Make a service public (reachable from the internet) or internal (reachable only by the project's other workloads)",
        )
        .addHelpText(
          "after",
          "\nA running release is deployed again with the same image, which adds or removes the public route, so it\n" +
            "needs deploy access in the environment. An internal service takes no custom domains or canary policy:\n" +
            "remove them first.",
        ),
    ),
  ).action(
    (
      workload: string | undefined,
      exposure: string | undefined,
      _opts,
      cmd: Command,
    ) => runCommand(cmd, { workload, exposure }, expose),
  );
}
