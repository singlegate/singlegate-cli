import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type { Api } from "../api/client";
import { CliError, EXIT } from "../errors";
import { nameChoice, textChoice } from "./choice";
import { fixedChoices } from "./fixedChoices";
import { defineInput, type AnyInput, type Choice } from "./input";
import { resolveInputs, type InputSession } from "./resolveInputs";
import { scriptedPrompter } from "./scriptedInputs";

/** the resolvers of these specs never use the API */
const noApi = {} as Api;

/** a session over what was typed, with scripted answers when a person is there */
function sessionOf(
  given: Record<string, unknown>,
  options: {
    answers?: (string | string[] | boolean)[];
    positionals?: string[];
  } = {},
) {
  const { prompter, asked } = scriptedPrompter(options.answers);
  const session: InputSession = {
    api: noApi,
    given,
    positionals: new Set(options.positionals),
    interactive: options.answers !== undefined,
    prompter,
    values: new Map(),
    resolved: [],
  };
  return { session, asked };
}

/** the sources of what a session resolved, by input name, in order */
const sourcesOf = (session: InputSession) =>
  session.resolved.map((input) => `${input.spec.name}:${input.source}`);

/** whether a rejection is a usage error whose message is exactly this */
const usageError = (message: string) => (error: unknown) => {
  assert.ok(error instanceof CliError);
  assert.equal(error.exitCode, EXIT.usage);
  assert.equal(error.message, message);
  return true;
};

/** records the order resolvers ran in */
function orderedSpecs(organizations: string[], linked?: string) {
  const fetched: string[] = [];
  const ORG = defineInput({
    name: "org",
    noun: "organization",
    question: "Which organization?",
    needs: [],
    takeOnly: true,
    otherWays: "or run `singlegate projects link`",
    stored: () => linked,
    choices: () => {
      fetched.push("org");
      return Promise.resolve(organizations.map((slug) => textChoice(slug)));
    },
  });
  const PROJECT = defineInput({
    name: "project",
    noun: "project",
    question: "Which project?",
    needs: [ORG],
    choices: ({ values }) => {
      fetched.push(`project of ${values.org}`);
      return Promise.resolve([textChoice("shop"), textChoice("blog")]);
    },
  });
  const WORKLOAD = defineInput({
    name: "workload",
    noun: "workload",
    question: "Which workload?",
    needs: [ORG, PROJECT],
    lookUp: true,
    choices: ({ values }) => {
      fetched.push(`workload of ${values.org}/${values.project}`);
      return Promise.resolve([
        { value: "web", label: "Web", data: { id: "w1" } },
        { value: "api", label: "API", data: { id: "w2" } },
      ]);
    },
    notFound: (named, values) =>
      `Project ${values.project} has no workload ${named}.`,
  });
  return { fetched, ORG, PROJECT, WORKLOAD };
}

/** a workload picked by name, as the stamp's list returns it: a random slug, and a name unique in the stamp */
function namedWorkload(
  workloads: { slug: string; name: string }[] = [
    { slug: "k3x9a2m", name: "Web" },
    { slug: "p7q1r5t", name: "billing api" },
  ],
) {
  return defineInput({
    name: "workload",
    noun: "workload",
    question: "Which workload?",
    needs: [],
    byName: true,
    choices: () =>
      Promise.resolve(
        workloads.map((workload) =>
          nameChoice(workload.name, "service", workload),
        ),
      ),
    notFound: (named) => `There is no workload named "${named}" in staging.`,
  });
}

/** whether a rejection is a CLI error with this exit code and exactly this message */
const cliError = (exitCode: number, message: string) => (error: unknown) => {
  assert.ok(error instanceof CliError);
  assert.equal(error.message, message);
  assert.equal(error.exitCode, exitCode);
  return true;
};

