import type { Runner } from "../runner.js";
import type { Finding, Gap } from "../types.js";

export interface Listener {
  process: string;
  port: number;
  binding: "loopback" | "all interfaces" | "other local interface";
}

export interface MacPosture {
  firewall?: "enabled" | "disabled";
  stealth?: boolean;
  mdmEnrolled?: boolean;
  kernelExtensions?: { total: number; nonApple: string[] };
  listeners?: Listener[];
}

export function parseListeners(text: string): Listener[] {
  let process = "";
  const listeners = new Map<string, Listener>();
  for (const line of text.split("\n")) {
    if (line.startsWith("p")) process = "";
    if (line.startsWith("c")) process = line.slice(1).trim().slice(0, 120);
    if (!line.startsWith("n") || !process) continue;
    const match = /^(.*):(\d+)$/.exec(line.slice(1));
    if (!match) continue;
    const address = match[1] ?? "";
    const port = Number(match[2]);
    if (port < 1 || port > 65535) continue;
    const binding = /^(?:127\.\d+\.\d+\.\d+|\[?::1\]?|localhost)$/.test(address)
      ? "loopback"
      : /^(?:\*|0\.0\.0\.0|\[?::\]?)$/.test(address)
        ? "all interfaces"
        : "other local interface";
    const item = { process, port, binding } as const;
    listeners.set(`${process}|${port}|${binding}`, item);
  }
  return [...listeners.values()];
}

export function parseKernelExtensions(text: string): { total: number; nonApple: string[] } | undefined {
  const ids = new Set([...text.matchAll(/^\s*\d+\s+\d+\s+\S+\s+\S+\s+\S+\s+([\w.-]+)\s+\(/gm)].map((m) => m[1]).filter((x): x is string => !!x));
  if (!ids.size) return undefined;
  return { total: ids.size, nonApple: [...ids].filter((id) => !id.startsWith("com.apple.")).sort() };
}

export async function macosPosture(runner: Runner): Promise<{ posture: MacPosture; findings: Omit<Finding, "id">[]; gaps: Gap[] }> {
  const posture: MacPosture = {};
  const findings: Omit<Finding, "id">[] = [];
  const gaps: Gap[] = [];
  const gap = (what: string, why: string) => gaps.push({ surface: "host", what, why });
  const inspect = async (command: string, args: string[]) => runner(command, args, { timeoutMs: 20000 });
  const firewall = "/usr/libexec/ApplicationFirewall/socketfilterfw";
  const f = await inspect(firewall, ["--getglobalstate"]);
  const state = /Firewall is (enabled|disabled)\b/i.exec(f.stdout)?.[1]?.toLowerCase();
  if (f.ok && (state === "enabled" || state === "disabled")) {
    posture.firewall = state;
    if (state === "disabled")
      findings.push({
        surface: "host",
        severity: "suspicious",
        subject: "macOS firewall",
        title: "macOS application firewall is disabled: review incoming access, especially on untrusted networks",
        key: "host|posture|firewall",
        evidence: { kind: "command", ref: `${firewall} --getglobalstate` },
      });
  } else gap("macOS firewall status", "socketfilterfw did not return a recognized state");
  const s = await inspect(firewall, ["--getstealthmode"]);
  const stealth = /stealth mode is (on|off)\b/i.exec(s.stdout)?.[1]?.toLowerCase();
  if (s.ok && stealth) posture.stealth = stealth === "on";
  else gap("firewall stealth mode", "socketfilterfw did not return a recognized state");
  const l = await inspect("lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-F", "pcn"]);
  if (l.ok || (l.status === 1 && !l.stdout.trim() && !l.stderr.trim())) {
    posture.listeners = parseListeners(l.stdout);
    if (l.stdout.trim() && !posture.listeners.length) gap("TCP listeners", "lsof output had no parseable TCP listener");
    const exposed = posture.listeners.filter((x) => x.binding !== "loopback");
    if (exposed.length)
      findings.push({
        surface: "host",
        severity: "info",
        subject: "local network listeners",
        title: `${exposed.length} distinct TCP listener(s) bind beyond loopback; review their intended network access in host-inventory.json (not proof of public reachability)`,
        evidence: { kind: "command", ref: "lsof -nP -iTCP -sTCP:LISTEN -F pcn" },
        key: "host|posture|listeners",
      });
    gap("listeners owned by other users or hidden by OS permissions", "lsof ran without elevated privileges");
  } else gap("TCP listeners", "lsof failed or was unavailable");
  const k = await inspect("/usr/bin/kmutil", ["showloaded", "--list-only"]);
  posture.kernelExtensions = k.ok ? parseKernelExtensions(k.stdout) : undefined;
  if (!posture.kernelExtensions) gap("loaded kernel extensions", "kmutil failed or returned an unrecognized list");
  else if (posture.kernelExtensions.nonApple.length)
    findings.push({
      surface: "host",
      severity: "info",
      subject: "kernel extensions",
      title: `${posture.kernelExtensions.nonApple.length} non-Apple loaded kernel extension(s): review in host-inventory.json`,
      evidence: { kind: "command", ref: "kmutil showloaded --list-only" },
      key: "host|posture|kexts",
    });
  const m = await inspect("/usr/bin/profiles", ["status", "-type", "enrollment"]);
  const enrolled = /^MDM enrollment:\s*(Yes|No)\b/im.exec(m.stdout)?.[1]?.toLowerCase();
  if (m.ok && enrolled) posture.mdmEnrolled = enrolled === "yes";
  else gap("MDM enrollment status", "profiles did not return a recognized enrollment status");
  return { posture, findings, gaps };
}
