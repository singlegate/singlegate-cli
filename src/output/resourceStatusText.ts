import { resourceFailure } from "./resourceFailure";

/** a provisioned resource as the API returns it, with its newest run and that run's error */
type StatusedResource = Parameters<typeof resourceFailure>[0] & {
  latestRun: { errorMessage: string | null } | null;
};

/** how each failure reads (resourceFailure) */
const FAILURE_TEXT = {
  setting_up: "setup failed",
  removing: "removal failed",
  updating: "active, update failed",
} as const;

/**
 * a resource's status as the CLI prints it: its failed newest run when that is what the console shows (a resource
 * whose setup failed reads "setup failed", never "pending"), else its stored status. `withError` adds the run's error
 * and where to retry it, for an info view; a list keeps it short
 */
export function resourceStatusText(
  resource: StatusedResource,
  withError = false,
): string {
  const failure = resourceFailure(resource);
  if (!failure) {
    return resource.status;
  }
  const text = FAILURE_TEXT[failure];
  if (!withError) {
    return text;
  }
  const error = resource.latestRun?.errorMessage ?? "no error was recorded";
  return `${text}: ${error} (retry it in the console)`;
}
