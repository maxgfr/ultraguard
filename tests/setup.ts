import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach } from "vitest";
import { setFeedGet, setRegistryGet, setSoftwareScan } from "../src/cli.js";

// The watch state and the home folder live in a throwaway directory: a test must never read or
// overwrite a user's ~/.ultraguard, nor list the credential files and startup items of the
// machine it runs on (a CLI test of `scan host` walks homedir(), which follows $HOME).
const scratch = mkdtempSync(join(tmpdir(), "ultraguard-tests-"));
const home = join(scratch, "user");
mkdirSync(home);
process.env.HOME = home;
process.env.USERPROFILE = home;
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
beforeEach(() => {
  process.env.HOME = home;
  process.env.ULTRAGUARD_HOME = join(scratch, "home");
  process.env.ULTRAGUARD_CACHE_DIR = join(scratch, "cache");
  // Never the real npm registry from a test: a test that wants it installs its own fake.
  setRegistryGet(async () => ({ ok: false, status: 0, error: "no network in tests" }));
  // Never CISA, FIRST, Google or nodejs.org either, and never this machine's softwareupdate.
  setFeedGet(async () => ({ ok: false, status: 0, error: "no network in tests" }));
  setSoftwareScan(undefined);
});
