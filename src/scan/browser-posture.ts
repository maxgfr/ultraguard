import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { BrowserExtension } from "./hostintel.js";

export interface BrowserPermission {
  browser: string;
  profile: string;
  id: string;
  version: string;
  name?: string;
  broadSiteAccess: boolean;
  sensitivePermissions: string[];
}

const sensitive = new Set([
  "cookies",
  "debugger",
  "nativeMessaging",
  "proxy",
  "management",
  "tabs",
  "history",
  "scripting",
  "clipboardRead",
  "webRequest",
  "webRequestBlocking",
]);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : []);
function json(path: string): Record<string, unknown> | undefined {
  try {
    if (statSync(path).size > 2 * 1024 * 1024) return undefined;
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

export function browserPermissions(extensions: BrowserExtension[]): { permissions: BrowserPermission[]; unreadable: number } {
  const permissions: BrowserPermission[] = [];
  let unreadable = 0;
  for (const ext of extensions) {
    const manifest = json(join(ext.path, "manifest.json"));
    if (!manifest) {
      unreadable++;
      continue;
    }
    const declared = strings(manifest.permissions);
    const scripts = Array.isArray(manifest.content_scripts) ? manifest.content_scripts : [];
    const matches = [...declared, ...strings(manifest.host_permissions), ...scripts.flatMap((s) => (s && typeof s === "object" ? strings(s.matches) : []))];
    let name = typeof manifest.name === "string" ? manifest.name : undefined;
    const key = name?.match(/^__MSG_([^_].*?)__$/i)?.[1]?.toLowerCase();
    const locale = typeof manifest.default_locale === "string" && /^[A-Za-z0-9_-]+$/.test(manifest.default_locale) ? manifest.default_locale : "en";
    if (key) {
      const messages = json(join(ext.path, "_locales", locale, "messages.json"));
      const entry = Object.entries(messages ?? {}).find(([k]) => k.toLowerCase() === key)?.[1];
      if (entry && typeof entry === "object" && "message" in entry && typeof entry.message === "string") name = entry.message;
    }
    permissions.push({
      browser: ext.browser,
      profile: ext.profile,
      id: ext.id,
      version: ext.version,
      name: name
        ? [...name]
            .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
            .join("")
            .slice(0, 100)
        : undefined,
      broadSiteAccess: matches.some((x) => /^(?:<all_urls>|\*:\/\/\*\/\*|https?:\/\/\*\/\*)$/.test(x)),
      sensitivePermissions: declared.filter((x) => sensitive.has(x)).sort(),
    });
  }
  return { permissions, unreadable };
}
