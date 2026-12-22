import type { ApiResponseBody } from "./types";
import { type Api } from "./client";
import { listAll } from "./listAll";

/** one of the organization's clouds as listClusters returns it */
export type PrivateCloud = ApiResponseBody<"listClusters", 200>["data"][number];

/** the organization's own private clouds, newest first; never the Singlegate cloud */
export async function listPrivateClouds(
  api: Api,
  orgSlug: string,
): Promise<PrivateCloud[]> {
  return listAll(api, "/v1/organizations/{orgSlug}/clusters", {
    params: { path: { orgSlug }, query: { includePlatformClusters: "false" } },
  });
}
