// A check that got no answer is UNKNOWN, exits 20 and leaves the routine's
// sources pending: never CLEAN.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main, setRegistryGet, setRunner } from "../src/cli.js";
import { Run } from "../src/run.js";
import { defaultRunner, type Runner } from "../src/runner.js";
import { FEED_FILES, scanDeps } from "../src/scan/deps.js";
import { walk } from "../src/scan/walk.js";
import type { IocFile, Surface } from "../src/types.js";
import { EXIT_INCOMPLETE } from "../src/watch.js";
import { fakeGh, tmp } from "./helpers.js";

const put = (root: string, rel: string, body: string) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body);
  return p;
};
const lock = (name: string, version: string) => JSON.stringify({ name: "x", lockfileVersion: 3, packages: { "": {}, [`node_modules/${name}`]: { version } } });

/** A campaign that names a domain only: the advisory feeds are all that lockfiles can be compared with. */
const DOMAIN_ONLY = {
  campaigns: [{ id: "c2", title: "c2", since: "2026-11-01", sources: ["S1"], indicators: [{ type: "domain", value: "evil.example", source: "S1" }] }],
} as unknown as IocFile;

function run(): Run {
  const r = new Run(tmp("ug-out-"));
  put(r.dir, "sources/S1.md", "It calls evil[.]example.\n");
  r.addSource({ url: "https://e.example/a", fetchedAt: "2026-11-02T00:00:00Z", origin: "web", file: "sources/S1.md" });
  r.write("iocs.json", DOMAIN_ONLY);
  return r;
}

function capture(): string[] {
  const out: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((s) => !!out.push(String(s)));
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  return out;
}

/** package-checker answering `status` with this report; every other command is missing. */
const checkerRunner =
  (status: number, report?: unknown): Runner =>
  async (_cmd, args) => {
    const at = args.indexOf("--export-json");
    if (at < 0) return { ok: false, status: 1, stdout: "", stderr: "", missing: true };
    if (report) writeFileSync(args[at + 1] as string, JSON.stringify(report));
    return { ok: status === 0, status, stdout: "", stderr: "" };
  };
const feed = (kind: string, status: string) => ({ ecosystem: "npm", kind, status, entries: status === "loaded" ? 10 : 0 });

afterEach(() => {
  setRunner(defaultRunner);
  vi.restoreAllMocks();
});

const deps = (r: Run) =>
  (JSON.parse(readFileSync(r.path("verdicts.json"), "utf8")) as { surface: Surface; verdict: string }[]).find((v) => v.surface === "deps");
const sweepDeps = (r: Run, root: string, ...more: string[]) => main(["sweep", "--surfaces", "deps", "--out", r.dir, "--roots", root, ...more]);

describe("the advisory feeds", () => {
  const cases: [string, Runner][] = [
    [
      "both feeds unavailable (exit 3)",
      checkerRunner(3, {
        vulnerabilities: [],
        incomplete: true,
        incomplete_reasons: ["the osv feed could not be loaded"],
        sources: [feed("ghsa", "failed"), feed("osv", "failed")],
      }),
    ],
    [
      "only the CVE feed loaded: it holds no malicious package",
      checkerRunner(3, {
        vulnerabilities: [],
        incomplete: true,
        incomplete_reasons: ["the osv feed could not be loaded"],
        sources: [feed("ghsa", "loaded"), feed("osv", "failed")],
      }),
    ],
    ["exit 3 and nothing said of the feeds", checkerRunner(3, { vulnerabilities: [] })],
    ["exit 0 without a report", checkerRunner(0)],
    ["a report without a list of vulnerabilities", checkerRunner(0, { error: "out of memory" })],
  ];
  it.each(cases)("%s: UNKNOWN, exit 20, and the source stays pending", async (_name, runner) => {
    const root = tmp("ug-adv-");
    put(root, "app/package-lock.json", lock("a", "1.0.0"));
    const r = run();
    setRunner(runner);
    const out = capture();
    expect(await sweepDeps(r, root, "--no-registry")).toBe(EXIT_INCOMPLETE);
    expect(deps(r)?.verdict).toBe("UNKNOWN");
    expect(out.join("")).toContain("deps NOT CHECKED");
    expect(await main(["watch", "commit", "--out", r.dir])).toBe(EXIT_INCOMPLETE);
    expect(JSON.parse(readFileSync(join(process.env.ULTRAGUARD_HOME as string, "state.json"), "utf8")).handled).toEqual([]);
  });

  it("loaded feeds that name nothing are CLEAN, exit 0", async () => {
    const root = tmp("ug-adv2-");
    put(root, "app/package-lock.json", lock("a", "1.0.0"));
    const r = run();
    setRunner(checkerRunner(0, { vulnerabilities: [], sources: [feed("ghsa", "loaded"), feed("osv", "loaded")] }));
    capture();
    expect(await sweepDeps(r, root, "--no-registry")).toBe(0);
    expect(deps(r)?.verdict).toBe("CLEAN");
  });
});

