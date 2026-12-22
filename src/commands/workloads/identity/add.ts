import type { Command } from "commander";
import { shellQuote } from "../../../inputs/shellQuote";
import { WORKLOAD_IDENTITY_PROVIDERS } from "../../../constants/apiValues";
import { expectStatus } from "../../../api/client";
import { info, printJson } from "../../../output/print";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { fixedChoices } from "../../../inputs/fixedChoices";
import { defineInput } from "../../../inputs/input";
import { workloadName, workloadTarget } from "../../../inputs/targets";
import {
  runCommand,
  withWorkloadOptions,
} from "../../../helpers/common.helpers";
import {
  parseIdentityProvider,
  toCreateIdentityBody,
  type IdentityOptions,
  withBuildFlags,
  withIdentityFlags,
} from "../../../helpers/workloads.identity.helpers";

/** the provider of a new identity */
const IDENTITY_PROVIDER = defineInput({
  name: "provider",
  noun: "provider",
  question: "Which provider should trust the workload?",
  needs: [],
  choices: fixedChoices(WORKLOAD_IDENTITY_PROVIDERS),
});

async function add(
  inputs: CommandInputs,
  opts: IdentityOptions,
): Promise<void> {
  const { provider } = await inputs.resolve(IDENTITY_PROVIDER);
  const body = toCreateIdentityBody(parseIdentityProvider(provider), opts);
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const created = expectStatus(
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/identities",
      { params: { path: params }, body },
    ),
    201,
  );
  if (opts.json) {
    printJson(created);
    return;
  }
  const name = await workloadName(inputs);
  info(
    `Added the ${created.name} identity to ${name}. Its token reaches the workload on the next deploy; run \`singlegate workloads identity setup ${created.name} --workload ${shellQuote(name)}\` for the steps that make your cloud trust it.`,
  );
}

/** adds `add` to `workloads identity`, and returns it */
export function register(parent: Command): Command {
  return withWorkloadOptions(
    withBuildFlags(
      withIdentityFlags(
        parent
          .command("add [provider]")
          .description("Add an identity: aws, gcp, azure or custom"),
      ),
    ),
  ).action((provider: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { provider }, add),
  );
}
