import type { Command } from "commander";
import { API_TOKEN_PREFIX } from "../../constants/api";
import { expectStatus } from "../../api/client";
import { grantScope } from "../../api/apiTokens";
import { info, printJson } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { runCommand, type GlobalOptions } from "../../helpers/common.helpers";
import { TOKEN_ENV_VAR } from "../../constants/session";

/** an API token cannot read the account, so it describes itself: what it reaches and for whom */
async function whoamiWithApiToken(
  opts: GlobalOptions,
  { session, api }: CommandInputs["signedIn"],
): Promise<void> {
  const { organization, apiToken } = expectStatus(
    await api.GET("/v1/api-tokens/me"),
    200,
  );
  const grants = apiToken.grants.map((grant) => ({
    scope: grantScope(grant),
    permissions: grant.permissions,
  }));
  if (opts.json) {
    printJson({
      apiToken: apiToken.name,
      organization: organization.slug,
      actsFor: apiToken.createdBy?.email ?? null,
      expiresAt: apiToken.expiresAt,
      grants,
      environment: session.environment,
      apiUrl: session.apiUrl,
      tokenSource: session.source,
    });
    return;
  }
  info(
    `API token "${apiToken.name}" in ${organization.name} (${organization.slug})`,
  );
  if (apiToken.createdBy) {
    info(`Acts for: ${apiToken.createdBy.name} <${apiToken.createdBy.email}>`);
  }
  info(`Expires:  ${apiToken.expiresAt}`);
  for (const grant of grants) {
    info(`Grant:    ${grant.scope}: ${grant.permissions.join(", ")}`);
  }
  info(`API:      ${session.apiUrl} (${session.environment})`);
}

async function whoami(
  inputs: CommandInputs,
  opts: GlobalOptions,
): Promise<void> {
  const connection = inputs.signedIn;
  const { session, api } = connection;
  if (session.token.startsWith(API_TOKEN_PREFIX)) {
    await whoamiWithApiToken(opts, connection);
    return;
  }
  const me = expectStatus(await api.GET("/v1/me"), 200);
  if (opts.json) {
    printJson({
      email: me.email,
      name: me.name,
      environment: session.environment,
      apiUrl: session.apiUrl,
      tokenSource: session.source,
    });
    return;
  }
  info(`${me.name} <${me.email}>`);
  info(`API:   ${session.apiUrl} (${session.environment})`);
  info(
    `Token: ${session.source === "environment" ? TOKEN_ENV_VAR : "singlegate auth login"}`,
  );
}

/** adds `whoami` to `auth`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("whoami")
    .description(
      "Show the signed-in account, or the API token's organization and grants",
    )
    .action((_opts, cmd: Command) => runCommand(cmd, {}, whoami));
}