describe("resolveInputs, for an input picked by name", () => {
  it("finds the resource a name means and hands the command its data", async () => {
    const { session } = sessionOf({ workload: "Web" });
    const { workload } = await resolveInputs(session, [namedWorkload()]);
    assert.deepEqual(workload, { slug: "k3x9a2m", name: "Web" });
    assert.equal(session.resolved[0].text, "Web");
  });

  it("matches a name whatever its case, and goes on with the name as it is stored", async () => {
    const { session } = sessionOf({ workload: "BILLING API" });
    const { workload } = await resolveInputs(session, [namedWorkload()]);
    assert.equal(workload.slug, "p7q1r5t");
    assert.equal(session.resolved[0].text, "billing api");
  });

  it("refuses a name nothing has, a slug included, and lists the names there are", async () => {
    for (const named of ["worker", "k3x9a2m"]) {
      await assert.rejects(
        resolveInputs(sessionOf({ workload: named }).session, [
          namedWorkload(),
        ]),
        cliError(
          EXIT.notFound,
          `There is no workload named "${named}" in staging. A workload is picked by its name, in any case, not by its slug: Web, billing api.`,
        ),
      );
    }
  });

  it("lists only the first names of many, and counts the rest", async () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      slug: `slug${index}`,
      name: `w${index}`,
    }));
    await assert.rejects(
      resolveInputs(sessionOf({ workload: "web" }).session, [
        namedWorkload(many),
      ]),
      (error: unknown) =>
        error instanceof CliError &&
        error.message.endsWith(
          ": w0, w1, w2, w3, w4, w5, w6, w7, w8, w9 and 2 more.",
        ),
    );
  });

  it("says so when there is nothing to name", async () => {
    await assert.rejects(
      resolveInputs(sessionOf({ workload: "web" }).session, [
        namedWorkload([]),
      ]),
      cliError(
        EXIT.notFound,
        'There is no workload named "web" in staging. A workload is picked by its name, in any case, not by its slug; there is none yet.',
      ),
    );
  });

  it("refuses a name two resources share rather than take the first", async () => {
    const twins = namedWorkload([
      { slug: "aaa1111", name: "web" },
      { slug: "bbb2222", name: "Web" },
    ]);
    await assert.rejects(
      resolveInputs(sessionOf({ workload: "web" }).session, [twins]),
      cliError(
        EXIT.usage,
        'More than one workload is named "web" (web (service); Web (service)), so the name picks none. Rename one first.',
      ),
    );
  });

  it("asks with the names, and names the choices when nobody can be asked", async () => {
    const { session, asked } = sessionOf({}, { answers: ["billing api"] });
    const { workload } = await resolveInputs(session, [namedWorkload()]);
    assert.equal(workload.slug, "p7q1r5t");
    assert.deepEqual(asked[0].choices, ["Web", "billing api"]);
    assert.deepEqual(sourcesOf(session), ["workload:asked"]);
    await assert.rejects(
      resolveInputs(sessionOf({}).session, [namedWorkload()]),
      usageError("Which workload? Pass --workload (Web, billing api)."),
    );
  });

  it("looks up each value of a repeatable flag, given or chosen", async () => {
    const TEAMS = defineInput({
      name: "teams",
      flag: "team",
      noun: "team",
      question: "Which teams?",
      needs: [],
      many: true,
      byName: true,
      choices: () =>
        Promise.resolve([
          { value: "Core", label: "Core", data: "c0r3abc" },
          { value: "Growth", label: "Growth", data: "gr0wth1" },
        ]),
    });
    const typed = sessionOf({ team: ["growth", "CORE"] });
    assert.deepEqual((await resolveInputs(typed.session, [TEAMS])).teams, [
      "gr0wth1",
      "c0r3abc",
    ]);
    assert.deepEqual(typed.session.resolved[0].text, ["Growth", "Core"]);

    const chosen = sessionOf({ team: [] }, { answers: [["Core"]] });
    assert.deepEqual((await resolveInputs(chosen.session, [TEAMS])).teams, [
      "c0r3abc",
    ]);
    await assert.rejects(
      resolveInputs(sessionOf({ team: ["c0r3abc"] }).session, [TEAMS]),
      cliError(
        EXIT.notFound,
        'There is no team named "c0r3abc". A team is picked by its name, in any case, not by its slug: Core, Growth.',
      ),
    );
  });
});

