import type { Command } from "commander";
import type { ApiResponseBody } from "../api/types";
import { ENVIRONMENT_DEPLOY_ACCESS } from "../constants/apiValues";
import { ENVIRONMENT_DEFAULTS } from "../constants/organizations";
import { withKeyOption, type WriteOptions } from "./common.helpers";

/** an organization's environment, as the API returns it */
export type Environment = ApiResponseBody<"listEnvironments", 200>[number];

/** who may deploy in an environment, in words */
const DEPLOY_ACCESS_LABELS: Record<Environment["deployAccess"], string> = {
  developers_and_admins: "developers and admins",
  admins: "admins",
};

/**
 * who may deploy in an environment now, in words: its deploy access while it is protected; developers and admins
 * while it is not, when the setting is kept and not read
 */
export function whoDeploys(environment: Environment): string {
  if (environment.protected) {
    return DEPLOY_ACCESS_LABELS[environment.deployAccess];
  }
  return DEPLOY_ACCESS_LABELS.developers_and_admins;
}

/** how an environment deploys and who may deploy there, in one clause */
export function describeDeploys(environment: Environment): string {
  const who = whoDeploys(environment);
  if (environment.protected) {
    return `protected: nothing deploys automatically, and ${who} deploy`;
  }
  return `not protected: a push can deploy automatically, and ${who} deploy`;
}

/** what `environments create` and `update` take */
export interface EnvironmentWriteOptions extends WriteOptions {
  protected?: boolean;
  deployAccess?: string;
  suggestedBranch?: string | false;
}

/** the help for --deploy-access */
const DEPLOY_ACCESS_HELP = `who may deploy in it while it is protected: ${ENVIRONMENT_DEPLOY_ACCESS.join(" or ")}`;

/** --protected/--no-protected, --deploy-access and --suggested-branch, shared by create and update */
export function withEnvironmentFields(
  command: Command,
  creating: boolean,
): Command {
  const protect = creating
    ? "protect it: nothing deploys automatically there; a person deploys each build"
    : "protect it: nothing deploys automatically there (turned off on every workload in it); a person deploys each build";
  const unprotect = creating
    ? "do not protect it: a workload may deploy automatically there (the default)"
    : "do not protect it: a workload may deploy automatically there (none is turned back on)";
  const deployAccess = creating
    ? `${DEPLOY_ACCESS_HELP} (default: ${ENVIRONMENT_DEFAULTS.deployAccess})`
    : DEPLOY_ACCESS_HELP;
  return withKeyOption(
    command
      .option("--org <slug>", "organization")
      .option("--protected", protect)
      .option("--no-protected", unprotect)
      .option("--deploy-access <who>", deployAccess)
      .option(
        "--suggested-branch <branch>",
        "the branch a new workload in its stamps starts from",
      )
      .option(
        "--no-suggested-branch",
        creating
          ? "no suggested branch (the default)"
          : "clear its suggested branch",
      ),
  );
}
