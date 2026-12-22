# ultraguard

An AI antivirus for an agent. A security firm publishes a campaign: compromised
GitHub accounts pushing a CI secret stealer, a worm in npm, a malicious VS Code
extension, a new macOS stealer with a LaunchDaemon backdoor. Were you hit? The agent reads the write-ups, turns each one into
indicators of compromise (IOCs) that cite it, and ultraguard sweeps for them:

- your **GitHub account**: did your login open the probe PR, push the branch,
  author the commit?
- every **repository you can push to**: did anyone do it there, and did the
  payload run in CI?
- **this machine**: files, hashes, startup items, VS Code auto-run tasks,
  crontab, open connections, shell history, editor extensions. Beyond the
  IOCs, it analyses the machine the way an analyst would: who signed what
  starts at login, what the shell runs when a terminal opens, which registry
  packages come from, which extensions are new, which processes run from odd
  places, which credentials a stealer here would take, and what your AI coding
  agents run (hooks, MCP servers, base URLs, hidden characters in their
  instruction files). With ClamAV installed, a targeted antivirus pass runs
  too, with the YARA-Forge community rules; ultraguard keeps both current, and YARA
  rules a write-up publishes can be run over the same files;
- your **dependencies**: the campaign's packages in lockfiles, manifests,
  `node_modules`, virtualenvs and global installs, and the OSV and GHSA feeds
  through [package-checker.sh](https://github.com/maxgfr/package-checker.sh)
  (a copy ultraguard keeps in its state folder, refreshed daily):
  malicious packages are compromises, known CVEs a backlog; and the npm
  packages you publish, for a version a worm pushed during the campaign;
- your **cloud**: roles that trust everyone, new roles and users, open GitHub
  OIDC trusts, keys minted during the campaign, federated credentials.

Then the agent judges what an IOC cannot settle alone and writes a verdict
per surface. `ultraguard check` refuses an answer that cites a finding that
does not exist, claims a compromise without evidence, leaves a surface's
verdict out, or calls a surface clean when it is not. ultraguard is read-only on what it scans: it prints the
remediation, the user runs it. The only thing it maintains itself is its
antivirus (ClamAV signatures, YARA-Forge rules). The one exception is
`fix --apply`, run only when you ask to fix a named project: it upgrades that
project's vulnerable dependencies in a new git worktree and branch, runs its
tests and commits there, and never pushes.

```bash
npx skills add maxgfr/ultraguard
```

## Invocation

```
/ultraguard https://www.aikido.dev/blog/compromised-github-accounts-push-ci-secret-stealer-to-tens-of-thousands-of-repositories
/ultraguard check I wasn't hacked by the latest supply-chain attacks
/ultraguard am I affected by the Shai-Hulud npm worm?
/ultraguard is my Mac infected by the latest macOS stealers?
/ultraguard set it up as a daily routine
```

## Why

Checking yourself against an incident write-up by hand means reading the
article, copying its IOCs, and querying GitHub repo by repo, then the disk,
the lockfiles and the cloud. It is easy to stop at the first clean result. The
first real run of ultraguard, on the campaign above, found probe PRs from a
compromised collaborator in 11 organisation repositories. A manual check the
same day had found 4, because the attacker had deleted the branches and
closed the PRs. It also flagged the two workflow runs the attacker deleted
to cover the leak.

What the model does best (searching, reading, judging) stays with the model.
What it does badly (exhaustive, repeatable sweeps, citing exactly what it saw)
moves into a deterministic CLI.

## What you get

A run directory with:

- `sources.json` and `sources/S#.md`: every page the IOCs came from, as `[S#]`;
- `iocs.json`: the campaigns and their indicators, each citing its `[S#]`;
- `findings.json`: every match as `[F#]`, with its evidence (API path, URL,
  file, command), the actor, and whether it was your login or someone else's;
- `gaps.json`: what could not be looked at. Gaps are not absence;
- `REPORT.md`: verdict per surface (COMPROMISED, EXPOSED, REVIEW, CLEAN,
  UNKNOWN), repositories where the attacker made CI run listed first, timeline,
  coverage. A verdict counts for the indicators it was computed from: change
  `iocs.json` and it is UNKNOWN until the next sweep;
- `REMEDIATION.md`: the commands to run, most urgent first. ultraguard runs none.

## Commands

```bash
ultraguard doctor --probe                                  # what this machine lets it see
ultraguard rules update                                    # ClamAV signatures (freshclam), YARA-Forge rules and the advisory feeds, now
ultraguard search "<query>" --out <run>                    # keyless web search, when the host has none
ultraguard search --news --out <run>                       # the "anything new?" set: supply chain + this OS's malware
ultraguard intel <url>... --out <run>                      # or --web-results <hits.json>
ultraguard ioc set --file iocs.json --out <run>            # every indicator must cite a fetched [S#]
ultraguard sweep --out <run>                               # github, host, deps, cloud
ultraguard scan github|host|deps|cloud --out <run>         # one surface
ultraguard report --out <run>
ultraguard check ANSWER.md --out <run>
ultraguard fixes --out <run>                               # upgrade plan for the ranked CVEs (FIXES.md), runs nothing
ultraguard fix --out <run> --project <path> [--apply]      # dry run, or apply it in a new worktree and branch (never pushes)
ultraguard watch plan|commit --out <run>                   # the routine mode
```

`ultraguard --help` lists every flag. The bundle (`scripts/ultraguard.mjs`)
runs on Node 18+ with no install. It needs the GitHub CLI logged in, plus the
`aws`, `gcloud` or `az` CLIs for the cloud surface. Optional: ClamAV for the
antivirus pass, and YARA for the community rules and `--yara`. ultraguard keeps
both current itself: `scan host` runs `freshclam` and refreshes the YARA-Forge
rules when they are older than 7 days, and `scan deps` refreshes the OSV and
GHSA advisory feeds when they are older than 1 day (`--no-update` skips that).
`scan deps` runs package-checker with Bash 4+ (`brew install bash` on macOS).
`scan` and `sweep` exit 20 when a surface, or a whole check of it, got no
answer: its verdict is then UNKNOWN, never CLEAN.

## Routine mode

`watch plan` drops the articles already handled, `watch commit` alerts only on
findings never alerted before (exit code 10), and known campaigns are swept
again every week. Run it as a Claude Code cloud routine (GitHub and cloud), or
locally with launchd, cron or `/loop` to cover the machine too. See
[routine](skills/ultraguard/references/routine.md).

## Privacy

Nothing leaves the machine except `gh` calls to the GitHub API with your own
token, web searches and the fetches of the articles you chose, the download of
the advisory feeds, KEV, Chrome's and Node.js's release lists and the antivirus
databases, EPSS lookups (CVE ids only), and the npm registry for the packages
you publish (`--no-registry` skips it). The packages you depend on are not
sent. No secret value is read: secrets are listed by name to be rotated.

## License

MIT.

## On request or explicit-only

The skill ships **model-invocable, on request**: the agent may call it through
its skill tool, but the skill's description restricts it to explicit requests,
so the agent calls it when you ask, not on its own. Install it with `npx skills
add maxgfr/ultraguard`, or use the bundle directly: `node
skills/ultraguard/scripts/ultraguard.mjs --help`.

Making it explicit-only is one setting, read by Claude Code and OpenCode,
applied to the **installed** copy of the skill:

| Host | Shipped, on request | Explicit-only |
| --- | --- | --- |
| Claude Code, OpenCode | no `disable-model-invocation` in `SKILL.md` | add `disable-model-invocation: true` |

Claude Code can do it without touching the file:
`"skillOverrides": { "ultraguard": "user-invocable-only" }` in `settings.json`
leaves `/ultraguard` working while hiding the skill from the model.
