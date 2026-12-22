import { readdirSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { Command, CommanderError } from "commander";
import {
  PLATFORM_API_URLS,
  type PlatformEnvironment,
} from "./constants/environments";
import { CUSTOMER_ENVIRONMENT } from "./constants/session";
import { runEnvironment } from "./environment/runEnvironment";
import { NO_INPUT_FLAG } from "./constants/inputs";
import { CliError, EXIT } from "./errors";
import { packageVersion } from "./packageVersion";

/** what every command file exports: it adds its command to the parent it is given, and returns it */
interface CommandFile {
  register(parent: Command): Command;
}

/** the folder whose folders are the CLI's commands: beside this file, in src/ and in the built dist/ alike */
const COMMANDS_FOLDER = join(__dirname, "commands");

/** the extension of the files this run is made of: .ts from source, .js built */
const MODULE_EXTENSION = extname(__filename);

/** what a test of a command file ends with; the walk skips them */
const TEST_SUFFIX = `.test${MODULE_EXTENSION}`;

/** a folder's entries by name, in code-unit order, the same on every machine */
function sortedEntries(folder: string) {
  return readdirSync(folder, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : 1,
  );
}

/** whether a file in a command folder is a command file: a module of this run that is not a test */
function isCommandFile(name: string): boolean {
  return name.endsWith(MODULE_EXTENSION) && !name.endsWith(TEST_SUFFIX);
}

/** loads a command file; one without a register function is an error that names it */
function loadCommandFile(path: string): CommandFile {
  // require, not an import: the path is only known at runtime
  const loaded: unknown = require(path);
  if (typeof (loaded as Partial<CommandFile> | null)?.register !== "function") {
    throw new Error(
      `${path} is in a command folder but exports no register(parent) function. Helpers belong in helpers/<group>.helpers.ts.`,
    );
  }
  return loaded as CommandFile;
}

/**
 * registers one command folder: the file named like the folder adds the folder's own command to the parent, every
 * other command file adds a subcommand to it, and each subfolder is a nested group registered the same way. Files
 * then folders, each by name, so help lists a group's commands alphabetically, then its nested groups
 */
function registerFolder(folder: string, parent: Command): void {
  const entries = sortedEntries(folder);
  const files = entries
    .filter((entry) => entry.isFile() && isCommandFile(entry.name))
    .map((entry) => entry.name);
  const ownFile = `${basename(folder)}${MODULE_EXTENSION}`;
  if (!files.includes(ownFile)) {
    throw new Error(
      `The command folder ${folder} has no ${ownFile}, the file that defines the folder's own command.`,
    );
  }
  const command = loadCommandFile(join(folder, ownFile)).register(parent);
  for (const file of files) {
    if (file !== ownFile) {
      loadCommandFile(join(folder, file)).register(command);
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      registerFolder(join(folder, entry.name), command);
    }
  }
}

function buildProgram(environment: PlatformEnvironment): Command {
  const program = new Command()
    .name("singlegate")
    .description("Work with your Singlegate projects from the terminal")
    .version(`${packageVersion()} (${environment})`, "-v, --version")
    .option("--json", "print machine-readable JSON on stdout")
    .option(
      NO_INPUT_FLAG,
      "never ask a question: a value that is missing is an error that names it (always so without a terminal)",
    )
    .showHelpAfterError()
    .exitOverride();

  // the command tree is the folder tree: commands/ holds one folder per top-level command, and nothing else
  for (const entry of sortedEntries(COMMANDS_FOLDER)) {
    if (!entry.isDirectory()) {
      throw new Error(
        `${join(COMMANDS_FOLDER, entry.name)} is not a folder: each command is a folder of commands/.`,
      );
    }
    registerFolder(join(COMMANDS_FOLDER, entry.name), program);
  }
  return program;
}

/** runs the CLI against production's API, or, run from source, the environment SINGLEGATE_ENVIRONMENT names */
export async function main(): Promise<void> {
  try {
    const environment = runEnvironment();
    if (environment !== CUSTOMER_ENVIRONMENT) {
      process.stderr.write(
        `Using Singlegate's ${environment} API (${PLATFORM_API_URLS[environment]}), not production.\n`,
      );
    }
    await buildProgram(environment).parseAsync(process.argv);
  } catch (error) {
    if (error instanceof CommanderError) {
      // help and version exit with code 0; usage mistakes were already explained by commander
      process.exitCode = error.exitCode === 0 ? 0 : EXIT.usage;
      return;
    }
    if (error instanceof CliError) {
      process.stderr.write(`Error: ${error.message}\n`);
      process.exitCode = error.exitCode;
      return;
    }
    process.stderr.write(`Error: ${(error as Error).message}\n`);
    process.exitCode = EXIT.failure;
  }
}
