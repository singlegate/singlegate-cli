import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { revalidateBody } from "./workloads.frontend.helpers";

/** no flags given */
const NONE = { host: [], path: [], pathPrefix: [], tag: [] };

describe("revalidateBody", () => {
  it("names the hosts of a frontend whose pages vary by hostname", () => {
    assert.deepEqual(
      revalidateBody({
        ...NONE,
        host: ["acme.example.com", "shop.example.com"],
        path: ["/blog/hello"],
      }),
      {
        hosts: ["acme.example.com", "shop.example.com"],
        paths: ["/blog/hello"],
        pathPrefixes: [],
        tags: [],
        allPages: false,
        eager: false,
      },
    );
  });

  it("sends no hosts when none is named, as a frontend sharing one page cache needs", () => {
    const body = revalidateBody({ ...NONE, tag: ["posts"], eager: true });
    assert.equal("hosts" in body, false);
    assert.deepEqual(body.tags, ["posts"]);
    assert.equal(body.eager, true);
  });

  it("takes --all-pages alone, and path prefixes", () => {
    assert.equal(
      revalidateBody({ ...NONE, host: ["a.example.com"], allPages: true })
        .allPages,
      true,
    );
    assert.deepEqual(
      revalidateBody({ ...NONE, pathPrefix: ["/blog"] }).pathPrefixes,
      ["/blog"],
    );
  });

  it("sends a request that names no page as it is: the API refuses it", () => {
    const body = revalidateBody(NONE);
    assert.deepEqual(
      [body.paths, body.pathPrefixes, body.tags, body.allPages],
      [[], [], [], false],
    );
  });
});
