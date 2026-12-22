import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  PLATFORM_ENVIRONMENTS,
  type PlatformEnvironment,
} from "../constants/environments";

/**
 * what `singlegate projects link` records in a directory for one environment: slugs only, never secrets. A person
 * gives a project by name; the link keeps its slug, which no rename changes and no other project shares
 */
export interface ProjectLink {
  org: string;
  project: string;
  /** the stamp commands here act on (e.g. staging.us-east); absent when none was named or chosen */
  stamp?: string;
}

/**
 * a link file: one link per environment, since slugs differ between environments. A directory linked on staging is
 * not linked on production until `singlegate projects link` runs there too
 */
type ProjectLinkFile = Partial<Record<PlatformEnvironment, ProjectLink>>;

/** the directory `singlegate projects link` writes in a linked directory */
const LINK_DIR = ".singlegate";
const LINK_FILE = "project.json";

const linkPath = (dir: string) => join(dir, LINK_DIR, LINK_FILE);

/** whether a value is a link: an organization and project slug, and a stamp slug when one is recorded */
function isProjectLink(value: unknown): value is ProjectLink {
  if (typeof value !== "object" || value === null) return false;
  const link = value as Record<string, unknown>;
  return (
    typeof link.org === "string" &&
    typeof link.project === "string" &&
    (link.stamp === undefined || typeof link.stamp === "string")
  );
}

/**
 * the link file at the path. One this CLI cannot read (malformed, or an older CLI's single link that names no
 * environment) is an error naming the file, never guessed from
 */
function readLinkFile(path: string): ProjectLinkFile {
  const unreadable = () =>
    new Error(
      `${path} is not a link this CLI can read (an older CLI's names no environment). ` +
        "Run `singlegate projects link` in its directory again.",
    );
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw unreadable();
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw unreadable();
  }
  const file: ProjectLinkFile = {};
  for (const [key, link] of Object.entries(raw)) {
    const environment = PLATFORM_ENVIRONMENTS.find((name) => name === key);
    if (!environment || !isProjectLink(link)) throw unreadable();
    file[environment] = link;
  }
  return file;
}

/**
 * the environment's link in the nearest linked directory at or above the start directory, as in git. The nearest
 * link file decides: when it has no link for the environment, nothing is linked there
 */
export function findProjectLink(
  environment: PlatformEnvironment,
  start: string = process.cwd(),
): { dir: string; link: ProjectLink } | undefined {
  let dir = resolve(start);
  for (;;) {
    const path = linkPath(dir);
    if (existsSync(path)) {
      const link = readLinkFile(path)[environment];
      return link ? { dir, link } : undefined;
    }
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/** links the directory on the environment; its links on the other environments stay */
export function writeProjectLink(
  dir: string,
  environment: PlatformEnvironment,
  link: ProjectLink,
): string {
  const path = linkPath(dir);
  const file = existsSync(path) ? readLinkFile(path) : {};
  mkdirSync(join(dir, LINK_DIR), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify({ ...file, [environment]: link }, null, 2)}\n`,
  );
  return path;
}

/** removes the directory's link on the environment, and the file once it links no environment */
export function removeProjectLink(
  dir: string,
  environment: PlatformEnvironment,
): void {
  const path = linkPath(dir);
  const { [environment]: _removed, ...others } = readLinkFile(path);
  if (Object.keys(others).length === 0) {
    rmSync(path, { force: true });
    return;
  }
  writeFileSync(path, `${JSON.stringify(others, null, 2)}\n`);
}
