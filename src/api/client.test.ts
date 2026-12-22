import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError, EXIT } from "../errors";
import { apiResult } from "../testing/apiResult";
import { expectStatus } from "./client";

/** the API's 403 for a deploy, build or canary step, as the client returns it */
const refusal = (message: string) =>
  apiResult(403, { statusCode: 403, message });

/** the CliError a refused deploy becomes */
function failureOf(message: string): CliError {
  try {
    expectStatus(refusal(message), 201);
  } catch (thrown) {
    assert.ok(thrown instanceof CliError);
    return thrown;
  }
  assert.fail("the refusal should have thrown");
}

describe("a refused deploy", () => {
  it("says only admins deploy, in one line, in a protected environment whose deploy access is admins", () => {
    const failure = failureOf(
      "Only admins can deploy in this protected environment.",
    );
    assert.equal(
      failure.message,
      "The platform API refused the request: Only admins can deploy in this protected environment.",
    );
    assert.equal(failure.exitCode, EXIT.forbidden);
    assert.equal(failure.retryable, false);
  });

  it("keeps the general refusal where developers and admins deploy, for someone who may not", () => {
    const failure = failureOf("Insufficient permissions");
    assert.equal(
      failure.message,
      "The platform API refused the request: Insufficient permissions",
    );
    assert.equal(failure.exitCode, EXIT.forbidden);
  });
});
