import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { apiResult } from "../testing/apiResult";
import type { ApiResult } from "./client";
import { sendIdempotent } from "./idempotentRequest";

const answer = (status: number, headers: Record<string, string> = {}) =>
  apiResult(status, { status }, headers);

/** a dropped connection, as Node's fetch reports it */
const connectionLost = () =>
  Object.assign(new TypeError("fetch failed"), {
    cause: { code: "ECONNRESET" },
  });

/** a fake server: each call takes the next outcome, and every Idempotency-Key it was sent is recorded */
function server(outcomes: Array<ApiResult | Error>) {
  const keys: string[] = [];
  const waits: number[] = [];
  const retries: string[] = [];
  const send = (request: { headers: Record<string, string> }) => {
    keys.push(request.headers["Idempotency-Key"]);
    const next = outcomes.shift()!;
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  const options = {
    key: "key-1",
    wait: (ms: number) => {
      waits.push(ms);
      return Promise.resolve();
    },
    // no jitter: the backoff's upper bound
    random: () => 1,
    onRetry: (reason: string) => retries.push(reason),
  };
  return { send, options, keys, waits, retries };
}

describe("sendIdempotent", () => {
  it("retries a dropped connection with the same key, says which key, and takes the replayed answer", async () => {
    const fake = server([connectionLost(), answer(201)]);
    const response = await sendIdempotent(fake.send, fake.options);
    assert.equal(response.response.status, 201);
    assert.deepEqual(fake.keys, ["key-1", "key-1"]);
    assert.match(fake.retries[0], /retrying with Idempotency-Key key-1/);
  });

  it("retries a timed-out attempt too", async () => {
    const timeout = new DOMException(
      "The operation was aborted due to timeout",
      "TimeoutError",
    );
    const fake = server([timeout, answer(201)]);
    assert.equal(
      (await sendIdempotent(fake.send, fake.options)).response.status,
      201,
    );
  });

  it("waits out a 409 for a request still running, up to 30 s, and backs off a 5xx with jitter", async () => {
    const fake = server([
      answer(409, { "retry-after": "1" }),
      answer(409, { "retry-after": "600" }),
      answer(503),
      answer(201),
    ]);
    fake.options.random = () => 0;
    assert.equal(
      (await sendIdempotent(fake.send, fake.options)).response.status,
      201,
    );
    // the 503 after two attempts: half of the 4 s backoff
    assert.deepEqual(fake.waits, [1_000, 30_000, 2_000]);
  });

  it("never retries any other 4xx, including a 409 that names no Retry-After", async () => {
    for (const status of [400, 403, 404, 409, 422]) {
      const fake = server([answer(status), answer(201)]);
      assert.equal(
        (await sendIdempotent(fake.send, fake.options)).response.status,
        status,
      );
      assert.equal(fake.keys.length, 1);
    }
  });

  it("rethrows an error that is not the network's, such as a success whose body is not JSON", async () => {
    const invalid = new SyntaxError("Unexpected token < in JSON");
    const fake = server([invalid, answer(201)]);
    await assert.rejects(
      sendIdempotent(fake.send, fake.options),
      /Unexpected token/,
    );
    assert.equal(fake.keys.length, 1);
  });

  it("gives up after five attempts: the last answer, or the last failure", async () => {
    const answers = server(Array.from({ length: 5 }, () => answer(502)));
    assert.equal(
      (await sendIdempotent(answers.send, answers.options)).response.status,
      502,
    );
    assert.equal(answers.keys.length, 5);

    const failures = server(Array.from({ length: 5 }, () => connectionLost()));
    await assert.rejects(
      sendIdempotent(failures.send, failures.options),
      /fetch failed/,
    );
  });
});
