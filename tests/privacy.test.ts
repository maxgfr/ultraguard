import { statSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Run } from "../src/run.js";
import { macosLoginInventory, parseLoginItems } from "../src/scan/macos-login.js";
import { verdicts } from "../src/verdict.js";
import { scanGithub } from "../src/scan/github.js";
import { scanAgents } from "../src/scan/agents.js";
import { AIKIDO_IOCS, fakeGh, tmp } from "./helpers.js";
import { mkdirSync, writeFileSync } from "node:fs";

describe("private reports", () => {
  it("creates private run artifacts and omits unstructured credential-bearing inputs", () => {
    const dir = join(tmp(), "private");
    const run = new Run(dir);
    const secret = "synthetic-value-not-a-credential";
    run.write("host-inventory.json", {
      startupItems: [{ command: secret, executable: "/bin/example" }],
      agents: { mcpServers: [{ args: [secret], env: { SECRET: secret } }] },
    });
    run.recordSurface(
      { surface: "host", scanned: true, stats: {}, startedAt: "" },
      [
        {
          surface: "host",
          severity: "suspicious",
          subject: "example",
          key: "example",
          title: "Example",
          evidence: { kind: "file", ref: "/example", excerpt: secret },
        },
      ],
      [],
    );
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    for (const name of ["host-inventory.json", "findings.json", "surfaces.json"]) {
      const path = run.path(name);
      expect(statSync(path).mode & 0o777).toBe(0o600);
      expect(readFileSync(path, "utf8")).not.toContain(secret);
    }
    expect(run.findings()[0]?.evidence.ref).toBe("/example");
  });

  it("makes partial coverage explicit even when no findings match", () => {
    const v = verdicts([], [{ surface: "host", what: "files", why: "unreadable" }], [{ surface: "host", scanned: true, startedAt: "", stats: {} }]);
    expect(v.find((x) => x.surface === "host")).toMatchObject({ verdict: "CLEAN", coverage: "partial" });
  });
});

describe("limited personal audit", () => {
  it("does not list or query repositories in account-only mode", async () => {
    const gh = fakeGh({
      user: { login: "me" },
      "user/keys": [],
      "user/gpg_keys": [],
      "search/issues": { items: [] },
      "search/commits": { items: [] },
      "users/me/events": [],
    });
    const result = await scanGithub(AIKIDO_IOCS, gh, { accountOnly: true, now: new Date("2026-11-12T12:00:00Z") });
    expect(result.account.result.scanned).toBe(true);
    expect(result.repos.result.scanned).toBe(false);
    expect(gh.calls.some((x) => /^(?:user\/repos|repos\/|search\/code)/.test(x))).toBe(false);
  });

  it("records background identifiers and extension count without command arguments", async () => {
    const fixture =
      "UUID: example\n  Identifier: com.example.tool\n  Team Identifier: ABC123\n  Disposition: [enabled, allowed]\n  Executable Path: /private/sensitive";
    expect(parseLoginItems(fixture)).toEqual([{ identifier: "com.example.tool", team: "ABC123", disposition: "[enabled, allowed]" }]);
    const result = await macosLoginInventory(async (cmd) => ({ ok: true, status: 0, stderr: "", stdout: cmd === "sfltool" ? fixture : "0 extension(s)" }));
    expect(result.stats).toEqual({ backgroundItems: 1, systemExtensions: 0 });
    expect(result.gaps).toEqual([]);
  });

  it("recognizes OpenCode MCP definitions without launching them", () => {
    const home = tmp();
    const folder = join(home, ".config/opencode");
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, "opencode.json"),
      JSON.stringify({ mcp: { demo: { type: "local", command: ["npx", "-y", "demo-package"], environment: { SECRET: "synthetic" } } } }),
    );
    const result = scanAgents(home, [], { content: [], pkg: [] });
    expect(result.inventory.mcpServers[0]).toMatchObject({ name: "demo", package: { name: "demo-package" } });
    expect(result.inventory.mcpServers[0]?.env).toBeUndefined();
  });
});
