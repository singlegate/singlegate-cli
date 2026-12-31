import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { EXIT } from "../../errors";
import { runAgainstApi, type SentRequest } from "../../testing/runAgainstApi";
import { WORKLOAD_DEFINITION_DEFAULTS } from "../../constants/workloads";

/** the stamp the fake API's project `shop` runs in */
const STAMP_PATH =
  "/v1/organizations/acme/teams/t1/projects/p1/stamps/staging.us-east";

/** what names the fake API's project and stamp, and the repository a new workload is built from */
const TARGET = [
  "--org",
  "acme",
  "--project",
  "shop",
  "--stamp",
  "staging.us-east",
  "--repo",
  "123",
  "--git-installation",
  "0193b7a2-0000-7000-8000-0000000000a1",
];

/** the fake API's database `orders` and store `sessions` in the stamp */
const ORDERS_ID = "0193b7a2-0000-7000-8000-0000000000d1";
const SESSIONS_ID = "0193b7a2-0000-7000-8000-0000000000e1";

/** one page that ends a list */
const lastPage = (data: unknown[]) => ({
  data,
  meta: { hasMore: false, endCursor: null },
});

/**
 * an API with one project (shop, of team Core) and its stamp staging.us-east, whose environment is unprotected and
 * suggests `main`, holding one database and one store; a created workload is answered with the body it was sent
 */
function workloadsApi({ method, path, body }: SentRequest): {
  status: number;
  body: unknown;
} {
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
  if (route === "/v1/organizations/acme/teams/t1/projects/p1/stamps") {
    return {
      status: 200,
      body: {
        organization: [
          {
            slug: "staging.us-east",
            environment: { slug: "staging" },
            projectEnvironment: { protected: false, suggestedBranch: "main" },
          },
        ],
        platform: [],
      },
    };
  }
  if (route === `${STAMP_PATH}/databases`) {
    return {
      status: 200,
      body: lastPage([{ id: ORDERS_ID, name: "orders", slug: "orders" }]),
    };
  }
  if (route === `${STAMP_PATH}/kv-stores`) {
    return {
      status: 200,
      body: lastPage([{ id: SESSIONS_ID, name: "sessions", slug: "sessions" }]),
    };
  }
  if (method === "POST" && route === `${STAMP_PATH}/workloads`) {
    return {
      status: 201,
      body: {
        ...(body as object),
        slug: "w1",
        stamp: { slug: "staging.us-east" },
      },
    };
  }
  return { status: 404, body: { message: `The fake API has no ${path}` } };
}

/** what `workloads create` sent to create the workload */
const createBody = (requests: SentRequest[]) =>
  requests.find((request) => request.method === "POST")?.body as Record<
    string,
    unknown
  >;

describe("workloads create", () => {
  it("sends every default the API requires: medium builds, connections to all, and the environment's branch", async () => {
    const run = await runAgainstApi(
      ["workloads", "create", "--name", "api", "--type", "worker", ...TARGET],
      workloadsApi,
    );
    assert.equal(run.exitCode, 0, run.stderr);
    assert.deepEqual(createBody(run.requests), {
      ...WORKLOAD_DEFINITION_DEFAULTS.worker,
      name: "api",
      workloadType: "worker",
      repoId: "123",
      gitInstallationId: "0193b7a2-0000-7000-8000-0000000000a1",
      buildTimeoutMinutes: 60,
      buildConcurrencyLimit: 1,
      buildSize: "medium",
      cpuRequest: 100,
      memoryRequest: 256,
      replicas: 1,
      machineTier: "economy",
      canaryPolicy: null,
      branch: "main",
      autoDeploy: true,
      buildTriggers: [{ event: "push", enabled: true }],
      connections: "all",
    });
    assert.equal(
      run.requests.some((request) => request.path.endsWith("/databases")),
      false,
    );
  });

  it("connects a new frontend to nothing", async () => {
    const run = await runAgainstApi(
      [
        "workloads",
        "create",
        "--name",
        "site",
        "--type",
        "frontend",
        ...TARGET,
      ],
      workloadsApi,
    );
    assert.equal(run.exitCode, 0, run.stderr);
    assert.equal(createBody(run.requests).connections, "none");
    assert.equal(createBody(run.requests).machineTier, null);
  });

  it("sends --build-size and --connections as given", async () => {
    const run = await runAgainstApi(
      [
        "workloads",
        "create",
        "--name",
        "api",
        "--type",
        "service",
        "--build-size",
        "large",
        "--connections",
        "none",
        ...TARGET,
      ],
      workloadsApi,
    );
    assert.equal(run.exitCode, 0, run.stderr);
    assert.equal(createBody(run.requests).buildSize, "large");
    assert.equal(createBody(run.requests).connections, "none");
  });

  it("finds each --connect by name in the stamp, and connects to those alone", async () => {
    const run = await runAgainstApi(
      [
        "workloads",
        "create",
        "--name",
        "api",
        "--type",
        "service",
        "--connect",
        "database:orders",
        "--connect",
        "kv:Sessions",
        ...TARGET,
      ],
      workloadsApi,
    );
    assert.equal(run.exitCode, 0, run.stderr);
    const body = createBody(run.requests);
    assert.equal(body.connections, "specific");
    assert.deepEqual(body.connectedResources, [
      { resource: "database", databaseId: ORDERS_ID },
      { resource: "kv_store", kvStoreId: SESSIONS_ID },
    ]);
  });

  it("refuses a --connect name the stamp has no resource of, listing the names it has", async () => {
    const run = await runAgainstApi(
      [
        "workloads",
        "create",
        "--name",
        "api",
        "--type",
        "service",
        "--connect",
        "database:billing",
        ...TARGET,
      ],
      workloadsApi,
    );
    assert.equal(run.exitCode, EXIT.notFound);
    assert.match(
      run.stderr,
      /no database named billing in staging\.us-east \(its databases: orders\)/,
    );
    assert.equal(createBody(run.requests), undefined);
  });

  it("refuses --connect with --connections all or none, and a malformed --connect or mode", async () => {
    for (const [flags, message] of [
      [
        ["--connections", "all", "--connect", "database:orders"],
        /only with --connections specific, not all/,
      ],
      [
        ["--connections", "none", "--connect", "kv:sessions"],
        /only with --connections specific, not none/,
      ],
      [["--connect", "orders"], /give database:<name> or kv:<name>/],
      [
        ["--connections", "some"],
        /--connections must be one of all, none, specific/,
      ],
    ] as const) {
      const run = await runAgainstApi(
        [
          "workloads",
          "create",
          "--name",
          "api",
          "--type",
          "service",
          ...flags,
          ...TARGET,
        ],
        workloadsApi,
      );
      assert.equal(run.exitCode, EXIT.usage, flags.join(" "));
      assert.match(run.stderr, message);
      assert.equal(createBody(run.requests), undefined);
    }
  });

  it("refuses a build size the API does not offer", async () => {
    const run = await runAgainstApi(
      [
        "workloads",
        "create",
        "--name",
        "api",
        "--type",
        "service",
        "--build-size",
        "huge",
        ...TARGET,
      ],
      workloadsApi,
    );
    assert.equal(run.exitCode, EXIT.usage);
    assert.match(
      run.stderr,
      /--build-size must be one of small, medium, large/,
    );
  });
});
