// The weekly network evals: a changed feed is red at once, an outage only once it has lasted.
import { describe, expect, it } from "vitest";
// @ts-expect-error: plain ESM shared with evals/run.mjs, no declaration file.
import { feedProblem, fold, judge, outcomeOf, PATIENCE, staleness } from "../evals/canary.mjs";

const NOW = Date.parse("2026-12-22T06:00:00Z");

describe("judge", () => {
  it("calls an answer of another shape drift, and no answer an outage", () => {
    expect(judge({ ok: true, status: 200 })).toBe("ok");
    expect(judge({ ok: false, status: 200 })).toBe("drift");
    expect(judge({ ok: false, status: 404 })).toBe("drift");
    expect(judge({ ok: false, status: 403 })).toBe("refused");
    for (const status of [0, 429, 503]) expect(judge({ ok: false, status }), String(status)).toBe("unreachable");
    expect(judge({ ok: false, error: "ETIMEDOUT" })).toBe("unreachable");
  });

  it("reads the status out of what intel says", () => {
    expect(judge({ ok: false, ...outcomeOf("HTTP 403, 0 chars of text") })).toBe("refused");
    expect(judge({ ok: false, ...outcomeOf("HTTP 200, 12 chars of text") })).toBe("drift");
    expect(judge({ ok: false, ...outcomeOf("fetch failed") })).toBe("unreachable");
  });
});

describe("feedProblem", () => {
  const c = { list: "vulnerabilities", min: 1, fields: ["cveID"], updated: { field: "dateReleased", days: 45 } };
  it("accepts the shape the skill reads, and names what changed", () => {
    expect(feedProblem(c, { dateReleased: "2026-12-18T19:46:51.5617Z", vulnerabilities: [{ cveID: "CVE-1" }] }, NOW)).toBeUndefined();
    expect(feedProblem(c, { items: [] }, NOW)).toMatch(/no "vulnerabilities" list/);
    expect(feedProblem(c, { dateReleased: "2026-12-18", vulnerabilities: [] }, NOW)).toMatch(/0 entries/);
    expect(feedProblem(c, { dateReleased: "2026-12-18", vulnerabilities: [{ cve: "CVE-1" }] }, NOW)).toMatch(/no cveID/);
    expect(feedProblem(c, { dateReleased: "2026-01-01", vulnerabilities: [{ cveID: "CVE-1" }] }, NOW)).toMatch(/last updated 2026-01-01/);
    expect(feedProblem({ list: "assets", min: 1, contains: { field: "name", value: "core.zip" } }, { assets: [{ name: "all.zip" }] }, NOW)).toMatch(
      /core\.zip/,
    );
  });

  it("a missing date is stale, not fresh", () => {
    expect(staleness(undefined, 7, NOW)).toMatch(/no date/);
  });
});

describe("fold", () => {
  const down = (verdict: string) => [{ id: "kev", verdict, detail: "HTTP 503" }];

  it("is red at once on drift", () => {
    expect(fold(undefined, [{ id: "kev", verdict: "drift", detail: "no list" }])).toMatchObject({ red: true, findings: ["kev: no list"] });
  });

  it("stays green through an outage until it has lasted, and forgets it once the source answers", () => {
    for (const verdict of ["unreachable", "refused"] as const) {
      let state: { red: boolean; findings: string[]; missed: Record<string, number> } | undefined;
      for (let run = 1; run < PATIENCE[verdict]; run++) {
        state = fold(state, down(verdict));
        expect(state?.red, `${verdict} run ${run}`).toBe(false);
      }
      expect(fold(state, down(verdict))).toMatchObject({ red: true });
      expect(fold(state, [{ id: "kev", verdict: "ok" }])).toEqual({ missed: {}, findings: [], red: false });
    }
  });
});
