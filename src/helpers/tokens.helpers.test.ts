import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError } from "../errors";
import { toCreateTokenBody } from "./tokens.helpers";

const body = (...grants: string[]) =>
  toCreateTokenBody({ name: "deploy bot", expiresInDays: 30, grants });

const refusal = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof CliError);
    return error.message;
  }
  assert.fail("expected a refusal");
};

describe("toCreateTokenBody", () => {
  it("grants permissions across the organization when no scope is given", () => {
    assert.deepEqual(body("all:Read"), {
      name: "deploy bot",
      expiresInDays: 30,
      grants: [
        {
          teamSlug: undefined,
          projectSlug: undefined,
          permissions: ["all:Read"],
        },
      ],
    });
  });

  it("limits a grant to a team, an environment or a workload, trimming each part", () => {
    assert.equal(body(" c0re123 =all:Edit").grants[0].teamSlug, "c0re123");
    assert.deepEqual(
      body("c0re123/sh0p456/stg4567=workload:Deploy, database:Read").grants,
      [
        {
          teamSlug: "c0re123",
          projectSlug: "sh0p456",
          environmentSlug: "stg4567",
          permissions: ["workload:Deploy", "database:Read"],
        },
      ],
    );
    const [workloadGrant] = body(
      "c0re123/sh0p456/production.us-east/web7890=workload:Revalidate",
    ).grants;
    assert.equal(workloadGrant.stampSlug, "production.us-east");
    assert.equal(workloadGrant.workloadSlug, "web7890");
    assert.equal(workloadGrant.environmentSlug, undefined);
    assert.deepEqual(
      body(
        "c0re123/sh0p456/staging.us-east/web7890=workload:Read,workload:ManageDomains",
      ).grants[0].permissions,
      ["workload:Read", "workload:ManageDomains"],
    );
  });

  it("reaches every environment with *", () => {
    const [everyEnvironment] = body("c0re123/sh0p456/*=all:Read").grants;
    assert.equal(everyEnvironment.allEnvironments, true);
    assert.equal(everyEnvironment.environmentSlug, undefined);
  });

  it("keeps grants to different environments or workloads apart", () => {
    assert.equal(
      body(
        "c0re123/sh0p456/stg4567=all:Read",
        "c0re123/sh0p456/prd8901=all:Read",
        "c0re123/sh0p456/*=all:Read",
        "c0re123/sh0p456/production.us-east/web7890=all:Read",
        "c0re123/sh0p456/production.eu-west/web7890=all:Read",
      ).grants.length,
      5,
    );
  });

  it("merges --grant flags with the same scope, each permission once", () => {
    assert.deepEqual(
      body("all:Read,all:Read", "c0re123=all:Edit", "all:Delete").grants.map(
        (grant) => grant.permissions,
      ),
      [["all:Read", "all:Delete"], ["all:Edit"]],
    );
  });

  it("refuses what is not a permission, empty lists and unclear scopes", () => {
    for (const value of [
      "all",
      "all:Read:Twice",
      "c0re123/sh0p456=",
      "=all:Read",
      "c0re123/sh0p456=all:Read",
      "a/b/c/d/e=all:Read",
      "core//web=all:Read",
      "c0re123/sh0p456/*/web7890=all:Read",
    ]) {
      assert.throws(() => body(value), CliError, value);
    }
  });

  it("names the --grant with a permission that is not resource:action", () => {
    assert.match(
      refusal(() => body("all:Read", "c0re123=Edit")),
      /^"Edit" in --grant "c0re123=Edit" is not a permission/,
    );
  });

  it("leaves which permissions and slugs exist to the API", () => {
    assert.deepEqual(body("Not A Slug=billing:Read").grants, [
      {
        teamSlug: "Not A Slug",
        projectSlug: undefined,
        permissions: ["billing:Read"],
      },
    ]);
  });

  it("sends no expiry when none is given: the API sets its own", () => {
    assert.equal(
      toCreateTokenBody({ name: "bot", grants: ["all:Read"] }).expiresInDays,
      undefined,
    );
  });
});
