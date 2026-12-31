import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError } from "../errors";
import type { ApiResult } from "../api/client";
import { apiResult } from "../testing/apiResult";
import { WORKLOAD_DEFINITION_DEFAULTS } from "../constants/workloads";
import {
  parseDuration,
  parseBuildSize,
  followPipelineLog,
  LogStreamLostError,
  missingVariablesRows,
  deployBody,
  pickBuild,
  type WorkloadBuild,
  buildDeployNote,
  buildText,
  workloadMachineTier,
  parseTriggerSpec,
  workloadSourceChanges,
  workloadTypeDefaults,
  newWorkloadDefaults,
  workloadCreateBody,
  workloadUpdatedLine,
  workloadUpdateBody,
  connectedResourceNames,
} from "./workloads.helpers";

describe("parseDuration", () => {
  it("reads seconds, minutes, hours and combinations", () => {
    assert.equal(parseDuration("45", "--since"), 45);
    assert.equal(parseDuration("30s", "--since"), 30);
    assert.equal(parseDuration("10m", "--since"), 600);
    assert.equal(parseDuration("2h", "--since"), 7200);
    assert.equal(parseDuration("1h30m", "--since"), 5400);
  });

  it("rejects anything else", () => {
    for (const value of [
      "",
      "0",
      "0s",
      "10x",
      "m",
      "1.5h",
      "10m extra",
      "-5m",
    ]) {
      assert.throws(() => parseDuration(value, "--since"), CliError, value);
    }
  });
});

describe("parseBuildSize", () => {
  it("takes a build size", () => {
    assert.equal(parseBuildSize(" medium "), "medium");
  });

  it("refuses anything else, naming the sizes", () => {
    assert.throws(
      () => parseBuildSize("huge"),
      (error: unknown) =>
        error instanceof CliError && /small, medium, large/.test(error.message),
    );
  });
});

