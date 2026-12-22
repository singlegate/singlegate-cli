import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { findApiToken } from "../../api/findApiToken";
import { listAll } from "../../api/listAll";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { textChoice } from "../../inputs/choice";
import { defineInput } from "../../inputs/input";
import { info } from "../../output/print";
import { runCommand } from "../../helpers/common.helpers";
import { listTokens } from "../../helpers/tokens.helpers";

/** one of the organization's tokens that still work, by id, prefix or name */
const API_TOKEN = defineInput({
  name: "token",
  noun: "token",
  question: "Which token?",
  needs: [ORG],
  choices: async ({ api, values }) =>
    (
      await listAll(api, "/v1/organizations/{orgSlug}/api-tokens", {
        params: {
          path: { orgSlug: values.org },
          query: { includeRevoked: false },
        },
      })
    ).map((token) =>
      textChoice(token.id, `${token.name} (${token.displayPrefix}…)`),
    ),
  none: (values) => `Organization ${values.org} has no token to revoke.`,
});

async function revoke(inputs: CommandInputs): Promise<void> {
  const { api, orgSlug, tokens } = await listTokens(inputs);
  const { token: tokenRef } = await inputs.resolve(API_TOKEN);
  const token = findApiToken(tokens, tokenRef, orgSlug);
  if (
    !(await inputs.confirm(
      `Revoke "${token.name}" (${token.displayPrefix}…)? Anything using it stops working immediately.`,
    ))
  ) {
    info("Not revoked.");
    return;
  }
  expectStatus(
    await api.DELETE("/v1/organizations/{orgSlug}/api-tokens/{apiTokenId}", {
      params: { path: { orgSlug, apiTokenId: token.id } },
    }),
    204,
  );
  info(`Revoked "${token.name}".`);
}

/** adds `revoke` to `tokens`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("revoke [token]")
    .description("Revoke a token by its id, prefix or name")
    .option("--yes", "revoke without asking")
    .option("--org <slug>", "organization")
    .action((token: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { token }, revoke),
    );
}