describe("the npm registry", () => {
  const search = { ok: true, status: 200, data: { objects: [{ package: { name: "mine" } }] } };
  it.each([
    ["the metadata of every package is refused", async (url: string) => (url.includes("/-/v1/search") ? search : { ok: false, status: 503 })],
    ["the search itself is refused", async () => ({ ok: false, status: 503 })],
  ])("%s: UNKNOWN and exit 20, even with no lockfile to read", async (_name, get) => {
    const r = run();
    setRunner(checkerRunner(0, { vulnerabilities: [] }));
    setRegistryGet(get);
    capture();
    expect(await sweepDeps(r, tmp("ug-reg-"), "--no-osv", "--npm-user", "dev")).toBe(EXIT_INCOMPLETE);
    expect(deps(r)?.verdict).toBe("UNKNOWN");
    expect(await main(["watch", "commit", "--out", r.dir])).toBe(EXIT_INCOMPLETE);
  });

  it("a registry that answers is a scan: CLEAN", async () => {
    const r = run();
    setRunner(checkerRunner(0, { vulnerabilities: [] }));
    setRegistryGet(async (url) =>
      url.includes("/-/v1/search") ? search : { ok: true, status: 200, data: { time: { "1.0.0": "2020-01-01T00:00:00Z" }, versions: {} } },
    );
    capture();
    expect(await sweepDeps(r, tmp("ug-reg2-"), "--no-osv", "--npm-user", "dev")).toBe(0);
    expect(deps(r)?.verdict).toBe("CLEAN");
  });
});

describe("the documented flow", () => {
  it("ioc set, sweep, report, check and watch commit all pass when every check got an answer", async () => {
    const root = tmp("ug-flow-");
    put(root, "app/package-lock.json", lock("a", "1.0.0"));
    const r = run();
    const file = put(tmp(), "iocs.json", JSON.stringify(DOMAIN_ONLY));
    setRunner(
      fakeGh(
        {
          user: { login: "me" },
          "search/issues": { items: [] },
          "search/commits": { items: [] },
          "users/me/events": [],
          "user/keys": [],
          "user/gpg_keys": [],
          rate_limit: { resources: { core: { remaining: 5000 } } },
          "user/repos": [],
        },
        checkerRunner(0, { vulnerabilities: [], sources: [feed("ghsa", "loaded"), feed("osv", "loaded")] }),
      ),
    );
    const out = capture();
    expect(await main(["ioc", "set", "--file", file, "--out", r.dir])).toBe(0);
    expect(await main(["sweep", "--surfaces", "github,deps,cloud", "--out", r.dir, "--roots", root, "--no-registry"])).toBe(0);
    expect(await main(["report", "--out", r.dir])).toBe(0);
    const answer = put(
      tmp(),
      "ANSWER.md",
      "# ultraguard: the c2 campaign\n\n- GitHub account: CLEAN\n- GitHub repositories: CLEAN\n- This machine: UNKNOWN, not scanned\n- Dependencies: CLEAN\n- Cloud: UNKNOWN, no CLI installed\n\n## Coverage\n\nNot checked: this machine and the cloud.\n",
    );
    out.length = 0;
    expect(await main(["check", answer, "--out", r.dir]), out.join("")).toBe(0);
    expect(await main(["watch", "commit", "--out", r.dir]), out.join("")).toBe(0);
  });
});

describe("a surface that was asked for and not read", () => {
  it("cloud: a CLI that is logged out exits 20, no CLI at all exits 0", async () => {
    const r = run();
    capture();
    setRunner(async (cmd) =>
      cmd === "aws" ? { ok: false, status: 255, stdout: "", stderr: "expired" } : { ok: false, status: 1, stdout: "", stderr: "", missing: true },
    );
    expect(await main(["scan", "cloud", "--out", r.dir])).toBe(EXIT_INCOMPLETE);
    setRunner(async () => ({ ok: false, status: 1, stdout: "", stderr: "", missing: true }));
    expect(await main(["scan", "cloud", "--out", r.dir])).toBe(0);
  });
});

describe("the vendored package-checker, on a local copy of the feeds", () => {
  it("finds a malicious package of the OSV feed, and no other", async () => {
    // No network: every feed file is here, and a curl that would leave a trace comes first on the PATH.
    const feeds = tmp("ug-feeds-");
    for (const f of FEED_FILES)
      put(feeds, f, f === "osv.purl" ? "pkg:npm/flatmap-stream@0.1.1?severity=critical&id=MAL-2025-20690\n" : "pkg:npm/ultraguard-placeholder@0.0.1\n");
    const bin = tmp("ug-bin-");
    const trace = join(bin, "called");
    const curl = put(bin, "curl", `#!/bin/sh\necho "$@" >> '${trace}'\nexit 6\n`);
    chmodSync(curl, 0o755);
    const root = tmp("ug-real-");
    const bad = put(root, "a/bad/package-lock.json", lock("flatmap-stream", "0.1.1"));
    put(root, "b/good/package-lock.json", lock("flatmap-stream", "0.1.0"));
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      const s = await scanDeps(DOMAIN_ONLY, walk([root]), new Run(tmp()), { runner: defaultRunner, roots: [root], feedDir: feeds });
      expect(s.gaps.filter((g) => g.why.startsWith("package-checker"))).toEqual([]);
      expect(s.findings.filter((f) => f.severity === "compromised").map((f) => f.subject)).toEqual([bad]);
      expect(s.result.scanned).toBe(true);
    } finally {
      process.env.PATH = path;
    }
    expect(existsSync(trace)).toBe(false);
  }, 60_000);
});
