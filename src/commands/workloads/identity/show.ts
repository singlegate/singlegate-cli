import type { Command } from "commander";
import { info, printJson } from "../../../output/print";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { workloadTarget } from "../../../inputs/targets";
import {
  runCommand,
  withWorkloadOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";
import { getIssuer } from "../../../helpers/workloads.identity.helpers";

async function show(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const issuer = await getIssuer(api, await workloadTarget(inputs));
  if (opts.json) {
    printJson(issuer);
    return;
  }
  process.stdout.write(`issuer   ${issuer.issuerUrl}\n`);
  process.stdout.write(`subject  ${issuer.subject}\n`);
  if (!issuer.issuerIsBranded) {
    info(
      "This workload's identity still uses a temporary issuer address. When it moves to its permanent one, trusts set up now need the new issuer added.",
    );
  }
}

/** adds `show` to `workloads identity`, and returns it */
export function register(parent: Command): Command {
  return withWorkloadOptions(
    parent
      .command("show")
      .description("Show the issuer and subject a cloud's trust names"),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, show));
}
