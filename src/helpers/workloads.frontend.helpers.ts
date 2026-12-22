import { apiBody } from "./common.helpers";

/** what `workloads frontend revalidate` takes, besides where */
export type RevalidateFlags = {
  host: string[];
  path: string[];
  pathPrefix: string[];
  tag: string[];
  allPages?: boolean;
  eager?: boolean;
};

/**
 * the revalidate request's body from the command's flags. The API requires at least one path, prefix or tag, or
 * --all-pages, and refuses a body with none. Hosts go only when named, since a frontend whose hosts share one page cache refuses them
 */
export function revalidateBody(flags: RevalidateFlags) {
  return apiBody<"revalidate">({
    ...(flags.host.length > 0 ? { hosts: flags.host } : {}),
    paths: flags.path,
    pathPrefixes: flags.pathPrefix,
    tags: flags.tag,
    allPages: Boolean(flags.allPages),
    eager: Boolean(flags.eager),
  });
}
