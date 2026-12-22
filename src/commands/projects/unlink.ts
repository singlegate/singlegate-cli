import type { Command } from "commander";
import { findProjectLink, removeProjectLink } from "../../context/projectLink";
import { info } from "../../output/print";
import { runEnvironment } from "../../environment/runEnvironment";

function unlink(): void {
  const found = findProjectLink(runEnvironment());
  if (!found) {
    info(`This directory is not linked to a project on ${runEnvironment()}.`);
    return;
  }
  removeProjectLink(found.dir, runEnvironment());
  info(`Unlinked ${found.dir} on ${runEnvironment()}.`);
}

/** adds `unlink` to `projects`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("unlink")
    .description("Remove this directory's project link")
    .action(() => unlink());
}
