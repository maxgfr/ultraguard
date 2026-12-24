// The vulnerability half of scan deps: loads the exploitation feeds (KEV,
// EPSS), ranks the locked packages package-checker found vulnerable, checks the
// machine's own software, and writes <run>/vulnerabilities.json. Its findings
// replace the single backlog line of scanDeps; every one is info (a pending
// security update is suspicious), so a CVE never makes deps EXPOSED or COMPROMISED.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type FeedGet, type KevCatalog, type KevEntry, loadEpss, loadKev } from "../feeds.js";
import type { Run } from "../run.js";
import type { Runner } from "../runner.js";
import type { Finding, Gap } from "../types.js";
import {
  type ComparedFix,
  compareDependencyVersions,
  cvesOf,
  pickFix,
  type RankedVulns,
  type RankInput,
  rankVulnerabilities,
  versionKey,
  vulnFindings,
} from "../vulns.js";
import { type Checker, type CheckerVuln, defaultChecker, FEED_ECOSYSTEMS, feedDir, localFeeds } from "./deps.js";
import type { SoftwareResult } from "./software.js";

type NewFinding = Omit<Finding, "id">;

/** The machine-software check, injected so a test never runs softwareupdate. */
export type SoftwareScan = (ctx: { runner: Runner; kev?: KevCatalog; kevError?: string; get: FeedGet; now?: Date }) => Promise<SoftwareResult>;

export interface VulnDeps {
  get: FeedGet;
  /** ultraguard's state folder: the feed cache lives in <state>/feeds. */
  state: string;
  runner: Runner;
  home?: string;
  /** The scan roots: where a folder outside any git repository starts. */
  roots?: string[];
  software?: SoftwareScan;
  now?: Date;
}

type Version = Pick<CheckerVuln, "ecosystem" | "name" | "version">;

/** The vulnerable ones among these package versions, by versionKey; an error when they could not all be compared. */
async function vulnerableAmong(versions: Version[], checker: Checker, dir: string): Promise<Map<string, CheckerVuln> | { error: string }> {
  const sbom = join(dir, "upgrades.cdx.json");
  const purl = (v: Version) =>
    `pkg:${v.ecosystem}/${(v.ecosystem === "maven" ? v.name.replace(":", "/") : v.name).split("/").map(encodeURIComponent).join("/")}@${encodeURIComponent(v.version)}`;
  const components = versions.map((v) => ({ type: "library", name: v.name, version: v.version, purl: purl(v) }));
  writeFileSync(sbom, JSON.stringify({ bomFormat: "CycloneDX", specVersion: "1.5", version: 1, components }));
  const empty = join(dir, "empty");
  mkdirSync(empty, { recursive: true });
  const r = await checker(empty, sbom);
  if (!r.ok) return { error: r.error ?? "package-checker failed" };
  if (r.warnings?.length) return { error: r.warnings.join("; ") };
  return new Map(r.vulnerabilities.map((v) => [versionKey(v), v]));
}

/**
 * The version that closes the advisories of a package can have a vulnerability of its own: each one is compared with
 * the feeds, then the versions that fix it, up to one that has none. The versions seen are those the advisories name.
 */
export async function compareFixes(backlog: CheckerVuln[], checker: Checker, dir: string): Promise<{ fixes: Map<string, ComparedFix>; error?: string }> {
  const fixes = new Map<string, ComparedFix>();
  const fixedIn = (v: CheckerVuln) => v.advisories.map((a) => a.fix ?? "");
  const targets = new Map<string, { of: CheckerVuln; smallest: string; versions: Map<string, CheckerVuln | null | undefined> }>();
  for (const v of backlog) {
    const smallest = pickFix(v.version, fixedIn(v));
    if (smallest && FEED_ECOSYSTEMS.includes(v.ecosystem)) targets.set(versionKey(v), { of: v, smallest, versions: new Map([[smallest, undefined]]) });
  }
  const malicious = (v: CheckerVuln | null | undefined) => !!v?.advisories.some((a) => a.id?.startsWith("MAL-"));
  let error: string | undefined;
  let first = true;
  while (targets.size) {
    const pending = [...targets.values()].flatMap((t) => [...t.versions].filter(([, found]) => found === undefined).map(([version]) => ({ ...t.of, version })));
    if (!pending.length) break;
    // The locked versions go with the first ones: one that is not reported was not understood, and its upgrades neither.
    const found = await vulnerableAmong(first ? [...[...targets.values()].map((t) => t.of), ...pending] : pending, checker, dir);
    if ("error" in found) {
      error = found.error;
      break;
    }
    for (const [key, t] of targets) {
      if (first && !found.has(key)) {
        targets.delete(key);
        continue;
      }
      for (const [version, known] of [...t.versions]) {
        if (known !== undefined) continue;
        const vulnerable = found.get(versionKey({ ...t.of, version }));
        t.versions.set(version, vulnerable ?? null);
        for (const next of vulnerable ? fixedIn(vulnerable) : [])
          if (next && compareDependencyVersions(next, t.smallest) > 0 && !t.versions.has(next)) t.versions.set(next, undefined);
      }
    }
    first = false;
  }
  for (const [key, t] of targets) {
    const versions = [...t.versions].sort(([a], [b]) => compareDependencyVersions(a, b));
    // Stopped before the end: an upgrade is not compared, but one already known to be malicious stays ruled out.
    if (versions.some(([, v]) => v === undefined) && !malicious(t.versions.get(t.smallest))) continue;
    const best = versions.find(([, v]) => v === null) ?? versions.find(([, v]) => v && !malicious(v));
    const ids = (best?.[1]?.advisories ?? []).map((a) => a.cve || a.ghsa || a.id || "?");
    fixes.set(key, { fix: best?.[0], vulnerabilities: [...new Set(ids)] });
  }
  return { fixes, error };
}

