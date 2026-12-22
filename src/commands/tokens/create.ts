import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { defineInput } from "../../inputs/input";
import { CliError, EXIT } from "../../errors";
import { info, printJson } from "../../output/print";
import {
  optionalInt,
  runCommand,
  type CommandOptions,
} from "../../helpers/common.helpers";
import {
  GRANT_FORMAT,
  toCreateTokenBody,
  connectAsPerson,
} from "../../helpers/tokens.helpers";

/** a new token's name */
const TOKEN_NAME = defineInput({
  name: "name",
  noun: "token name",
  question: "What is the token for (its name, e.g. deploy bot)?",
  needs: [],
});

/** a new token's grants, each in GRANT_FORMAT */
const TOKEN_GRANTS = defineInput({
  name: "grants",
  flag: "grant",
  noun: "grant",
  question: `Where and what may the token do (${GRANT_FORMAT})?`,
  needs: [],
  many: true,
});

async function create(
  inputs: CommandInputs,
  opts: CommandOptions & { expiresInDays?: string },
): Promise<void> {
  // without the flag the API's own default applies; the API refuses more days than it allows
  const expiresInDays = optionalInt(opts.expiresInDays, "--expires-in-days");
  const { api } = connectAsPerson(inputs);
  const {
    org: orgSlug,
    name,
    grants,
  } = await inputs.resolve(ORG, TOKEN_NAME, TOKEN_GRANTS);
  const body = toCreateTokenBody({ name, expiresInDays, grants });
  const created = expectStatus(
    await api.POST("/v1/organizations/{orgSlug}/api-tokens", {
      params: { path: { orgSlug } },
      body,
    }),
    201,
  );
  if (opts.json) {
    printJson(created);
    return;
  }
  // the secret alone on stdout, so it can be piped into a secret store
  process.stdout.write(`${created.token}\n`);
  info(
    `Created "${created.apiToken.name}", expiring ${created.apiToken.expiresAt}. It is shown only once; store it now.`,
  );
}

/** adds `create` to `tokens`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("create")
    .description(
      "Create a token that acts for you, limited to its grants; prints the token once",
    )
    .option("--name <name>", "what the token is for, e.g. 'deploy bot'")
    .option(
      "--grant <grant>",
      `where and what the token may do, repeatable: ${GRANT_FORMAT}`,
      (value: string, previous: string[] = []) => [...previous, value],
    )
    .option(
      "--expires-in-days <days>",
      "days until it stops working (default: the API's, which also refuses more than it allows)",
    )
    .option("--org <slug>", "organization")
    .action((_opts, cmd: Command) => runCommand(cmd, {}, create));
}
