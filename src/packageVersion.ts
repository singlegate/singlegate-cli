import { readFileSync } from "node:fs";
import { join } from "node:path";

/** the package's manifest: one folder above this file, run from source (src/) or built (dist/) alike */
const MANIFEST_PATH = join(__dirname, "..", "package.json");

/** the CLI's version, read from its package.json, which the release stamps before it publishes */
export function packageVersion(): string {
  const manifest: unknown = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const version = (manifest as { version?: unknown }).version;
  if (typeof version !== "string" || version === "") {
    throw new Error(`${MANIFEST_PATH} has no version.`);
  }
  return version;
}
