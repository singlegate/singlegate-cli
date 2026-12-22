import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { isNetworkError } from "./isNetworkError";

describe("isNetworkError", () => {
  it("is true for a timeout, an abort and a failed or broken connection", () => {
    assert.equal(
      isNetworkError(new DOMException("timed out", "TimeoutError")),
      true,
    );
    assert.equal(
      isNetworkError(new DOMException("aborted", "AbortError")),
      true,
    );
    assert.equal(isNetworkError(new TypeError("fetch failed")), true);
    assert.equal(
      isNetworkError(
        Object.assign(new Error("socket"), { cause: { code: "ECONNRESET" } }),
      ),
      true,
    );
  });

  it("is false for anything else, such as a response that failed validation", () => {
    assert.equal(
      isNetworkError(new Error("Response validation failed")),
      false,
    );
    assert.equal(isNetworkError(new TypeError("x is not a function")), false);
    assert.equal(isNetworkError("fetch failed"), false);
  });
});
