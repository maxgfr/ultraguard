// Verdicts are computed, not written: the same findings always give the same
// verdict, and `check` refuses an answer that states a different one.
import { iocsSignature, type Run } from "./run.js";
import type { Finding, Gap, Surface, SurfaceResult, Verdict } from "./types.js";
import { SURFACES } from "./types.js";

export interface SurfaceVerdict {
  surface: Surface;
  verdict: Verdict;
  findings: string[];
  gaps: number;
  coverage: "complete" | "partial" | "unscanned";
  why: string;
  /** A check failed whole, or the indicators changed since: not a verdict to settle on, whatever it says. */
  unsettled?: boolean;
}

/** The verdicts of a run, against the indicators it holds now. */
export function runVerdicts(run: Run): SurfaceVerdict[] {
  return verdicts(run.findings(), run.gaps(), run.surfaces(), { iocs: iocsSignature(run.iocs()) });
}

/** Gaps that leave a surface unscanned rather than partly scanned. */
function blind(surface: Surface, results: SurfaceResult[]): boolean {
  const r = results.find((x) => x.surface === surface);
  return !r?.scanned;
}

/** Why what was scanned does not settle the surface, if it does not. */
function unsettled(r: SurfaceResult | undefined, now: { iocs?: string } | undefined): string | undefined {
  if (!r) return undefined;
  if (now && r.iocs !== now.iocs) return "the indicators changed since this scan, or it does not say which ones it used: sweep again";
  return r.failedChecks?.length ? `could not be checked: ${r.failedChecks.join("; ")}` : undefined;
}

/** `now`: the indicators of the run as they are. Without it, the results are taken as scanned with them. */
export function verdicts(findings: Finding[], gaps: Gap[], results: SurfaceResult[], now?: { iocs?: string }): SurfaceVerdict[] {
  return SURFACES.map((surface): SurfaceVerdict => {
    const open = unsettled(
      results.find((x) => x.surface === surface),
      now,
    );
    const mark = open ? { unsettled: true } : {};
    const also = open ? `; ${open}` : "";
    // Your own login acting like the attacker in a repo is an account compromise too.
    const mine = findings.filter(
      (f) => f.surface === surface || (surface === "github:account" && f.surface === "github:repos" && f.scope === "own" && f.severity === "compromised"),
    );
    const ids = (sev: Finding["severity"]) => mine.filter((f) => f.severity === sev).map((f) => f.id);
    const g = gaps.filter((x) => x.surface === surface).length;
    const coverage = blind(surface, results) ? "unscanned" : g ? "partial" : "complete";
    const compromised = ids("compromised");
    const exposed = ids("exposed");
    const suspicious = ids("suspicious");
    if (compromised.length)
      return { surface, verdict: "COMPROMISED", findings: compromised, gaps: g, coverage, why: `${compromised.length} IOC match(es)${also}`, ...mark };
    if (exposed.length) return { surface, verdict: "EXPOSED", findings: exposed, gaps: g, coverage, why: `${exposed.length} exposure(s)${also}`, ...mark };
    if (blind(surface, results)) return { surface, verdict: "UNKNOWN", findings: [], gaps: g, coverage, why: `not scanned${also}`, ...mark };
    if (suspicious.length)
      return {
        surface,
        verdict: "REVIEW",
        findings: suspicious,
        gaps: g,
        coverage,
        why: `${suspicious.length} change(s) in the window to judge${also}`,
        ...mark,
      };
    if (open) return { surface, verdict: "UNKNOWN", findings: [], gaps: g, coverage: "partial", why: open, ...mark };
    return {
      surface,
      verdict: "CLEAN",
      findings: [],
      gaps: g,
      coverage,
      why: g ? `no IOC matched in the checked scope only; incomplete coverage (${g} gap(s)), not a guarantee of safety` : "no IOC matched in the checked scope",
    };
  });
}

const RANK: Record<Verdict, number> = { COMPROMISED: 4, EXPOSED: 3, REVIEW: 2, UNKNOWN: 1, CLEAN: 0 };

export function worst(list: SurfaceVerdict[]): Verdict {
  return list.reduce<Verdict>((w, v) => (RANK[v.verdict] > RANK[w] ? v.verdict : w), "CLEAN");
}
