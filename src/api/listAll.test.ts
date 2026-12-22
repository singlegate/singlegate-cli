import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError } from "../errors";
import { LIST_PAGE_SIZE } from "../constants/lists";
import { apiResult } from "../testing/apiResult";
import type { Api, ApiResult } from "./client";
import { listAll } from "./listAll";

type Item = { id: string };

/** what listAll asks a list route for */
type Request = {
  path: string;
  params: {
    path: { orgSlug: string };
    query: { limit?: number; after?: string; includeRevoked?: boolean };
  };
};

/** the list route the tests read: an organization's API tokens */
const TOKENS_PATH = "/v1/organizations/{orgSlug}/api-tokens";

/** a client whose GET answers with `answer`, recording each request */
function clientOf(answer: (request: Request) => ApiResult) {
  const requests: Request[] = [];
  const GET = (path: string, init: Pick<Request, "params">) => {
    const request = { path, params: init.params };
    requests.push(request);
    return Promise.resolve(answer(request));
  };
  // only GET is called, with the arguments recorded above
  return { api: { GET } as unknown as Pick<Api, "GET">, requests };
}

/** a client over a list of 25 items: pages of `pageSize` items, newest first, each page's last id its cursor */
function pagedClient(pageSize: number) {
  const all: Item[] = Array.from({ length: 25 }, (_, index) => ({
    id: `i${index}`,
  }));
  const client = clientOf(({ params }) => {
    const { after } = params.query;
    const start = after ? all.findIndex((item) => item.id === after) + 1 : 0;
    const data = all.slice(start, start + pageSize);
    const hasMore = start + pageSize < all.length;
    return apiResult(200, {
      data,
      meta: { hasMore, endCursor: data[data.length - 1].id },
    });
  });
  return { all, ...client };
}

describe("listAll", () => {
  it("follows the cursor across pages and keeps the caller's params and filters", async () => {
    const { all, requests, api } = pagedClient(10);
    const items = await listAll(api, TOKENS_PATH, {
      params: { path: { orgSlug: "acme" }, query: { includeRevoked: true } },
    });
    assert.deepEqual(
      items.map((item) => item.id),
      all.map((item) => item.id),
    );
    assert.deepEqual(
      requests.map((request) => request.params.query),
      [
        { includeRevoked: true, limit: LIST_PAGE_SIZE },
        { includeRevoked: true, limit: LIST_PAGE_SIZE, after: "i9" },
        { includeRevoked: true, limit: LIST_PAGE_SIZE, after: "i19" },
      ],
    );
    assert.ok(
      requests.every(
        (request) =>
          request.path === TOKENS_PATH &&
          request.params.path.orgSlug === "acme",
      ),
    );
  });

  it("stops after one request when the first page is the last", async () => {
    const { requests, api } = pagedClient(100);
    const items = await listAll(api, TOKENS_PATH, {
      params: { path: { orgSlug: "acme" } },
    });
    assert.equal(items.length, 25);
    assert.equal(requests.length, 1);
  });

  it("throws, rather than looping forever, when the API returns the same cursor again", async () => {
    const { requests, api } = clientOf(() =>
      apiResult(200, {
        data: [{ id: "i0" }],
        meta: { hasMore: true, endCursor: "i0" },
      }),
    );
    await assert.rejects(
      listAll(api, TOKENS_PATH, { params: { path: { orgSlug: "acme" } } }),
      (error) =>
        error instanceof CliError && /same page twice/.test(error.message),
    );
    assert.equal(requests.length, 2);
  });

  it("turns a refused page into a CliError", async () => {
    const { api } = clientOf(() => apiResult(403, {}));
    await assert.rejects(
      listAll(api, TOKENS_PATH, { params: { path: { orgSlug: "acme" } } }),
      CliError,
    );
  });
});
