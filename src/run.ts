// A run directory holds every fact of one investigation as JSON. Commands read
// and append to it, so `intel`, the scans, `report` and `check` agree on one
// register of sources [S#] and findings [F#].
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { writeFileAtomic } from "./engine.js";
import type { CheckerSource } from "./scan/deps.js";
import { privateArtifact, privateKey, redact } from "./privacy.js";
import type { Finding, Gap, IocFile, Source, Surface, SurfaceResult } from "./types.js";

/**
 * What a scan looks for, as one hash: the campaigns' windows and indicators,
 * whatever their order and the wording of their titles. A verdict counts only
 * for the indicators it was computed from.
 */
export function iocsSignature(iocs: IocFile | undefined): string | undefined {
  if (!iocs) return undefined;
  const list = (iocs.campaigns ?? []).map((c) => [
    c.id,
    c.since,
    c.until ?? "",
    (c.indicators ?? []).map((i) => JSON.stringify([i.type, i.value, !!i.regex, !!i.weak, i.ecosystem ?? "", [...(i.versions ?? [])].sort(), i.source])).sort(),
  ]);
  return createHash("sha256")
    .update(JSON.stringify(list.map((c) => JSON.stringify(c)).sort()))
    .digest("hex")
    .slice(0, 16);
}

export class Run {
  readonly dir: string;
  constructor(dir: string) {
    this.dir = resolve(dir);
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  path(name: string): string {
    return join(this.dir, name);
  }

  read<T>(name: string, fallback: T): T {
    const p = this.path(name);
    if (!existsSync(p)) return fallback;
    try {
      return JSON.parse(readFileSync(p, "utf8")) as T;
    } catch (e) {
      throw new Error(`${p}: not valid JSON (${(e as Error).message})`);
    }
  }

  write(name: string, value: unknown): void {
    writeFileAtomic(this.path(name), `${JSON.stringify(privateArtifact(name, value), null, 2)}\n`, 0o600);
  }

  writeText(name: string, text: string): void {
    writeFileAtomic(this.path(name), redact(text), 0o600);
  }

  sources(): Source[] {
    return this.read<Source[]>("sources.json", []);
  }

  addSource(s: Omit<Source, "id">): Source {
    const all = this.sources();
    const existing = all.find((x) => x.url === s.url);
    if (existing && !existing.error) {
      // Same page: keep its id, record what is new (the text file intel wrote).
      if (s.file && existing.file !== s.file) {
        const merged = { ...existing, file: s.file };
        this.write(
          "sources.json",
          all.map((x) => (x.id === existing.id ? merged : x)),
        );
        return merged;
      }
      return existing;
    }
    const id = existing?.id ?? `S${all.length + 1}`;
    const src: Source = { id, ...s };
    const next = existing ? all.map((x) => (x.id === id ? src : x)) : [...all, src];
    this.write("sources.json", next);
    return src;
  }

  iocs(): IocFile | undefined {
    return this.read<IocFile | undefined>("iocs.json", undefined);
  }

  findings(): Finding[] {
    return this.read<Finding[]>("findings.json", []);
  }

  gaps(): Gap[] {
    return this.read<Gap[]>("gaps.json", []);
  }

  surfaces(): SurfaceResult[] {
    return this.read<SurfaceResult[]>("surfaces.json", []);
  }

  meta(): RunMeta {
    return this.read<RunMeta>("meta.json", {});
  }

  setMeta(patch: Partial<RunMeta>): void {
    this.write("meta.json", { ...this.meta(), ...patch });
  }

  /** Replace everything one surface reported: a re-scan supersedes the last one. */
  recordSurface(result: SurfaceResult, found: Omit<Finding, "id">[], gaps: Gap[]): Finding[] {
    found = found.map((f) => ({ ...f, key: privateKey(f.key) }));
    const previous = this.findings();
    const kept = previous.filter((f) => f.surface !== result.surface && !found.some((n) => n.key === f.key));
    // Ids only grow: a re-scan never hands an old [F#] to a different finding, so an answer
    // written before it cannot cite something else. An unchanged finding keeps its id.
    let n = previous.reduce((max, f) => Math.max(max, Number(f.id.slice(1)) || 0), this.meta().lastFindingId ?? 0);
    const idOf = new Map(previous.map((f) => [f.key, f.id]));
    const seen = new Set<string>();
    const added: Finding[] = [];
    for (const f of found) {
      if (seen.has(f.key)) continue;
      seen.add(f.key);
      added.push({ id: idOf.get(f.key) ?? `F${++n}`, ...f });
    }
    // Stopped before the last of these files, a re-scan leaves the surface unscanned, never clean.
    const others = this.surfaces().filter((s) => s.surface !== result.surface);
    this.write("surfaces.json", others);
    this.write("findings.json", [...kept, ...added]);
    this.setMeta({ lastFindingId: n });
    this.write("gaps.json", [...this.gaps().filter((g) => g.surface !== result.surface), ...gaps]);
    const iocs = result.iocs ?? iocsSignature(this.iocs());
    this.write("surfaces.json", [...others, { ...result, ...(iocs ? { iocs } : {}) }]);
    return added;
  }
}

export interface RunMeta {
  /** The GitHub login the scan ran as. */
  login?: string;
  /** Repositories the GitHub scan found hit, for the host scan's clone check. */
  hitRepos?: string[];
  createdAt?: string;
  /** The last web search of this run got no answer from any engine: an empty hit list is an outage, not a quiet day. */
  searchDown?: boolean;
  /** The highest [F#] number ever given in this run. */
  lastFindingId?: number;
  /** The surfaces the last sweep was asked for (--surfaces): the others were left out on purpose. */
  requested?: Surface[];
  /** The advisory feeds scan deps loaded through package-checker: origin, entries, age. */
  advisoryFeeds?: CheckerSource[];
}

export function surfaceList(raw: string[] | undefined, all: readonly Surface[]): Surface[] {
  if (!raw || raw.length === 0) return [...all];
  return raw as Surface[];
}
