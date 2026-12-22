// `check` used to verify citation ids only: "[F1] the stealer called 203.0.113.77" passed whatever F1 says.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkAnswer } from "../src/check.js";
import { renderReport } from "../src/report.js";
import { Run } from "../src/run.js";
import { SURFACES } from "../src/types.js";
import { tmp } from "./helpers.js";

const HASH = "9fc2570b7cef51c1b8df116d144d11ff4096357be7d2c4c6367cfc2509cf1bcc";

function swept(): Run {
  const run = new Run(tmp("ug-facts-"));
  mkdirSync(join(run.dir, "sources"));
  run.writeText("sources/S1.md", `The C2 is 194.150.166[.]244. Payload: ${HASH}. It exploits CVE-2026-1111.\n`);
  run.addSource({ url: "https://e.example/a", fetchedAt: "2026-11-01T00:00:00Z", origin: "web", file: "sources/S1.md" });
  for (const surface of SURFACES) {
    const hit = surface === "host";
    run.recordSurface(
      { surface, scanned: true, stats: {}, startedAt: "" },
      hit
        ? [
            {
              surface,
              severity: "compromised",
              subject: "/Library/LaunchAgents/com.user.gh-token-monitor.plist",
              title: "Startup item com.user.gh-token-monitor matches",
              at: "2026-11-12T10:00:00Z",
              evidence: { kind: "file", ref: "/x" },
              key: "k",
            },
          ]
        : [],
      [],
    );
  }
  return run;
}
const answer = (extra: string) =>
  `Machine: COMPROMISED [F1]. ${extra}\n\nGitHub account: CLEAN. GitHub repositories: CLEAN. Dependencies: CLEAN. Cloud: CLEAN.\n`;

describe("check: indicators the answer states", () => {
  it("accepts those of the run and its sources, defanged or not, and local addresses", () => {
    expect(
      checkAnswer(swept(), answer(`It calls 194.150.166.244 (194.150.166[.]244), not 127.0.0.1; payload \`${HASH.toUpperCase()}\`, CVE-2026-1111 [S1].`)),
    ).toEqual([]);
  });

  it("refuses an address, a hash or a CVE that is nowhere in the run", () => {
    const run = swept();
    for (const invented of ["203.0.113.77", "ab".repeat(32), "CVE-2026-9999"]) {
      const p = checkAnswer(run, answer(`It is linked to ${invented} [F1].`));
      expect(
        p.map((x) => x.rule),
        invented,
      ).toEqual(["unknown-indicator"]);
      expect(p[0]?.message).toContain(invented);
    }
  });

  it("accepts one the reader saw elsewhere and noted in the run", () => {
    const run = swept();
    run.writeText("notes.md", "CI log of run 12: connection to 203.0.113.77\n");
    expect(checkAnswer(run, answer("The CI log shows 203.0.113.77 [F1]."))).toEqual([]);
  });
});

it("the timeline keeps the words after a path named like a credential", () => {
  const run = swept();
  const { report } = renderReport(run);
  run.writeText("REPORT.md", report);
  const written = readFileSync(run.path("REPORT.md"), "utf8");
  const line = written.split("\n").find((l) => l.startsWith("- 2026-11-12"));
  expect(line).toContain("Startup item com.user.gh-token-monitor matches [F1]");

  expect(line).not.toMatch(/omitted/);
});
