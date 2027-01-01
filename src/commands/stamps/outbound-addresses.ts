import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { stampTarget } from "../../inputs/targets";
import { info, printJson } from "../../output/print";
import { CliError, EXIT } from "../../errors";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import { outboundAddressLines } from "../../helpers/stamps.helpers";

/** the status the API answers while the cloud's addresses are not recorded yet */
const ADDRESSES_NOT_RECORDED_STATUS = 409;

/**
 * the public addresses the project's workloads in the stamp call other services from, to give a partner for its
 * allowlist: the cloud's IPv4 addresses and IPv6 ranges, which every workload on that cloud shares
 */
async function outboundAddresses(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await stampTarget(inputs);
  const result = await api.GET(
    "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/outbound-addresses",
    { params: { path: params } },
  );
  if (result.response.status === ADDRESSES_NOT_RECORDED_STATUS) {
    throw new CliError(
      `Singlegate has not recorded the outbound addresses of ${params.stampSlug}'s cloud yet: they are recorded when the cloud is set up, and an older cloud's by its next setup deployment. Try again later.`,
      EXIT.failure,
    );
  }
  const { outboundAddresses: addresses } = expectStatus(result, 200);
  if (opts.json) {
    printJson(addresses);
    return;
  }
  for (const line of outboundAddressLines(addresses)) {
    process.stdout.write(`${line}\n`);
  }
  info(
    "These addresses are shared by every workload on this cloud, not dedicated to the project: on Singlegate's cloud, other customers' workloads call from them too.",
  );
}

/** adds `outbound-addresses` to `stamps`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("outbound-addresses")
      .description(
        "Show the public addresses the project's workloads in the stamp call other services from, for a partner's allowlist",
      ),
  )
    .addHelpText(
      "after",
      "\nIPv4 addresses are single addresses; IPv6 is given as ranges. Both stay fixed while the cloud runs.\n" +
        "For example:\n" +
        "  singlegate stamps outbound-addresses --project shop --stamp production.us-east",
    )
    .action((_opts, cmd: Command) => runCommand(cmd, {}, outboundAddresses));
}
