import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PLATFORM_API_URLS } from "../constants/environments";
import {
  readDefaultOrg,
  storeCredentials,
  storeDefaultOrg,
} from "../config/store";
import { CliError, EXIT } from "../errors";
import { currentApiUrl, requireSession } from "./session";
import {
  SINGLEGATE_ENVIRONMENT_ENV_VAR,
  TOKEN_ENV_VAR,
} from "../constants/session";
import {
  forgetRunEnvironment,
  runsFromSource,
} from "../environment/runEnvironment";

// every test here runs against staging, as the CLI from source with `SINGLEGATE_ENVIRONMENT=staging` does
before(() => {
  forgetRunEnvironment();
  runsFromSource();
  process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR] = "staging";
});
after(() => {
  delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
  forgetRunEnvironment();
});

describe("each environment's API, built in from the platform's config", () => {
  it("is production's for customers, and staging's or this machine's through SINGLEGATE_ENVIRONMENT", () => {
    assert.equal(PLATFORM_API_URLS.production, "https://api.singlegate.com");
    assert.equal(PLATFORM_API_URLS.staging, "https://api.singlegate-stg.com");
    assert.equal(PLATFORM_API_URLS.local, "http://localhost:3001");
  });

  it("is the chosen environment's for this run", () => {
    assert.equal(currentApiUrl(), "https://api.singlegate-stg.com");
  });
});

describe("the session a command uses", () => {
  let dir: string;
  const saved = {
    xdg: process.env.XDG_CONFIG_HOME,
    token: process.env[TOKEN_ENV_VAR],
  };

  const credentialsFile = () => join(dir, "singlegate", "credentials.json");

  /** the exit code a call refused with, or none */
  const refusal = (call: () => unknown) => {
    try {
      call();
      return undefined;
    } catch (error) {
      assert.ok(error instanceof CliError);
      return { code: error.exitCode, message: error.message };
    }
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "platform-cli-"));
    process.env.XDG_CONFIG_HOME = dir;
    delete process.env[TOKEN_ENV_VAR];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    if (saved.xdg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = saved.xdg;
    if (saved.token === undefined) delete process.env[TOKEN_ENV_VAR];
    else process.env[TOKEN_ENV_VAR] = saved.token;
  });

  it("uses a sign-in to this environment, with this environment's API", () => {
    storeCredentials({ environment: "staging", token: "token-1" });
    assert.deepEqual(requireSession(), {
      environment: "staging",
      apiUrl: "https://api.singlegate-stg.com",
      token: "token-1",
      source: "login",
    });
  });

  it("never uses a sign-in to another environment, and asks for a login to this one", () => {
    storeCredentials({ environment: "production", token: "token-1" });
    assert.deepEqual(refusal(requireSession), {
      code: EXIT.notSignedIn,
      message:
        "Not signed in to the staging platform. Run `singlegate auth login` for it.",
    });
  });

  it("never uses an older CLI's sign-in, which recorded an API URL and no environment", () => {
    mkdirSync(join(dir, "singlegate"), { recursive: true });
    writeFileSync(
      credentialsFile(),
      JSON.stringify({
        apiUrl: "https://api.singlegate-stg.com",
        token: "token-1",
      }),
    );
    assert.equal(refusal(requireSession)?.code, EXIT.notSignedIn);
  });

  it("uses SINGLEGATE_TOKEN in this environment", () => {
    process.env[TOKEN_ENV_VAR] = "env-token";
    assert.deepEqual(requireSession(), {
      environment: "staging",
      apiUrl: "https://api.singlegate-stg.com",
      token: "env-token",
      source: "environment",
    });
  });

  it("keeps no API URL or unscoped default in config.json, dropping an older CLI's on the next write", () => {
    mkdirSync(join(dir, "singlegate"), { recursive: true });
    writeFileSync(
      join(dir, "singlegate", "config.json"),
      JSON.stringify({
        apiUrl: "https://api.singlegate-stg.com",
        defaultOrg: "acme",
      }),
    );
    assert.equal(readDefaultOrg("production"), undefined);
    storeDefaultOrg("production", "other");
    assert.deepEqual(
      JSON.parse(readFileSync(join(dir, "singlegate", "config.json"), "utf8")),
      { defaultOrgs: { production: "other" } },
    );
  });

  it("keeps one default organization per environment", () => {
    storeDefaultOrg("staging", "acme-stg");
    storeDefaultOrg("production", "acme");
    assert.equal(readDefaultOrg("staging"), "acme-stg");
    assert.equal(readDefaultOrg("production"), "acme");
    assert.equal(readDefaultOrg("local"), undefined);
  });
});