describe("followPipelineLog", () => {
  const ok = (body: unknown) => apiResult(200, body);
  const page = (content: string[], cursor: string | null, complete: boolean) =>
    ok({ entries: content.map((c) => ({ content: c })), cursor, complete });
  const fail = ({ response }: ApiResult) =>
    new Error(`refused ${response.status}`);

  function follow(
    responses: Array<ApiResult | Error>,
    stopWhenCaughtUp = false,
  ) {
    const asked: Array<string | undefined> = [];
    const written: string[] = [];
    const waits: number[] = [];
    const run = followPipelineLog(
      (after) => {
        asked.push(after);
        const next = responses.shift()!;
        return next instanceof Error
          ? Promise.reject(next)
          : Promise.resolve(next);
      },
      (content) => written.push(content),
      {
        fail,
        wait: (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
        stopWhenCaughtUp,
      },
    );
    return { run, asked, written, waits };
  }

  it("reads on from each cursor until the run completes, pausing after an empty page", async () => {
    const f = follow([
      page(["step 1\n"], "c1", false),
      page([], null, false),
      page(["done\n"], "c2", true),
    ]);
    await f.run;
    assert.deepEqual(f.asked, [undefined, "c1", "c1"]);
    assert.deepEqual(f.written, ["step 1\n", "done\n"]);
    assert.deepEqual(f.waits, [1_000]);
  });

  it("says whether the log is complete, and stops at the first empty read when only catching up", async () => {
    const whole = follow([page(["done\n"], "c1", true)], true);
    assert.equal(await whole.run, true);

    const soFar = follow(
      [
        page(["step 1\n"], "c1", false),
        page(["step 2\n"], "c2", false),
        page([], null, false),
        page(["never read\n"], "c3", true),
      ],
      true,
    );
    assert.equal(await soFar.run, false);
    assert.deepEqual(soFar.asked, [undefined, "c1", "c2"]);
    assert.deepEqual(soFar.written, ["step 1\n", "step 2\n"]);
    assert.deepEqual(soFar.waits, []);
  });

  it("retries a 5xx or a lost connection from the same cursor", async () => {
    const lost = Object.assign(new TypeError("fetch failed"), {
      cause: { code: "ECONNRESET" },
    });
    const f = follow([
      page(["a\n"], "c1", false),
      apiResult(502, {}),
      lost,
      page(["b\n"], "c2", true),
    ]);
    await f.run;
    assert.deepEqual(f.asked, [undefined, "c1", "c1", "c1"]);
    assert.deepEqual(f.written, ["a\n", "b\n"]);
  });

  it("gives up with LogStreamLostError after five failures in a row, and stops at once on a refusal", async () => {
    const lost = follow(Array.from({ length: 5 }, () => apiResult(503, {})));
    await assert.rejects(lost.run, LogStreamLostError);

    const refused = follow([apiResult(404, {})]);
    await assert.rejects(refused.run, /refused 404/);
  });
});

describe("missingVariablesRows", () => {
  it("adds no row when every variable has a value", () => {
    assert.deepEqual(missingVariablesRows([]), []);
  });

  it("names the secrets with no value", () => {
    const [[label, value]] = missingVariablesRows(["DB_TOKEN", "STRIPE_KEY"]);
    assert.equal(label, "Missing");
    assert.match(value, /^DB_TOKEN, STRIPE_KEY: secrets with no value;/);
  });
});

const build = (
  buildNumber: number,
  status: WorkloadBuild["status"],
  kind: "image" | "bundle" | "both" | "none" = "image",
  ref = "main",
) =>
  ({
    id: `build-${buildNumber}`,
    buildNumber,
    status,
    ref,
    image:
      kind === "image" || kind === "both"
        ? { id: `image-${buildNumber}` }
        : null,
    frontendBundle:
      kind === "bundle" || kind === "both"
        ? { id: `bundle-${buildNumber}` }
        : null,
  }) as unknown as WorkloadBuild;

describe("pickBuild", () => {
  const builds = [
    build(4, "succeeded", "image", "feature-x"),
    build(3, "failed", "none"),
    build(2, "succeeded"),
    build(1, "succeeded"),
  ];

  it("deploys the newest succeeded build of the workload's branch, or the one asked for by number", () => {
    assert.equal(pickBuild(builds, { branch: "main" }).buildNumber, 2);
    assert.equal(
      pickBuild(builds, { branch: "main", buildNumber: 4 }).buildNumber,
      4,
    );
  });

  it("refuses a build that is missing or has nothing to release", () => {
    assert.throws(
      () => pickBuild(builds, { branch: "main", buildNumber: 9 }),
      CliError,
    );
    assert.throws(
      () => pickBuild(builds, { branch: "main", buildNumber: 3 }),
      /failed and has nothing to deploy/,
    );
    assert.throws(
      () => pickBuild(builds, { branch: "release" }),
      /no succeeded build of release/,
    );
  });
});

describe("deployBody", () => {
  it("releases a server-mode frontend's files, not its image, since a frontend is refused an image", () => {
    assert.deepEqual(deployBody(build(5, "succeeded", "both"), false), {
      frontendBundleId: "bundle-5",
    });
  });

  it("releases a build's image, with its canary policy unless the canary is skipped", () => {
    assert.deepEqual(deployBody(build(2, "succeeded"), false), {
      workloadImageId: "image-2",
    });
    assert.deepEqual(deployBody(build(2, "succeeded"), true), {
      workloadImageId: "image-2",
      canaryPolicy: null,
    });
  });
});

/** a build with the given release outcome */
const buildWithRelease = (release: unknown) =>
  ({ buildNumber: 7, release }) as unknown as WorkloadBuild;

describe("buildText", () => {
  it("names the build by its number", () => {
    assert.equal(buildText(buildWithRelease(null)), "build #7");
  });
});

describe("buildDeployNote", () => {
  it("says nothing for a build that deploys by no rule, and that a deployed one was", () => {
    assert.equal(buildDeployNote(buildWithRelease(null)), "");
    assert.equal(
      buildDeployNote(buildWithRelease({ state: "deployed" })),
      "Deployed",
    );
  });

  it("says why a build was not deployed by itself", () => {
    assert.equal(
      buildDeployNote(
        buildWithRelease({
          state: "not_deployed",
          notDeployedReason: "protected",
        }),
      ),
      "Not deployed: this environment is protected",
    );
    assert.equal(
      buildDeployNote(
        buildWithRelease({
          state: "not_deployed",
          notDeployedReason: "auto_deploy_off",
        }),
      ),
      "Not deployed: automatic deploy is off",
    );
    assert.equal(
      buildDeployNote(
        buildWithRelease({
          state: "not_deployed",
          notDeployedReason: "superseded",
        }),
      ),
      "Not deployed: a newer build was released first",
    );
  });

  it("says a deploy is owed, and why its release task fails or waits", () => {
    const releaseTask = (state: string, error: string | null) => ({
      state: "pending",
      tasks: [{ task: "release_build", state, error }],
    });
    assert.equal(
      buildDeployNote(buildWithRelease({ state: "pending", tasks: [] })),
      "Waiting to deploy",
    );
    assert.equal(
      buildDeployNote(buildWithRelease(releaseTask("pending", null))),
      "Waiting to deploy",
    );
    assert.equal(
      buildDeployNote(
        buildWithRelease(releaseTask("failing", "the stamp's cloud is full")),
      ),
      "Deploy failed, retrying: the stamp's cloud is full",
    );
    assert.equal(
      buildDeployNote(
        buildWithRelease(releaseTask("blocked", "another release runs")),
      ),
      "Deploy waiting: another release runs",
    );
  });
});

describe("workloadMachineTier", () => {
  it("starts a workload that runs replicas on the defaults route's tier", () => {
    for (const workload of [
      { workloadType: "service" },
      { workloadType: "worker" },
      { workloadType: "cron" },
      { workloadType: "frontend", renderMode: "server" },
    ]) {
      assert.equal(workloadMachineTier(workload, "economy"), "economy");
    }
  });

  it("starts a static frontend on no machines", () => {
    assert.equal(
      workloadMachineTier(
        { workloadType: "frontend", renderMode: "static" },
        "economy",
      ),
      null,
    );
  });
});

describe("workloadSourceChanges", () => {
  it("changes nothing that was not given", () => {
    assert.deepEqual(workloadSourceChanges({}), {
      branch: undefined,
      autoDeploy: undefined,
      buildTriggers: undefined,
    });
  });

  it("sets the branch, automatic deploy and triggers given", () => {
    assert.deepEqual(
      workloadSourceChanges({
        branch: "release",
        autoDeploy: true,
        trigger: ["push", "tag:v*"],
      }),
      {
        branch: "release",
        autoDeploy: true,
        buildTriggers: [
          { event: "push", enabled: true },
          { event: "tag", tagPattern: "v*", enabled: true },
        ],
      },
    );
  });

  it("turns automatic deploy and the triggers off", () => {
    assert.deepEqual(
      workloadSourceChanges({
        autoDeploy: false,
        trigger: false,
      }),
      { branch: undefined, autoDeploy: false, buildTriggers: [] },
    );
  });
});

describe("parseTriggerSpec", () => {
  it("reads push and pull_request, enabled", () => {
    assert.deepEqual(parseTriggerSpec("pull_request"), {
      event: "pull_request",
      enabled: true,
    });
  });

  it("refuses a tag trigger without a pattern", () => {
    assert.throws(() => parseTriggerSpec("tag:"), CliError);
  });
});

describe("newWorkloadDefaults", () => {
  const open = { protected: false, suggestedBranch: "main" };

  it("fills in the platform's build settings and size, with medium builds", () => {
    const defaults = newWorkloadDefaults(open);
    assert.equal(defaults.buildSize, "medium");
    assert.equal(defaults.buildTimeoutMinutes, 60);
    assert.equal(defaults.buildConcurrencyLimit, 1);
    assert.deepEqual(defaults.size, {
      cpuRequest: 100,
      memoryRequest: 256,
      replicas: 1,
      machineTier: "economy",
    });
    assert.equal(defaults.branch, "main");
  });

  it("connects a frontend to nothing, and every other type to all of its stamp's resources", () => {
    const { definitionByWorkloadType } = newWorkloadDefaults(open);
    assert.equal(definitionByWorkloadType.frontend.connections, "none");
    for (const type of ["service", "worker", "cron"] as const) {
      assert.equal(definitionByWorkloadType[type].connections, "all", type);
    }
  });

  it("deploys by itself only where the environment is unprotected and suggests a branch", () => {
    assert.equal(
      newWorkloadDefaults(open).sourceByWorkloadType.service.autoDeploy,
      true,
    );
    for (const environment of [
      { protected: true, suggestedBranch: "main" },
      { protected: false, suggestedBranch: null },
    ]) {
      const { sourceByWorkloadType } = newWorkloadDefaults(environment);
      assert.equal(sourceByWorkloadType.service.autoDeploy, false);
      assert.equal(sourceByWorkloadType.frontend.autoDeploy, false);
    }
  });

  it("builds a frontend's pull requests too, and only pushes for the other types", () => {
    const { sourceByWorkloadType } = newWorkloadDefaults(open);
    assert.deepEqual(sourceByWorkloadType.frontend.buildTriggers, [
      { event: "push", enabled: true },
      { event: "pull_request", enabled: true },
    ]);
    assert.deepEqual(sourceByWorkloadType.worker.buildTriggers, [
      { event: "push", enabled: true },
    ]);
  });
});

describe("workloadTypeDefaults", () => {
  const defaults = newWorkloadDefaults({
    protected: false,
    suggestedBranch: "main",
  });
  const pushOnly = {
    autoDeploy: true,
    buildTriggers: [{ event: "push" as const, enabled: true }],
  };
  const withPullRequests = {
    autoDeploy: true,
    buildTriggers: [
      { event: "push" as const, enabled: true },
      { event: "pull_request" as const, enabled: true },
    ],
  };

  it("picks the stamp's branch and the definition and settings of the workload's type", () => {
    assert.deepEqual(workloadTypeDefaults(defaults, "service"), {
      definition: WORKLOAD_DEFINITION_DEFAULTS.service,
      source: { branch: "main", ...pushOnly },
    });
    assert.deepEqual(workloadTypeDefaults(defaults, "frontend"), {
      definition: WORKLOAD_DEFINITION_DEFAULTS.frontend,
      source: { branch: "main", ...withPullRequests },
    });
  });

  it("leaves the branch for --branch or --file where the stamp suggests none", () => {
    assert.equal(
      "branch" in
        workloadTypeDefaults({ ...defaults, branch: null }, "service").source,
      false,
    );
  });

  it("never returns the defaults' triggers by reference", () => {
    const { source } = workloadTypeDefaults(defaults, "service");
    assert.notEqual(
      source.buildTriggers,
      defaults.sourceByWorkloadType.service.buildTriggers,
    );
  });

  it("refuses a missing or unknown type, naming how to give it", () => {
    for (const workloadType of [undefined, "website"]) {
      assert.throws(
        () => workloadTypeDefaults(defaults, workloadType),
        (error: unknown) =>
          error instanceof CliError && /--type/.test(error.message),
      );
    }
  });
});

describe("workloadCreateBody", () => {
  const defaults = newWorkloadDefaults({
    protected: false,
    suggestedBranch: "main",
  });
  /** a worker's defaults in the stamp, as workloadTypeDefaults picks them */
  const typeDefaults = workloadTypeDefaults(defaults, "worker");
  /** what every body made from flags alone carries */
  const filledIn = {
    buildTimeoutMinutes: 60,
    buildConcurrencyLimit: 1,
    buildSize: "medium",
    ...WORKLOAD_DEFINITION_DEFAULTS.worker,
    cpuRequest: 100,
    memoryRequest: 256,
    replicas: 1,
    machineTier: "economy",
    canaryPolicy: null,
    branch: "main",
    autoDeploy: true,
    buildTriggers: [{ event: "push", enabled: true }],
  };

  it("fills in every default the API requires that the caller left out, connections and build size included", () => {
    const body = workloadCreateBody(
      defaults,
      undefined,
      { name: "api", workloadType: "worker", repoId: undefined },
      typeDefaults,
    );
    assert.deepEqual(body, {
      ...filledIn,
      name: "api",
      workloadType: "worker",
    });
    assert.equal(body.connections, "all");
    assert.equal(body.buildSize, "medium");
  });

  it("leaves out the defaults that are not a workload's settings, which the API would refuse", () => {
    const body = workloadCreateBody(
      defaults,
      undefined,
      { name: "api", workloadType: "worker" },
      typeDefaults,
    );
    for (const field of [
      "size",
      "sourceByWorkloadType",
      "definitionByWorkloadType",
    ]) {
      assert.equal(field in body, false, field);
    }
  });

  it("keeps a value the caller gives over the default", () => {
    assert.deepEqual(
      workloadCreateBody(
        defaults,
        undefined,
        {
          buildTimeoutMinutes: 90,
          replicas: 3,
          branch: "release",
          buildSize: "large",
          connections: "none",
        },
        typeDefaults,
      ),
      {
        ...filledIn,
        buildTimeoutMinutes: 90,
        replicas: 3,
        branch: "release",
        buildSize: "large",
        connections: "none",
      },
    );
  });

  it("puts a static frontend on no machines, and every other workload on the default tier", () => {
    const tier = (flags: Record<string, unknown>) =>
      workloadCreateBody(defaults, undefined, flags, typeDefaults).machineTier;
    assert.equal(
      tier({ workloadType: "frontend", renderMode: "static" }),
      null,
    );
    assert.equal(
      tier({ workloadType: "frontend", renderMode: "server" }),
      "economy",
    );
    assert.equal(tier({ workloadType: "service" }), "economy");
  });

  it("puts a frontend that gives no render mode on no machines, as its type's default is static", () => {
    const frontend = workloadTypeDefaults(defaults, "frontend");
    assert.equal(
      workloadCreateBody(
        defaults,
        undefined,
        { workloadType: "frontend" },
        frontend,
      ).machineTier,
      null,
    );
  });

  it("sends a static frontend no port, which the API refuses on one, and a server-rendered one the default port", () => {
    const frontend = workloadTypeDefaults(defaults, "frontend");
    const body = (flags: Record<string, unknown>) =>
      workloadCreateBody(defaults, undefined, flags, frontend);
    for (const flags of [
      { workloadType: "frontend" },
      { workloadType: "frontend", renderMode: "static" },
    ]) {
      const created = body(flags);
      assert.equal("port" in created, false);
      assert.equal(created.renderMode, "static");
      assert.equal(created.machineTier, null);
      assert.equal(created.connections, "none");
      assert.equal(created.healthCheckPath, null);
    }
    assert.equal(
      body({ workloadType: "frontend", renderMode: "server" }).port,
      WORKLOAD_DEFINITION_DEFAULTS.frontend.port,
    );
    // one the caller gives is sent as given, for the API to judge
    assert.equal(
      body({ workloadType: "frontend", renderMode: "static", port: 8080 }).port,
      8080,
    );
  });

  it("puts it on --machine-tier's machines when given", () => {
    assert.equal(
      workloadCreateBody(
        defaults,
        undefined,
        { workloadType: "service", machineTier: "standard" },
        typeDefaults,
      ).machineTier,
      "standard",
    );
  });
});

describe("workloadUpdateBody", () => {
  it("names the definition settings its flags change", () => {
    assert.deepEqual(workloadUpdateBody({ healthCheckPath: "/healthz" }, {}), {
      healthCheckPath: "/healthz",
    });
  });

  it("refuses an update that changes nothing, as a usage error", () => {
    assert.throws(
      () => workloadUpdateBody({}, {}),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === 2 &&
        /Nothing to change/.test(error.message),
    );
  });

  it("takes the root directory, Dockerfile path and pre-deploy command", () => {
    assert.deepEqual(
      workloadUpdateBody(
        {
          rootDirectory: "services/search",
          dockerfilePath: "docker/Dockerfile",
          preDeployCommand: "npm run migrate",
        },
        {},
      ),
      {
        rootDirectory: "services/search",
        dockerfilePath: "docker/Dockerfile",
        preDeployCommand: "npm run migrate",
      },
    );
  });

  it("sends null for --no-pre-deploy-command, which removes the stage", () => {
    assert.deepEqual(workloadUpdateBody({ preDeployCommand: false }, {}), {
      preDeployCommand: null,
    });
  });

  it("lays what --connections and --connect gave over the flags", () => {
    const connected = {
      connections: "specific",
      connectedResources: [{ resource: "database", databaseId: "db-1" }],
    };
    assert.deepEqual(workloadUpdateBody({}, connected), connected);
    assert.deepEqual(workloadUpdateBody({}, { connections: "none" }), {
      connections: "none",
    });
  });

  it("takes a build size", () => {
    assert.deepEqual(workloadUpdateBody({ buildSize: "large" }, {}), {
      buildSize: "large",
    });
  });

  it("takes the size and the machine tier", () => {
    assert.deepEqual(
      workloadUpdateBody(
        {
          replicas: "3",
          memory: "512",
          machineTier: "standard",
        },
        {},
      ),
      { replicas: 3, memoryRequest: 512, machineTier: "standard" },
    );
  });

  it("refuses a replica count that is not a whole number", () => {
    assert.throws(
      () => workloadUpdateBody({ replicas: "two" }, {}),
      (error: unknown) =>
        error instanceof CliError && /--replicas/.test(error.message),
    );
  });

  it("takes the branch, automatic deploy and triggers, and turns them off", () => {
    assert.deepEqual(
      workloadUpdateBody(
        {
          branch: "main",
          autoDeploy: true,
          trigger: ["push"],
        },
        {},
      ),
      {
        branch: "main",
        autoDeploy: true,
        buildTriggers: [{ event: "push", enabled: true }],
      },
    );
    assert.deepEqual(
      workloadUpdateBody({ autoDeploy: false, trigger: false }, {}),
      { autoDeploy: false, buildTriggers: [] },
    );
  });
});

describe("workloadUpdatedLine", () => {
  const workload = {
    name: "Web API",
    slug: "web",
    buildSize: "medium" as const,
    machineTier: "economy",
    connections: "all" as const,
    tasks: [] as { task: string }[],
  };

  it("says a health check applies to replicas now and a build size from the next build", () => {
    assert.equal(
      workloadUpdatedLine(workload, { healthCheckPath: "/healthz" }),
      "Updated web; its replicas pick up the change now.",
    );
    assert.equal(
      workloadUpdatedLine(workload, { buildSize: "medium" }),
      "Updated web; its builds get size medium from its next build.",
    );
    assert.equal(
      workloadUpdatedLine(workload, {
        healthCheckPath: "/healthz",
        buildSize: "medium",
      }),
      "Updated web; its replicas pick up the change now, and its builds get size medium from its next build.",
    );
  });

  it("says a build time limit applies from the next build, leaving the replicas as they are", () => {
    assert.equal(
      workloadUpdatedLine(workload, { buildTimeoutMinutes: 90 }),
      "Updated web; its builds take the new time limit from its next build.",
    );
  });

  it("says new paths are read by the next build and a pre-deploy command by the next deployment", () => {
    assert.equal(
      workloadUpdatedLine(workload, { dockerfilePath: "docker/Dockerfile" }),
      "Updated web; its next build reads the new paths.",
    );
    assert.equal(
      workloadUpdatedLine(workload, { preDeployCommand: "npm run migrate" }),
      "Updated web; its next deployment runs the new pre-deploy command.",
    );
    assert.equal(
      workloadUpdatedLine(workload, { preDeployCommand: null }),
      "Updated web; its next deployment runs no pre-deploy command.",
    );
    assert.equal(
      workloadUpdatedLine(workload, {
        healthCheckPath: "/healthz",
        rootDirectory: "web",
        preDeployCommand: "npm run migrate",
      }),
      "Updated web; its replicas pick up the change now, its next build reads the new paths, and its next deployment runs the new pre-deploy command.",
    );
  });

  it("says a size applies now, a new machine tier moves the replicas, and a source applies from the next push", () => {
    assert.equal(
      workloadUpdatedLine(workload, { replicas: 3 }),
      "Updated web; its replicas pick up the change now.",
    );
    assert.equal(
      workloadUpdatedLine(
        {
          ...workload,
          machineTier: "standard",
          tasks: [{ task: "place_workload_pods" }],
        },
        { machineTier: "standard" },
      ),
      "Updated web; its replicas are being moved onto standard machines.",
    );
    assert.equal(
      workloadUpdatedLine(workload, { branch: "main", autoDeploy: true }),
      "Updated web; it is released the new way from the next push or tag.",
    );
  });

  it("says how many builds run at once applies from the next build", () => {
    assert.equal(
      workloadUpdatedLine(workload, { buildConcurrencyLimit: 2 }),
      "Updated web; the new number of builds at once applies from its next build.",
    );
  });

  it("says new connections restart the replicas, or apply from the next start where none is owed", () => {
    assert.equal(
      workloadUpdatedLine(
        {
          ...workload,
          connections: "specific",
          tasks: [{ task: "restart_workload" }],
        },
        { connections: "specific", connectedResources: [] },
      ),
      "Updated web; it connects only to the databases and key-value stores it lists: its replicas are being restarted.",
    );
    assert.equal(
      workloadUpdatedLine(
        { ...workload, connections: "none" },
        { connections: "none" },
      ),
      "Updated web; it connects to none of its stamp's databases and key-value stores: from its next start.",
    );
  });

  it("says a rename changes nothing that runs, and not that replicas pick it up", () => {
    assert.equal(
      workloadUpdatedLine(workload, { name: "Web API" }),
      "Updated web; it is now named Web API.",
    );
  });
});

describe("connectedResourceNames", () => {
  it("names each database and store a specific workload connects to, as --connect takes them", () => {
    assert.deepEqual(
      connectedResourceNames(
        [
          { resource: "database", databaseId: "db-1" },
          { resource: "kv_store", kvStoreId: "kv-1" },
        ],
        [{ id: "db-1", name: "orders" }],
        [{ id: "kv-1", name: "sessions" }],
      ),
      ["database:orders", "kv:sessions"],
    );
  });
});
