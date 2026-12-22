import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { resourceStatusText } from "./resourceStatusText";

const failedRun = (kind: "provision" | "deprovision") => ({
  status: "failed" as const,
  kind,
  errorMessage: "Can't tell where the state … is (403)",
});

describe("resourceStatusText", () => {
  it("shows a resource whose only setup failed as failed, with its error, never pending", () => {
    const database = {
      status: "pending" as const,
      latestRun: failedRun("provision"),
    };
    assert.equal(resourceStatusText(database), "setup failed");
    assert.equal(
      resourceStatusText(database, true),
      "setup failed: Can't tell where the state … is (403) (retry it in the console)",
    );
  });

  it("shows a failed removal and a failed update, and a healthy resource's stored status", () => {
    assert.equal(
      resourceStatusText({
        status: "deleting",
        latestRun: failedRun("deprovision"),
      }),
      "removal failed",
    );
    assert.equal(
      resourceStatusText({
        status: "active",
        latestRun: failedRun("provision"),
      }),
      "active, update failed",
    );
    assert.equal(
      resourceStatusText({ status: "active", latestRun: null }),
      "active",
    );
    assert.equal(
      resourceStatusText({
        status: "pending",
        latestRun: { status: "running", kind: "provision", errorMessage: null },
      }),
      "pending",
    );
  });
});
