import type { ApiResponseBody } from "../api/types";

/** a provisioned resource as the API returns it: its status and its newest run */
type Resource = Pick<ApiResponseBody<"getDatabase", 200>, "status"> & {
  latestRun: Pick<
    NonNullable<ApiResponseBody<"getDatabase", 200>["latestRun"]>,
    "status" | "kind"
  > | null;
};

/** where a provisioned resource's failed latest run leaves it */
export type ResourceFailure =
  /** never set up (initial or pending), its setup run failed: it shows that failure, not "pending" */
  | "setting_up"
  /** being removed, and its removal failed */
  | "removing"
  /** active, and an update (a provision run) failed: it still runs as it was */
  | "updating";

/**
 * how a provisioned resource's newest run failing shows on it, as the console's status display shows it: a resource
 * still being set up shows its failed run instead of its stored "pending"; a resource being deleted, its failed
 * removal; an active one, its failed update. Null when the newest run did not fail, or its failure leaves nothing to
 * show (a failed removal of a resource no longer being deleted)
 */
export function resourceFailure(resource: Resource): ResourceFailure | null {
  const run = resource.latestRun;
  if (!run || run.status !== "failed") {
    return null;
  }
  if (resource.status === "deleting" && run.kind === "deprovision") {
    return "removing";
  }
  if (resource.status === "initial" || resource.status === "pending") {
    return "setting_up";
  }
  if (resource.status === "active" && run.kind === "provision") {
    return "updating";
  }
  return null;
}
