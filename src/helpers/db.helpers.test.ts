import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { withDatabaseDefaults } from "./db.helpers";

describe("withDatabaseDefaults", () => {
  it("fills in every default the API requires when none is given", () => {
    assert.deepEqual(withDatabaseDefaults({ name: "orders" }), {
      name: "orders",
      envPrefix: "",
      allocatedStorageGiB: 20,
      machineTier: "standard",
      backupRetentionDays: 7,
      deletionProtection: true,
    });
  });

  it("keeps what the file or a flag gave, an empty prefix and false included", () => {
    assert.deepEqual(
      withDatabaseDefaults({
        name: "orders",
        envPrefix: "OVEN",
        allocatedStorageGiB: 100,
        machineTier: "economy",
        backupRetentionDays: 14,
        deletionProtection: false,
      }),
      {
        name: "orders",
        envPrefix: "OVEN",
        allocatedStorageGiB: 100,
        machineTier: "economy",
        backupRetentionDays: 14,
        deletionProtection: false,
      },
    );
    assert.equal(withDatabaseDefaults({ envPrefix: "" }).envPrefix, "");
  });
});
