import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";
import { Run } from "../src/run.js";
import type { Runner } from "../src/runner.js";
import type { IocFile } from "../src/types.js";

export const AIKIDO_IOCS = JSON.parse(readFileSync(new URL("./fixtures/aikido-iocs.json", import.meta.url), "utf8")) as IocFile;

const temporary = new Set<string>();
afterAll(() => {
  for (const dir of temporary) rmSync(dir, { recursive: true, force: true });
  temporary.clear();
});

export function tmp(prefix = "ug-"): string {
  const path = mkdtempSync(join(tmpdir(), prefix));
  temporary.add(path);
  return path;
}

/** A run with one fetched source S1, ready for the Aikido IOC file. */
export function aikidoRun(): Run {
  const run = new Run(tmp("ug-run-"));
  run.addSource({
    url: "https://www.aikido.dev/blog/compromised-github-accounts",
    title: "wfx-loot",
    fetchedAt: "2026-11-12T10:00:00Z",
    origin: "web",
    file: "sources/S1.md",
  });
  // The page as `intel` saves it: every indicator of the file is in it.
  mkdirSync(run.path("sources"));
  run.writeText("sources/S1.md", AIKIDO_IOCS.campaigns.flatMap((c) => c.indicators.map((i) => `- ${i.type}: ${i.value}`)).join("\n"));
  run.write("iocs.json", AIKIDO_IOCS);
  return run;
}

/**
 * A fake `gh` that answers `gh api <path>` from a table. A path missing from the
 * table answers 404, as GitHub does; a function value can vary by call.
 */
export function fakeGh(
  routes: Record<string, unknown>,
  other: Runner = async () => ({ ok: false, status: 1, stdout: "", stderr: "", missing: true }),
): Runner & { calls: string[] } {
  const calls: string[] = [];
  const runner = (async (cmd, args) => {
    if (cmd !== "gh") return other(cmd, args);
    const path = args[args.length - 1] as string;
    const headers = args[0] === "api" && args[1] === "-i";
    if (headers && path === "user") return { ok: true, status: 0, stdout: "HTTP/2.0 200 OK\nX-Oauth-Scopes: repo, read:org, workflow\n\n{}", stderr: "" };
    calls.push(path);
    const key = Object.keys(routes).find((k) => k === path || path.startsWith(`${k}?`) || path.startsWith(`${k}&`));
    if (!key) return { ok: false, status: 1, stdout: '{"message":"Not Found","status":"404"}', stderr: "gh: Not Found (HTTP 404)" };
    const value = routes[key];
    // Page 2+ of a list is empty unless the route says otherwise.
    if (/[?&]page=([2-9]|\d{2,})/.test(path) && Array.isArray(value)) return { ok: true, status: 0, stdout: "[]", stderr: "" };
    const body = typeof value === "function" ? (value as (p: string) => unknown)(path) : value;
    // A route can answer with headers (`gh api -i`): { $link: "<url>; rel=\"next\"", $body: [...] }.
    const link = body && typeof body === "object" && "$body" in body ? (body as { $link?: string }).$link : undefined;
    const payload = body && typeof body === "object" && "$body" in body ? (body as { $body: unknown }).$body : body;
    const json = JSON.stringify(payload);
    return { ok: true, status: 0, stdout: headers ? `HTTP/2.0 200 OK\n${link ? `Link: ${link}\n` : ""}\n${json}` : json, stderr: "" };
  }) as Runner & { calls: string[] };
  runner.calls = calls;
  return runner;
}
