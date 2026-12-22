import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { withDefaultEnvPrefix } from "./db.helpers";

describe("withDefaultEnvPrefix", () => {
  it("fills in the API's default prefix when none is given", () => {
    assert.deepEqual(
      withDefaultEnvPrefix({ name: "orders" }, { envPrefix: "" }),
      {
        name: "orders",
        envPrefix: "",
      },
    );
  });

  it("keeps a prefix the file or --env-prefix gave, an empty one included", () => {
    assert.deepEqual(
      withDefaultEnvPrefix(
        { name: "orders", envPrefix: "OVEN" },
        { envPrefix: "" },
      ),
      { name: "orders", envPrefix: "OVEN" },
    );
    assert.deepEqual(
      withDefaultEnvPrefix(
        { name: "orders", envPrefix: "" },
        { envPrefix: "X" },
      ),
      { name: "orders", envPrefix: "" },
    );
  });
});
