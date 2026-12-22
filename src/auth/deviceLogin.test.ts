import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError, EXIT } from "../errors";
import {
  waitForApproval,
  type DeviceCode,
  type DeviceLoginDeps,
} from "./deviceLogin";

const CODE: DeviceCode = {
  deviceCode: "dev-123",
  userCode: "WDJBMJHT",
  verificationUri: "https://app.example.com/device",
  verificationUriComplete: "https://app.example.com/device?user_code=WDJBMJHT",
  expiresInSeconds: 600,
  intervalSeconds: 5,
};

/** answers each token poll with the next scripted reply, recording the waits between polls */
function scripted(
  replies: {
    status: number;
    body: Record<string, unknown>;
    headers?: Record<string, string>;
  }[],
) {
  let clock = 0;
  const waits: number[] = [];
  const bodies: Record<string, string>[] = [];
  const deps: DeviceLoginDeps = {
    now: () => clock,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      const reply = replies.shift();
      if (!reply) throw new Error("no more replies");
      return new Response(JSON.stringify(reply.body), {
        status: reply.status,
        headers: reply.headers,
      });
    },
  };
  return { deps, waits, bodies };
}

describe("waitForApproval", () => {
  it("polls until approved, backing off on slow_down", async () => {
    const { deps, waits, bodies } = scripted([
      { status: 400, body: { error: "authorization_pending" } },
      { status: 400, body: { error: "slow_down" } },
      { status: 200, body: { access_token: "session-token" } },
    ]);
    const token = await waitForApproval("https://api", CODE, deps);
    assert.equal(token, "session-token");
    assert.deepEqual(waits, [5000, 5000, 10000]);
    assert.equal(
      bodies[0].grant_type,
      "urn:ietf:params:oauth:grant-type:device_code",
    );
    assert.equal(bodies[0].client_id, "platform-cli");
    assert.equal(bodies[0].device_code, "dev-123");
  });

  it("waits as a rate-limited poll is told, then keeps polling", async () => {
    const tooMany = { message: "Too many requests. Please try again later." };
    const { deps, waits } = scripted([
      { status: 429, body: tooMany, headers: { "x-retry-after": "7" } },
      { status: 429, body: tooMany, headers: { "retry-after": "3" } },
      { status: 400, body: { error: "authorization_pending" } },
      { status: 200, body: { access_token: "session-token" } },
    ]);
    const token = await waitForApproval("https://api", CODE, deps);
    assert.equal(token, "session-token");
    assert.deepEqual(waits, [5000, 7000, 5000, 3000, 5000, 5000]);
  });

  it("reports an expired code, not the refusal, when polls are refused until it expires", async () => {
    const replies = Array.from({ length: 200 }, () => ({
      status: 429,
      body: {},
      headers: { "x-retry-after": "5" },
    }));
    const { deps } = scripted(replies);
    await assert.rejects(
      waitForApproval("https://api", CODE, deps),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === EXIT.notSignedIn &&
        /expired/.test(error.message),
    );
  });

  it("stops when the person denies the code", async () => {
    const { deps } = scripted([
      { status: 400, body: { error: "access_denied" } },
    ]);
    await assert.rejects(
      waitForApproval("https://api", CODE, deps),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === EXIT.notSignedIn &&
        /denied/.test(error.message),
    );
  });

  it("stops when the code expires before approval", async () => {
    const replies = Array.from({ length: 200 }, () => ({
      status: 400,
      body: { error: "authorization_pending" },
    }));
    const { deps } = scripted(replies);
    await assert.rejects(
      waitForApproval("https://api", { ...CODE, expiresInSeconds: 12 }, deps),
      /expired/,
    );
  });
});
