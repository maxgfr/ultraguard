import { describe, expect, it } from "vitest";
import type { Runner } from "../src/runner.js";
import { macosPosture, parseKernelExtensions, parseListeners } from "../src/scan/macos-posture.js";

const ok = (stdout: string) => ({ ok: true, status: 0, stdout, stderr: "" });
describe("macOS network posture", () => {
  it("deduplicates IPv4 and IPv6 listeners and drops raw addresses", () => {
    expect(parseListeners("p1\nctool\nn*:11434\nn[::]:11434\nn127.0.0.1:8080\nn192.0.2.1:9000\n")).toEqual([
      { process: "tool", port: 11434, binding: "all interfaces" },
      { process: "tool", port: 8080, binding: "loopback" },
      { process: "tool", port: 9000, binding: "other local interface" },
    ]);
  });
  it("parses only loaded extension identifiers", () => {
    expect(parseKernelExtensions(" 1 3 0 0 0 com.apple.kpi.bsd (1) UUID <>\n 2 0 0 0 0 com.example.driver (2) UUID <>")).toEqual({
      total: 2,
      nonApple: ["com.example.driver"],
    });
  });
  it("reports disabled firewall without claiming intrusion, and states coverage gaps", async () => {
    const r: Runner = async (cmd, args) => {
      if (cmd.includes("socketfilterfw")) return ok(args[0] === "--getglobalstate" ? "Firewall is disabled. (State = 0)" : "Firewall stealth mode is off");
      if (cmd === "lsof") return ok("p1\nctool\nn*:11434");
      if (cmd.includes("kmutil")) return ok(" 1 3 0 0 0 com.apple.kpi.bsd (1) UUID <>");
      if (cmd.includes("profiles")) return ok("MDM enrollment: No");
      return { ok: false, status: 1, stdout: "", stderr: "not available" };
    };
    const result = await macosPosture(r);
    expect(result.posture).toMatchObject({ firewall: "disabled", stealth: false, mdmEnrolled: false, kernelExtensions: { total: 1, nonApple: [] } });
    expect(result.findings.map((f) => f.severity)).toEqual(["suspicious", "info"]);
    expect(result.gaps).toHaveLength(1);
  });
});
