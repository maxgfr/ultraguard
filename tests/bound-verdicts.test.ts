// A verdict, an indicator and a statement of the answer count only for what
// they were checked against: the indicators as they are now, the page they cite,
// the exact address or claim.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAnswer } from "../src/check.js";
import { main, setRunner } from "../src/cli.js";
import { unstatedIndicators } from "../src/ioc.js";
import { Run } from "../src/run.js";
import { defaultRunner } from "../src/runner.js";
import { type Indicator, type IocFile, SURFACES } from "../src/types.js";
import { EXIT_INCOMPLETE } from "../src/watch.js";
import { tmp } from "./helpers.js";

const iocs = (...indicators: unknown[]) =>
  ({
    campaigns: [{ id: "c", title: "c", since: "2026-11-01", sources: ["S1"], indicators: indicators.map((i) => ({ source: "S1", ...(i as object) })) }],
  }) as unknown as IocFile;
const A = { type: "domain", value: "evil.example" };
const B = { type: "domain", value: "worse.example" };

function newRun(page = "It calls evil[.]example, then worse[.]example and 192.0.2.123.\n"): Run {
  const run = new Run(tmp("ug-bound-"));
  mkdirSync(run.path("sources"));
  run.writeText("sources/S1.md", page);
  run.addSource({ url: "https://e.example/a", fetchedAt: "2026-11-02T00:00:00Z", origin: "web", file: "sources/S1.md" });
  run.write("iocs.json", iocs(A));
  return run;
}
const clean = (run: Run) => {
  for (const surface of SURFACES) run.recordSurface({ surface, scanned: true, stats: {}, startedAt: "" }, [], []);
};

const io = { out: [] as string[], err: [] as string[] };
async function cli(...args: string[]): Promise<number> {
  io.out = [];
  io.err = [];
  vi.spyOn(process.stdout, "write").mockImplementation((s) => !!io.out.push(String(s)));
  vi.spyOn(process.stderr, "write").mockImplementation((s) => !!io.err.push(String(s)));
  return main(args);
}
const set = (run: Run, file: IocFile) => {
  const p = join(tmp("ug-ioc-"), "iocs.json");
  writeFileSync(p, JSON.stringify(file));
  return cli("ioc", "set", "--file", p, "--out", run.dir);
};
const verdicts = async (run: Run) => {
  await cli("report", "--out", run.dir, "--json");
  return (JSON.parse(io.out.join("")) as { surface: string; verdict: string }[]).map((v) => v.verdict);
};

afterEach(() => {
  setRunner(defaultRunner);
  vi.restoreAllMocks();
});

describe("a verdict counts for the indicators it was computed from", () => {
  it("changed indicators make it UNKNOWN in the report, the answer check and the routine, until the next sweep", async () => {
    const run = newRun();
    clean(run);
    const answer = join(tmp(), "a.md");
    writeFileSync(answer, "GitHub account: CLEAN. GitHub repositories: CLEAN. Machine: CLEAN. Dependencies: CLEAN. Cloud: CLEAN.\n");
    expect(await verdicts(run)).toEqual(SURFACES.map(() => "CLEAN"));
    expect(await cli("check", answer, "--out", run.dir)).toBe(0);

    expect(await set(run, iocs(A, B))).toBe(0);
    expect(await verdicts(run)).toEqual(SURFACES.map(() => "UNKNOWN"));
    expect(readFileSync(run.path("REPORT.md"), "utf8")).toContain("the indicators changed since this scan");
    expect(await cli("check", answer, "--out", run.dir)).toBe(1);
    expect(await cli("watch", "commit", "--out", run.dir)).toBe(EXIT_INCOMPLETE);

    clean(run);
    expect(await verdicts(run)).toEqual(SURFACES.map(() => "CLEAN"));
    expect(await cli("watch", "commit", "--out", run.dir)).toBe(0);
  });

  it("the same indicators in another order, or a reworded title, change nothing", async () => {
    const run = newRun();
    run.write("iocs.json", iocs(A, B));
    clean(run);
    const same = iocs(B, A);
    (same.campaigns[0] as { title: string }).title = "reworded";
    expect(await set(run, same)).toBe(0);
    expect(await verdicts(run)).toEqual(SURFACES.map(() => "CLEAN"));
  });

  it("a narrower window, or another version of a package, is another question", async () => {
    const pkg = (versions: string[]) => iocs({ type: "package", ecosystem: "npm", value: "example-pkg", versions });
    const run = newRun("example-pkg 1.2.3 and 1.2.4 are malicious.\n");
    run.write("iocs.json", pkg(["1.2.4"]));
    clean(run);
    expect(await set(run, pkg(["1.2.3"]))).toBe(0);
    expect(new Set(await verdicts(run))).toEqual(new Set(["UNKNOWN"]));
  });

  it("a finding stays a finding", async () => {
    const run = newRun();
    clean(run);
    run.recordSurface(
      { surface: "host", scanned: true, stats: {}, startedAt: "" },
      [{ surface: "host", severity: "compromised", subject: "/x", title: "/x", evidence: { kind: "file", ref: "/x" }, key: "k" }],
      [],
    );
    expect(await set(run, iocs(B))).toBe(0);
    expect((await verdicts(run))[SURFACES.indexOf("host")]).toBe("COMPROMISED");
  });
});

