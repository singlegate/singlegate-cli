import type { Command } from "commander";

import { DATABASE_ENGINES, DATABASE_SIZES } from "../../constants/apiValues";
import { DATABASE_SIZE_DESCRIPTIONS } from "../../constants/labels";
import { DATABASE_DEFAULTS } from "../../constants/databases";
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
import { withDatabaseDefaults } from "../../helpers/db.helpers";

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
  question: "Which major version (e.g. 18 for postgres)?",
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

/** a new database's application role, which owns the database inside it */
const DATABASE_USERNAME = defineInput({
  name: "username",
  noun: "username",
  question: "Which username should the application connect as?",
  needs: [],
});

interface CreateDatabaseOptions extends BodyOptions {
  name?: string;
  envPrefix?: string;
  engine?: string;
  engineVersion?: string;
  size?: string;
  dbName?: string;
  username?: string;
}

/**
 * creates a database in a stamp from its API body (--file), with --name, --env-prefix, --engine,
 * --engine-version and --size laid over it. What neither gives is DATABASE_DEFAULTS' (no prefix, 20 GB, standard
 * machines, a week of backups, deletion protection on), which the CLI sends as the console does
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
    { input: DATABASE_USERNAME, bodyField: "username" },
  ]);
  const { name, engine, engineVersion, size, dbName, username } =
    await inputs.resolve(
      DATABASE_NAME,
      DATABASE_ENGINE,
      DATABASE_ENGINE_VERSION,
      DATABASE_SIZE,
      DATABASE_DB_NAME,
      DATABASE_USERNAME,
    );
  const body = apiBody<"createDatabase">(
    withDatabaseDefaults(
      mergeBody(opts.file, {
        name,
        envPrefix: opts.envPrefix,
        engine,
        engineVersion,
        size,
        dbName,
        username,
      }),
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
            "its major version, one the engine supports (see --print-schema), e.g. 18",
          )
          .option(
            "--size <size>",
            `its size: ${DATABASE_SIZES.map((size) => `${size} (${DATABASE_SIZE_DESCRIPTIONS[size]})`).join(", ")}`,
          )
          .option(
            "--db-name <name>",
            "the name of the database inside it, which its connection URL ends with",
          )
          .option(
            "--username <name>",
            "the role the application connects as, which owns the database inside it",
          ),
      ),
    ),
  )
    .addHelpText(
      "after",
      `\nWhat neither --file nor a flag gives is sent as: no variable prefix, ${DATABASE_DEFAULTS.allocatedStorageGiB} GB of storage,\n` +
        `${DATABASE_DEFAULTS.machineTier} machines, ${DATABASE_DEFAULTS.backupRetentionDays} days of backups and deletion protection on; --file sets any of them.`,
    )
    .action((_opts, cmd: Command) => runCommand(cmd, {}, createDatabase));
}
