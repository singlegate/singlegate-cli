import type { ApiRequestBody, ApiResponseBody } from "../api/types";
import { CliError, EXIT } from "../errors";

/** what getOrganizationDefaults offers a new organization */
export type OrganizationDefaults = ApiResponseBody<
  "getOrganizationDefaults",
  200
>;

/** what createOrganization requires */
type NewOrganizationBody = ApiRequestBody<"createOrganization">;

/** the environment preset asked for, or the API's default one */
function chosenPreset(
  defaults: OrganizationDefaults,
  presetId: string | undefined,
): OrganizationDefaults["environmentPresets"][number] {
  const preset = defaults.environmentPresets.find((candidate) =>
    presetId === undefined ? candidate.isDefault : candidate.id === presetId,
  );
  if (preset) return preset;
  const ids = defaults.environmentPresets.map((candidate) => candidate.id);
  if (presetId === undefined) {
    throw new CliError(
      `The platform marks no environment preset as the default; pass --preset (${ids.join(", ")}).`,
      EXIT.failure,
    );
  }
  throw new CliError(
    `There is no environment preset ${presetId}; pick one of ${ids.join(", ")}.`,
    EXIT.usage,
  );
}

/**
 * the createOrganization body: the first team named --team, or as the API's default names it, the environments of
 * --preset, or of the API's default preset. Every default comes from getOrganizationDefaults; the CLI invents none
 */
export function newOrganizationBody(
  name: string,
  defaults: OrganizationDefaults,
  choice: { team?: string; preset?: string },
): NewOrganizationBody {
  const { environments } = chosenPreset(defaults, choice.preset);
  let firstTeamName = defaults.firstTeamName;
  if (choice.team !== undefined) {
    firstTeamName = choice.team;
  }
  return { name, firstTeamName, environments };
}
