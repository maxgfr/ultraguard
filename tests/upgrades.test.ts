// The version an upgrade goes to is compared with the advisory feeds too: a fix can have a vulnerability of its own.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main, setFeedGet, setRunner } from "../src/cli.js";
import { defaultRunner, type Runner } from "../src/runner.js";
import type { CheckerVuln } from "../src/scan/deps.js";
import { AIKIDO_IOCS, aikidoRun, tmp } from "./helpers.js";

afterEach(() => {
  setRunner(defaultRunner);
  vi.restoreAllMocks();
});

type Advisories = Record<string, CheckerVuln["advisories"]>;

/** A project that locks `demo` (and its scan), with a fake package-checker that knows the advisories of each version. */
async function scan(advisories: Advisories, opts: { feeds?: boolean; upgradesExit?: number; failAfter?: number } = {}) {
  const home = tmp("ug-up-");
  const root = join(home, "app");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { demo: "^1" } }));
  const lock = join(root, "package-lock.json");
  writeFileSync(lock, JSON.stringify({ lockfileVersion: 3, packages: { "": {}, "node_modules/demo": { version: "1.0.0" } } }));
  execFileSync("git", ["init", "-q", "-b", "main", root]);
  execFileSync("git", ["-C", root, "add", "-A"]);
  execFileSync("git", ["-C", root, "-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "init"]);
  const state = tmp("ug-ups-");
  if (opts.feeds !== false) {
    mkdirSync(join(state, "package-checker/data"), { recursive: true });
    writeFileSync(join(state, "package-checker/data/osv.purl"), "# generated: 2026-12-24T00:00:00Z\n");
  }
  const compared: string[] = [];
  let comparisons = 0;
  const runner: Runner = async (cmd, args, o) => {
    if (cmd === "git") return defaultRunner(cmd, args, o);
    if (cmd === "npm") return { ok: true, status: 0, stdout: "11.0.0", stderr: "" };
    if (cmd !== "bash") return { ok: false, status: 127, stdout: "", stderr: "", missing: true };
    if (args.includes("--update-feeds")) return { ok: true, status: 0, stdout: "Updated 0 of 0 feed(s)\n", stderr: "" };
    const at = args.indexOf("--sbom");
    const file = at < 0 ? lock : (args[at + 1] as string);
    const purls: string[] = at < 0 ? ["pkg:npm/demo@1.0.0"] : JSON.parse(readFileSync(file, "utf8")).components.map((c: { purl: string }) => c.purl);
    if (at >= 0 && ++comparisons > (opts.failAfter ?? Infinity)) return { ok: false, status: 124, stdout: "", stderr: "timed out" };
    if (at >= 0) compared.push(...purls);
    const vulnerabilities = purls.flatMap((p) => {
      const version = p.split("@").at(-1) as string;
      return advisories[version] ? [{ name: "demo", version, file, ecosystem: "npm", severity: "high", advisories: advisories[version] }] : [];
    });
    writeFileSync(args[args.indexOf("--export-json") + 1] as string, JSON.stringify({ vulnerabilities }));
    return { ok: false, status: at < 0 ? 1 : (opts.upgradesExit ?? 1), stdout: "", stderr: "" };
  };
  const run = aikidoRun();
  run.write("iocs.json", { campaigns: AIKIDO_IOCS.campaigns.map((c) => ({ ...c, indicators: c.indicators.filter((i) => i.type !== "package") })) });
  setRunner(runner);
  setFeedGet(async () => ({ ok: false, status: 0, error: "offline" }));
  const out: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    out.push(String(s));
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  expect(await main(["scan", "deps", "--out", run.dir, "--roots", home, "--no-registry", "--no-update", "--state", state])).toBe(0);
  const print = async (...args: string[]) => {
    out.length = 0;
    expect(await main([...args, "--out", run.dir, "--project", root, "--state", state])).toBe(0);
    return out.join("");
  };
  return { fixes: await print("fixes"), fix: opts.failAfter ? "" : await print("fix"), gaps: run.gaps().map((g) => g.what), compared };
}

const adv = (cve: string, fix = "") => ({ severity: "high", cve, fix });

describe("the version to upgrade to", () => {
  it("is the smallest one with no known vulnerability, not the first that closes the reported one", async () => {
    const r = await scan({
      "1.0.0": [adv("CVE-2026-1", "1.0.1")],
      "1.0.1": [adv("CVE-2026-2", "1.0.3"), adv("CVE-2026-3", "1.1.0")],
      "1.0.3": [adv("CVE-2026-3", "1.1.0")],
      "1.1.0": [adv("CVE-2026-4", "2.0.0"), adv("CVE-2026-5", "1.1.2")],
    });
    expect(r.fixes).toContain("npm install demo@1.1.2");
    expect(r.fixes).toContain("demo 1.0.0 -> 1.1.2 (direct): closes CVE-2026-1");
    expect(r.fixes).not.toContain("Not compared");
    expect(r.fix).toContain("npm install demo@1.1.2");
    expect(r.fix).not.toContain("Note: ");
    // Nothing is compared twice
    expect(r.compared).toEqual(["1.0.0", "1.0.1", "1.0.3", "1.1.0", "2.0.0", "1.1.2"].map((v) => `pkg:npm/demo@${v}`));
  });

  it("stays the first one when that one has none", async () => {
    const r = await scan({ "1.0.0": [adv("CVE-2026-1", "1.0.1")] });
    expect(r.fixes).toContain("npm install demo@1.0.1");
    expect(r.fixes).not.toContain("known version");
    expect(r.gaps).not.toContain("whether the versions to upgrade to have known vulnerabilities themselves");
  });

  it("says plainly when no known version is without one", async () => {
    const r = await scan({ "1.0.0": [adv("CVE-2026-1", "1.0.1")], "1.0.1": [adv("CVE-2026-2", "1.0.2")], "1.0.2": [adv("CVE-2026-3")] });
    const note = "no known version of demo is without a known vulnerability: 1.0.1 still has CVE-2026-2";
    expect(r.fixes).toContain(`demo 1.0.0 -> 1.0.1 (direct): closes CVE-2026-1. ${note}`);
    expect(r.fix).toContain(`Note: ${note}`);
  });

  it("is never a malicious one", async () => {
    const mal = [{ severity: "critical", id: "MAL-2026-1", fix: "1.0.2" }];
    const r = await scan({ "1.0.0": [adv("CVE-2026-1", "1.0.1")], "1.0.1": mal, "1.0.2": [adv("CVE-2026-3")] });
    expect(r.fix).toContain("npm install demo@1.0.2");
    expect(r.fix).toContain("1.0.2 still has CVE-2026-3");
  });

  it("is said not to be compared when the feeds could not be read", async () => {
    for (const opts of [{ feeds: false }, { upgradesExit: 3 }, { upgradesExit: 2 }]) {
      const r = await scan({ "1.0.0": [adv("CVE-2026-1", "1.0.1")] }, opts);
      expect(r.fixes).toContain("npm install demo@1.0.1");
      expect(r.fixes).toContain("**Not compared with the advisory feeds**, so they may have a known vulnerability themselves: demo 1.0.1.");
      expect(r.fix).toContain("Note: demo 1.0.1 was not compared with the advisory feeds");
      expect(r.gaps).toContain("whether the versions to upgrade to have known vulnerabilities themselves");
    }
  });

  it("is not one already known to be malicious when the rest could not be compared", async () => {
    const mal = [{ severity: "critical", id: "MAL-2026-1", fix: "1.0.2" }];
    const r = await scan({ "1.0.0": [adv("CVE-2026-1", "1.0.1")], "1.0.1": mal }, { failAfter: 1 });
    expect(r.fixes).not.toContain("demo@1.0.1");
    expect(r.gaps).toContain("whether the versions to upgrade to have known vulnerabilities themselves");
  });
});