describe("only the indicators ioc set accepts are scanned", () => {
  const nothing = async () => ({ ok: false, status: 1, stdout: "", stderr: "", missing: true });

  it("one written into iocs.json that its page does not state is refused by every command that uses it", async () => {
    const run = newRun();
    const invented = iocs({ type: "domain", value: "invented.example" });
    expect(await set(run, invented)).toBe(1);
    run.write("iocs.json", invented);
    setRunner(nothing);
    for (const args of [
      ["scan", "cloud"],
      ["sweep", "--surfaces", "cloud"],
      ["watch", "commit"],
    ]) {
      expect(await cli(...args, "--out", run.dir), args.join(" ")).toBe(2);
      expect(io.err.join("")).toContain("does not validate");
    }
    expect(run.surfaces()).toEqual([]);
  });

  it("a page whose saved text is gone vouches for nothing", async () => {
    const run = newRun();
    rmSync(run.path("sources/S1.md"));
    expect(await set(run, iocs(A))).toBe(1);
    expect(io.out.join("")).toContain("the text of S1 is missing");
    setRunner(nothing);
    expect(await cli("scan", "cloud", "--out", run.dir)).toBe(2);
  });

  it("a page states an indicator whole: a longer address, name or hash is another one", () => {
    const h = "9fc2570b7cef51c1b8df116d144d11ff4096357be7d2c4c6367cfc2509cf1bcc";
    const problems = (ind: Partial<Indicator>, page: string) => unstatedIndicators(iocs(ind), () => page).problems.length;
    const cases: [Partial<Indicator>, string, string][] = [
      [{ type: "ip", value: "192.0.2.1" }, "C2 192.0.2.123", "C2 192.0.2[.]1:443."],
      [{ type: "ip", value: "2001:db8::1" }, "C2 2001:db8::1f", "C2 [2001:db8::1]:443"],
      [{ type: "domain", value: "evil.com" }, "see notevil.com and evil.com.br", "see cdn.evil[.]com."],
      [{ type: "package", ecosystem: "npm", value: "lodash" }, "the lodash-utils package", "lodash@4.17.99, malicious"],
      [{ type: "sha256", value: h }, `a${h}`, `sha256:${h}`],
      [{ type: "launchd_label", value: "com.user.agent" }, "com.user.agent2", "~/Library/LaunchAgents/com.user.agent.plist"],
    ];
    for (const [ind, other, own] of cases) {
      expect(problems(ind, other), `${ind.value} in "${other}"`).toBe(1);
      expect(problems(ind, own), `${ind.value} in "${own}"`).toBe(0);
    }
    // A value the page wraps over two lines is still there.
    expect(problems({ type: "sha256", value: h }, `${h.slice(0, 40)}\n${h.slice(40)}`)).toBe(0);
  });
});

describe("check: headings and facts", () => {
  function hit(): Run {
    const run = newRun();
    clean(run);
    run.recordSurface(
      { surface: "host", scanned: true, stats: {}, startedAt: "" },
      [{ surface: "host", severity: "compromised", subject: "/x", title: "File /x", evidence: { kind: "file", ref: "/x" }, key: "k" }],
      [],
    );
    return run;
  }
  const REST = "GitHub account: CLEAN. GitHub repositories: CLEAN. Dependencies: CLEAN. Cloud: CLEAN.\n";
  const rules = (run: Run, text: string) => checkAnswer(run, text).map((p) => p.rule);

  it("a heading that claims a compromise needs a citation in its section", () => {
    const run = hit();
    const verdict = `## Verdicts\n\nMachine: COMPROMISED [F1]. ${REST}`;
    expect(rules(run, `# Your host was compromised\n\nRead on.\n\n# Verdicts\n\nMachine: COMPROMISED [F1]. ${REST}`)).toEqual(["uncited-claim"]);
    expect(rules(run, `# Your host was compromised [F1]\n\nRead on.\n\n${verdict}`)).toEqual([]);
    // The section under it grounds it.
    expect(rules(run, `# Your host was compromised\n\nRead on.\n\n${verdict}`)).toEqual([]);
  });

  it("a heading that asks, or names the attack, claims nothing", () => {
    const run = hit();
    for (const h of [
      "Was your machine compromised?",
      "Compromised GitHub accounts",
      "Verdict: your account was not compromised",
      "ultraguard: the AMOS campaign",
    ])
      expect(rules(run, `# ${h}\n\nRead on.\n\n# Verdicts\n\nMachine: COMPROMISED [F1]. ${REST}`), h).toEqual([]);
  });

  it("the compromise of another surface does not ground it", () => {
    const run = hit();
    const verdicts = `\n\nMachine: COMPROMISED [F1]. ${REST}`;
    expect(rules(run, `# Your cloud account was exposed${verdicts}`)).toEqual(["uncited-claim"]);
    expect(rules(run, `# Your machine was compromised${verdicts}`)).toEqual([]);
    expect(rules(run, `# You were compromised${verdicts}`)).toEqual([]);
  });

  it("an address, a CVE or a hash is the one of the run, not the start of a longer one", () => {
    const run = hit();
    const say = (x: string) => rules(run, `Machine: COMPROMISED [F1]. It called ${x} [F1].\n\n${REST}`);
    expect(say("192.0.2.123")).toEqual([]);
    expect(say("192.0.2.1")).toEqual(["unknown-indicator"]);
    expect(say("92.0.2.123")).toEqual(["unknown-indicator"]);
    run.writeText("notes.md", "CI log: CVE-2026-12345\n");
    expect(say("CVE-2026-1234")).toEqual(["unknown-indicator"]);
  });
});
