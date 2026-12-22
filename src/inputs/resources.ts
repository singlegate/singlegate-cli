import { expectStatus } from "../api/client";
import { listAll } from "../api/listAll";
import { ORG, PROJECT, PROJECT_STAMP } from "./context";
import { defineInput, type Choice } from "./input";
import { projectParams, type ProjectRef } from "./projectParams";
import { textChoice } from "./choice";

/** a store as attach commands need it: its id for the request, its name for messages */
export interface StoreRef {
  id: string;
  slug: string;
  name: string;
}

/** the values a stamp-scoped resource's resolver receives */
type StampValues = { org: string; project: ProjectRef; stamp: string };

/** a project × stamp's path parameters, from resolved values */
const stampParams = (values: StampValues) => ({
  ...projectParams(values),
  stampSlug: values.stamp,
});

/** a store as a question shows it */
const storeLabel = (store: { name: string; slug: string }, detail: string) =>
  `${store.name} (${store.slug}, ${detail})`;

/** whether a name given on the command line means this store: its slug, its name or its id */
const namesStore = (choice: Choice<StoreRef>, named: string) =>
  choice.data.slug === named ||
  choice.data.name === named ||
  choice.data.id === named;

/** the error when a stamp holds none of a kind of resource */
const noneInStamp =
  (plural: string) =>
  (values: StampValues): string =>
    `Project ${values.project.slug} has no ${plural} in ${values.stamp}.`;

/** one of the project's databases in the stamp, by slug */
export const DATABASE = defineInput({
  name: "database",
  noun: "database",
  question: "Which database?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  choices: async ({ api, values }) =>
    (
      await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases",
        { params: { path: stampParams(values) } },
      )
    ).map((database) =>
      textChoice(database.slug, storeLabel(database, database.engine)),
    ),
  none: noneInStamp("databases"),
});

/** one of the project's databases in the stamp, by slug, name or id, looked up for its id */
export const DATABASE_REF = defineInput({
  name: "database",
  noun: "database",
  question: "Which database?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  lookUp: true,
  choices: async ({ api, values }): Promise<Choice<StoreRef>[]> =>
    (
      await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases",
        { params: { path: stampParams(values) } },
      )
    ).map((database) => ({
      value: database.slug,
      label: storeLabel(database, database.engine),
      data: { id: database.id, slug: database.slug, name: database.name },
    })),
  matches: namesStore,
  notFound: (named) => `There is no database ${named} in this project.`,
  none: noneInStamp("databases"),
});

/** one of the project's key-value stores in the stamp, by slug */
export const KV_STORE = defineInput({
  name: "store",
  noun: "key-value store",
  question: "Which key-value store?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  choices: async ({ api, values }) =>
    (
      await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores",
        { params: { path: stampParams(values) } },
      )
    ).map((store) => textChoice(store.slug, storeLabel(store, store.mode))),
  none: noneInStamp("key-value stores"),
});

/** one of the project's key-value stores in the stamp, by slug, name or id, looked up for its id */
export const KV_STORE_REF = defineInput({
  name: "store",
  noun: "key-value store",
  question: "Which key-value store?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  lookUp: true,
  choices: async ({ api, values }): Promise<Choice<StoreRef>[]> =>
    (
      await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores",
        { params: { path: stampParams(values) } },
      )
    ).map((store) => ({
      value: store.slug,
      label: storeLabel(store, store.mode),
      data: { id: store.id, slug: store.slug, name: store.name },
    })),
  matches: namesStore,
  notFound: (named) => `There is no key-value store ${named} in this project.`,
  none: noneInStamp("key-value stores"),
});

/** one of the project's disks or shared storage in the stamp, by slug, name or id, looked up for its id */
export const VOLUME_REF = defineInput({
  name: "volume",
  noun: "volume",
  question: "Which disk or shared storage?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  lookUp: true,
  choices: async ({ api, values }): Promise<Choice<StoreRef>[]> =>
    expectStatus(
      await api.GET(
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/volumes",
        { params: { path: stampParams(values) } },
      ),
      200,
    ).map((volume) => ({
      value: volume.slug,
      label: storeLabel(volume, `${volume.sizeGiB} GB`),
      data: { id: volume.id, slug: volume.slug, name: volume.name },
    })),
  matches: namesStore,
  notFound: (named) => `There is no volume ${named} in this project.`,
  none: noneInStamp("disks or shared storage"),
});
