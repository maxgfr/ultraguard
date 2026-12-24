// A compromised package is found wherever it is declared or installed, whatever
// else the project holds, and in whatever order the campaigns are written.
import { chmodSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { matchers } from "../src/ioc.js";
import { Run } from "../src/run.js";
import { scanDeps } from "../src/scan/deps.js";
import { type RegistryGet, scanNpmPublishes } from "../src/scan/registry.js";
import { walk } from "../src/scan/walk.js";
import type { Campaign, Indicator, IocFile } from "../src/types.js";
import { tmp } from "./helpers.js";

const EVIL = { type: "package", ecosystem: "npm", value: "example-pkg", versions: ["1.2.3"], source: "S1" } as Indicator;
const campaign = (id: string, ...indicators: Indicator[]): Campaign => ({ id, title: id, since: "2026-11-01", sources: ["S1"], indicators }) as Campaign;
const NPM: IocFile = { campaigns: [campaign("npm", EVIL)] };

function put(root: string, rel: string, body: unknown): string {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body));
  return p;
}
const installed = (root: string, rel: string, name: string, version: string) => put(root, `${rel}/package.json`, { name, version });

/** The deps scan of one folder, without advisories and without this machine's global installs. */
const scan = (root: string, iocs = NPM) =>
  scanDeps(iocs, walk([root]), undefined, { checker: false, home: root, roots: [root], globalDirs: { node: [], python: [] } });
const compromised = async (root: string) => (await scan(root)).findings.filter((f) => f.severity === "compromised").map((f) => f.title);

describe("a lockfile speaks for its own ecosystem only", () => {
  it.each([
    ["requirements.txt", "requests==2.31.0\n"],
    ["Cargo.lock", '[[package]]\nname = "serde"\nversion = "1.0.0"\n'],
    ["go.sum", "golang.org/x/net v0.1.0 h1:abc=\n"],
  ])("a package.json next to a %s is still compared", async (file, body) => {
    const root = tmp("ug-eco-");
    put(root, "app/package.json", { dependencies: { "example-pkg": "1.2.3" } });
    expect(await compromised(root)).toHaveLength(1);
    put(root, `app/${file}`, body);
    expect(await compromised(root)).toHaveLength(1);
  });

  it("a package.json with its own lockfile is left to it", async () => {
    const root = tmp("ug-eco2-");
    put(root, "app/package.json", { dependencies: { "example-pkg": "1.2.3" } });
    put(root, "app/package-lock.json", { lockfileVersion: 3, packages: { "node_modules/example-pkg": { version: "1.2.4" } } });
    expect(await compromised(root)).toEqual([]);
  });
});

describe("installed packages with no usable hidden lockfile", () => {
  it("a version nested under another package is found", async () => {
    const root = tmp("ug-nest-");
    put(root, "app/package.json", { name: "app" });
    installed(root, "app/node_modules/example-pkg", "example-pkg", "1.2.4");
    installed(root, "app/node_modules/parent", "parent", "1.0.0");
    expect(await compromised(root)).toEqual([]);
    installed(root, "app/node_modules/parent/node_modules/example-pkg", "example-pkg", "1.2.3");
    expect((await compromised(root)).join()).toContain("example-pkg@1.2.3");
  });

  it("so is one under a scoped package, two levels down, and one in pnpm's own folder", async () => {
    for (const at of ["@acme/ui/node_modules/x/node_modules/example-pkg", ".pnpm/example-pkg@1.2.3/node_modules/example-pkg"]) {
      const root = tmp("ug-nest2-");
      put(root, "app/package.json", { name: "app" });
      installed(root, `app/node_modules/${at}`, "example-pkg", "1.2.3");
      expect(await compromised(root), at).toHaveLength(1);
    }
  });

  it("a hidden lockfile that cannot be parsed, or names nothing, does not hide the folder", async () => {
    for (const body of ["{ not json", "{}"]) {
      const root = tmp("ug-hidden-");
      put(root, "app/package.json", { name: "app" });
      put(root, "app/node_modules/.package-lock.json", body);
      installed(root, "app/node_modules/example-pkg", "example-pkg", "1.2.3");
      expect(await compromised(root), body).toHaveLength(1);
    }
  });

  it("links that loop end, and a package that cannot be read is a gap", async () => {
    const root = tmp("ug-loop-");
    put(root, "app/package.json", { name: "app" });
    installed(root, "app/node_modules/a", "a", "1.0.0");
    symlinkSync(join(root, "app/node_modules"), join(root, "app/node_modules/a/node_modules"));
    put(root, "app/node_modules/broken/package.json", "{ not json");
    const r = await scan(root);
    expect(r.gaps.find((g) => g.what.includes("node_modules/broken/package.json"))?.why).toContain("could not be read");
  });

  it.skipIf(process.getuid?.() === 0 || process.platform === "win32")("a package folder nobody may enter is a gap too", async () => {
    const root = tmp("ug-closed-");
    put(root, "app/package.json", { name: "app" });
    const at = dirname(installed(root, "app/node_modules/example-pkg", "example-pkg", "1.2.3"));
    chmodSync(at, 0);
    try {
      const r = await scan(root);
      expect(r.gaps.find((g) => g.what.includes("node_modules/example-pkg/package.json"))?.why).toContain("could not be read");
    } finally {
      chmodSync(at, 0o755);
    }
  });

  it.skipIf(process.getuid?.() === 0 || process.platform === "win32")("so is a Python environment nobody may enter", async () => {
    const root = tmp("ug-closed-");
    put(root, "app/package.json", { name: "app" });
    const site = join(root, "app/.venv/lib/python3.12/site-packages");
    mkdirSync(join(site, "example_pkg-1.2.3.dist-info"), { recursive: true });
    chmodSync(site, 0);
    try {
      expect((await scan(root)).gaps.find((g) => g.what.includes(site))?.why).toContain("could not be read");
    } finally {
      chmodSync(site, 0o755);
    }
  });
});

