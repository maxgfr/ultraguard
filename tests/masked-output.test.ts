// What a command of this machine printed is quoted with its credentials masked,
// in every output; a dry run writes nothing, its caches included.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main, setFeedGet, setRunner } from "../src/cli.js";
import { redact } from "../src/privacy.js";
import { Run } from "../src/run.js";
import { defaultRunner, type Runner } from "../src/runner.js";
import { aikidoRun, tmp } from "./helpers.js";

const MARKER = "DEMO_MARKER_5512";
// Built in two parts: a sample that looks like a real token is refused by push protection.
const TOKENISH = `${"ghp"}_${"A1b2".repeat(9)}`;

const io = { out: "", err: "" };
async function cli(...args: string[]): Promise<number> {
  io.out = "";
  io.err = "";
  vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    io.out += String(s);
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((s) => {
    io.err += String(s);
    return true;
  });
  return main(args);
}
afterEach(() => {
  setRunner(defaultRunner);
  vi.restoreAllMocks();
});

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });

describe("a secret a command printed", () => {
  const failing: Runner = async (cmd) =>
    cmd === "gh" || cmd === "aws"
      ? { ok: false, status: 1, stdout: "", stderr: `request failed: token=${MARKER} ${TOKENISH}` }
      : { ok: false, status: 1, stdout: "", stderr: "", missing: true };

  it.each([
    ["scan github --json", ["scan", "github", "--json"]],
    ["scan github", ["scan", "github"]],
    ["sweep --json", ["sweep", "--surfaces", "github,cloud", "--json"]],
    ["sweep", ["sweep", "--surfaces", "github,cloud"]],
  ])("%s: is in no output and no file, and the JSON still parses", async (_name, args) => {
    const run = aikidoRun();
    setRunner(failing);
    await cli(...args, "--out", run.dir);
    if (args.includes("--json")) expect(() => JSON.parse(io.out)).not.toThrow();
    for (const text of [io.out, io.err, ...files(run.dir).map((f) => readFileSync(f, "utf8"))]) {
      expect(text).not.toContain(MARKER);
      expect(text).not.toContain(TOKENISH);
    }
    expect(io.out).toContain("credential omitted");
  });

  it("nor is one in an error", async () => {
    const run = aikidoRun();
    writeFileSync(run.path("iocs.json"), JSON.stringify({ campaigns: [{ id: `token=${MARKER}` }] }));
    expect(await cli("scan", "cloud", "--out", join(tmp(), `password=${MARKER}`))).toBe(2);
    expect(io.err).not.toContain(MARKER);
  });

  it("masking twice changes nothing", () => {
    for (const s of [`token=${MARKER}`, `Authorization: Bearer ${MARKER}`, `password: "${MARKER} x", next`, `https://me:${MARKER}@host/x`, TOKENISH]) {
      const once = redact(s);
      expect(once).not.toContain(MARKER);
      expect(redact(once)).toBe(once);
    }
  });
});

describe("fix without --apply", () => {
  it("writes nothing, not even the feeds it downloads to rank an older run", async () => {
    const run = new Run(tmp("ug-dry-"));
    const root = join(tmp("ug-dry-code-"), "app");
    mkdirSync(root, { recursive: true });
    const lock = join(root, "package-lock.json");
    writeFileSync(lock, "{}");
    run.write("deps-vulnerabilities.json", {
      vulnerabilities: [
        {
          name: "tar",
          version: "7.5.9",
          file: lock,
          ecosystem: "npm",
          severity: "critical",
          advisories: [{ severity: "critical", cve: "CVE-2026-1001", fix: "7.5.21" }],
        },
      ],
    });
    const asked: string[] = [];
    setFeedGet(async (url) => {
      asked.push(url);
      return url.includes("epss")
        ? { ok: true, status: 200, data: { data: [{ cve: "CVE-2026-1001", epss: "0.5", percentile: "0.9" }] } }
        : { ok: true, status: 200, data: { catalogVersion: "1", dateReleased: "2026-11-01", vulnerabilities: [{ cveID: "CVE-2026-1001" }] } };
    });
    setRunner(async () => ({ ok: false, status: 1, stdout: "", stderr: "", missing: true }));
    const state = tmp("ug-dry-state-");
    const before = files(run.dir);
    await cli("fix", "--out", run.dir, "--project", root, "--state", state);
    expect(asked.length).toBeGreaterThan(0);
    expect(files(state)).toEqual([]);
    expect(files(run.dir)).toEqual(before);
  });
});
