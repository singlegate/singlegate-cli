import type { Command } from "commander";
import { grantScope } from "../../api/apiTokens";
import type { CommandInputs } from "../../inputs/commandInputs";
import { printList } from "../../output/print";
import { runCommand, type CommandOptions } from "../../helpers/common.helpers";
import { listTokens } from "../../helpers/tokens.helpers";

async function list(
  inputs: CommandInputs,
  opts: CommandOptions & { revoked?: boolean },
): Promise<void> {
  const { tokens } = await listTokens(inputs, Boolean(opts.revoked));
  printList(
    tokens,
    Boolean(opts.json),
    (token) => ({
      id: token.id,
      name: token.name,
      prefix: `${token.displayPrefix}…`,
      access: token.grants
        .map((grant) => `${grantScope(grant)}: ${grant.permissions.join(", ")}`)
        .join("; "),
      actsFor: token.createdBy?.email ?? "a former member",
      lastUsed: token.lastUsedAt ?? "never",
      expires: token.expiresAt,
      revoked: token.revokedAt ?? "",
    }),
    [
      ["id", "id"],
      ["name", "name"],
      ["prefix", "prefix"],
      ["access", "access"],
      ["actsFor", "acts for"],
      ["lastUsed", "last used"],
      ["expires", "expires"],
      ...(opts.revoked ? [["revoked", "revoked"] as [string, string]] : []),
    ],
  );
}

/** adds `list` to `tokens`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("list", { isDefault: true })
    .description(
      "List the organization's tokens: every token for owners and admins, otherwise your own",
    )
    .option("--org <slug>", "organization")
    .option(
      "--revoked",
      "also list revoked tokens, with when they were revoked",
    )
    .action((_opts, cmd: Command) => runCommand(cmd, {}, list));
}
