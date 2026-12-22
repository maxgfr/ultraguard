// REMEDIATION.md's order is a safety property: revoking a stolen token first is what gh-token-monitor
// (ChainDrop, August 2026; tensorlake, October 2026) waits for to delete the home folder.
import { describe, expect, it } from "vitest";
import { renderRemediation } from "../src/report.js";
import type { Finding } from "../src/types.js";
import { verdicts } from "../src/verdict.js";

describe("remediation order", () => {
  const f = (over: Partial<Finding>): Finding => ({
    id: "F1",
    surface: "host",
    severity: "compromised",
    subject: "/h/.config/gh-token-monitor",
    title: "Folder matches",
    evidence: { kind: "file", ref: "/h/x" },
    key: "k",
    ...over,
  });
  const render = (findings: Finding[]) => {
    const results = (["github:account", "github:repos", "host", "deps", "cloud"] as const).map((surface) => ({
      surface,
      scanned: true,
      stats: {},
      startedAt: "",
    }));
    return renderRemediation(findings, verdicts(findings, [], results), [], []);
  };

  it("cleans the machine before any token is revoked: some worms wipe the home folder when their token stops working", () => {
    const md = render([f({}), f({ id: "F2", surface: "github:account", subject: "me", key: "k2" })]);
    const at = (re: RegExp) => md.search(re);
    expect(at(/Before you revoke/)).toBeGreaterThan(-1);
    expect(at(/Before you revoke/)).toBeLessThan(at(/This machine/));
    expect(at(/This machine/)).toBeLessThan(at(/settings\/tokens/));
    expect(md).toContain("gh-token-monitor");
    expect(md).toContain("https://isc.sans.edu/diary/33218");
  });

  it("warns for a hit account or malicious package alone, and stays quiet when nothing was hit", () => {
    expect(render([f({ surface: "github:account", subject: "me" })])).toMatch(/Before you revoke/);
    expect(render([f({ surface: "deps" })])).toMatch(/Before you revoke/);
    expect(render([f({ severity: "info" })])).not.toMatch(/Before you revoke/);
  });
});
