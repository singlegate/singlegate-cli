import type { Command } from "commander";
import { runEnvironment } from "../../environment/runEnvironment";
import { storeDefaultOrg } from "../../config/store";
import { info } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { defineInput } from "../../inputs/input";
import { runCommand } from "../../helpers/common.helpers";

/** the organization made the default: one the person belongs to, named or chosen now, never the current default */
const DEFAULT_ORG = defineInput({
  ...ORG,
  stored: undefined,
  takeOnly: false,
  lookUp: true,
  otherWays: undefined,
  notFound: (named) => `You are not a member of organization ${named}.`,
});

async function switchOrg(inputs: CommandInputs): Promise<void> {
  const { org: slug } = await inputs.resolve(DEFAULT_ORG);
  storeDefaultOrg(runEnvironment(), slug);
  info(`Default organization on ${runEnvironment()} is now ${slug}.`);
}

/** adds `switch` to `orgs`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("switch [org]")
    .description("Set the organization commands use by default")
    .action((org: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { org }, switchOrg),
    );
}
