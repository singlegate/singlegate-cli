import { expectStatus } from "../api/client";
import { listAll } from "../api/listAll";
import { ORG, PROJECT, PROJECT_STAMP } from "./context";
import { defineInput, type Choice } from "./input";
import { projectParams, type ProjectRef } from "./projectParams";
import { nameChoice } from "./choice";

/** a database, KV store or volume as commands need it: its slug and id for requests, its name for messages */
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

/** a database, KV store or volume as a choice picked by name, which is unique in its project × stamp */
const storeChoice = (store: StoreRef, detail: string): Choice<StoreRef> =>
  nameChoice(store.name, detail, {
    id: store.id,
    slug: store.slug,
    name: store.name,
  });

/** the error when a stamp holds none of a kind of resource */
const noneInStamp =
  (plural: string) =>
  (values: StampValues): string =>
    `Project ${values.project.slug} has no ${plural} in ${values.stamp}.`;

/** the error when a stamp holds no resource of a kind with the given name */
const notInStamp =
  (noun: string) =>
  (named: string, values: StampValues): string =>
    `Project ${values.project.slug} has no ${noun} named "${named}" in ${values.stamp}.`;

/** one of the project's databases in the stamp, by name */
export const DATABASE = defineInput({
  name: "database",
  noun: "database",
  question: "Which database?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  byName: true,
  choices: async ({ api, values }) =>
    (
      await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases",
        { params: { path: stampParams(values) } },
      )
    ).map((database) => storeChoice(database, database.engine)),
  notFound: notInStamp("database"),
  none: noneInStamp("databases"),
});

/** one of the project's key-value stores in the stamp, by name */
export const KV_STORE = defineInput({
  name: "store",
  noun: "key-value store",
  question: "Which key-value store?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  byName: true,
  choices: async ({ api, values }) =>
    (
      await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores",
        { params: { path: stampParams(values) } },
      )
    ).map((store) => storeChoice(store, store.mode)),
  notFound: notInStamp("key-value store"),
  none: noneInStamp("key-value stores"),
});

/** one of the project's disks or shared storage in the stamp, by name */
export const VOLUME = defineInput({
  name: "volume",
  noun: "volume",
  question: "Which disk or shared storage?",
  needs: [ORG, PROJECT, PROJECT_STAMP],
  byName: true,
  choices: async ({ api, values }) =>
    expectStatus(
      await api.GET(
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/volumes",
        { params: { path: stampParams(values) } },
      ),
      200,
    ).map((volume) => storeChoice(volume, `${volume.sizeGiB} GB`)),
  notFound: notInStamp("volume"),
  none: noneInStamp("disks or shared storage"),
});