describe("the order of the campaigns changes nothing", () => {
  const trusted: RegistryGet = async (url) =>
    url.includes("/-/v1/search")
      ? { ok: true, status: 200, data: { objects: [{ package: { name: "example-pkg" } }] } }
      : {
          ok: true,
          status: 200,
          data: {
            time: { "1.2.3": "2026-11-11T08:00:00Z" },
            versions: { "1.2.3": { _npmUser: { name: "GitHub Actions", trustedPublisher: { id: "github" } }, dist: { attestations: { provenance: {} } } } },
          },
        };

  it("a trusted publish that only one of two overlapping campaigns names is compromised either way", async () => {
    const other = campaign("other", { type: "domain", value: "evil.example", source: "S1" } as Indicator);
    for (const campaigns of [
      [other, campaign("npm", EVIL)],
      [campaign("npm", EVIL), other],
    ]) {
      const r = await scanNpmPublishes({ campaigns }, { user: "dev", runner: async () => ({ ok: false, status: 1, stdout: "", stderr: "" }), get: trusted });
      expect(
        r.findings.map((f) => f.severity),
        campaigns.map((c) => c.id).join(),
      ).toContain("compromised");
    }
  });

  it("a weak indicator does not answer before the strong one of a later campaign", () => {
    const weak = campaign("weak", { type: "string", value: "loader", weak: true, source: "S1" } as Indicator);
    const strong = campaign("strong", { type: "string", value: "loader-x9", source: "S1" } as Indicator);
    expect(matchers({ campaigns: [weak, strong] }, "string").find((m) => m.test("run loader-x9 now"))?.indicator.weak).toBeFalsy();
  });
});

describe("the run folder", () => {
  it("keeps what ultraguard did not put there", async () => {
    const root = tmp("ug-keep-");
    put(root, "package-lock.json", { lockfileVersion: 3, packages: { "node_modules/a": { version: "1.0.0" } } });
    const run = new Run(tmp());
    const mine = [put(run.dir, "package-checker/root-lockfiles/1/notes.txt", "mine"), put(run.dir, "package-checker/data/feeds.txt", "mine")];
    const dirs: string[] = [];
    const checker = async (d: string) => {
      dirs.push(d);
      return { ok: true, vulnerabilities: [] };
    };
    await scanDeps(NPM, walk([root]), run, { checker, roots: [root], home: root, globalDirs: { node: [], python: [] } });
    for (const p of mine) expect(readFileSync(p, "utf8")).toBe("mine");
    // Its own copy of the lockfile is gone.
    expect(dirs).toHaveLength(1);
    expect(existsSync(dirs[0] as string)).toBe(false);
  });
});
