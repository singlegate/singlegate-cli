import type { ApiResponseBody } from "./types";

type ApiTokenGrant = ApiResponseBody<
  "listApiTokens",
  200
>["data"][number]["grants"][number];

/**
 * where a grant applies: the organization, a team, a project (all its environments or one), or one workload, by its
 * path
 */
export function grantScope(grant: ApiTokenGrant): string {
  const projectPath = `${grant.team?.slug}/${grant.project?.slug}`;
  if (grant.workload) {
    return `workload ${projectPath}/${grant.workload.stamp.slug}/${grant.workload.slug}`;
  }
  if (grant.environment) {
    return `environment ${projectPath}/${grant.environment.slug}`;
  }
  if (grant.project) return `project ${projectPath} (all environments)`;
  if (grant.team) return `team ${grant.team.slug}`;
  return "organization";
}
