import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { memberByEmail } from "./projects.contributors.helpers";

describe("memberByEmail", () => {
  const members = [
    { userId: "u1", user: { email: "ada@example.com" } },
    { userId: "u2", user: { email: "ada.lovelace@example.com" } },
  ];

  it("picks the exact email among the search's matches, ignoring case", () => {
    assert.equal(memberByEmail(members, "ADA@example.com").userId, "u1");
  });

  it("refuses an email that only partly matches", () => {
    assert.throws(
      () => memberByEmail(members, "lovelace@example.com"),
      /not a member of the organization/,
    );
  });
});
