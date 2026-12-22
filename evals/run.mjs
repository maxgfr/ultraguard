#!/usr/bin/env node
// Evals for the built bundle.
//   offline: each case is a recorded run. The report must give the expected
//            verdicts, the good answer must pass `check`, the bad one must fail
//            with the expected rules.
//   network: live fetches of a real write-up and of every feed the skill reads
//            (evals.yml, weekly). canary.mjs tells a changed feed from an
//            outage; --state <file> remembers how long each one has been silent.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { feedProblem, fold, judge, outcomeOf, staleness } from "./canary.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundle = join(root, "scripts", "ultraguard.mjs");
const suite = process.argv.includes("--suite") ? process.argv[process.argv.indexOf("--suite") + 1] : "offline";

function cli(args) {
  try {
    return { code: 0, out: execFileSync("node", [bundle, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok, detail });
  process.stdout.write(`${ok ? "pass" : "FAIL"}  ${name}${ok ? "" : `\n      ${detail}`}\n`);
};

if (suite === "offline") {
  const dir = join(root, "evals", "cases", "offline");
  for (const name of readdirSync(dir)) {
    const c = JSON.parse(readFileSync(join(dir, name, "case.json"), "utf8"));
    const run = mkdtempSync(join(tmpdir(), `ug-eval-${name}-`));
    cpSync(join(dir, name, "run"), run, { recursive: true });
    // The recorded IOC file must still pass `ioc set` (new indicator types included).
    const set = cli(["ioc", "set", "--file", join(run, "iocs.json"), "--out", run]);
    record(`${name}: ioc set accepts the IOC file`, set.code === 0, set.out);
    const report = cli(["report", "--out", run, "--json"]);
    const got = Object.fromEntries(JSON.parse(report.out).map((v) => [v.surface, v.verdict]));
    record(`${name}: verdicts`, JSON.stringify(got) === JSON.stringify(c.verdicts), `got ${JSON.stringify(got)}`);
    const good = cli(["check", join(dir, name, "answer.good.md"), "--out", run, "--json"]);
    record(`${name}: good answer passes check`, good.code === 0, good.out);
    const bad = cli(["check", join(dir, name, "answer.bad.md"), "--out", run, "--json"]);
    const rules = bad.code === 0 ? [] : JSON.parse(bad.out).problems.map((p) => p.rule);
    const missing = c.badRules.filter((r) => !rules.includes(r));
    record(
      `${name}: bad answer fails check on ${c.badRules.join(", ")}`,
      bad.code !== 0 && missing.length === 0,
      `missing ${missing.join(", ")}; got ${rules.join(", ")}`,
    );
    const remediation = readFileSync(join(run, "REMEDIATION.md"), "utf8");
    // A case lists what its remediation must say (c.remediation); by default, the account that acted.
    const named = c.remediation ? c.remediation.every((s) => remediation.includes(s)) : /`[\w-]+`\. Tell the owners/.test(remediation);
    record(
      `${name}: remediation runs nothing and ${c.remediation ? "names what to remove" : "names who acted"}`,
      remediation.includes("ultraguard runs none of these commands") && named,
      "remediation text changed",
    );
  }
} else {
  const dir = join(root, "evals", "cases", "network");
  const page = async (c) => {
    const run = mkdtempSync(join(tmpdir(), "ug-eval-net-"));
    const res = cli(["intel", c.url, "--out", run, "--json"]);
    let error;
    try {
      error = JSON.parse(res.out)[0].error;
    } catch {
      return { ok: false, status: 200, detail: `intel crashed: ${res.out.slice(0, 300)}` };
    }
    if (error) return { ok: false, ...outcomeOf(error), detail: error };
    const text = existsSync(join(run, "sources", "S1.md")) ? readFileSync(join(run, "sources", "S1.md"), "utf8") : "";
    const missing = c.mustContain.filter((s) => !text.includes(s));
    return { ok: missing.length === 0, status: 200, detail: `missing ${missing.join(", ")}` };
  };
  const feed = async (c) => {
    const headers = { "user-agent": "agent-skill-canary" };
    // Runners share their address, and GitHub's keyless quota with it.
    if (process.env.GITHUB_TOKEN && new URL(c.url).host === "api.github.com") headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    if (c.header) headers.range = "bytes=0-400";
    try {
      const res = await fetch(c.url, { headers, signal: AbortSignal.timeout(60_000) });
      if (!res.ok) return { ok: false, status: res.status, detail: `HTTP ${res.status}` };
      const body = await res.text();
      const problem = c.header ? staleness(new RegExp(c.header, "m").exec(body)?.[1], c.days) : feedProblem(c, JSON.parse(body));
      return { ok: !problem, status: res.status, detail: problem };
    } catch (e) {
      // Not JSON is an answer of another shape; anything else is no answer.
      return e instanceof SyntaxError
        ? { ok: false, status: 200, detail: "not JSON" }
        : { ok: false, error: e.cause?.code ?? e.name, detail: e.cause?.code ?? e.name };
    }
  };
  const cases = readdirSync(dir).flatMap((file) => [JSON.parse(readFileSync(join(dir, file), "utf8"))].flat());
  const verdicts = [];
  for (const c of cases) {
    const attempt = c.mustContain ? page : feed;
    let r = await attempt(c);
    // Twice before it counts: a page being deployed, a truncated answer.
    if (!r.ok) {
      await new Promise((done) => setTimeout(done, 5_000));
      r = await attempt(c);
    }
    const verdict = judge(r);
    verdicts.push({ id: c.id, verdict, detail: r.detail });
    if (verdict === "ok" || verdict === "drift") record(`${c.id}: ${c.description}`, r.ok, r.detail);
    else process.stdout.write(`${verdict.toUpperCase()}  ${c.id}: ${c.description}\n      ${r.detail}: not checked this time\n`);
  }
  const flag = process.argv.indexOf("--state");
  const file = flag > 0 ? process.argv[flag + 1] : undefined;
  const state = fold(file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined, verdicts);
  if (file) writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
  // A silence that lasted is a failure of its own; drift is recorded above.
  for (const f of state.findings) if (/ runs in a row /.test(f)) record(f, false, "moved, closed, or blocking this address");
}

const failed = results.filter((r) => !r.ok).length;
writeFileSync(join(root, "evals", "last-run.json"), `${JSON.stringify({ suite, results }, null, 2)}\n`);
process.stdout.write(`\n${results.length - failed}/${results.length} passed\n`);
process.exit(failed ? 1 : 0);
