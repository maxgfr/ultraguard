import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { browserPermissions } from "../src/scan/browser-posture.js";
import { tmp } from "./helpers.js";

it("records only declared permission categories and broad-site status, not specific URLs", () => {
  const path = tmp();
  writeFileSync(
    join(path, "manifest.json"),
    JSON.stringify({
      name: "Example",
      permissions: ["debugger", "tabs", "storage"],
      host_permissions: ["https://specific.example/*"],
      content_scripts: [{ matches: ["<all_urls>"] }],
    }),
  );
  const result = browserPermissions([{ browser: "Chrome", profile: "Default", id: "example", version: "1", path }]);
  expect(result.permissions).toEqual([
    { browser: "Chrome", profile: "Default", id: "example", version: "1", name: "Example", broadSiteAccess: true, sensitivePermissions: ["debugger", "tabs"] },
  ]);
  expect(JSON.stringify(result)).not.toContain("specific.example");
  expect(result.unreadable).toBe(0);
});
