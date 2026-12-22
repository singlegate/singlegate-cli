import { strict as assert } from "node:assert";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  findProjectLink,
  removeProjectLink,
  writeProjectLink,
} from "./projectLink";

describe("project links", () => {
  const root = mkdtempSync(join(tmpdir(), "platform-link-"));
  const linkFile = join(root, ".singlegate", "project.json");
  after(() => rmSync(root, { recursive: true, force: true }));

  it("finds the link from a nested directory, as git finds its repository", () => {
    writeProjectLink(root, "staging", { org: "acme", project: "api001" });
    const nested = join(root, "src", "deep");
    mkdirSync(nested, { recursive: true });
    assert.deepEqual(findProjectLink("staging", nested), {
      dir: root,
      link: { org: "acme", project: "api001" },
    });
  });

  it("keeps the stamp the directory acts on", () => {
    writeProjectLink(root, "staging", {
      org: "acme",
      project: "api001",
      stamp: "staging.us-east",
    });
    assert.equal(
      findProjectLink("staging", root)?.link.stamp,
      "staging.us-east",
    );
  });

  it("never gives one environment's link to another", () => {
    assert.equal(findProjectLink("production", root), undefined);
  });

  it("keeps each environment's link when another's is written", () => {
    writeProjectLink(root, "production", { org: "acme-prod", project: "p1" });
    assert.equal(findProjectLink("staging", root)?.link.org, "acme");
    assert.equal(findProjectLink("production", root)?.link.org, "acme-prod");
  });

  it("unlinks one environment, and removes the file with the last", () => {
    removeProjectLink(root, "production");
    assert.equal(findProjectLink("production", root), undefined);
    assert.equal(findProjectLink("staging", root)?.link.org, "acme");
    removeProjectLink(root, "staging");
    assert.equal(findProjectLink("staging", root), undefined);
    assert.throws(() => readFileSync(linkFile), /ENOENT/);
  });

  it("refuses an older CLI's link, which names no environment, naming the file", () => {
    mkdirSync(join(root, ".singlegate"), { recursive: true });
    writeFileSync(linkFile, JSON.stringify({ org: "acme", project: "api001" }));
    assert.throws(
      () => findProjectLink("staging", root),
      (error: Error) =>
        error.message.includes(linkFile) &&
        error.message.includes("singlegate projects link"),
    );
    rmSync(linkFile);
  });
});
