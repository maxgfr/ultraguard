import type { Runner } from "../runner.js";
import type { Gap } from "../types.js";

export interface LoginItem {
  identifier: string;
  team?: string;
  disposition?: string;
}

export function parseLoginItems(text: string): LoginItem[] {
  const items: LoginItem[] = [];
  // dumpbtm's records begin with UUID, and Identifier is distinct from Bundle Identifier.
  for (const block of text.split(/^\s*UUID:/m).slice(1)) {
    const id = /^\s*Identifier:\s*([A-Za-z0-9._-]+)\s*$/m.exec(block)?.[1];
    if (!id) continue;
    const team = /^\s*Team Identifier:\s*([A-Z0-9]+)\s*$/m.exec(block)?.[1];
    const disposition = /^\s*Disposition:\s*([^\r\n]+)$/m.exec(block)?.[1]?.match(/\[[A-Za-z ,]+\]/)?.[0];
    items.push({ identifier: id, team, disposition });
  }
  return items;
}

export async function macosLoginInventory(runner: Runner): Promise<{
  items?: LoginItem[];
  systemExtensions?: number;
  stats: Record<string, number>;
  gaps: Gap[];
}> {
  const gaps: Gap[] = [];
  const stats: Record<string, number> = {};
  const login = await runner("sfltool", ["dumpbtm"], { timeoutMs: 20_000 });
  const items = login.ok ? parseLoginItems(login.stdout) : undefined;
  if (items?.length) {
    stats.backgroundItems = items.length;
    const records = [...login.stdout.matchAll(/^\s*UUID:/gm)].length;
    if (records > items.length)
      gaps.push({
        surface: "host",
        what: `${records - items.length} background or login item records`,
        why: "their identifiers could not be parsed; review in System Settings",
      });
  } else
    gaps.push({
      surface: "host",
      what: "registered background and login items",
      why: "sfltool dumpbtm unavailable or returned no parseable records",
      fix: "System Settings > General > Login Items & Extensions",
    });
  const sys = await runner("systemextensionsctl", ["list"], { timeoutMs: 20_000 });
  const count = sys.ok ? /^(\d+) extension\(s\)/m.exec(sys.stdout)?.[1] : undefined;
  const systemExtensions = count === undefined ? undefined : Number(count);
  if (systemExtensions !== undefined) stats.systemExtensions = systemExtensions;
  else gaps.push({ surface: "host", what: "system extensions", why: "systemextensionsctl list unavailable or returned no parseable count" });
  return { items, systemExtensions, stats, gaps };
}
