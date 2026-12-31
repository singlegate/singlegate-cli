import { CliError, EXIT } from "../errors";
import type { ApiResponseBody } from "../api/types";
import type { NewWorkloadEnvironment } from "./workloads.helpers";

/** the stamps a project may use, the organization's own and Singlegate's, as listProjectStamps returns them */
export type ProjectStampLists = ApiResponseBody<"listProjectStamps", 200>;

/**
 * what of the stamp's environment a new workload starts from: whether it is protected, and its suggested branch. It
 * comes with the project's own stamp list, which a token limited to the project reaches. A stamp the project may not
 * use, or one whose environment the organization lacks, is an error naming it
 */
export function stampProjectEnvironment(
  lists: ProjectStampLists,
  stampSlug: string,
): NewWorkloadEnvironment {
  const stamp = [...lists.organization, ...lists.platform].find(
    (candidate) => candidate.slug === stampSlug,
  );
  if (!stamp) {
    throw new CliError(
      `Stamp ${stampSlug} is not one the project may use; see \`singlegate stamps available\`.`,
      EXIT.notFound,
    );
  }
  if (stamp.projectEnvironment === null) {
    throw new CliError(
      `Your organization has no environment ${stamp.environment.slug}, which stamp ${stampSlug} needs.`,
      EXIT.failure,
    );
  }
  return stamp.projectEnvironment;
}

/** what copyProjectStamp's body names for each source workload: the branch its copy follows */
export type CopyBranches = Record<string, { branch: string }>;

/** a workload of the stamp being copied: the name --branch gives, and the slug the request is keyed by */
export interface SourceWorkload {
  slug: string;
  name: string;
}

/** `--branch <workload>=<branch>` arguments, by the source workload's name in lower case: names match in any case */
function parseBranchFlags(pairs: readonly string[]): Map<string, string> {
  const branches = new Map<string, string>();
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    const name = at > 0 ? pair.slice(0, at) : "";
    const branch = pair.slice(at + 1);
    if (!name || !branch) {
      throw new CliError(
        `"${pair}" is not <workload>=<branch>: the source workload's name and the branch its copy follows.`,
        EXIT.usage,
      );
    }
    branches.set(name.toLowerCase(), branch);
  }
  return branches;
}

/**
 * the branch each copied workload follows, by its slug: its --branch (given by the workload's name, unique in the
 * source stamp), else the target stamp's suggested branch (its getWorkloadDefaults branch). Nothing is filled in
 * beyond those: a workload with neither is refused, naming it, as is a --branch for a workload the source lacks
 */
export function copyBranches(
  sources: readonly SourceWorkload[],
  suggestedBranch: string | null,
  branchFlags: readonly string[],
): CopyBranches {
  const given = parseBranchFlags(branchFlags);
  const sourceNames = sources.map((source) => source.name);
  const known = new Set(sourceNames.map((name) => name.toLowerCase()));
  const unknown = [...given.keys()].filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new CliError(
      `--branch names ${unknown.join(", ")}, not a workload of the source stamp (its workloads, by name: ${sourceNames.join(", ") || "none"}).`,
      EXIT.usage,
    );
  }
  const branches: CopyBranches = {};
  const unset: string[] = [];
  for (const source of sources) {
    const branch = given.get(source.name.toLowerCase()) ?? suggestedBranch;
    if (branch === null) unset.push(source.name);
    else branches[source.slug] = { branch };
  }
  if (unset.length > 0) {
    throw new CliError(
      `The target stamp's environment suggests no branch, so name one for ${unset.join(", ")}: --branch <workload>=<branch>.`,
      EXIT.usage,
    );
  }
  return branches;
}

/** the public addresses a project's workloads in a stamp call other services from, as the API returns them */
export type OutboundAddresses = ApiResponseBody<
  "getProjectStampOutboundAddresses",
  200
>["outboundAddresses"];

/** each outbound address on its own line, IPv4 addresses first, then the IPv6 ranges, each marked with its family */
export function outboundAddressLines(addresses: OutboundAddresses): string[] {
  return [
    ...addresses.ipv4.map((address) => `IPv4  ${address}`),
    ...addresses.ipv6.map((range) => `IPv6  ${range}`),
  ];
}
