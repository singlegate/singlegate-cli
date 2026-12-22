import type { Command } from "commander";
import { buildWorkloadIdentitySetupSnippets } from "../../../constants/identitySetupSnippets";
import {
  runCommand,
  withWorkloadOptions,
} from "../../../helpers/common.helpers";
import {
  parseIdentityProvider,
  resolveSetupTarget,
  getIssuer,
  listIdentities,
  workloadIdentities,
  type IdentityOptions,
  withIdentityFlags,
} from "../../../helpers/workloads.identity.helpers";
import { WORKLOAD_IDENTITY_PROVIDERS } from "../../../constants/apiValues";
import { printJson } from "../../../output/print";
import { textChoice } from "../../../inputs/choice";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { ORG, PROJECT, PROJECT_STAMP, WORKLOAD } from "../../../inputs/context";
import { defineInput } from "../../../inputs/input";
import { workloadTarget } from "../../../inputs/targets";

/** what `workloads identity setup` prints the steps for: one of the workload's identities by name, or a provider */
const SETUP_TARGET = defineInput({
  name: "setupTarget",
  flag: "identityOrProvider",
  noun: "identity or provider",
  question: "Set up which identity, or which provider?",
  needs: [ORG, PROJECT, PROJECT_STAMP, WORKLOAD],
  choices: async ({ api, values }) => [
    ...(await workloadIdentities(api, values)).map((identity) =>
      textChoice(
        identity.name,
        `${identity.name} (identity, ${identity.provider})`,
      ),
    ),
    ...WORKLOAD_IDENTITY_PROVIDERS.map((provider) =>
      textChoice(provider, `${provider} (provider)`),
    ),
  ],
});

/**
 * the steps that make a cloud trust the workload: for an existing identity by its name, or for a provider with the
 * settings given as flags (placeholders stand in for the rest)
 */
async function setup(
  inputs: CommandInputs,
  opts: IdentityOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const { setupTarget: target } = await inputs.resolve(SETUP_TARGET);
  const issuer = await getIssuer(api, params);
  const identities = await listIdentities(api, params);
  const resolved = resolveSetupTarget(
    target,
    identities.map((identity) => identity.name),
    opts,
  );
  const existing =
    resolved.kind === "identity"
      ? identities.find((identity) => identity.name === resolved.name)
      : undefined;
  const snippets = existing
    ? buildWorkloadIdentitySetupSnippets({
        provider: existing.provider,
        issuer,
        config: existing.config,
        audience: existing.audience,
      })
    : buildWorkloadIdentitySetupSnippets({
        provider: parseIdentityProvider(target),
        issuer,
        config: {
          roleArn: opts.roleArn,
          workloadIdentityProvider: opts.gcpProvider,
          serviceAccountEmail: opts.serviceAccount?.trim() || null,
          clientId: opts.clientId,
        },
        audience: opts.audience,
      });
  if (opts.json) {
    printJson(snippets);
    return;
  }
  for (const snippet of snippets) {
    process.stdout.write(`# --- ${snippet.title} ---\n${snippet.code}\n\n`);
  }
}

/** adds `setup` to `workloads identity`, and returns it */
export function register(parent: Command): Command {
  return withWorkloadOptions(
    withIdentityFlags(
      parent
        .command("setup [identity-or-provider]")
        .description(
          "Print the steps that make your cloud trust the workload, for an identity or a provider",
        ),
    ),
  ).action((identityOrProvider: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { identityOrProvider }, setup),
  );
}
