import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { newOrganizationBody, type OrganizationDefaults } from "./orgs.helpers";

const environment = (slug: string, protectedEnvironment: boolean) => ({
  name: slug,
  slug,
  protected: protectedEnvironment,
  deployAccess: "developers_and_admins",
});

const defaults = {
  firstTeamName: "Main",
  environmentPresets: [
    {
      id: "staging-and-production",
      label: "Staging and production",
      isDefault: true,
      environments: [
        environment("staging", false),
        environment("production", true),
      ],
    },
    {
      id: "production-only",
      label: "Production only",
      isDefault: false,
      environments: [environment("production", false)],
    },
  ],
} as unknown as OrganizationDefaults;

describe("newOrganizationBody", () => {
  it("takes the first team's name, default preset from the platform's defaults", () => {
    const body = newOrganizationBody("Acme", defaults, {});
    assert.equal(body.firstTeamName, "Main");
    assert.deepEqual(
      body.environments.map((entry) => entry.slug),
      ["staging", "production"],
    );
  });

  it("uses the team name and preset asked for", () => {
    const body = newOrganizationBody("Acme", defaults, {
      team: "Storefront",
      preset: "production-only",
    });
    assert.deepEqual(
      body.environments.map((entry) => entry.slug),
      ["production"],
    );
    assert.equal(body.firstTeamName, "Storefront");
  });

  it("refuses an unknown preset, and a defaults answer with no default preset", () => {
    assert.throws(
      () => newOrganizationBody("Acme", defaults, { preset: "nope" }),
      /no environment preset nope/,
    );
    const noDefault = {
      ...defaults,
      environmentPresets: defaults.environmentPresets.map((preset) => ({
        ...preset,
        isDefault: false,
      })),
    };
    assert.throws(
      () => newOrganizationBody("Acme", noDefault, {}),
      /pass --preset/,
    );
  });
});
