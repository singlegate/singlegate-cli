import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { newOrganizationBody } from "./orgs.helpers";

describe("newOrganizationBody", () => {
  it("names the first team Main when --team is not given", () => {
    assert.deepEqual(newOrganizationBody("Acme", {}), {
      name: "Acme",
      firstTeamName: "Main",
    });
  });

  it("uses the team name asked for", () => {
    assert.deepEqual(newOrganizationBody("Acme", { team: "Storefront" }), {
      name: "Acme",
      firstTeamName: "Storefront",
    });
  });
});
