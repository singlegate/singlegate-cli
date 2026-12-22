import { expectStatus, type Api } from "../api/client";
import { listAll } from "../api/listAll";
import { textChoice } from "./choice";
import { ORG } from "./context";
import { defineInput } from "./input";

/** one of the organization's git installations, by id */
export const GIT_INSTALLATION = defineInput({
  name: "gitInstallation",
  noun: "git installation",
  question: "Which git installation reaches the repository?",
  needs: [ORG],
  choices: async ({ api, values }) =>
    (
      await listAll(api, "/v1/organizations/{orgSlug}/git-installations", {
        params: { path: { orgSlug: values.org } },
      })
    ).map((installation) =>
      textChoice(
        installation.id,
        `${installation.accountLogin} (${installation.provider})`,
        installation.status === "active" ? undefined : installation.status,
      ),
    ),
  none: (values) =>
    `Organization ${values.org} has no git installation; connect a git provider in the console first.`,
});

/** one provider page of the repositories a git installation reaches */
async function repositoryPage(
  api: Api,
  params: { orgSlug: string; gitInstallationId: string },
  page: number,
) {
  return expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/git-installations/{gitInstallationId}/repositories",
      { params: { path: params, query: { page } } },
    ),
    200,
  );
}

/** a repository the git installation reaches, by the provider's repository id */
export const REPOSITORY = defineInput({
  name: "repo",
  noun: "repository",
  question: "Which repository?",
  needs: [ORG, GIT_INSTALLATION],
  choices: async ({ api, values }) => {
    const params = {
      orgSlug: values.org,
      gitInstallationId: values.gitInstallation,
    };
    const choices = [];
    // the provider pages its repositories; nextPage is null on the last page
    let page: number | null = 1;
    while (page !== null) {
      const listed = await repositoryPage(api, params, page);
      for (const repository of listed.data) {
        choices.push(textChoice(repository.id, repository.fullName));
      }
      page = listed.nextPage;
    }
    return choices;
  },
  none: () => "The git installation reaches no repository.",
});
