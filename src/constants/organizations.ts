import type { EnvironmentDeployAccess } from "./apiValues";

/** what the CLI fills in for a new organization and sends, as the console does: its first team's name */
export const ORGANIZATION_DEFAULTS = {
  firstTeamName: "Main",
} as const;

/** how a new environment deploys unless a flag says otherwise: unprotected, by developers and admins */
export const ENVIRONMENT_DEFAULTS = {
  protected: false,
  deployAccess: "developers_and_admins" satisfies EnvironmentDeployAccess,
} as const;
