import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { equivalentCommand } from "./equivalentCommand";
import { defineInput } from "./input";
import type { InputSource, ResolvedInput } from "./resolveInputs";

/** a resolved input of the given attribute */
function resolved(
  attribute: string,
  text: string | string[],
  source: InputSource,
  secret = false,
): ResolvedInput {
  const spec = defineInput({
    name: attribute,
    noun: attribute,
    question: `Which ${attribute}?`,
    needs: [],
    secret,
  });
  return { spec, text, source };
}

describe("equivalentCommand", () => {
  it("adds every input the run settled to what was typed, arguments before options", () => {
    assert.equal(
      equivalentCommand(
        ["workloads", "logs", "--project", "shop", "--follow"],
        [
          resolved("org", "acme", "stored"),
          resolved("project", "shop", "given"),
          resolved("workload", "web", "asked"),
          resolved("stamp", "production.us", "only"),
        ],
        new Set(["workload"]),
      ),
      "singlegate workloads logs --project shop --follow web --org acme --stamp production.us",
    );
  });

  it("prints the flag an input is printed with right after it, and never a given input's", () => {
    const withTeam = (source: InputSource): ResolvedInput => ({
      ...resolved("project", "blog", source),
      extra: { flag: "--team", value: "Growth" },
    });
    assert.equal(
      equivalentCommand(
        ["workloads"],
        [withTeam("stored"), resolved("stamp", "production.us", "only")],
        new Set(),
      ),
      "singlegate workloads --project blog --team Growth --stamp production.us",
    );
    assert.equal(
      equivalentCommand(
        ["workloads", "--project", "blog", "--team", "growth"],
        [withTeam("given")],
        new Set(),
      ),
      "singlegate workloads --project blog --team growth",
    );
  });

  it("repeats a repeatable flag per value and types attributes in kebab case", () => {
    assert.equal(
      equivalentCommand(
        ["stamps", "teams"],
        [
          resolved("team", ["core", "web"], "asked"),
          resolved("mountPath", "/data", "asked"),
        ],
        new Set(),
      ),
      "singlegate stamps teams --team core --team web --mount-path /data",
    );
  });

  it("quotes what a shell would split or expand, in typed words and answers alike", () => {
    assert.equal(
      equivalentCommand(
        ["projects", "create", "--description", "it's $HOME"],
        [resolved("name", "My shop", "asked")],
        new Set(),
      ),
      "singlegate projects create --description 'it'\\''s $HOME' --name 'My shop'",
    );
  });

  it("keeps what was typed after -- last, where every word is taken as it is", () => {
    assert.equal(
      equivalentCommand(
        ["workloads", "run", "--timeout", "2h", "--", "node", "a.js", "--all"],
        [
          resolved("workload", "web", "asked"),
          resolved("stamp", "production.us", "only"),
          resolved("reason", "backfill orders", "asked"),
        ],
        new Set(["workload"]),
      ),
      "singlegate workloads run --timeout 2h web --stamp production.us --reason 'backfill orders' -- node a.js --all",
    );
  });

  it("writes an argument typed after one that was left out after the settled arguments", () => {
    assert.equal(
      equivalentCommand(
        ["workloads", "runs", "logs", "--follow"],
        [
          resolved("workload", "web", "asked"),
          resolved("stamp", "production.us", "only"),
          resolved("run", "0193b7a2-4c1e-7d3a-9f55-2b6c8e0a1d47", "given"),
        ],
        new Set(["workload", "run"]),
        [],
        ["0193b7a2-4c1e-7d3a-9f55-2b6c8e0a1d47"],
      ),
      "singlegate workloads runs logs --follow web 0193b7a2-4c1e-7d3a-9f55-2b6c8e0a1d47 --stamp production.us",
    );
  });

  it("never prints a secret: a placeholder stands for it", () => {
    const command = equivalentCommand(
      ["auth", "login"],
      [resolved("token", "sg_live_do-not-print", "asked", true)],
      new Set(),
      [{ flag: "--yes" }, { flag: "--from-file", value: "<file>" }],
    );
    assert.equal(
      command,
      "singlegate auth login --token <secret> --yes --from-file <file>",
    );
    assert.ok(!command.includes("do-not-print"));
  });
});
