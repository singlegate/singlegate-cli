import { expectStatus } from "../api/client";
import { CliError, EXIT } from "../errors";
import type { CommandInputs } from "../inputs/commandInputs";
import { workloadName, workloadTarget } from "../inputs/targets";
import {
  sendWrite,
  withIdempotencyKey,
  type WriteOptions,
  report,
} from "./common.helpers";

/** deployments searched for the current canary */
const DEPLOYMENTS_CONSIDERED = 20;

/** promotes the workload's canary to all traffic, or rolls it back */
export async function settleCanary(
  inputs: CommandInputs,
  action: "promote" | "rollback",
  opts: WriteOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  const canary = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/deployments",
      { params: { path: params, query: { limit: DEPLOYMENTS_CONSIDERED } } },
    ),
    200,
  ).data.find((deployment) => deployment.serving === "canary");
  if (!canary) {
    throw new CliError(
      `${name} has no canary release to ${action}.`,
      EXIT.notFound,
    );
  }
  const path =
    action === "promote"
      ? "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/deployments/{workloadDeploymentId}/promote"
      : "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/deployments/{workloadDeploymentId}/rollback";

  await withIdempotencyKey(opts, async (key) => {
    const settled = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(path, {
          params: { path: { ...params, workloadDeploymentId: canary.id } },
          ...request,
        }),
      ),
      200,
    );
    report(
      settled,
      key,
      opts,
      action === "promote"
        ? `Promoting canary ${canary.id} to all traffic (${settled.serving ?? settled.status}).`
        : `Rolled back canary ${canary.id}; traffic returns to the active release (${settled.serving ?? settled.status}).`,
    );
  });
}
