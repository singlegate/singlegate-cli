import { API_TOKEN_PREFIX } from "../constants/api";
import type { CommandInputs } from "../inputs/commandInputs";
import { CliError, EXIT } from "../errors";
import { TOKEN_ENV_VAR } from "../constants/session";
import { listAll } from "../api/listAll";
import { orgTarget } from "../inputs/targets";
import type { ApiRequestBody } from "../api/types";

/** tokens are managed by people: a token cannot list, create or revoke tokens */
export function connectAsPerson(inputs: CommandInputs) {
  const connection = inputs.signedIn;
  if (connection.session.token.startsWith(API_TOKEN_PREFIX)) {
    throw new CliError(
      `API tokens cannot manage tokens. Unset ${TOKEN_ENV_VAR} and run \`singlegate auth login\`.`,
      EXIT.forbidden,
    );
  }
  return connection;
}

/** the organization's tokens; revoked ones only when asked, so revoking never matches one */
export async function listTokens(
  inputs: CommandInputs,
  includeRevoked = false,
) {
  const { api } = connectAsPerson(inputs);
  const orgSlug = await orgTarget(inputs);
  return {
    orgSlug,
    api,
    tokens: await listAll(api, "/v1/organizations/{orgSlug}/api-tokens", {
      params: { path: { orgSlug }, query: { includeRevoked } },
    }),
  };
}

type CreateApiTokenBody = ApiRequestBody<"createApiToken">;
type GrantInput = CreateApiTokenBody["grants"][number];

/** the shape of a --grant value, for help and for refusals */
export const GRANT_FORMAT =
  "[team[/project/environment | /project/stamp/workload]=]permission[,permission…], e.g. all:Read, <team>/<project>/<environment>=workload:Deploy,workload:ViewLogs,database:Read, or <team>/<project>/production.us-east/<workload>=workload:Deploy for one workload, with the slugs from `singlegate projects`, `singlegate environments` and `singlegate stamps`; * as the environment reaches every environment of the project (ViewLogs reads runtime logs; Read and Edit leave it out)";

/** the environment segment of a --grant that reaches every environment of the project, present and future */
const ALL_ENVIRONMENTS = "*";

/**
 * one permission of a --grant, as resource:action. Which resources and actions exist is the API's to say: it refuses
 * one it does not know
 */
function parsePermission(value: string, grant: string): string {
  const [resource, action, extra] = value.split(":");
  if (extra !== undefined || !resource || !action) {
    throw new CliError(
      `"${value}" in --grant "${grant}" is not a permission. Use resource:action, e.g. workload:Deploy.`,
      EXIT.usage,
    );
  }
  return value;
}

/** a project grant's environments: every one (*), or the one it names; nothing for a team or organization grant */
function projectEnvironments(
  projectSlug: string | undefined,
  environment: string | undefined,
): Pick<GrantInput, "allEnvironments" | "environmentSlug"> {
  if (projectSlug === undefined) return {};
  if (environment === ALL_ENVIRONMENTS) return { allEnvironments: true };
  return { environmentSlug: environment };
}

/**
 * one --grant: where it applies (nothing for the whole organization; team; team/project/environment, or
 * team/project/* for all its environments; team/project/stamp/workload for one workload) and its permissions. A
 * project grant always names its environment, *, or a workload: none is assumed
 */
function parseGrant(value: string): GrantInput {
  const at = value.indexOf("=");
  const scope = at === -1 ? undefined : value.slice(0, at).trim();
  const permissionList = at === -1 ? value : value.slice(at + 1);

  // "=all:Read" names an empty scope; leave the scope out for the whole organization
  const path = scope === undefined ? [] : scope.split("/").map((s) => s.trim());
  const unclear = () =>
    new CliError(
      `--grant "${value}" has an unclear scope. Use ${GRANT_FORMAT}.`,
      EXIT.usage,
    );
  if (
    path.length > 4 ||
    path.length === 2 ||
    path.some((segment) => segment === "")
  ) {
    throw unclear();
  }
  const permissions = permissionList
    .split(",")
    .map((permission) => permission.trim())
    .filter(Boolean)
    .map((permission) => parsePermission(permission, value));
  if (permissions.length === 0) {
    throw new CliError(
      `--grant "${value}" names no permissions. Use ${GRANT_FORMAT}.`,
      EXIT.usage,
    );
  }

  const [teamSlug, projectSlug, environmentOrStamp, workloadSlug] = path;
  if (workloadSlug !== undefined) {
    if (environmentOrStamp === ALL_ENVIRONMENTS) throw unclear();
    return {
      teamSlug,
      projectSlug,
      stampSlug: environmentOrStamp,
      workloadSlug,
      permissions,
    };
  }
  return {
    teamSlug,
    projectSlug,
    ...projectEnvironments(projectSlug, environmentOrStamp),
    permissions,
  };
}

/**
 * the create request from the command's flags: --grant flags with the same scope become one grant. The API checks
 * the slugs and permissions, and its refusal names the grant by its place in the list
 */
export function toCreateTokenBody(flags: {
  name: string;
  expiresInDays?: number;
  grants: string[];
}): CreateApiTokenBody {
  const grants: GrantInput[] = [];
  for (const value of flags.grants) {
    const grant = parseGrant(value);
    const existing = grants.find(
      (candidate) =>
        candidate.teamSlug === grant.teamSlug &&
        candidate.projectSlug === grant.projectSlug &&
        candidate.allEnvironments === grant.allEnvironments &&
        candidate.environmentSlug === grant.environmentSlug &&
        candidate.stampSlug === grant.stampSlug &&
        candidate.workloadSlug === grant.workloadSlug,
    );
    if (existing) {
      existing.permissions = [
        ...new Set([...existing.permissions, ...grant.permissions]),
      ];
      continue;
    }
    grants.push({ ...grant, permissions: [...new Set(grant.permissions)] });
  }

  return { name: flags.name, expiresInDays: flags.expiresInDays, grants };
}
