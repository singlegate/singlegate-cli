import { CLOUD_PROVIDERS, PLATFORM_REGION_CODES } from "../constants/apiValues";
import { expectStatus } from "../api/client";
import { listPrivateClouds, type PrivateCloud } from "../api/privateClouds";
import { nameChoice, textChoice } from "./choice";
import { ENVIRONMENT, ORG, teamChoices } from "./context";
import { fixedChoices } from "./fixedChoices";
import { defineInput, type Choice } from "./input";

/** one of the organization's regions, by slug */
export const REGION = defineInput({
  name: "region",
  noun: "region",
  question: "Which region?",
  needs: [ORG],
  choices: async ({ api, values }) =>
    expectStatus(
      await api.GET("/v1/organizations/{orgSlug}/regions", {
        params: { path: { orgSlug: values.org } },
      }),
      200,
    ).map((region) =>
      textChoice(
        region.slug,
        `${region.slug} · ${region.cloudProvider} · ${region.location}`,
      ),
    ),
  none: (values) =>
    `Organization ${values.org} has no region yet; add one with \`singlegate regions create\`.`,
});

/** a cloud provider a region can be on */
export const CLOUD_PROVIDER = defineInput({
  name: "cloud",
  noun: "cloud provider",
  question: "Which cloud provider?",
  needs: [],
  takeOnly: true,
  choices: fixedChoices(CLOUD_PROVIDERS),
});

/** the Singlegate region a new region runs in, by its code */
export const LOCATION = defineInput({
  name: "location",
  noun: "location",
  question: "Which Singlegate region does it run in?",
  needs: [],
  choices: fixedChoices(PLATFORM_REGION_CODES),
});

/**
 * one of the organization's environments a command changes or builds on, by slug: always named or chosen, never
 * assumed, even the only one
 */
export const ORG_ENVIRONMENT = defineInput({ ...ENVIRONMENT, takeOnly: false });

/** one of the organization's own stamps, by slug */
export const ORG_STAMP = defineInput({
  name: "stamp",
  noun: "stamp",
  question: "Which stamp?",
  needs: [ORG],
  choices: async ({ api, values }) =>
    expectStatus(
      await api.GET("/v1/organizations/{orgSlug}/stamps", {
        params: { path: { orgSlug: values.org } },
      }),
      200,
    ).map((stamp) =>
      textChoice(
        stamp.slug,
        `${stamp.slug} · ${stamp.clusters.map((cloud) => cloud.name).join(", ")}`,
      ),
    ),
  none: (values) =>
    `Organization ${values.org} has no stamp of its own yet; add one with \`singlegate stamps create\`.`,
});

/** one of the organization's private clouds, by name (unique in the organization), looked up for its id */
export const PRIVATE_CLOUD = defineInput({
  name: "privateCloud",
  noun: "private cloud",
  question: "Which private cloud?",
  needs: [ORG],
  byName: true,
  choices: async ({ api, values }): Promise<Choice<PrivateCloud>[]> =>
    (await listPrivateClouds(api, values.org)).map((cloud) =>
      nameChoice(cloud.name, `${cloud.cloudProvider} ${cloud.region}`, cloud),
    ),
  notFound: (named, values) =>
    `Organization ${values.org} has no private cloud named "${named}".`,
  none: (values) => `Organization ${values.org} has no private cloud yet.`,
});

/** one of the private clouds that serve a stamp, by name; resolves to its slug */
export const STAMP_PRIVATE_CLOUD = defineInput({
  name: "privateCloud",
  noun: "private cloud",
  question: "Which of the stamp's private clouds?",
  needs: [ORG, ORG_STAMP],
  byName: true,
  choices: async ({ api, values }) =>
    expectStatus(
      await api.GET("/v1/organizations/{orgSlug}/stamps/{stampSlug}", {
        params: { path: { orgSlug: values.org, stampSlug: values.stamp } },
      }),
      200,
    ).clusters.map((cloud) => ({
      value: cloud.name,
      label: cloud.name,
      data: cloud.slug,
    })),
  notFound: (named, values) =>
    `Stamp ${values.stamp} runs on no private cloud named "${named}".`,
});

/** the organization's teams a list is set to, by name: each --team, or chosen; resolves to their slugs */
export const TEAMS = defineInput({
  name: "teams",
  flag: "team",
  noun: "team",
  question: "Which teams?",
  needs: [ORG],
  many: true,
  byName: true,
  otherWays: "or --no-team for none",
  choices: ({ api, values }) => teamChoices(api, values.org),
  notFound: (named, values) =>
    `Organization ${values.org} has no team named "${named}".`,
});
