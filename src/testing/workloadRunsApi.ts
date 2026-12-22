import type { WorkloadRun } from "../helpers/workloads.runs.helpers";
import type { SentRequest } from "./runAgainstApi";

/** the id of the run the fake API holds */
export const RUN_ID = "0193b7a2-4c1e-7d3a-9f55-2b6c8e0a1d47";

/** the options that name the stamp the fake API's workload `web` (slug w1) is in */
export const WEB_STAMP = [
  "--org",
  "acme",
  "--project",
  "shop",
  "--stamp",
  "staging.us-east",
];

/** the path of the workload `web`'s runs in the fake API */
export const RUNS_PATH =
  "/v1/organizations/acme/teams/t1/projects/p1/stamps/staging.us-east/workloads/w1/runs";

/** the fake API's run, with the fields given laid over it */
export function workloadRun(over: Partial<WorkloadRun> = {}): WorkloadRun {
  return {
    id: RUN_ID,
    command: "node scripts/backfill.js",
    timeoutSeconds: 3600,
    reason: null,
    status: "queued",
    exitCode: null,
    errorMessage: null,
    image: { id: "0193b7a2-0000-7000-8000-000000000001", tag: "build-42" },
    deploymentId: "0193b7a2-0000-7000-8000-000000000002",
    createdBy: { id: "user-1", name: "Ada Okafor" },
    cancelRequestedAt: null,
    createdAt: "2026-12-22T10:00:00.000Z",
    startedAt: null,
    completedAt: null,
    ...over,
  };
}

/** one page that ends a list */
const lastPage = (data: unknown[]) => ({
  data,
  meta: { hasMore: false, endCursor: null },
});

/**
 * an API with one project (shop, of team Core), one workload in its stamp (web) and one run of it, for tests of the
 * run commands: a created run is queued, its log is one page that completes it, and reading it gives `ended`
 */
export function workloadRunsApi(ended: WorkloadRun) {
  return ({ method, path }: SentRequest): { status: number; body: unknown } => {
    const [route] = path.split("?");
    if (route === "/v1/organizations/acme/teams") {
      return { status: 200, body: lastPage([]) };
    }
    if (route === "/v1/organizations/acme/projects") {
      return {
        status: 200,
        body: lastPage([
          { slug: "p1", name: "shop", team: { slug: "t1", name: "Core" } },
        ]),
      };
    }
    if (route.endsWith("/stamps/staging.us-east/workloads")) {
      return {
        status: 200,
        body: lastPage([{ slug: "w1", name: "web", workloadType: "service" }]),
      };
    }
    if (route.endsWith("/workload-defaults")) {
      return { status: 200, body: { runTimeoutSeconds: 3600 } };
    }
    if (method === "POST" && route === RUNS_PATH) {
      return { status: 201, body: workloadRun() };
    }
    if (route === `${RUNS_PATH}/${RUN_ID}/log`) {
      return {
        status: 200,
        body: {
          entries: [{ content: "backfilled 12 orders\n" }],
          cursor: "c1",
          complete: true,
        },
      };
    }
    if (route === `${RUNS_PATH}/${RUN_ID}`) {
      return { status: 200, body: ended };
    }
    return { status: 404, body: { message: `The fake API has no ${path}` } };
  };
}