describe("resolveInputs, for an optional input and a stored value", () => {
  /** a flag that only narrows another input: never asked for */
  const TEAM = defineInput({
    name: "team",
    noun: "team",
    question: "Which team?",
    needs: [],
    optional: true,
    choices: (): Promise<Choice<string | undefined>[]> =>
      Promise.resolve([textChoice("core")]),
  });

  it("leaves an optional input out when it is not given: no question, no error, no printed word", async () => {
    const { session, asked } = sessionOf({}, { answers: [] });
    assert.deepEqual(await resolveInputs(session, [TEAM]), {
      team: undefined,
    });
    assert.deepEqual(asked, []);
    assert.deepEqual(session.resolved, []);
    const given = sessionOf({ team: "core" }).session;
    assert.deepEqual(await resolveInputs(given, [TEAM]), { team: "core" });
  });

  it("matches a stored value its own way, a typed one by name, and prints the name for both", async () => {
    const project = (stored?: string) =>
      defineInput({
        name: "project",
        noun: "project",
        question: "Which project?",
        needs: [],
        byName: true,
        stored: () => stored,
        choices: () =>
          Promise.resolve([nameChoice("Shop", "team Core", "s4h8p2q")]),
        matchesStored: (choice, slug) => choice.data === slug,
      });
    const linked = sessionOf({}).session;
    assert.deepEqual(await resolveInputs(linked, [project("s4h8p2q")]), {
      project: "s4h8p2q",
    });
    assert.equal(linked.resolved[0].text, "Shop");
    assert.deepEqual(sourcesOf(linked), ["project:stored"]);
    // a slug that is typed is not a name, though the same slug stored is found
    await assert.rejects(
      resolveInputs(sessionOf({ project: "s4h8p2q" }).session, [project()]),
      (error: unknown) =>
        error instanceof CliError && error.exitCode === EXIT.notFound,
    );
  });
});