/** Ranks the backlog. Without `run`, nothing is written: not the ranking, nor the feeds it downloaded. */
export async function assessVulnerabilities(
  backlog: CheckerVuln[],
  run: Run | undefined,
  deps: VulnDeps,
): Promise<{ findings: NewFinding[]; gaps: Gap[]; ranked: RankedVulns; stats: Record<string, number> }> {
  const gaps: Gap[] = [];
  const now = deps.now ?? new Date();
  const kev = backlog.length || deps.software ? await loadKev(deps.state, deps.get, now, !!run) : undefined;
  if (backlog.length && kev && !kev.data)
    gaps.push({
      surface: "deps",
      what: "which of your vulnerable packages are exploited in the wild (CISA KEV)",
      why: `the KEV catalog could not be loaded and none is cached: ${kev.error ?? "unknown error"}`,
      fix: "re-run scan deps when online",
    });
  else if (kev?.stale)
    gaps.push({
      surface: "deps",
      what: `CISA KEV entries newer than ${kev.fetchedAt?.slice(0, 10)}`,
      why: `the catalog could not be refreshed (${kev.error ?? "unknown error"}): the cached copy was used`,
      fix: "re-run scan deps when online",
    });
  const kevMap = new Map<string, KevEntry>((kev?.data?.vulnerabilities ?? []).map((v) => [v.cveID.toUpperCase(), v]));
  const cves = cvesOf(backlog);
  const epss = cves.length ? await loadEpss(deps.state, cves, deps.get, now, !!run) : undefined;
  if (epss?.error)
    gaps.push({
      surface: "deps",
      what: `EPSS exploitation scores for some of ${cves.length} CVE(s)`,
      why: `api.first.org could not be read: ${epss.error}`,
      fix: "re-run scan deps when online",
    });
  const input: RankInput = {
    kev: kevMap,
    epss: epss?.data,
    home: deps.home,
    roots: deps.roots,
    now,
    feeds: {
      kev: kev?.data ? { fetchedAt: kev.fetchedAt, catalogVersion: kev.data.catalogVersion, stale: kev.stale } : undefined,
      epss: epss ? { fetchedAt: epss.fetchedAt, stale: epss.stale } : undefined,
    },
  };
  let ranked = rankVulnerabilities(backlog, input);
  // The upgrades of the user's own projects, the ones a plan is made for.
  const planned = new Set(ranked.projects.filter((p) => p.kind === "own").flatMap((p) => p.items.filter((i) => i.fix).map(versionKey)));
  if (planned.size) {
    const dataDir = feedDir(deps.state);
    let error: string | undefined;
    if (!localFeeds(dataDir)) error = "there is no local copy of the advisory feeds";
    else {
      const parent = run ? join(run.dir, "package-checker") : tmpdir();
      mkdirSync(parent, { recursive: true });
      const dir = mkdtempSync(join(parent, "upgrades-"));
      const r = await compareFixes(
        backlog.filter((v) => planned.has(versionKey(v))),
        defaultChecker(deps.runner, dir, { dataDir }),
        dir,
      );
      rmSync(dir, { recursive: true, force: true });
      error = r.error;
      if (r.fixes.size) ranked = rankVulnerabilities(backlog, { ...input, fixes: r.fixes });
    }
    if (error)
      gaps.push({
        surface: "deps",
        what: "whether the versions to upgrade to have known vulnerabilities themselves",
        why: `they could not be compared with the advisory feeds: ${error}`,
        fix: "ultraguard rules update, then re-run scan deps",
      });
  }
  const findings = vulnFindings(ranked, run?.dir);
  const stats: Record<string, number> = { ...Object.fromEntries(Object.entries(ranked.counts).map(([t, n]) => [`vuln${t}`, n])) };
  if (deps.software) {
    const sw = await deps.software({ runner: deps.runner, kev: kev?.data, kevError: kev?.error, get: deps.get, now });
    ranked.machine = sw.machine;
    findings.push(...sw.findings);
    gaps.push(...sw.gaps);
    Object.assign(stats, sw.stats);
  }
  run?.write("vulnerabilities.json", ranked);
  return { findings, gaps, ranked, stats };
}
