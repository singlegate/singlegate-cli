import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { websocketUrl } from "./websocketUrl";

describe("websocketUrl", () => {
  it("is wss on an https API", () => {
    assert.equal(
      websocketUrl({
        apiUrl: "https://api.singlegate.com",
        path: "/v1/x",
        environment: "production",
      }).href,
      "wss://api.singlegate.com/v1/x",
    );
  });

  it("is ws only for local", () => {
    assert.equal(
      websocketUrl({
        apiUrl: "http://localhost:3001",
        path: "/v1/x",
        environment: "local",
      }).href,
      "ws://localhost:3001/v1/x",
    );
  });

  it("never downgrades to ws outside local", () => {
    for (const environment of ["staging", "production"] as const) {
      assert.throws(
        () =>
          websocketUrl({
            apiUrl: "http://api.example.com",
            path: "/v1/x",
            environment,
          }),
        /Refusing an unencrypted tunnel/,
      );
    }
  });
});
