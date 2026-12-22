import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { serverMessage } from "./serverMessage";

describe("serverMessage", () => {
  it("keeps a plain message, and joins an array of them", () => {
    assert.equal(serverMessage({ message: "Nope", errors: {} }), "Nope");
    assert.equal(serverMessage({ message: ["a", "b"] }), "a; b");
  });

  it("adds each refused field, root included", () => {
    assert.equal(
      serverMessage({
        message: "Validation error",
        errors: {
          grants: { message: "Invalid slug format", code: "invalid_format" },
          root: { message: "Too many tokens" },
        },
      }),
      "Validation error; grants: Invalid slug format; root: Too many tokens",
    );
  });

  it("skips fields without a string message", () => {
    assert.equal(
      serverMessage({
        message: "Validation error",
        errors: { name: {}, other: { message: 42 }, gone: null },
      }),
      "Validation error",
    );
    assert.equal(
      serverMessage({ errors: { name: { message: "Required" } } }),
      "name: Required",
    );
  });

  it("has nothing to say about a body that is not an object", () => {
    assert.equal(serverMessage("oops"), undefined);
    assert.equal(serverMessage(null), undefined);
  });

  it("prints a session refused for its target's environment with the API's own field messages", () => {
    assert.equal(
      serverMessage({
        message: "Validation error",
        errors: {
          ttlSeconds: {
            message:
              "A session on a production cloud lasts at most 15 minutes (900 seconds)",
          },
        },
      }),
      "Validation error; ttlSeconds: A session on a production cloud lasts at most 15 minutes (900 seconds)",
    );
    assert.equal(
      serverMessage({
        errors: {
          reason: { message: "A session on a production cloud needs a reason" },
        },
      }),
      "reason: A session on a production cloud needs a reason",
    );
  });
});
