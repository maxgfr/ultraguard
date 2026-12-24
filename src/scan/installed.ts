// Installed packages: what a project or a global install actually put on disk,
// for the campaign's package indicators. A lockfile says what a project would
// install; `pip install litellm` in a venv, a `uvx` tool or an `npm -g` CLI has
// no lockfile at all. Read-only, and from names only: the hidden lockfile npm
// and pnpm write into node_modules, the package.json of each module where there
// is none (yarn classic, bun, global installs), and
// the `<name>-<version>.dist-info` folders of Python environments.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { type Locked, parseLockfile } from "./lockfiles.js";

export interface Installed extends Locked {
  /** The folder or file that shows the install. */
  where: string;
}

const ls = (dir: string): string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

const readSmall = (p: string, max = 64 * 1024 * 1024): string | undefined => {
  try {
    if (statSync(p).size > max) return undefined;
    return readFileSync(p, "utf8");
  } catch {
    return undefined;
  }
};

/** Every `<dir>/lib/python*\/site-packages` under one environment folder. */
function sitePackages(env: string): string[] {
  return ls(join(env, "lib"))
    .filter((n) => n.startsWith("python"))
    .map((n) => join(env, "lib", n, "site-packages"))
    .filter((d) => existsSync(d));
}

/** `requests-2.31.0.dist-info` (or `.egg-info`) folders: the packages a Python environment holds. One that could not be read goes to `unread`. */
function pythonPackages(site: string, unread: string[]): Installed[] {
  const out: Installed[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(site);
  } catch {
    unread.push(site);
  }
  for (const n of names) {
    const m = /^(.+)-([^-]+)\.(?:dist|egg)-info$/.exec(n);
    if (m) out.push({ ecosystem: "pypi", name: m[1] as string, version: m[2] as string, where: join(site, n) });
  }
  return out;
}

/**
 * A node_modules folder with no lockfile in it: each `name/package.json` and
 * `@scope/name/package.json`, and those of the node_modules folders nested in
 * them, where a version that differs from the top one is installed. pnpm keeps
 * its packages in `.pnpm/<name>/node_modules`. What could not be read goes to `unread`.
 */
function nodeModules(top: string, unread: string[]): Installed[] {
  const out: Installed[] = [];
  const seen = new Set<string>();
  const queue = [top];
  // ENOTDIR: a plain file next to the packages.
  const absent = (e: unknown) => ["ENOENT", "ENOTDIR"].includes((e as NodeJS.ErrnoException).code ?? "");
  const list = (dir: string): string[] => {
    try {
      return readdirSync(dir);
    } catch (e) {
      if (!absent(e)) unread.push(dir);
      return [];
    }
  };
  const one = (p: string) => {
    queue.push(join(p, "node_modules"));
    const file = join(p, "package.json");
    try {
      const j = JSON.parse(readFileSync(file, "utf8"));
      if (typeof j.name === "string" && typeof j.version === "string") out.push({ ecosystem: "npm", name: j.name, version: j.version, where: p });
    } catch (e) {
      // A folder nobody may enter is not an empty one: only an absent file says nothing is installed.
      if (!absent(e)) unread.push(file);
    }
  };
  for (let dir = queue.shift(); dir; dir = queue.shift()) {
    // Links between packages can loop: each folder is read once, under its real path.
    try {
      const real = realpathSync(dir);
      if (seen.has(real)) continue;
      seen.add(real);
    } catch {
      continue;
    }
    for (const n of list(dir)) {
      if (n === ".pnpm") for (const s of list(join(dir, n))) queue.push(join(dir, n, s, "node_modules"));
      if (n.startsWith(".")) continue;
      if (n.startsWith("@")) for (const s of list(join(dir, n))) one(join(dir, n, s));
      else one(join(dir, n));
    }
  }
  return out;
}

/** The global install folders under `home`, plus the system ones (Homebrew, /usr/local). */
export function globalInstallDirs(
  home: string,
  system = ["/opt/homebrew/lib/node_modules", "/usr/local/lib/node_modules"],
): { node: string[]; python: string[] } {
  const nvm = join(home, ".nvm/versions/node");
  const node = [...system, ...ls(nvm).map((v) => join(nvm, v, "lib/node_modules")), join(home, ".bun/install/global/node_modules")];
  const python: string[] = [];
  for (const base of [join(home, ".local/share/uv/tools"), join(home, ".local/pipx/venvs")])
    for (const tool of ls(base)) python.push(...sitePackages(join(base, tool)));
  return { node: node.filter((d) => existsSync(d)), python };
}

/**
 * The packages installed in each project folder (its node_modules and venv) and
 * in the global folders given. `read` lists every place that was looked at,
 * `unread` what is there and could not be read.
 */
export function installedPackages(
  projects: Iterable<string>,
  globals: { node: string[]; python: string[] } = { node: [], python: [] },
): {
  packages: Installed[];
  read: string[];
  unread: string[];
} {
  const unread: string[] = [];
  const packages: Installed[] = [];
  const read: string[] = [];
  for (const d of new Set(projects)) {
    let hidden = false;
    for (const [file, as] of [
      [join(d, "node_modules/.package-lock.json"), "package-lock.json"],
      [join(d, "node_modules/.pnpm/lock.yaml"), "pnpm-lock.yaml"],
    ] as const) {
      const text = readSmall(file);
      if (text === undefined) continue;
      try {
        const locked = parseLockfile(as, text);
        for (const l of locked) packages.push({ ...l, where: join(d, "node_modules") });
        // One that names nothing says nothing of the folder: read the folder.
        if (locked.length) hidden = true;
        read.push(file);
      } catch {
        // Unparsable: the folder itself is read instead.
      }
    }
    // yarn classic and bun leave no hidden lockfile: read the folder itself.
    const modules = join(d, "node_modules");
    if (!hidden && existsSync(modules)) {
      read.push(modules);
      packages.push(...nodeModules(modules, unread));
    }
    for (const venv of [".venv", "venv"])
      for (const site of sitePackages(join(d, venv))) {
        read.push(site);
        packages.push(...pythonPackages(site, unread));
      }
  }
  for (const dir of globals.node) {
    read.push(dir);
    packages.push(...nodeModules(dir, unread));
  }
  for (const site of globals.python) {
    read.push(site);
    packages.push(...pythonPackages(site, unread));
  }
  return { packages, read, unread };
}
