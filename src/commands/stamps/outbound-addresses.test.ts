import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { EXIT } from "../../errors";
import { runAgainstApi, type SentRequest } from "../../testing/runAgainstApi";

/** the path of the outbound addresses of project shop in stamp staging.us-east, in the fake API */
const ADDRESSES_PATH =
  "/v1/organizations/acme/teams/t1/projects/p1/stamps/staging.us-east/outbound-addresses";

/** the options that name the fake API's project and stamp */
const TARGET = [
  "--org",
  "acme",
  "--project",
  "shop",
  "--stamp",
  "staging.us-east",
];

/** the fake API's recorded addresses */
const ADDRESSES = {
  ipv4: ["203.0.113.10", "203.0.113.11"],
  ipv6: ["2600:1f18:4a3b:9f00::/56"],
};

/** one page that ends a list */
const lastPage = (data: unknown[]) => ({
  data,
  meta: { hasMore: false, endCursor: null },
});

/** an API with one project (shop, of team Core), whose stamp's outbound addresses answer as `addresses` does */
function addressesApi(addresses: { status: number; body: unknown }) {
  return ({ path }: SentRequest): { status: number; body: unknown } => {
    const [route] = path.split("?");
    if (route === "/v1/organizations/acme/teams") {
      return { status: 200, body: lastPage([]) };
    }
    if (route === "/v1/organizations/acme/projects") {
      return {
        status: 200,
        body: lastPage([
          { slug: "p1", name: "shop", team: { slug: "t1", name: "Core" } },
        ]),
      };
    }
    if (route === ADDRESSES_PATH) return addresses;
    return { status: 404, body: { message: `The fake API has no ${path}` } };
  };
}

describe("stamps outbound-addresses", () => {
  it("prints each IPv4 address and IPv6 range, and says every workload on the cloud shares them", async () => {
    const run = await runAgainstApi(
      ["stamps", "outbound-addresses", ...TARGET],
      addressesApi({ status: 200, body: { outboundAddresses: ADDRESSES } }),
    );
    assert.equal(run.exitCode, 0, run.stderr);
    assert.equal(
      run.stdout,
      "IPv4  203.0.113.10\nIPv4  203.0.113.11\nIPv6  2600:1f18:4a3b:9f00::/56\n",
    );
    assert.match(run.stderr, /shared by every workload on this cloud/);
  });

  it("prints both lists as JSON with --json", async () => {
    const run = await runAgainstApi(
      ["stamps", "outbound-addresses", ...TARGET, "--json"],
      addressesApi({ status: 200, body: { outboundAddresses: ADDRESSES } }),
    );
    assert.equal(run.exitCode, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), ADDRESSES);
  });

  it("says the addresses are not recorded yet when the API answers 409", async () => {
    const run = await runAgainstApi(
      ["stamps", "outbound-addresses", ...TARGET],
      addressesApi({
        status: 409,
        body: {
          message: "The cloud's outbound addresses are not recorded yet",
        },
      }),
    );
    assert.equal(run.exitCode, EXIT.failure);
    assert.equal(run.stdout, "");
    assert.match(
      run.stderr,
      /has not recorded the outbound addresses of staging\.us-east's cloud yet/,
    );
  });
});
