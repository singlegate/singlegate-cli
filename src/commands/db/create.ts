import type { Command } from "commander";

import { DATABASE_ENGINES, DATABASE_SIZES } from "../../constants/apiValues";
import { DATABASE_SIZE_DESCRIPTIONS } from "../../constants/labels";
import { expectStatus } from "../../api/client";
import { textChoice } from "../../inputs/choice";
import type { CommandInputs } from "../../inputs/commandInputs";
import { fixedChoices } from "../../inputs/fixedChoices";
import { defineInput } from "../../inputs/input";
import { newResourceStampTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  mergeBody,
  apiBody,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  printedSchema,
  type BodyOptions,
  withBodyOptions,
  provideFromFile,
} from "../../helpers/common.helpers";
import { withDefaultEnvPrefix } from "../../helpers/db.helpers";

/** a new database's name */
const DATABASE_NAME = defineInput({
  name: "name",
  noun: "database name",
  question: "What should the database be called?",
  needs: [],
});

/** a new database's engine */
const DATABASE_ENGINE = defineInput({
  name: "engine",
  noun: "database engine",
  question: "Which database engine?",
  needs: [],
  choices: fixedChoices(DATABASE_ENGINES),
});

/** a new database's major version; which versions an engine comes in is the API's to say, and to refuse */
const DATABASE_ENGINE_VERSION = defineInput({
  name: "engineVersion",
  noun: "engine version",
  question: "Which major version (e.g. 17 for postgres)?",
  needs: [],
});

/** a new database's size, with what each size is; the API refuses one its engine does not come in */
const DATABASE_SIZE = defineInput({
  name: "size",
  noun: "database size",
  question: "Which size?",
  needs: [],
  choices: () =>
    Promise.resolve(
      DATABASE_SIZES.map((size) =>
        textChoice(size, `${size} · ${DATABASE_SIZE_DESCRIPTIONS[size]}`),
      ),
    ),
});

/** the name of the database inside a new database server, which its connection URL ends with */
const DATABASE_DB_NAME = defineInput({
  name: "dbName",
  noun: "database name inside it",
  question:
    "What should the database inside it be called (letters, digits and _)?",
  needs: [],
});

/** a new database's master username */
const DATABASE_MASTER_USERNAME = defineInput({
  name: "masterUsername",
  noun: "master username",
  question: "Which master username?",
  needs: [],
});

interface CreateDatabaseOptions extends BodyOptions {
  name?: string;
  envPrefix?: string;
  engine?: string;
  engineVersion?: string;
  size?: string;
  dbName?: string;
  masterUsername?: string;
}

/**
 * creates a database in a stamp from its API body (--file), with --name, --env-prefix, --engine,
 * --engine-version and --size laid over it. Without a prefix, the API's default from getDatabaseDefaults is
 * used, as the console fills it in
 */
async function createDatabase(
  inputs: CommandInputs,
  opts: CreateDatabaseOptions,
): Promise<void> {
  if (await printedSchema(opts, "createDatabase")) return;
  const { api } = inputs;
  const project = await newResourceStampTarget(inputs);
  provideFromFile(inputs, { ...opts }, mergeBody(opts.file, {}), [
    { input: DATABASE_NAME, bodyField: "name" },
    { input: DATABASE_ENGINE, bodyField: "engine" },
    { input: DATABASE_ENGINE_VERSION, bodyField: "engineVersion" },
    { input: DATABASE_SIZE, bodyField: "size" },
    { input: DATABASE_DB_NAME, bodyField: "dbName" },
    { input: DATABASE_MASTER_USERNAME, bodyField: "masterUsername" },
  ]);
  const { name, engine, engineVersion, size, dbName, masterUsername } =
    await inputs.resolve(
      DATABASE_NAME,
      DATABASE_ENGINE,
      DATABASE_ENGINE_VERSION,
      DATABASE_SIZE,
      DATABASE_DB_NAME,
      DATABASE_MASTER_USERNAME,
    );
  const defaults = expectStatus(
    await api.GET("/v1/organizations/{orgSlug}/database-defaults", {
      params: { path: { orgSlug: project.orgSlug } },
    }),
    200,
  );
  const body = apiBody<"createDatabase">(
    withDefaultEnvPrefix(
      mergeBody(opts.file, {
        name,
        envPrefix: opts.envPrefix,
        engine,
        engineVersion,
        size,
        dbName,
        masterUsername,
      }),
      defaults,
    ),
  );
  await withIdempotencyKey(opts, async (key) => {
    const database = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases",
          { params: { path: project }, body, ...request },
        ),
      ),
      201,
    );
    printWriteResult(
      database,
      key,
      opts,
      `Creating database ${database.name} (${database.slug}); it is ready when its status is active.`,
    );
  });
}

/** adds `create` to `db`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withBodyOptions(
      withStampOptions(
        parent
          .command("create")
          .description(
            "Create a database from its API body (see --print-schema)",
          )
          .option("--name <name>", "its name")
          .option(
            "--env-prefix <prefix>",
            "the prefix of the variables workloads receive (OVEN for OVEN_DATABASE_URL); defaults to none, giving DATABASE_URL",
          )
          .option(
            "--engine <engine>",
            "the database engine, e.g. postgres (see --print-schema)",
          )
          .option(
            "--engine-version <major>",
            "its major version, one the engine supports (see --print-schema), e.g. 17",
          )
          .option(
            "--size <size>",
            `its size: ${DATABASE_SIZES.map((size) => `${size} (${DATABASE_SIZE_DESCRIPTIONS[size]})`).join(", ")}`,
          )
          .option(
            "--db-name <name>",
            "the name of the database inside it, which its connection URL ends with",
          )
          .option("--master-username <name>", "its master username"),
      ),
    ),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, createDatabase));
}
