import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { clientInvocation, formatSignInInstructions } from "./signIn";

const credentials = {
  username: "platform_read",
  token: "host:5432/?X-Amz-Signature=ab'c",
  expiresAt: new Date("2026-11-21T12:00:00Z"),
};

describe("clientInvocation", () => {
  it("runs psql with the token in PGPASSWORD, never on the command line", () => {
    const invocation = clientInvocation({
      engine: "postgres",
      port: 15432,
      dbName: "app",
      credentials,
    });
    assert.equal(invocation.command, "psql");
    assert.deepEqual(invocation.env, { PGPASSWORD: credentials.token });
    assert.ok(!invocation.args.join(" ").includes(credentials.token));
    assert.match(invocation.args[0], /sslmode=require/);
  });

  it("runs mysql with the cleartext plugin over TLS for MySQL engines", () => {
    const invocation = clientInvocation({
      engine: "aurora-mysql",
      port: 13306,
      dbName: "app",
      credentials,
    });
    assert.equal(invocation.command, "mysql");
    assert.ok(invocation.args.includes("--enable-cleartext-plugin"));
    assert.ok(invocation.args.includes("--ssl-mode=REQUIRED"));
    assert.deepEqual(invocation.env, { MYSQL_PWD: credentials.token });
  });
});

describe("formatSignInInstructions", () => {
  it("quotes the token safely in the printed command", () => {
    const lines = formatSignInInstructions({
      engine: "postgres",
      port: 15432,
      dbName: "app",
      credentials,
    });
    assert.ok(
      lines
        .at(-1)
        ?.includes(`PGPASSWORD='host:5432/?X-Amz-Signature=ab'\\''c'`),
    );
  });
});
