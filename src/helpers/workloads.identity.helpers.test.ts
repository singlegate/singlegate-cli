import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { CliError, EXIT } from "../errors";
import {
  parseIdentityProvider,
  resolveSetupTarget,
  toCreateIdentityBody,
} from "./workloads.identity.helpers";

describe("parseIdentityProvider", () => {
  it("takes the platform's providers and refuses others", () => {
    assert.equal(parseIdentityProvider("gcp"), "gcp");
    assert.throws(() => parseIdentityProvider("r2"), CliError);
  });
});

describe("toCreateIdentityBody", () => {
  it("sends only the chosen provider's settings", () => {
    assert.deepEqual(
      toCreateIdentityBody("aws", {
        roleArn: "arn:aws:iam::111111111111:role/app",
        tenantId: "ignored",
      }),
      {
        provider: "aws",
        name: undefined,
        config: { roleArn: "arn:aws:iam::111111111111:role/app" },
        availableAtBuild: false,
      },
    );
  });

  it("impersonates a GCP service account only when one is given", () => {
    const body = toCreateIdentityBody("gcp", {
      gcpProvider:
        "projects/1/locations/global/workloadIdentityPools/p/providers/c",
    });
    assert.deepEqual(body.config, {
      workloadIdentityProvider:
        "projects/1/locations/global/workloadIdentityPools/p/providers/c",
      serviceAccountEmail: null,
    });
  });

  it("names no custom token variable unless asked: the API names it", () => {
    assert.deepEqual(
      toCreateIdentityBody("custom", {
        name: "vault",
        audience: "https://vault.example.com",
      }),
      {
        provider: "custom",
        name: "vault",
        audience: "https://vault.example.com",
        config: { tokenPathVariable: undefined },
        availableAtBuild: false,
      },
    );
  });

  it("gives a custom identity to builds only when asked", () => {
    const body = toCreateIdentityBody("custom", {
      name: "vault",
      audience: "https://vault.example.com",
      build: true,
    });
    assert.equal(body.provider === "custom" && body.availableAtBuild, true);
  });

  it("refuses build flags for other providers", () => {
    assert.throws(
      () =>
        toCreateIdentityBody("aws", {
          roleArn: "arn:aws:iam::111111111111:role/app",
          build: true,
        }),
      CliError,
    );
  });

  it("says which flag a provider is missing", () => {
    assert.throws(
      () => toCreateIdentityBody("azure", { tenantId: "t" }),
      /needs --client-id/,
    );
    assert.throws(
      () => toCreateIdentityBody("custom", { audience: "a" }),
      /needs --name/,
    );
  });
});

describe("resolveSetupTarget", () => {
  it("takes the identity of that name", () => {
    assert.deepEqual(resolveSetupTarget("vault", ["vault"], {}), {
      kind: "identity",
      name: "vault",
    });
  });

  it("takes the provider form when its settings are given, even if an identity has that name", () => {
    assert.deepEqual(resolveSetupTarget("aws", ["aws"], { roleArn: "arn" }), {
      kind: "provider",
      provider: "aws",
    });
    assert.deepEqual(resolveSetupTarget("aws", ["aws"], {}), {
      kind: "identity",
      name: "aws",
    });
    assert.deepEqual(resolveSetupTarget("gcp", [], {}), {
      kind: "provider",
      provider: "gcp",
    });
  });

  it("says when the target is neither, as not found", () => {
    assert.throws(
      () => resolveSetupTarget("vualt", ["vault"], {}),
      (error: unknown) =>
        error instanceof CliError && error.exitCode === EXIT.notFound,
    );
  });
});
