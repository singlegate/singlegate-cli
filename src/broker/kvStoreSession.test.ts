import { test } from "node:test";
import assert from "node:assert/strict";
import { formatKvStoreUrl } from "./kvStoreSession";

test("a store's local URL carries the session's user and password, encoded", () => {
  assert.equal(
    formatKvStoreUrl(6380, { username: "session-1", password: "a/b@c" }),
    "redis://session-1:a%2Fb%40c@127.0.0.1:6380",
  );
});
