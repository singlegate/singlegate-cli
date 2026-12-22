import { CliError, EXIT } from "../errors";

/** what copyProjectStamp's body names for each source workload: the branch its copy follows */
export type CopyBranches = Record<string, { branch: string }>;

/** `--branch <workload>=<branch>` arguments, by the source workload's slug */
function parseBranchFlags(pairs: readonly string[]): Map<string, string> {
  const branches = new Map<string, string>();
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    const slug = at > 0 ? pair.slice(0, at) : "";
    const branch = pair.slice(at + 1);
    if (!slug || !branch) {
      throw new CliError(
        `"${pair}" is not <workload>=<branch>: the source workload's slug and the branch its copy follows.`,
        EXIT.usage,
      );
    }
    branches.set(slug, branch);
  }
  return branches;
}

/**
 * the branch each copied workload follows: its --branch, else the target stamp's suggested branch (its
 * getWorkloadDefaults branch). Nothing is filled in beyond those: a workload with neither is refused, naming it, as is
 * a --branch for a workload the source lacks
 */
export function copyBranches(
  sourceSlugs: readonly string[],
  suggestedBranch: string | null,
  branchFlags: readonly string[],
): CopyBranches {
  const given = parseBranchFlags(branchFlags);
  const unknown = [...given.keys()].filter(
    (slug) => !sourceSlugs.includes(slug),
  );
  if (unknown.length > 0) {
    throw new CliError(
      `--branch names ${unknown.join(", ")}, not a workload of the source stamp (its workloads: ${sourceSlugs.join(", ") || "none"}).`,
      EXIT.usage,
    );
  }
  const branches: CopyBranches = {};
  const unset: string[] = [];
  for (const slug of sourceSlugs) {
    const branch = given.get(slug) ?? suggestedBranch;
    if (branch === null) unset.push(slug);
    else branches[slug] = { branch };
  }
  if (unset.length > 0) {
    throw new CliError(
      `The target stamp's environment suggests no branch, so name one for ${unset.join(", ")}: --branch <workload>=<branch>.`,
      EXIT.usage,
    );
  }
  return branches;
}
