import { CliError, EXIT } from "../errors";
import { LIST_PAGE_SIZE } from "../constants/lists";
import { expectStatus, type Api, type ApiResult } from "./client";
import type { paths } from "./schema.gen";

interface Page<T> {
  data: T[];
  meta: { hasMore: boolean; endCursor: string | null };
}

/** the page window listAll sets on each request; the caller never passes it */
type PageWindow = { limit: number; after?: string };

/** a GET that answers one page of a list */
type ListRoute<Parameters, Item> = {
  get: {
    parameters: Parameters;
    responses: { 200: { content: { "application/json": Page<Item> } } };
  };
};

/** the API's paths whose GET answers one page of a list */
type ListPath = {
  [Path in keyof paths]: paths[Path] extends ListRoute<unknown, unknown>
    ? Path
    : never;
}[keyof paths];

/** a list route's path parameters and filters, without the page window listAll owns */
type ListParams<Path extends ListPath> =
  paths[Path] extends ListRoute<infer Parameters, unknown>
    ? Parameters extends { query?: infer Query }
      ? Omit<Parameters, "query" | "header" | "cookie"> & {
          query?: Omit<NonNullable<Query>, keyof PageWindow>;
        }
      : never
    : never;

/** the item type of a list route */
type ListItem<Path extends ListPath> =
  paths[Path] extends ListRoute<unknown, infer Item> ? Item : never;

/**
 * every item of a paginated list route, fetching pages of LIST_PAGE_SIZE until the list ends. listAll
 * sets the cursor itself, so a caller can't forget it, and a cursor the API repeats is an error rather
 * than a loop that never ends
 */
export async function listAll<Path extends ListPath>(
  api: Pick<Api, "GET">,
  path: Path,
  args: { params: ListParams<Path> },
): Promise<ListItem<Path>[]> {
  // Path is one of many routes here, so the client cannot type this call; ListPath and ListParams typed the caller's
  const getPage = api.GET as (
    path: string,
    init: { params: object },
  ) => Promise<ApiResult>;
  const items: ListItem<Path>[] = [];
  const seen = new Set<string>();
  let after: string | undefined;
  for (;;) {
    const window: PageWindow = after
      ? { limit: LIST_PAGE_SIZE, after }
      : { limit: LIST_PAGE_SIZE };
    // ListParams<Path> is an object with an optional query, whichever route Path is
    const given = args.params as { query?: object };
    const params = { ...given, query: { ...given.query, ...window } };
    const page = expectStatus(await getPage(path, { params }), 200) as Page<
      ListItem<Path>
    >;
    items.push(...page.data);
    if (!page.meta.hasMore || !page.meta.endCursor) return items;
    if (seen.has(page.meta.endCursor)) {
      throw new CliError(
        `The platform API returned the same page twice (cursor ${page.meta.endCursor}), so the list stopped.`,
        EXIT.failure,
      );
    }
    seen.add(page.meta.endCursor);
    after = page.meta.endCursor;
  }
}
