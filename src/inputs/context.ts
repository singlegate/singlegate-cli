import { expectStatus, type Api } from "../api/client";
import { listAll } from "../api/listAll";
import { readDefaultOrg } from "../config/store";
import { OWN_CLOUD_NAME, PLATFORM_CLOUD_NAME } from "../constants/inputs";
import { findProjectLink } from "../context/projectLink";
import { runEnvironment } from "../environment/runEnvironment";
import { textChoice } from "./choice";
import { defineInput, type Choice } from "./input";
import { projectParams, type ProjectRef } from "./projectParams";

/** the organization: --org, then the linked directory's, then the default, then the only one */
export const ORG = defineInput({
  name: "org",
  noun: "organization",
  question: "Which organization?",
  needs: [],
  takeOnly: true,
  otherWays:
    "run `singlegate orgs switch <slug>`, or `singlegate projects link` in a project directory",
  stored: () =>
    findProjectLink(runEnvironment())?.link.org ??
    readDefaultOrg(runEnvironment()),
  choices: async ({ api }) =>
    expectStatus(await api.GET("/v1/me"), 200).organizations.map((org) =>
      textChoice(org.slug, `${org.name} (${org.slug})`),
    ),
});

/** one of the organization's teams, for what is created under a team */
export const TEAM = defineInput({
  name: "team",
  noun: "team",
  question: "Which team?",
  needs: [ORG],
  choices: async ({ api, values }) =>
    (
      await listAll(api, "/v1/organizations/{orgSlug}/teams", {
        params: { path: { orgSlug: values.org } },
      })
    ).map((team) => textChoice(team.slug, `${team.name} (${team.slug})`)),
});

/**
 * the project, with its team looked up: --project, then the linked directory's. One of the organization's projects
 * is never assumed, even its only one
 */
export const PROJECT = defineInput({
  name: "project",
  noun: "project",
  question: "Which project?",
  needs: [ORG],
  lookUp: true,
  otherWays: "or run `singlegate projects link` in the project's directory",
  stored: () => findProjectLink(runEnvironment())?.link.project,
  choices: async ({ api, values }): Promise<Choice<ProjectRef>[]> =>
    (
      await listAll(api, "/v1/organizations/{orgSlug}/projects", {
        params: { path: { orgSlug: values.org } },
      })
    ).map((project) => ({
      value: project.slug,
      label: `${project.name} (${project.slug}, team ${project.team.name})`,
      data: { slug: project.slug, teamSlug: project.team.slug },
    })),
  notFound: (named, values) =>
    `Project ${named} was not found in organization ${values.org}.`,
  none: (values) => `Organization ${values.org} has no project yet.`,
});

/** the stamp the linked directory records, when it links this project */
function linkedStamp(project: ProjectRef): string | undefined {
  const link = findProjectLink(runEnvironment())?.link;
  return link?.project === project.slug ? link.stamp : undefined;
}

/** a stamp as a question shows it: its slug and whose cloud it is on, as the console's stamp select does */
const stampLabel = (slug: string, platform: boolean) =>
  `${slug} · ${platform ? PLATFORM_CLOUD_NAME : OWN_CLOUD_NAME}`;

/** the stamps the project has anything in */
async function runningStamps(
  api: Api,
  values: { org: string; project: ProjectRef },
) {
  return expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/running-stamps",
      { params: { path: projectParams(values) } },
    ),
    200,
  );
}

/**
 * the stamp of the project a command reads or changes things in: --stamp, then the linked directory's (when it links
 * this project), then the project's only stamp. Stamps share no data, so one of several is never assumed
 */
export const PROJECT_STAMP = defineInput({
  name: "stamp",
  noun: "stamp",
  question: "Which stamp?",
  needs: [ORG, PROJECT],
  takeOnly: true,
  otherWays: "or run `singlegate projects link --stamp <slug>`",
  stored: ({ values }) => linkedStamp(values.project),
  choices: async ({ api, values }) =>
    (await runningStamps(api, values)).map((stamp) =>
      textChoice(stamp.slug, stampLabel(stamp.slug, stamp.platform)),
    ),
  none: (values) =>
    `Project ${values.project.slug} runs in no stamp yet; name one with --stamp.`,
});

