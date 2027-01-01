import type { Command } from "commander";

import { expectStatus } from "../../../api/client";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { defineInput } from "../../../inputs/input";
import { workloadName, workloadTarget } from "../../../inputs/targets";
import { info, printJson } from "../../../output/print";
import {
  runCommand,
  withStampOptions,
  apiBody,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
} from "../../../helpers/common.helpers";

/** a custom domain's hostname */
const HOSTNAME = defineInput({
  name: "hostname",
  noun: "hostname",
  question: "Which hostname (e.g. www.example.com)?",
  needs: [],
});

interface AddDomainOptions extends WriteOptions {
  primary?: boolean;
}

/** attaches a custom domain; 201 added it, 200 found it already this workload's */
async function addDomain(
  inputs: CommandInputs,
  opts: AddDomainOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  const { hostname } = await inputs.resolve(HOSTNAME);
  const body = apiBody<"addWorkloadDomain">({
    hostname,
    isPrimary: Boolean(opts.primary),
  });
  await withIdempotencyKey(opts, async (key) => {
    const result = await sendWrite(key, (request) =>
      api.POST(
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/domains",
        { params: { path: params }, body, ...request },
      ),
    );
    // 200: the hostname was already this workload's; anything else than 201 fails in expectStatus
    const added = result.response.status !== 200;
    const domain = expectStatus(result, added ? 201 : 200);
    if (opts.json) {
      printJson({ ...domain, added, idempotencyKey: key });
      return;
    }
    printWriteResult(
      domain,
      key,
      opts,
      added
        ? `Added ${domain.hostname} to ${name} (${domain.status}).`
        : `${domain.hostname} is already ${name}'s (${domain.status}); nothing changed.`,
    );
    // a site of the frontend's own domain for sites has no records: that domain's DNS serves it
    if (!domain.records.length) {
      return;
    }
    if (domain.status === "pending") {
      info(
        "This hostname is not this workload's yet: it was claimed elsewhere, or was just removed. Its records prove it is yours.",
      );
    }
    // the same list from the first response on: where the hostname points (which also proves it is yours), and the
    // record its certificate is issued and renewed through
    info("Its DNS records:");
    for (const record of domain.records) {
      const status = record.required ? record.status : "no longer needed";
      info(`  ${record.type} ${record.name} ${record.value} (${status})`);
      if (record.detail) {
        info(`    ${record.detail}`);
      }
    }
  });
}

/** adds `add` to `workloads domains`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("add [workload]")
        .description(
          "Attach a custom domain; safe to repeat for the same hostname",
        )
        .option("--hostname <hostname>", "e.g. www.example.com")
        .option("--primary", "make it the workload's primary domain"),
    ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, addDomain),
  );
}
