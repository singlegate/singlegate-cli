import type { ApiRequestBody } from "../api/types";
import { ORGANIZATION_DEFAULTS } from "../constants/organizations";

/** what createOrganization requires */
type NewOrganizationBody = ApiRequestBody<"createOrganization">;

/**
 * the createOrganization body: the first team named --team, or ORGANIZATION_DEFAULTS.firstTeamName, which the CLI
 * sends as the console does. The API requires the name and fills none in; it makes the environments every
 * organization starts with itself
 */
export function newOrganizationBody(
  name: string,
  choice: { team?: string },
): NewOrganizationBody {
  let firstTeamName: string = ORGANIZATION_DEFAULTS.firstTeamName;
  if (choice.team !== undefined) {
    firstTeamName = choice.team;
  }
  return { name, firstTeamName };
}