describe("resolveInputs", () => {
  it("resolves what an input needs first, each once, and hands resolvers the earlier values", async () => {
    const { fetched, WORKLOAD, PROJECT } = orderedSpecs(["acme", "globex"]);
    const { session, asked } = sessionOf(
      {},
      { answers: ["globex", "shop", "api"] },
    );
    const values = await resolveInputs(session, [WORKLOAD, PROJECT]);
    assert.deepEqual(values, {
      org: "globex",
      project: "shop",
      workload: { id: "w2" },
    });
    assert.deepEqual(fetched, [
      "org",
      "project of globex",
      "workload of globex/shop",
    ]);
    assert.deepEqual(
      asked.map((question) => question.question),
      ["Which organization?", "Which project?", "Which workload?"],
    );
    assert.deepEqual(asked[2].choices, ["web", "api"]);
  });

  it("takes the command line first, then the stored value, then the only option, then asks", async () => {
    const given = orderedSpecs(["acme", "globex"], "acme");
    const typed = sessionOf({ org: "globex", project: "blog" });
    await resolveInputs(typed.session, [given.PROJECT]);
    assert.deepEqual(sourcesOf(typed.session), ["org:given", "project:given"]);
    assert.deepEqual(given.fetched, []);

    const stored = sessionOf({ project: "blog" });
    const linked = await resolveInputs(stored.session, [given.PROJECT]);
    assert.equal(linked.org, "acme");
    assert.deepEqual(sourcesOf(stored.session), [
      "org:stored",
      "project:given",
    ]);

    const single = orderedSpecs(["acme"]);
    const only = sessionOf({}, { answers: ["shop"] });
    const picked = await resolveInputs(only.session, [single.PROJECT]);
    assert.equal(picked.org, "acme");
    assert.deepEqual(sourcesOf(only.session), ["org:only", "project:asked"]);
    assert.deepEqual(
      only.asked.map((question) => question.question),
      ["Which project?"],
    );
  });

  it("never takes the only option of an input that does not allow it", async () => {
    const ONLY_DATABASE = defineInput({
      name: "database",
      noun: "database",
      question: "Which database?",
      needs: [],
      choices: fixedChoices(["orders"]),
    });
    const { session } = sessionOf({});
    await assert.rejects(
      resolveInputs(session, [ONLY_DATABASE]),
      usageError("Which database? Pass --database (orders)."),
    );
  });

  it("with nobody to ask, names the missing input, its flag, its choices and the other ways to give it", async () => {
    const { ORG, PROJECT } = orderedSpecs(["acme", "globex"]);
    await assert.rejects(
      resolveInputs(sessionOf({}).session, [PROJECT]),
      usageError(
        "Which organization? Pass --org (acme, globex), or run `singlegate projects link`.",
      ),
    );
    await assert.rejects(
      resolveInputs(
        sessionOf({ org: "acme" }, { positionals: ["project"] }).session,
        [ORG, PROJECT],
      ),
      usageError(
        "Which project? Give it as the <project> argument (shop, blog).",
      ),
    );
  });

  it("names a missing free-text input by its flag, in kebab case", async () => {
    const MOUNT_PATH = defineInput({
      name: "mountPath",
      noun: "mount path",
      question: "Where should it mount?",
      needs: [],
    });
    await assert.rejects(
      resolveInputs(sessionOf({}).session, [MOUNT_PATH]),
      usageError("Where should it mount? Pass --mount-path."),
    );
    const { session, asked } = sessionOf({}, { answers: ["/data"] });
    assert.deepEqual(await resolveInputs(session, [MOUNT_PATH]), {
      mountPath: "/data",
    });
    assert.equal(asked[0].kind, "text");
  });

  it("looks a given name up among the choices, and refuses one that is not there", async () => {
    const { WORKLOAD } = orderedSpecs(["acme"]);
    const found = await resolveInputs(
      sessionOf({ project: "shop", workload: "web" }).session,
      [WORKLOAD],
    );
    assert.deepEqual(found.workload, { id: "w1" });
    await assert.rejects(
      resolveInputs(sessionOf({ project: "shop", workload: "cron" }).session, [
        WORKLOAD,
      ]),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === EXIT.notFound &&
        error.message === "Project shop has no workload cron.",
    );
  });

  it("offers unavailable choices but never takes or accepts one", async () => {
    const STAMP = defineInput({
      name: "stamp",
      noun: "stamp",
      question: "Which stamp?",
      needs: [],
      takeOnly: true,
      choices: () =>
        Promise.resolve([
          textChoice("production.us", "production.us · Singlegate's cloud"),
          textChoice("production.eu", undefined, "not set up yet"),
        ]),
      none: () => "No stamp is ready.",
    });
    const only = sessionOf({});
    assert.deepEqual(await resolveInputs(only.session, [STAMP]), {
      stamp: "production.us",
    });
    assert.deepEqual(sourcesOf(only.session), ["stamp:only"]);

    const NO_STAMP = defineInput({
      ...STAMP,
      choices: () =>
        Promise.resolve([textChoice("production.eu", undefined, "not ready")]),
    });
    await assert.rejects(
      resolveInputs(sessionOf({}, { answers: [] }).session, [NO_STAMP]),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === EXIT.notFound &&
        error.message === "No stamp is ready.",
    );
  });

  it("takes a repeatable flag's values as given, asks for several, and never takes an only option", async () => {
    const TEAMS = defineInput({
      name: "teams",
      flag: "team",
      noun: "team",
      question: "Which teams?",
      needs: [],
      many: true,
      choices: fixedChoices(["core"]),
    });
    const typed = await resolveInputs(
      sessionOf({ team: ["core", "web"] }).session,
      [TEAMS],
    );
    assert.deepEqual(typed.teams, ["core", "web"]);

    const { session, asked } = sessionOf({ team: [] }, { answers: [["core"]] });
    assert.deepEqual((await resolveInputs(session, [TEAMS])).teams, ["core"]);
    assert.equal(asked[0].kind, "selectMany");

    await assert.rejects(
      resolveInputs(sessionOf({ team: [] }).session, [TEAMS]),
      usageError("Which teams? Pass --team (core)."),
    );
  });

  it("lets a requested input stand in for a needed one of the same name", async () => {
    const { ORG, PROJECT } = orderedSpecs(["acme", "globex"]);
    const OTHER_ORG = defineInput({
      name: "org",
      noun: "organization",
      question: "Link which organization?",
      needs: [],
      choices: fixedChoices(["initech", "hooli"]),
    });
    const { session, asked } = sessionOf({}, { answers: ["hooli", "shop"] });
    const specs: AnyInput[] = [PROJECT, OTHER_ORG];
    await resolveInputs(session, specs);
    assert.equal(session.values.get("org"), "hooli");
    assert.equal(asked[0].question, "Link which organization?");
    assert.ok(ORG);
  });

  it("does not resolve again what the run already resolved", async () => {
    const { fetched, PROJECT, WORKLOAD } = orderedSpecs(["acme"]);
    const { session } = sessionOf({}, { answers: ["shop", "web"] });
    await resolveInputs(session, [PROJECT]);
    await resolveInputs(session, [WORKLOAD]);
    assert.deepEqual(fetched, [
      "org",
      "project of acme",
      "workload of acme/shop",
    ]);
  });
});