/** the stamps the project may use, the organization's own first, each marked with whose cloud it is on */
async function usableStamps(
  api: Api,
  values: { org: string; project: ProjectRef },
): Promise<Choice<string>[]> {
  const lists = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps",
      { params: { path: projectParams(values) } },
    ),
    200,
  );
  return [
    ...lists.organization.map((stamp) =>
      textChoice(stamp.slug, stampLabel(stamp.slug, false)),
    ),
    ...lists.platform.map((stamp) =>
      textChoice(
        stamp.slug,
        stampLabel(stamp.slug, true),
        stamp.usable
          ? undefined
          : "your organization has no such environment, or may not use Singlegate's cloud",
      ),
    ),
  ];
}

/** the error when a project may use no stamp at all */
const noUsableStamp = (values: { project: ProjectRef }) =>
  `Project ${values.project.slug} may use no stamp: an organization owner or admin grants its team one (\`singlegate stamps teams\`).`;

/**
 * the stamp something new of the project is created in (a database, a store, a disk): --stamp, then the linked
 * directory's, then the only stamp the project runs in; asked among every stamp the project may use
 */
export const NEW_RESOURCE_STAMP = defineInput({
  name: "stamp",
  noun: "stamp",
  question: "Which stamp should it live in?",
  needs: [ORG, PROJECT],
  otherWays: "or run `singlegate projects link --stamp <slug>`",
  stored: async ({ api, values }) => {
    const linked = linkedStamp(values.project);
    if (linked) return linked;
    const running = await runningStamps(api, values);
    return running.length === 1 ? running[0].slug : undefined;
  },
  choices: ({ api, values }) => usableStamps(api, values),
  none: noUsableStamp,
});

/** the stamp `stamps copy` copies the project's things from: one it runs in */
export const COPY_SOURCE_STAMP = defineInput({
  name: "source",
  noun: "stamp",
  question: "Copy from which stamp?",
  needs: [ORG, PROJECT],
  choices: async ({ api, values }) =>
    (await runningStamps(api, values)).map((stamp) =>
      textChoice(stamp.slug, stampLabel(stamp.slug, stamp.platform)),
    ),
  none: (values) => `Project ${values.project.slug} runs in no stamp yet.`,
});

/** the stamp `stamps copy` copies into: one the project may use */
export const COPY_TARGET_STAMP = defineInput({
  name: "to",
  noun: "stamp",
  question: "Copy into which stamp?",
  needs: [ORG, PROJECT],
  otherWays: "(`singlegate stamps available` lists them)",
  choices: ({ api, values }) => usableStamps(api, values),
  none: noUsableStamp,
});

/** one of the organization's environments: --environment, else its only one. One of several is never assumed */
export const ENVIRONMENT = defineInput({
  name: "environment",
  noun: "environment",
  question: "Which environment?",
  needs: [ORG],
  takeOnly: true,
  choices: async ({ api, values }) =>
    expectStatus(
      await api.GET("/v1/organizations/{orgSlug}/environments", {
        params: { path: { orgSlug: values.org } },
      }),
      200,
    ).map((environment) =>
      textChoice(
        environment.slug,
        environment.protected
          ? `${environment.slug} · protected`
          : environment.slug,
      ),
    ),
});

/**
 * the workload a command acts on, by slug, in the stamp PROJECT_STAMP picks. A workload belongs to one stamp, and a
 * same-named workload in another stamp is another workload, so its stamp is never guessed from the slug
 */
export const WORKLOAD = defineInput({
  name: "workload",
  noun: "workload",
  question: "Which workload?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  choices: async ({ api, values }) =>
    (
      await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads",
        {
          params: {
            path: { ...projectParams(values), stampSlug: values.stamp },
          },
        },
      )
    ).map((workload) =>
      textChoice(
        workload.slug,
        `${workload.name} (${workload.slug}, ${workload.workloadType})`,
      ),
    ),
  none: (values) =>
    `Project ${values.project.slug} has no workload in ${values.stamp} yet.`,
});
