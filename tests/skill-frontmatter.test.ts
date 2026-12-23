// The installer (skills.sh) parses SKILL.md's frontmatter as YAML: an unquoted
// value holding ": " or " #" is not a plain scalar, the description is lost,
// and the published skill no longer installs ("No valid skills found").
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const text = readFileSync(join(__dirname, "..", "skills", "ultraguard", "SKILL.md"), "utf8");
const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "";

describe("SKILL.md", () => {
  // The agent reads all of it on every run: a detail belongs in --help or in references/.
  it("stays under 10 KB, with a description under 500 characters", () => {
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(10_240);
    expect(/^description: (.*)$/m.exec(front)?.[1]?.length).toBeLessThanOrEqual(500);
  });

  it("links to references that exist, and to every one an agent needs", () => {
    const refs = join(__dirname, "..", "skills", "ultraguard", "references");
    const files = readdirSync(refs).filter((f) => f.endsWith(".md"));
    const linked = [...text.matchAll(/\]\(references\/([\w-]+\.md)\)/g)].map((m) => m[1]);
    expect(new Set(linked)).toEqual(new Set(files));
  });
});

describe("SKILL.md frontmatter", () => {
  it("has a name and a description", () => {
    expect(front).toMatch(/^name: ultraguard$/m);
    expect(front).toMatch(/^description: \S/m);
  });

  it("keeps every unquoted top-level value a plain YAML scalar", () => {
    for (const line of front.split("\n").filter((l) => /^[a-z_-]+: /.test(l))) {
      const value = line.slice(line.indexOf(": ") + 2);
      if (/^["']/.test(value)) continue;
      expect(value, line.slice(0, 60)).not.toMatch(/: | #|^[&*!|>%@`]/);
    }
  });
});
