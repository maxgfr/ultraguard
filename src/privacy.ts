import { createHash } from "node:crypto";

// Reports are often read by agents or shared with responders. Keep evidence locators,
// not arbitrary credentials or command arguments from the machine.
export function redact(text: string): string {
  return text
    .replace(/-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?-----END [^-\n]*PRIVATE KEY-----/g, "[private key omitted]")
    .replace(/\b(?:gh[pousr]_|github_pat_|sk-ant-|sk-proj-|npm_)[A-Za-z0-9._-]+/g, "[credential omitted]")
    .replace(/\bAKIA[A-Z0-9]{16}\b/g, "[credential omitted]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[credential omitted]")
    .replace(/\bBearer\s+(?!\[credential)[^\s"']+/gi, "Bearer [credential omitted]")
    .replace(/(https?:\/\/|[a-z]+sql:\/\/)[^\s/@]+:[^\s/@]+@/gi, "$1[credentials omitted]@")
    .replace(
      /((?:[\w.-]*(?:password|passwd|secret|token|api[_-]?key|authorization)[\w.-]*)\s*[:=]\s*)(?!\[credential)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      "$1[credential omitted]",
    );
}

export function privateKey(key: string): string {
  return redact(key) === key ? key : `redacted|${createHash("sha256").update(key).digest("hex")}`;
}

/** `redact` on every string of a value. */
export function clean(value: unknown): unknown {
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v)]));
  return value;
}

function omitRaw(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(omitRaw);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      key === "command" || key === "text"
        ? "[see local source]"
        : key === "args" || key === "crontab"
          ? Array.isArray(child)
            ? child.map(() => "[see local source]")
            : undefined
          : key === "env"
            ? undefined
            : omitRaw(child),
    ]),
  );
}

export function privateArtifact(name: string, value: unknown): unknown {
  if (name === "host-inventory.json") return clean(omitRaw(value));
  if (name === "findings.json" && Array.isArray(value)) {
    return clean(
      value.map((finding) =>
        finding?.surface === "host" && finding.evidence?.excerpt && !/^host\|(?:av|yara)\|/.test(finding.key)
          ? { ...finding, evidence: { ...finding.evidence, excerpt: "[see local evidence source]" } }
          : finding,
      ),
    );
  }
  // They quote what a command printed.
  if (/^(?:gaps|verdicts|surfaces|scan-progress|fix-.*)\.json$/.test(name)) return clean(value);
  return value;
}
